/**
 * Motion-tracker simulator. Feeds synthetic 30 fps skeletons through the real
 * PoseTracker logic (MediaPipe mocked out) and scores jump/duck/lane detection,
 * false triggers and latency across distances, body sizes and noise levels.
 *
 * Run: npm run test:pose
 */
import { PoseTracker, type Landmark } from "../src/game/pose";

type Act = { t0: number; dur: number; kind: "jump" | "hop" | "squat" | "step" | "lean" | "stand-up" | "arms"; dir?: -1 | 1 };

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

/** Build 33 landmarks for a person. Units: normalised image coords. */
function skeleton(cx: number, hipY: number, T: number, shoulderDrop: number, lean: number, armsUp: boolean, r: () => number, noise: number): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: cx, y: hipY, visibility: 0.95 }));
  const sw = T * 0.75; // shoulder width
  const hw = T * 0.5;
  const shY = hipY - T + shoulderDrop;
  const shX = cx + lean;
  const n = () => gauss(r) * noise;
  const set = (i: number, x: number, y: number, v = 0.95) => (lm[i] = { x: x + n(), y: y + n(), visibility: v });
  set(0, shX, shY - T * 0.45);
  set(11, shX + sw / 2, shY);
  set(12, shX - sw / 2, shY);
  set(13, shX + sw / 2 + T * 0.1, shY + (armsUp ? -T * 0.45 : T * 0.45));
  set(14, shX - sw / 2 - T * 0.1, shY + (armsUp ? -T * 0.45 : T * 0.45));
  set(15, shX + sw / 2 + T * 0.12, shY + (armsUp ? -T * 0.95 : T * 0.85));
  set(16, shX - sw / 2 - T * 0.12, shY + (armsUp ? -T * 0.95 : T * 0.85));
  set(23, cx + hw / 2, hipY);
  set(24, cx - hw / 2, hipY);
  const leg = T * 0.95;
  // knees/ankles stay on the floor unless airborne (handled by caller via hipY)
  set(25, cx + hw / 2, hipY + leg * 0.5);
  set(26, cx - hw / 2, hipY + leg * 0.5);
  set(27, cx + hw / 2, hipY + leg);
  set(28, cx - hw / 2, hipY + leg);
  return lm;
}

type Result = { jumps: number[]; ducks: [number, number][]; lanes: { t: number; lane: number | null }[] };

function simulate(acts: Act[], opts: { T: number; cx: number; noise: number; seconds: number; seed: number; fps?: number; drift?: number; amp?: number; tracker?: PoseTracker; clock0?: number }): Result {
  const r = rand(opts.seed);
  const A = opts.amp ?? 1;
  const tracker = opts.tracker ?? new PoseTracker();
  let frame: Landmark[] = [];
  // mock MediaPipe
  (tracker as unknown as { landmarker: unknown }).landmarker = { detectForVideo: () => ({ landmarks: [frame] }) };
  const video = { readyState: 4, currentTime: 0 } as unknown as HTMLVideoElement;
  const fps = opts.fps ?? 30;
  const res: Result = { jumps: [], ducks: [], lanes: [] };
  let duckStart: number | null = null;
  let lastLane: number | null = -1;
  const T = opts.T;
  const floorHip = 0.5 + T * 0.2;
  for (let f = 0; f < opts.seconds * fps; f += 1) {
    const t = f / fps;
    let hipY = floorHip + Math.sin(t * 1.3) * T * 0.01 + (opts.drift ?? 0) * t; // sway + slow camera drift
    let cx = opts.cx + Math.sin(t * 0.7) * T * 0.02;
    let sDrop = 0;
    let lean = 0;
    let arms = false;
    let feetUp = 0;
    let laneOffset = 0;
    for (const a of acts) {
      const u = (t - a.t0) / a.dur;
      if (a.kind === "step" && t >= a.t0) laneOffset += (a.dir ?? 1) * T * 0.95 * A * Math.min(1, (t - a.t0) / 0.25); // cumulative
      if (u < 0 || u > 1) continue;
      const bell = Math.sin(Math.PI * u);
      if (a.kind === "jump") {
        // crouch-load then rise
        const load = u < 0.25 ? Math.sin((u / 0.25) * Math.PI) * 0.12 : 0;
        const air = u >= 0.25 ? Math.sin(((u - 0.25) / 0.75) * Math.PI) : 0;
        hipY += T * (load - air * 0.5) * A;
        feetUp = air * T * 0.45 * A;
      }
      if (a.kind === "hop") {
        const air = Math.sin(Math.PI * u);
        hipY -= air * T * 0.22 * A;
        feetUp = air * T * 0.2 * A;
      }
      if (a.kind === "squat") {
        const hold = Math.min(1, Math.min(u, 1 - u) * 5);
        hipY += hold * T * 0.45 * A;
        sDrop += hold * T * 0.25 * A;
      }
      if (a.kind === "lean") lean = (a.dir ?? 1) * bell * T * 0.38 * A;
      if (a.kind === "arms") arms = true;
    }
    // laneOffset is in "player left = +x raw" convention: dir -1 means player's left
    cx += -laneOffset;
    frame = skeleton(cx, hipY, T, sDrop, -lean, arms, r, opts.noise);
    if (feetUp) {
      frame[27]!.y -= feetUp;
      frame[28]!.y -= feetUp;
      frame[25]!.y -= feetUp * 0.6;
      frame[26]!.y -= feetUp * 0.6;
    }
    const clock = (opts.clock0 ?? 0) + t;
    (video as unknown as { currentTime: number }).currentTime = clock;
    const s = tracker.sample(video, clock * 1000, 1, false);
    if (s.jump) res.jumps.push(t);
    if (s.duck && duckStart === null) duckStart = t;
    if (!s.duck && duckStart !== null) {
      res.ducks.push([duckStart, t]);
      duckStart = null;
    }
    if (s.lane !== lastLane) {
      res.lanes.push({ t, lane: s.lane });
      lastLane = s.lane;
    }
  }
  return res;
}

