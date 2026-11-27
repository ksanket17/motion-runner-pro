import { trackTaps, type TapSlot } from "@/game/steps";

/**
 * Body-motion controller.
 *
 * Everything is measured in *body units* (your torso length / shoulder width
 * captured at calibration), so it behaves the same whether you stand 1.5 m or
 * 4 m from the camera, and for kids and adults alike.
 *
 *  - Jump: upward hip velocity + lift above your standing height (or both
 *    ankles leaving the floor). Fires on the way up, not at the peak.
 *  - Duck: shoulders drop below standing height (hysteresis, so it holds).
 *  - Lanes: step sideways and/or lean your torso. Hysteresis stops flicker.
 *  - Baseline slowly re-centres while you stand still, so drift is absorbed.
 *  - Locks onto one player when several people are in shot.
 */

type Landmarker = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => { landmarks?: Landmark[][] };
  close?: () => void;
};

export type Landmark = { x: number; y: number; z?: number; visibility?: number };

export type RunnerTap = { steps: number; x: number };

export type PoseSample = {
  seen: boolean;
  jump: boolean;
  duck: boolean;
  lane: 0 | 1 | 2 | null;
  /** -1 (left) … 1 (right) continuous lateral signal. */
  x: number;
  arms: number;
};

export type Framing = "none" | "ok" | "too-close" | "too-far" | "off-left" | "off-right" | "need-hips";

export type PoseDebug = {
  landmarks: Landmark[] | null;
  others: Landmark[][];
  calib: number;
  framing: Framing;
  rise: number;
  drop: number;
  lateral: number;
  vy: number;
  lane: number | null;
  profile: MotionProfile;
};

/** Learned per-player movement scale (1 = average). Persisted on the device. */
export type MotionProfile = { jump: number; duck: number; lane: number; samples: number };

const PROFILE_KEY = "mrp-motion-v1";
const TYPICAL = { jump: 0.45, duck: 0.6, lane: 1.0 };
const LIMITS = { jump: [0.7, 1.4], duck: [0.7, 1.4], lane: [0.65, 1.4] } as const;

function loadProfile(): MotionProfile {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null") as MotionProfile | null;
    if (p && [p.jump, p.duck, p.lane].every((v) => typeof v === "number" && v > 0.3 && v < 3)) return p;
  } catch {
    /* no storage */
  }
  return { jump: 1, duck: 1, lane: 1, samples: 0 };
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)] ?? 0;
};

const NONE: PoseSample = { seen: false, jump: false, duck: false, lane: null, x: 0, arms: 0 };

export const MODEL_URL =
  (import.meta.env.VITE_POSE_MODEL_URL as string | undefined) ||
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