// ── Scenario: a realistic 40 s session ──
function session(): Act[] {
  const a: Act[] = [];
  let t = 3;
  const seq: Act["kind"][] = ["jump", "squat", "jump", "hop", "squat", "jump", "lean", "jump", "squat", "hop", "jump", "squat"];
  for (const k of seq) {
    if (k === "lean") {
      a.push({ t0: t, dur: 0.9, kind: "lean", dir: -1 });
      t += 1.6;
      a.push({ t0: t, dur: 0.9, kind: "lean", dir: 1 });
    } else a.push({ t0: t, dur: k === "squat" ? 1.0 : k === "hop" ? 0.32 : 0.55, kind: k });
    t += 1.6;
  }
  // lane steps: left, back to centre, right, back
  a.push({ t0: t, dur: 0.3, kind: "step", dir: -1 });
  t += 1.6;
  a.push({ t0: t, dur: 0.3, kind: "step", dir: 1 });
  t += 1.6;
  a.push({ t0: t, dur: 0.3, kind: "step", dir: 1 });
  t += 1.6;
  a.push({ t0: t, dur: 0.3, kind: "step", dir: -1 });
  return a;
}

const acts = session();
const jumpActs = acts.filter((a) => a.kind === "jump" || a.kind === "hop");
const squatActs = acts.filter((a) => a.kind === "squat");

let fails = 0;
const rows: string[] = [];
for (const [label, T] of [["far (3.5 m)", 0.11], ["mid (2.5 m)", 0.17], ["near (1.6 m)", 0.26]] as const) {
  for (const noise of [0.002, 0.005]) {
    for (const fps of [30, 24]) {
      const res = simulate(acts, { T, cx: 0.5, noise, seconds: 42, seed: Math.round(T * 1000 + noise * 1e5 + fps), fps });
      // jumps
      let hit = 0;
      const lat: number[] = [];
      const used = new Set<number>();
      for (const j of jumpActs) {
        const start = j.kind === "jump" ? j.t0 + j.dur * 0.25 : j.t0; // take-off moment
        const m = res.jumps.find((t) => t >= start - 0.05 && t <= j.t0 + j.dur && !used.has(t));
        if (m !== undefined) {
          hit += 1;
          used.add(m);
          lat.push((m - start) * 1000);
        }
      }
      const falseJumps = res.jumps.filter((t) => !used.has(t)).length;
      let duckHit = 0;
      for (const s of squatActs) if (res.ducks.some(([a, b]) => a <= s.t0 + s.dur * 0.6 && b >= s.t0 + s.dur * 0.4)) duckHit += 1;
      const falseDucks = res.ducks.filter(([a]) => !squatActs.some((s) => a >= s.t0 - 0.1 && a <= s.t0 + s.dur)).length;
      // lanes: after each lean / step, expected lane
      const laneAt = (t: number) => {
        let l: number | null = null;
        for (const e of res.lanes) if (e.t <= t) l = e.lane;
        return l;
      };
      const checks: [number, number][] = [];
      for (const a of acts) {
        if (a.kind === "lean") checks.push([a.t0 + a.dur * 0.5, a.dir === -1 ? 0 : 2]);
      }
      const steps = acts.filter((a) => a.kind === "step");
      const expected = [0, 1, 2, 1];
      steps.forEach((s, i) => checks.push([s.t0 + 0.9, expected[i]!]));
      const laneOk = checks.filter(([t, l]) => laneAt(t) === l).length;
      const avgLat = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : -1;
      const ok = hit === jumpActs.length && falseJumps === 0 && duckHit === squatActs.length && falseDucks === 0 && laneOk === checks.length;
      if (!ok) fails += 1;
      rows.push(
        `${ok ? "PASS" : "FAIL"}  ${label.padEnd(13)} noise ${noise} ${fps}fps | jumps ${hit}/${jumpActs.length} (false ${falseJumps}, ~${avgLat} ms) | ducks ${duckHit}/${squatActs.length} (false ${falseDucks}) | lanes ${laneOk}/${checks.length}`,
      );
    }
  }
}
console.log(rows.join("\n"));

// ── Adaptation: the tracker learns each player's movement size ──
function score(res: Result) {
  const used = new Set<number>();
  let hit = 0;
  for (const j of jumpActs) {
    const start = j.kind === "jump" ? j.t0 + j.dur * 0.25 : j.t0;
    const m = res.jumps.find((t) => t >= start - 0.05 && t <= j.t0 + j.dur && !used.has(t));
    if (m !== undefined) { hit += 1; used.add(m); }
  }
  let duckHit = 0;
  for (const q of squatActs) if (res.ducks.some(([a, b]) => a <= q.t0 + q.dur * 0.6 && b >= q.t0 + q.dur * 0.4)) duckHit += 1;
  return { hit, falseJ: res.jumps.length - used.size, duckHit };
}
console.log("\nAdaptation (mid distance, noise 0.004):");
for (const [label, amp] of [["small mover (55%)", 0.55], ["tiny mover (35%)", 0.35], ["big mover (170%)", 1.7]] as const) {
  const tracker = new PoseTracker();
  const line: string[] = [];
  for (let sess = 1; sess <= 3; sess += 1) {
    const sc = score(simulate(acts, { T: 0.17, cx: 0.5, noise: 0.004, seconds: 42, seed: 77 + sess, amp, tracker, clock0: sess * 100 }));
    line.push(`session ${sess}: jumps ${sc.hit}/${jumpActs.length} (false ${sc.falseJ}), ducks ${sc.duckHit}/${squatActs.length}`);
  }
  const prof = tracker.debug.profile;
  console.log(`  ${label.padEnd(18)} ${line.join(" | ")}  → profile jump ×${prof.jump.toFixed(2)} duck ×${prof.duck.toFixed(2)} lane ×${prof.lane.toFixed(2)}`);
}
// Fidget test: after learning a big mover, small bounces must not trigger
{
  const tracker = new PoseTracker();
  for (let sess = 0; sess < 2; sess += 1) simulate(acts, { T: 0.17, cx: 0.5, noise: 0.004, seconds: 42, seed: 5 + sess, amp: 1.7, tracker, clock0: sess * 100 });
  const fidget: Act[] = [];
  for (let t = 2; t < 30; t += 1.3) fidget.push({ t0: t, dur: 0.32, kind: "hop" });
  const res = simulate(fidget, { T: 0.17, cx: 0.5, noise: 0.004, seconds: 32, seed: 99, amp: 0.45, tracker, clock0: 300 });
  const fresh = simulate(fidget, { T: 0.17, cx: 0.5, noise: 0.004, seconds: 32, seed: 99, amp: 0.45 });
  const ok = res.jumps.length <= 1;
  if (!ok) fails += 1;
  console.log(`  ${ok ? "PASS" : "FAIL"} big mover fidgeting (small bounces): ${res.jumps.length}/${fidget.length} accidental jumps after learning vs ${fresh.jumps.length}/${fidget.length} untuned`);
}
console.log(fails ? `\n${fails} scenario(s) failed` : "\nAll scenarios passed");
process.exitCode = fails ? 1 : 0;