class OneEuro {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;
  constructor(
    private minCutoff: number,
    private beta: number,
  ) {}
  filter(val: number, t: number): number {
    if (this.tPrev === null || this.xPrev === null) {
      this.xPrev = val;
      this.tPrev = t;
      return val;
    }
    const dt = Math.max((t - this.tPrev) / 1000, 1e-4);
    this.tPrev = t;
    const dx = (val - this.xPrev) / dt;
    const aD = alpha(dt, 1);
    const edx = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = edx;
    const a = alpha(dt, this.minCutoff + this.beta * Math.abs(edx));
    this.xPrev = a * val + (1 - a) * this.xPrev;
    return this.xPrev;
  }
  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

function alpha(dt: number, cutoff: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

const vis = (p: Landmark | undefined, min = 0.5) => Boolean(p && (p.visibility ?? 1) >= min);
const mid = (a: Landmark, b: Landmark) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

type Stable = { t: number; y: number; x: number; sy: number };

export class PoseTracker {
  private landmarker: Landmarker | null = null;
  private fy = new OneEuro(2.2, 0.04);
  private fx = new OneEuro(2.5, 0.03);
  private fsy = new OneEuro(2.2, 0.04);
  private slots: TapSlot[] = [];
  private lastVideoTime = -1;
  private lastAll: Landmark[][] = [];
  private lockX: number | null = null;
  private lastSeen = 0;

  // calibration
  calibrated = false;
  private stable: Stable[] = [];
  private calibProgress = 0;
  private baseY = 0;
  private baseX = 0;
  private baseSY = 0;
  private baseAnkle: number | null = null;
  private torso = 0.25;
  private shoulderW = 0.12;

  // live state
  private prevRawY: number | null = null;
  private prevT = 0;
  private vy = 0;
  private duckOn = false;
  private lastDuckAt = -1e9;
  private lastJump = -1e9;
  private armed = true;
  private lane: 0 | 1 | 2 = 1;
  private still = 0;
  private profile: MotionProfile = loadProfile();
  private peaks = { jump: [] as number[], duck: [] as number[], lane: [] as number[] };
  private jumpPeak = 0;
  private candPeak = 0;
  private candVy = 0;
  private duckPeak = 0;
  private duckCand = { t: 0, peak: 0 };
  private laneCand = { t: 0, peak: 0 };
  private lanePeak = 0;
  private dbg: PoseDebug = { landmarks: null, others: [], calib: 0, framing: "none", rise: 0, drop: 0, lateral: 0, vy: 0, lane: null, profile: this.profile };

  async init(): Promise<void> {
    const mod = await import("@mediapipe/tasks-vision");
    const files = await mod.FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}mediapipe`);
    const opts = (delegate: "GPU" | "CPU") => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO" as const,
      numPoses: 2,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.landmarker = (await mod.PoseLandmarker.createFromOptions(files, opts("GPU"))) as unknown as Landmarker;
    } catch {
      this.landmarker = (await mod.PoseLandmarker.createFromOptions(files, opts("CPU"))) as unknown as Landmarker;
    }
  }

  close(): void {
    this.landmarker?.close?.();
    this.landmarker = null;
  }

  get debug(): PoseDebug {
    return this.dbg;
  }

  /** Everyone currently in view (raw, un-mirrored camera coords). */
  people(): Landmark[][] {
    return this.lastAll;
  }

  /** Forget what was learned about this player's movement. */
  resetProfile(): void {
    this.profile = { jump: 1, duck: 1, lane: 1, samples: 0 };
    this.peaks = { jump: [], duck: [], lane: [] };
    this.saveProfile();
  }

  /** Turn learning on/off (off keeps the current profile). */
  learning = true;

  private learn(kind: "jump" | "duck" | "lane", peak: number): void {
    if (!this.learning || !Number.isFinite(peak) || peak <= 0) return;
    const arr = this.peaks[kind];
    arr.push(peak);
    if (arr.length > 9) arr.shift();
    if (arr.length < 3) return;
    const [lo, hi] = LIMITS[kind];
    const target = Math.max(lo, Math.min(hi, median(arr) / TYPICAL[kind]));
    // ease toward the target so one odd move can't swing it
    this.profile[kind] += (target - this.profile[kind]) * 0.35;
    this.profile.samples += 1;
    this.saveProfile();
  }

  private saveProfile(): void {
    this.dbg.profile = this.profile;
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(this.profile));
    } catch {
      /* private mode */
    }
  }

  resetCalibration(): void {
    this.calibrated = false;
    this.stable = [];
    this.calibProgress = 0;
    this.prevRawY = null;
    this.duckOn = false;
    this.lane = 1;
    this.armed = true;
    this.baseAnkle = null;
    this.fx.reset();
    this.fy.reset();
    this.fsy.reset();
  }

  sample(video: HTMLVideoElement, now: number, sensitivity: number, invert: boolean): PoseSample {
    return this.tick(video, now, sensitivity, invert).pose;
  }

  tick(video: HTMLVideoElement, now: number, sensitivity: number, invert: boolean): { pose: PoseSample; runners: RunnerTap[] } {
    // Only run the model on new camera frames — rAF is often 2× the camera rate.
    const fresh = video.readyState >= 2 && video.currentTime !== this.lastVideoTime;
    if (!fresh) {
      return { pose: this.lastPose ? { ...this.lastPose, jump: false } : NONE, runners: this.lastRunners };
    }
    this.lastVideoTime = video.currentTime;
    const all = this.detectAll(video, now);
    this.lastAll = all;
    const pose = this.poseFrom(all, now, sensitivity, invert);
    const runners = this.countTaps(all, now);
    this.lastPose = pose;
    this.lastRunners = runners;
    return { pose, runners };
  }

  private lastPose: PoseSample | null = null;
  private lastRunners: RunnerTap[] = [];

  private detectAll(video: HTMLVideoElement, now: number): Landmark[][] {
    if (!this.landmarker) return [];
    try {
      return this.landmarker.detectForVideo(video, now).landmarks ?? [];
    } catch {
      return this.lastAll;
    }
  }

  /** Pick the player: the person nearest the locked position, else the biggest. */
  private pick(all: Landmark[][]): Landmark[] | null {
    let best: Landmark[] | null = null;
    let score = -Infinity;
    for (const lm of all) {
      const ls = lm[11];
      const rs = lm[12];
      if (!vis(ls, 0.4) || !vis(rs, 0.4)) continue;
      const cx = (ls!.x + rs!.x) / 2;
      const size = Math.abs(ls!.x - rs!.x);
      const s = this.lockX === null ? size : size * 0.3 - Math.abs(cx - this.lockX) * 2;
      if (s > score) {
        score = s;
        best = lm;
      }
    }
    return best;
  }

  private poseFrom(all: Landmark[][], now: number, sensitivity: number, invert: boolean): PoseSample {
    const lm = this.pick(all);
    this.dbg = { ...this.dbg, landmarks: lm, others: all.filter((p) => p !== lm), calib: this.calibrated ? 1 : this.calibProgress };
    if (!lm) {
      this.dbg.framing = "none";
      this.dbg.lane = null;
      if (now - this.lastSeen > 1500) this.lockX = null;
      return NONE;
    }
    const gap = now - this.lastSeen;
    this.lastSeen = now;

    const ls = lm[11]!;
    const rs = lm[12]!;
    const lh = lm[23];
    const rh = lm[24];
    const sh = mid(ls, rs);
    const hasHips = vis(lh, 0.45) && vis(rh, 0.45);
    const hp = hasHips ? mid(lh!, rh!) : null;
    const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    const torsoNow = hp ? Math.hypot(sh.x - hp.x, sh.y - hp.y) : sw * 1.45;

    this.lockX = this.lockX === null ? sh.x : this.lockX * 0.8 + sh.x * 0.2;

    // Framing guidance
    let framing: Framing = "ok";
    if (!hasHips) framing = sh.y > 0.55 ? "too-close" : "need-hips";
    else if (torsoNow < 0.09) framing = "too-far";
    else if (sh.x < 0.12) framing = "off-right"; // raw camera coords are un-mirrored
    else if (sh.x > 0.88) framing = "off-left";
    this.dbg.framing = framing;

    // Body point: weighted hips+shoulders is steadier than either alone.
    const rawY = hp ? hp.y * 0.65 + sh.y * 0.35 : sh.y;
    const rawX = hp ? hp.x * 0.5 + sh.x * 0.5 : sh.x;
    const y = this.fy.filter(rawY, now);
    const x = this.fx.filter(rawX, now);
    const sy = this.fsy.filter(sh.y, now);

    // Re-acquired after a long gap at a different distance → recalibrate.
    if (this.calibrated && gap > 1200 && Math.abs(torsoNow - this.torso) / this.torso > 0.3) this.resetCalibration();

    if (!this.calibrated) {
      this.calibrate(now, y, x, sy, torsoNow, sw, lm, hasHips);
      return { seen: true, jump: false, duck: false, lane: null, x: 0, arms: this.arms(lm) };
    }

    const T = this.torso;
    const dt = this.prevRawY === null ? 0 : Math.max(1e-3, (now - this.prevT) / 1000);
    if (this.prevRawY !== null && dt < 0.25) {
      const inst = (this.prevRawY - rawY) / T / dt; // +up, torso lengths per second
      this.vy = this.vy * 0.45 + inst * 0.55;
    } else this.vy = 0;
    this.prevRawY = rawY;
    this.prevT = now;

    const k = Math.max(0.5, Math.min(1.8, sensitivity));
    const rise = (this.baseY - y) / T;
    const drop = (sy - this.baseSY) / T;

    // ---- Duck (shoulders drop) ----
    const fd = this.profile.duck;
    const duckIn = (0.3 * fd) / k;
    const duckOut = (0.17 * fd) / k;
    if (!this.duckOn && drop > duckIn) {
      this.duckOn = true;
      this.duckPeak = drop;
    } else if (this.duckOn && drop < duckOut) {
      this.duckOn = false;
      this.learn("duck", this.duckPeak);
    }
    if (this.duckOn) {
      this.lastDuckAt = now;
      this.duckPeak = Math.max(this.duckPeak, drop);
      this.duckCand.t = 0;
    } else if (drop > 0.12) {
      // a held crouch that's just too shallow — learn from it
      if (!this.duckCand.t) this.duckCand = { t: now, peak: drop };
      else this.duckCand.peak = Math.max(this.duckCand.peak, drop);
    } else if (this.duckCand.t && drop < 0.08) {
      if (now - this.duckCand.t > 350 && this.duckCand.peak > 0.14) this.learn("duck", this.duckCand.peak);
      this.duckCand.t = 0;
    }

    // ---- Jump ----
    let jump = false;
    let ankleLift = 0;
    const la = lm[27];
    const ra = lm[28];
    if (this.baseAnkle !== null && vis(la, 0.5) && vis(ra, 0.5)) {
      ankleLift = (this.baseAnkle - Math.max(la!.y, ra!.y)) / T;
    }
    const fj = this.profile.jump;
    if (!this.armed) this.jumpPeak = Math.max(this.jumpPeak, rise);
    if (!this.armed && rise < 0.07 * fj && this.vy < 0.6) {
      this.armed = true;
      this.learn("jump", this.jumpPeak);
    }
    const sinceDuck = now - this.lastDuckAt;
    if (this.armed && !this.duckOn && sinceDuck > 250 && now - this.lastJump > 330) {
      const fast = this.vy > (1.5 * fj) / k && rise > (0.08 * fj) / k;
      const big = rise > (0.24 * fj) / k;
      const feet = ankleLift > (0.16 * fj) / k && this.vy > (0.8 * fj) / k;
      if (fast || big || feet) {
        jump = true;
        this.armed = false;
        this.lastJump = now;
        this.jumpPeak = rise;
        this.candPeak = 0;
      } else if (!this.duckOn && sinceDuck > 400) {
        // Sub-threshold attempt: an upward burst that didn't quite trigger.
        // Learning from these lets small movers get detected over time.
        if (rise > 0.05 && this.vy > 0.7) {
          this.candPeak = Math.max(this.candPeak, rise);
          this.candVy = Math.max(this.candVy, this.vy);
        } else if (this.candPeak > 0 && rise < 0.03) {
          if (this.candVy > 0.9) this.learn("jump", this.candPeak);
          this.candPeak = 0;
          this.candVy = 0;
        }
      }
    }

    // ---- Lanes (step + lean) ----
    const tilt = hp ? (sh.x - hp.x) / T : 0;
    const step = (x - this.baseX) / this.shoulderW;
    // Raw x grows toward the player's right side of the image = player's left.
    const dir = invert ? -1 : 1;
    const lateral = -dir * (step * 0.85 + tilt * 2.2);
    const fl = this.profile.lane;
    const enter = (0.55 * fl) / k;
    const exit = (0.3 * fl) / k;
    if (this.lane !== 1) this.lanePeak = Math.max(this.lanePeak, Math.abs(lateral));
    if (this.lane === 1) {
      if (lateral < -enter) this.lane = 0;
      else if (lateral > enter) this.lane = 2;
    } else if (this.lane === 0) {
      if (lateral > enter) this.lane = 2;
      else if (lateral > -exit) this.lane = 1;
    } else if (lateral < -enter) this.lane = 0;
    else if (lateral < exit) this.lane = 1;
    if (this.lane === 1 && this.lanePeak > 0) {
      this.learn("lane", this.lanePeak);
      this.lanePeak = 0;
    }
    // a held lean/step that didn't reach the lane threshold
    if (this.lane !== 1) this.laneCand.t = 0; // it did reach it — not a near miss
    else if (Math.abs(lateral) > 0.3) {
      if (!this.laneCand.t) this.laneCand = { t: now, peak: Math.abs(lateral) };
      else this.laneCand.peak = Math.max(this.laneCand.peak, Math.abs(lateral));
    } else if (this.laneCand.t && Math.abs(lateral) < 0.2) {
      if (now - this.laneCand.t > 400 && this.laneCand.peak > 0.32) this.learn("lane", this.laneCand.peak);
      this.laneCand.t = 0;
    }

    // ---- Slow re-centring while standing still in the middle ----
    const quiet = Math.abs(this.vy) < 0.35 && !this.duckOn && Math.abs(rise) < 0.12 && this.lane === 1 && Math.abs(lateral) < 0.35;
    this.still = quiet ? this.still + dt : 0;
    if (this.still > 0.6) {
      this.baseY += (y - this.baseY) * 0.03;
      this.baseSY += (sy - this.baseSY) * 0.03;
      this.baseX += (x - this.baseX) * 0.01;
      if (hasHips) this.torso += (torsoNow - this.torso) * 0.01;
      if (vis(la, 0.5) && vis(ra, 0.5) && this.baseAnkle !== null) this.baseAnkle += (Math.max(la!.y, ra!.y) - this.baseAnkle) * 0.03;
    }

    this.dbg.rise = rise;
    this.dbg.drop = drop;
    this.dbg.lateral = lateral;
    this.dbg.vy = this.vy;
    this.dbg.lane = this.lane;

    return {
      seen: true,
      jump,
      duck: this.duckOn,
      lane: this.lane,
      x: Math.max(-1, Math.min(1, lateral / 1.2)),
      arms: this.arms(lm),
    };
  }

  private calibrate(now: number, y: number, x: number, sy: number, torso: number, sw: number, lm: Landmark[], hasHips: boolean): void {
    if (!hasHips) {
      this.stable = [];
      this.calibProgress = 0;
      return;
    }
    this.stable.push({ t: now, y, x, sy });
    while (this.stable.length && now - this.stable[0]!.t > 900) this.stable.shift();
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const s of this.stable) {
      minY = Math.min(minY, s.y);
      maxY = Math.max(maxY, s.y);
      minX = Math.min(minX, s.x);
      maxX = Math.max(maxX, s.x);
    }
    const steady = maxY - minY < torso * 0.08 && maxX - minX < torso * 0.1;
    if (!steady) {
      // keep only the latest few samples so progress restarts smoothly
      this.stable = this.stable.slice(-3);
    }
    const span = this.stable.length > 1 ? now - this.stable[0]!.t : 0;
    this.calibProgress = Math.min(1, span / 800);
    if (span >= 800 && steady) {
      const n = this.stable.length;
      this.baseY = this.stable.reduce((s, v) => s + v.y, 0) / n;
      this.baseX = this.stable.reduce((s, v) => s + v.x, 0) / n;
      this.baseSY = this.stable.reduce((s, v) => s + v.sy, 0) / n;
      this.torso = torso;
      this.shoulderW = Math.max(sw, torso * 0.45);
      const la = lm[27];
      const ra = lm[28];
      this.baseAnkle = vis(la, 0.5) && vis(ra, 0.5) ? Math.max(la!.y, ra!.y) : null;
      this.calibrated = true;
      this.lane = 1;
      this.armed = true;
      this.prevRawY = null;
      this.vy = 0;
    }
  }

  /** 1 = left wrist up, 2 = right wrist up, 3 = both (used as a "start" gesture). */
  private arms(lm: Landmark[]): number {
    const ls = lm[11];
    const rs = lm[12];
    const lw = lm[15];
    const rw = lm[16];
    const n = lm[0];
    const top = n && vis(n, 0.4) ? n.y : Math.min(ls?.y ?? 1, rs?.y ?? 1) - 0.1;
    const lUp = Boolean(lw && vis(lw, 0.4) && lw.y < top);
    const rUp = Boolean(rw && vis(rw, 0.4) && rw.y < top);
    return (lUp ? 1 : 0) + (rUp ? 2 : 0);
  }

  private countTaps(all: Landmark[][], now: number): RunnerTap[] {
    const people = [];
    for (const lm of all) {
      if (!lm || lm.length < 29) continue;
      const lh = lm[23];
      const rh = lm[24];
      const lk = lm[25];
      const rk = lm[26];
      const la = lm[27];
      const ra = lm[28];
      if (!lh || !rh || !lk || !rk) continue;
      const hipVis = ((lh.visibility ?? 0) + (rh.visibility ?? 0)) / 2;
      const kneeVis = ((lk.visibility ?? 0) + (rk.visibility ?? 0)) / 2;
      if (hipVis < 0.45 || kneeVis < 0.45) continue;
      // Normalise by thigh length so distance from camera doesn't matter.
      const thigh = Math.max(0.04, (Math.abs(lk.y - lh.y) + Math.abs(rk.y - rh.y)) / 2);
      const kneeDiff = (lk.y - rk.y) / thigh;
      const ankleDiff =
        la && ra && (la.visibility ?? 0) > 0.4 && (ra.visibility ?? 0) > 0.4 ? (la.y - ra.y) / thigh : kneeDiff;
      people.push({
        x: (lh.x + rh.x) / 2,
        diff: (kneeDiff * 0.65 + ankleDiff * 0.35) * 0.22,
        vis: Math.min(hipVis, kneeVis),
      });
    }
    return trackTaps(this.slots, people, now).map((slot) => ({ steps: slot.steps, x: slot.x }));
  }
}

/** Bone list for drawing the skeleton overlay. */
export const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32],
];

/** The 13 joints the kids games use, in wire order. */
export const KID_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;

/** Pack people into compact integers for the phone → TV relay. */
export function packPeople(all: Landmark[][]): number[][] {
  return all.slice(0, 3).map((lm) => {
    const out: number[] = [];
    for (const i of KID_JOINTS) {
      const p = lm[i];
      if (!p || (p.visibility ?? 1) < 0.35) out.push(-1, -1);
      else out.push(Math.round(Math.max(0, Math.min(1, p.x)) * 1000), Math.round(Math.max(0, Math.min(1, p.y)) * 1000));
    }
    return out;
  });
}
