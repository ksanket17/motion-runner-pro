import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { AudioEngine } from "@/game/audio";
import { PoseTracker, type PoseDebug } from "@/game/pose";
import { getSave, commitSave, SKINS, missionText, newMission, today, dailySeed, mulberry32, estimateKcal, type MissionKind } from "@/game/save";
import type { Hud, Kind, Phase, Quality, Settings, Toast, Tracking } from "@/game/types";
import { INITIAL_HUD } from "@/game/types";
import { World, DISTRICTS, LANES, clonePalette, lerpPalette } from "@/game3d/world";
import { Runner, type Hero } from "@/game3d/runner";
import { RobotRunner } from "@/game3d/robot";
import { PropFactory, Coins, Sparks, ROOF, RAMP, type Prop } from "@/game3d/props";

export type RemoteInput = {
  lane: 0 | 1 | 2 | null;
  duck: boolean;
  jumpSeq: number;
  x?: number;
  arms?: number;
  steps?: number[];
  xs?: number[];
  calib?: number;
  framing?: string;
  /** Body outlines for the kids games: per person 13 joints × (x, y) in 0–1000, -1 = not visible. */
  lm?: number[][];
  /** Camera aspect (w/h) for the outlines. */
  ar?: number;
  /** Button presses from the phone: bump the seq to send again. */
  cmd?: "pause" | "menu";
  cmdSeq?: number;
};

export type GameHandle = {
  destroy: () => void;
  startLocalCamera: () => void;
  startLocalPlay: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  menu: () => void;
  jump: () => void;
  duckPulse: () => void;
  setDuck: (held: boolean) => void;
  nudge: (dir: -1 | 1) => void;
  calibrate: () => void;
  toggleVideo: () => void;
  setRemote: (input: RemoteInput | null) => void;
  playFromPhone: (input: RemoteInput) => void;
  setSensitivity: (n: number) => void;
  setShake: (n: number) => void;
  setSfx: (n: number) => void;
  setMusic: (n: number) => void;
  setInvert: (v: boolean) => void;
  setQuality: (q: Quality) => void;
  setShowCam: (v: boolean) => void;
  getSettings: () => Settings;
  pointer: (dx: number, dy: number) => void;
  continueRun: () => void;
  refreshSkin: () => void;
  getDebug: () => PoseDebug | null;
  startTutorial: () => void;
  startDaily: () => void;
  resetMotion: () => void;
};

const STEP = 1 / 60;

type TutKind = "lane0" | "lane2" | "lane1" | "crate" | "bar" | "wall" | "ramp" | "done";
const TUTORIAL: { kind: TutKind; prompt: string; sub: string }[] = [
  { kind: "lane0", prompt: "Step LEFT", sub: "Step or lean to your left · ← · swipe" },
  { kind: "lane2", prompt: "Step RIGHT", sub: "All the way to the right lane" },
  { kind: "lane1", prompt: "Back to the MIDDLE", sub: "Centre yourself" },
  { kind: "crate", prompt: "JUMP!", sub: "Jump over the hurdle · Space · swipe up" },
  { kind: "bar", prompt: "CROUCH!", sub: "Get low and stay low until it passes · ↓" },
  { kind: "wall", prompt: "DODGE!", sub: "Change lanes to get round the barrier" },
  { kind: "ramp", prompt: "Up the ramp!", sub: "Stay in lane and run along the train roof" },
  { kind: "done", prompt: "You're ready", sub: "Your first real run starts now" },
];
const SPAWN_Z = -105;
const GRAVITY = 30;
const JUMP_V = 10.6; // ~1.9 m apex, ~0.7 s airtime
const STAND_H = 1.75;
const DUCK_H = 0.8;
const HALF_W = 0.42;

type Obstacle = {
  kind: "crate" | "bar" | "wall" | "train";
  lane: number;
  z: number;
  prevZ: number;
  len: number;
  depth: number;
  vz: number;
  prop: Prop;
  hit: boolean;
  passed: boolean;
  horned: boolean;
  ramp: boolean;
};

type Coin = { x: number; y: number; z: number; active: boolean; pull: number };
type Pickup = { kind: "shield" | "magnet" | "surge" | "jets"; lane: number; y: number; z: number; prop: Prop; active: boolean };

const TIERS: { at: number; name: string }[] = [
  { at: 0, name: "Jog" },
  { at: 250, name: "Stride" },
  { at: 700, name: "Sprint" },
  { at: 1400, name: "Surge" },
  { at: 2400, name: "Overdrive" },
  { at: 4000, name: "Hyperline" },
];

declare global {
  interface Window {
    __game?: {
      phase: () => string;
      lane: () => number;
      y: () => number;
      ducking: () => boolean;
      score: () => number;
      distance: () => number;
      press: (code: string) => void;
      release: (code: string) => void;
      obstacles: () => { kind: string; lane: number; z: number }[];
      god: (on: boolean) => void;
      crash: () => void;
      ramp: () => void;
      tut: () => { step: number; wait: boolean } | null;
    };
  }
}

class Game3D implements GameHandle {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 600);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private world: World;
  private runner: Hero = new Runner();
  private groundH = 0;
  private rideUntil = 0;
  private rnd: () => number = Math.random;
  private daily = false;
  private tut: { step: number; obs: Obstacle | null; t: number; retry: number } | null = null;
  private fit = { seconds: 0, jumps: 0, squats: 0, steps: 0 };
  private bodyDuckWas = false;
  private props: PropFactory;
  private coinsGfx: Coins;
  private sparks: Sparks;
  private audio = new AudioEngine();
  private save = getSave();
  private pal = clonePalette(DISTRICTS[0]!.pal);
  private tracker: PoseTracker | null = null;
  private stream: MediaStream | null = null;
  private ro: ResizeObserver;
  private raf = 0;
  private dead = false;
  private last = 0;
  private acc = 0;
  private clock = 0;
  private frameDt = 0;

  // state
  private phase: Phase = "menu";
  private status = "Ready";
  private bootError: string | null = null;
  private usePose = false;
  private tracking: Tracking = "off";
  private remote: RemoteInput | null = null;
  private remoteActive = false;
  private remoteJumpSeen = 0;
  private remotePrimed = false;
  private remoteAt = 0;
  private god = false;

  // input
  private held = new Set<string>();
  private was = { left: false, right: false, jump: false, duck: false };
  private pad = { left: false, right: false, jump: false, start: false };
  private touchDuck = false;
  private poseDuck = false;
  private poseDuckGrace = 0;
  private armsHold = 0;
  private lostFor = 0;
  private seenFor = 0;

  // player
  private lane = 1;
  private laneFrom = 1;
  private laneChangedAt = -10;
  private px = 0;
  private pvx = 0;
  private py = 0;
  private vy = 0;
  private grounded = true;
  private ducking = false;
  private duckBlend = 0;
  private slideTimer = 0;
  private jumpBuffer = 0;
  private coyote = 0;
  private runPhase = 0;
  private crashT = 0;
  private stumbleT = 0;
  private stumbleWindow = 0;
  private invuln = 0;

  // run
  private speed = 0;
  private distance = 0;
  private score = 0;
  private coinsRun = 0;
  private near = 0;
  private combo = 0;
  private comboT = 0;
  private shield = false;
  private magnet = 0;
  private surge = 0;
  private jets = 0;
  private jetsBlend = 0;
  private countdown = 0;
  private lastBeep = 0;
  private continues = 0;
  private wreck = "";
  private newBest = false;
  private stats = { jumps: 0, ducks: 0, lanes: 0, powerups: 0 };
  private tierIdx = 0;
  private districtIdx = 0;

  // world
  private obs: Obstacle[] = [];
  private coins: Coin[] = Array.from({ length: 160 }, () => ({ x: 0, y: 0, z: 0, active: false, pull: 0 }));
  private picks: Pickup[] = [];
  private rowTimer = 0;
  private rowCount = 0;
  private pathLane = 1;
  private prevPathHurdle = false;
  private blockedUntil = [0, 0, 0];
  private laneQuiet = [10, 10, 10];
  private runTime = 0;

  // fx
  private trauma = 0;
  private fovKick = 0;
  private slowmo = 0;
  private camX = 0;
  private camY = 3.4;
  private menuBlend = 1;
  private toasts: Toast[] = [];
  private toastId = 0;
  private lastPub = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fps = 60;
  private quality: Exclude<Quality, "auto"> = "high";
  private autoCheckedAt = 0;
  private lowFpsFor = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private video: HTMLVideoElement,
    private onHud: (h: Hud) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.fog = new THREE.Fog(0x0e2a22, 35, 150);
    const lowEnd = /Web0S|webOS|Tizen|SMART-TV|SmartTV|CrKey|AFT/i.test(navigator.userAgent);
    this.world = new World(this.scene, lowEnd ? 44 : 70);
    this.scene.add(this.runner.root);
    this.runner.root.rotation.y = Math.PI;
    const bot = new RobotRunner();
    // The animated model's skinning needs WebGL2; older TVs keep the procedural runner.
    if (this.renderer.capabilities.isWebGL2) bot
      .load(`${import.meta.env.BASE_URL}models/runner.glb`)
      .then(() => {
        if (this.dead) return;
        this.scene.remove(this.runner.root);
        bot.root.rotation.y = Math.PI;
        this.scene.add(bot.root);
        this.runner = bot;
        this.refreshSkin();
      })
      .catch(() => {
        /* keep the procedural runner */
      });
    this.props = new PropFactory(this.scene);
    this.coinsGfx = new Coins(this.scene, 120);
    this.sparks = new Sparks(this.scene);
    this.audio.setSfx(this.save.settings.sfx);
    this.audio.setMusic(this.save.settings.music);
    const q = this.save.settings.quality;
    this.quality = q === "auto" ? (lowEnd ? "low" : "high") : q;
    this.applyQuality();
    this.refreshSkin();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    window.addEventListener("keydown", this.onKeyDown, { capture: true });
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVis);
    window.__game = {
      phase: () => this.phase,
      lane: () => this.lane,
      y: () => this.py,
      ducking: () => this.ducking,
      score: () => Math.floor(this.score),
      distance: () => this.distance,
      press: (c) => this.held.add(c),
      release: (c) => this.held.delete(c),
      obstacles: () => this.obs.map((o) => ({ kind: o.kind, lane: o.lane, z: o.z })),
      god: (on) => (this.god = on),
      crash: () => this.phase === "play" && this.crash("Test crash", null),
      tut: () => (this.tut ? { step: this.tut.step, wait: this.tutFreeze() } : null),
      ramp: () => {
        this.spawnObstacle("train", this.lane, -30, 28, 0, true);
        this.blockedUntil[this.lane] = this.runTime + 4;
      },
    };
    this.publish(true);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ───────────────────────────── lifecycle ─────────────────────────────
  destroy(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener("keydown", this.onKeyDown, true);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onVis);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.tracker?.close();
    this.audio.close();
    this.world.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    delete window.__game;
  }

  startLocalPlay(): void {
    this.audio.unlock();
    this.audio.ui();
    this.usePose = false;
    this.tracking = this.remoteActive ? this.tracking : "off";
    this.bootError = null;
    this.beginRun();
  }

  startLocalCamera(): void {
    this.audio.unlock();
    this.audio.ui();
    void this.bootCamera();
  }

  pause(): void {
    if (this.phase !== "play" && this.phase !== "countdown") return;
    this.phase = "pause";
    this.held.clear();
    this.publish(true);
  }

  resume(): void {
    if (this.phase !== "pause") return;
    this.audio.resume();
    this.phase = "countdown";
    this.countdown = 2.99;
    this.publish(true);
  }

  restart(): void {
    if (this.phase === "boot") return;
    this.audio.unlock();
    this.beginRun({ daily: this.daily && !this.tut });
  }

  menu(): void {
    this.phase = "menu";
    this.clearWorld();
    this.publish(true);
  }

  startTutorial(): void {
    this.audio.unlock();
    this.audio.ui();
    this.beginRun({ tutorial: true });
  }

  startDaily(): void {
    this.audio.unlock();
    this.audio.ui();
    this.beginRun({ daily: true });
  }

  resetMotion(): void {
    this.tracker?.resetProfile();
    this.publish(true);
  }

  continueRun(): void {
    if (this.phase !== "over") return;
    const cost = this.continueCost();
    if (this.save.coins < cost) return;
    this.save.coins -= cost;
    this.continues += 1;
    commitSave();
    // Clear what's close and give a breather
    for (const o of this.obs) if (o.z > -45) this.removeObstacle(o);
    this.obs = this.obs.filter((o) => o.prop.obj.visible);
    this.crashT = 0;
    this.stumbleT = 0;
    this.stumbleWindow = 0;
    this.invuln = 2.5;
    this.speed = Math.max(12, this.speed * 0.85);
    this.phase = "countdown";
    this.countdown = 2.99;
    this.toast("Back in it", "Invulnerable for a moment", "volt");
    this.publish(true);
  }

  jump(): void {
    this.requestJump();
  }

  duckPulse(): void {
    if (this.phase !== "play") return;
    this.slideTimer = Math.max(this.slideTimer, 0.6);
    this.fastFall();
  }

  setDuck(held: boolean): void {
    this.touchDuck = held;
    if (held) this.fastFall();
  }

  nudge(dir: -1 | 1): void {
    if (this.phase !== "play") return;
    this.setLane(this.lane + dir);
  }

  calibrate(): void {
    this.tracker?.resetCalibration();
    if (this.usePose) this.tracking = "calibrating";
    this.publish(true);
  }

  toggleVideo(): void {
    this.setShowCam(!this.save.settings.showCam);
  }

  setRemote(input: RemoteInput | null): void {
    if (!input) {
      this.remoteActive = false;
      this.remote = null;
      this.remotePrimed = false;
      this.poseDuck = false;
      return;
    }
    this.remoteActive = true;
    this.remoteAt = performance.now();
    this.remote = input;
  }

  playFromPhone(input: RemoteInput): void {
    const fresh = !this.remoteActive;
    this.setRemote(input);
    if (fresh && (this.phase === "menu" || this.phase === "boot")) {
      this.audio.unlock();
      this.usePose = false;
      this.bootError = null;
      this.phase = "calibrate";
      this.clearWorld();
      this.publish(true);
    }
  }

  setSensitivity(n: number): void {
    this.save.settings.sensitivity = n;
    this.persist();
  }
  setShake(n: number): void {
    this.save.settings.shake = n;
    this.persist();
  }
  setSfx(n: number): void {
    this.save.settings.sfx = n;
    this.audio.setSfx(n);
    this.persist();
  }
  setMusic(n: number): void {
    this.save.settings.music = n;
    this.audio.setMusic(n);
    this.persist();
  }
  setInvert(v: boolean): void {
    this.save.settings.invertLean = v;
    this.persist();
  }
  setQuality(q: Quality): void {
    this.save.settings.quality = q;
    if (q !== "auto") this.quality = q;
    this.applyQuality();
    this.persist();
  }
  setShowCam(v: boolean): void {
    this.save.settings.showCam = v;
    this.persist();
  }
  getSettings(): Settings {
    return { ...this.save.settings };
  }
  getDebug(): PoseDebug | null {
    return this.tracker?.debug ?? null;
  }

  refreshSkin(): void {
    this.save = getSave();
    const skin = SKINS.find((s) => s.id === this.save.skin) ?? SKINS[0]!;
    this.runner.setSkin(skin.suit, skin.accent);
  }

  pointer(dx: number, dy: number): void {
    if (Math.hypot(dx, dy) < 30) return;
    if (Math.abs(dx) > Math.abs(dy)) this.nudge(dx < 0 ? -1 : 1);
    else if (dy < 0) this.requestJump();
    else this.duckPulse();
  }

  private persist(): void {
    commitSave();
    this.publish(true);
  }

  // ───────────────────────────── camera boot ─────────────────────────────
  private async bootCamera(): Promise<void> {
    this.phase = "boot";
    this.bootError = null;
    this.status = "Asking for the camera…";
    this.publish(true);
    let stage: "camera" | "model" = "camera";
    try {
      if (!this.stream) {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
          audio: false,
        });
        this.video.srcObject = this.stream;
        await this.video.play();
      }
      if (this.dead) return;
      stage = "model";
      this.status = "Loading body tracking…";
      this.publish(true);
      if (!this.tracker) {
        const tracker = new PoseTracker();
        await tracker.init();
        this.tracker = tracker;
      }
      if (this.dead) return;
      this.usePose = true;
      this.tracker.resetCalibration();
      this.tracking = "calibrating";
      this.clearWorld();
      this.phase = "calibrate";
      this.publish(true);
    } catch (err) {
      this.usePose = false;
      this.phase = "menu";
      const msg = err instanceof Error ? err.message : String(err);
      if (stage === "camera") {
        this.bootError = /denied|permission|notallowed/i.test(msg)
          ? "Camera permission was blocked. Allow it in the browser settings, or use a phone as the camera."
          : "No camera found on this screen. Use a phone as the camera, or play with keys, a remote or a gamepad.";
      } else {
        this.bootError = navigator.onLine
          ? "Body tracking couldn't start on this device. Try a phone as the camera instead."
          : "Body tracking needs the internet once to download its model. After that it works offline.";
      }
      this.status = "Camera unavailable";
      this.publish(true);
    }
  }

  // ───────────────────────────── run setup ─────────────────────────────
  private beginRun(opts: { tutorial?: boolean; daily?: boolean } = {}): void {
    this.clearWorld();
    this.tut = opts.tutorial ? { step: 0, obs: null, t: 0, retry: 0 } : null;
    this.daily = Boolean(opts.daily);
    this.rnd = mulberry32(this.daily ? dailySeed() : (Math.random() * 2 ** 32) >>> 0);
    this.fit = { seconds: 0, jumps: 0, squats: 0, steps: 0 };
    this.save = getSave();
    this.refreshSkin();
    for (const m of this.save.missions) if (!m.done) m.progress = 0;
    this.lane = 1;
    this.laneFrom = 1;
    this.px = 0;
    this.pvx = 0;
    this.py = 0;
    this.vy = 0;
    this.grounded = true;
    this.ducking = false;
    this.slideTimer = 0;
    this.jumpBuffer = 0;
    this.speed = 12;
    this.distance = 0;
    this.score = 0;
    this.coinsRun = 0;
    this.near = 0;
    this.combo = 0;
    this.comboT = 0;
    this.shield = false;
    this.magnet = 0;
    this.surge = 0;
    this.jets = 0;
    this.crashT = 0;
    this.stumbleT = 0;
    this.stumbleWindow = 0;
    this.invuln = 0;
    this.continues = 0;
    this.wreck = "";
    this.newBest = false;
    this.stats = { jumps: 0, ducks: 0, lanes: 0, powerups: 0 };
    this.tierIdx = 0;
    this.districtIdx = 0;
    this.rowTimer = -1.2;
    this.rowCount = 0;
    this.pathLane = 1;
    this.blockedUntil = [0, 0, 0];
    this.laneQuiet = [10, 10, 10];
    this.runTime = 0;
    this.rideUntil = 0;
    this.groundH = 0;
    this.toasts = [];
    this.phase = "countdown";
    this.countdown = 3.2;
    this.lastBeep = 4;
    this.publish(true);
  }

  private clearWorld(): void {
    for (const o of this.obs) this.props.give(o.prop);
    this.obs = [];
    for (const p of this.picks) this.props.give(p.prop);
    this.picks = [];
    for (const c of this.coins) c.active = false;
  }

  private continueCost(): number {
    return 150 * 2 ** this.continues;
  }

  // ───────────────────────────── input ─────────────────────────────
  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    this.audio.unlock();
    if (e.code === "Escape" || e.code === "KeyP" || e.code === "GoBack" || e.code === "BrowserBack") {
      if (this.phase === "play" || this.phase === "countdown") this.pause();
      else if (this.phase === "pause") this.resume();
      return;
    }
    if (e.repeat) return;
    this.held.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
  private onBlur = (): void => {
    this.held.clear();
    this.touchDuck = false;
  };
  private onVis = (): void => {
    if (document.hidden) {
      this.held.clear();
      this.pause();
    } else this.audio.resume();
  };

  private pollInput(): void {
    const h = this.held;
    const left = h.has("KeyA") || h.has("ArrowLeft");
    const right = h.has("KeyD") || h.has("ArrowRight");
    const jump = h.has("Space") || h.has("ArrowUp") || h.has("KeyW");
    const duck = h.has("KeyS") || h.has("ArrowDown");
    let padDuck = false;
    const pads = navigator.getGamepads?.();
    if (pads) {
      for (const gp of pads) {
        if (!gp) continue;
        const ax = gp.axes[0] ?? 0;
        const ay = gp.axes[1] ?? 0;
        const pl = ax < -0.5 || gp.buttons[14]?.pressed === true;
        const pr = ax > 0.5 || gp.buttons[15]?.pressed === true;
        const pj = gp.buttons[0]?.pressed === true || gp.buttons[12]?.pressed === true || ay < -0.6;
        const ps = gp.buttons[9]?.pressed === true;
        padDuck = padDuck || gp.buttons[1]?.pressed === true || gp.buttons[13]?.pressed === true || ay > 0.6;
        if (this.phase === "play") {
          if (pl && !this.pad.left) this.nudge(-1);
          if (pr && !this.pad.right) this.nudge(1);
          if (pj && !this.pad.jump) this.requestJump();
        }
        if (ps && !this.pad.start) {
          if (this.phase === "play") this.pause();
          else if (this.phase === "pause") this.resume();
          else if (this.phase === "over") this.restart();
        }
        this.pad = { left: pl, right: pr, jump: pj, start: ps };
      }
    }
    if (this.phase === "play") {
      if (left && !this.was.left) this.nudge(-1);
      if (right && !this.was.right) this.nudge(1);
      if (jump && !this.was.jump) this.requestJump();
      if ((duck || padDuck) && !this.was.duck) this.duckPulse();
    }
    const held = duck || padDuck || this.touchDuck;
    if (held) this.slideTimer = Math.max(this.slideTimer, 0.08);
    this.was = { left, right, jump, duck: duck || padDuck };
  }

  private poseInput(now: number, dt: number): void {
    // Phone link timeout
    if (this.remoteActive && now - this.remoteAt > 3500) {
      this.tracking = "lost";
    }
    let seen = false;
    let calibrated = false;
    let arms = 0;
    let lane: 0 | 1 | 2 | null = null;
    let duck = false;
    let jump = false;

    if (this.remoteActive && this.remote) {
      const r = this.remote;
      seen = now - this.remoteAt < 1500 && (r.framing === undefined ? r.lane !== null : r.framing !== "none");
      calibrated = r.lane !== null;
      arms = r.arms ?? 0;
      lane = r.lane;
      duck = r.duck;
      if (!this.remotePrimed) {
        this.remoteJumpSeen = r.jumpSeq;
        this.remotePrimed = true;
      } else if (r.jumpSeq !== this.remoteJumpSeen) {
        this.remoteJumpSeen = r.jumpSeq;
        jump = true;
      }
    } else if (this.usePose && this.tracker) {
      const s = this.tracker.sample(this.video, now, this.save.settings.sensitivity, this.save.settings.invertLean);
      seen = s.seen;
      calibrated = this.tracker.calibrated;
      arms = s.arms;
      lane = s.lane;
      duck = s.duck;
      jump = s.jump;
    } else return;

    this.tracking = !seen ? (calibrated ? "lost" : "calibrating") : calibrated ? "live" : "calibrating";

    // Gestures: both hands above head ≈ 1s
    this.armsHold = arms === 3 ? this.armsHold + dt : Math.max(0, this.armsHold - dt * 2);
    if (this.armsHold > 1) {
      this.armsHold = 0;
      if (this.phase === "over") this.restart();
      else if (this.phase === "pause") this.resume();
      else if (this.tut && TUTORIAL[this.tut.step]?.kind === "done") this.endTutorial();
    }

    if (this.phase === "calibrate") {
      if (calibrated && seen) {
        this.seenFor += dt;
        if (this.seenFor > 0.4) {
          this.seenFor = 0;
          this.beginRun({ tutorial: !this.save.seenTutorial });
        }
      } else this.seenFor = 0;
      return;
    }

    // Auto-pause when the player leaves the frame, auto-resume when back.
    if (this.phase === "play") {
      this.lostFor = seen ? 0 : this.lostFor + dt;
      if (this.lostFor > 1.3) {
        this.lostFor = 0;
        this.pause();
        this.status = "Step back into view";
        return;
      }
    } else if (this.phase === "pause" && this.status === "Step back into view") {
      if (seen && calibrated) {
        this.seenFor += dt;
        if (this.seenFor > 0.6) {
          this.seenFor = 0;
          this.status = "Ready";
          this.resume();
        }
      } else this.seenFor = 0;
    }

    if (this.phase !== "play" || !calibrated) {
      this.poseDuck = false;
      return;
    }
    if (jump) {
      this.fit.jumps += 1;
      this.requestJump();
    }
    if (duck && !this.bodyDuckWas) this.fit.squats += 1;
    this.bodyDuckWas = duck;
    if (lane !== null && lane !== this.lane) this.fit.steps += 1;
    // Small grace so a quick crouch still counts as a slide
    if (duck) {
      if (!this.poseDuck) this.fastFall();
      this.poseDuckGrace = 0.22;
    } else this.poseDuckGrace = Math.max(0, this.poseDuckGrace - dt);
    this.poseDuck = duck || this.poseDuckGrace > 0;
    if (lane !== null && lane !== this.lane) this.setLane(lane);
  }

  // ───────────────────────────── actions ─────────────────────────────
  private setLane(next: number): void {
    const n = Math.max(0, Math.min(2, next));
    if (n === this.lane) {
      // bump the edge
      this.pvx += (next < this.lane ? -1 : 1) * 4;
      return;
    }
    this.laneFrom = this.lane;
    this.lane = n;
    this.laneChangedAt = this.clock;
    this.stats.lanes += 1;
    this.audio.lane();
  }

  private requestJump(): void {
    if (this.phase !== "play") return;
    this.jumpBuffer = 0.16;
    this.tryJump();
  }

  private tryJump(): void {
    if (this.jets > 0) return;
    if (!this.grounded && this.coyote <= 0) return;
    this.grounded = false;
    this.coyote = 0;
    this.vy = JUMP_V;
    this.jumpBuffer = 0;
    this.slideTimer = 0;
    this.stats.jumps += 1;
    this.audio.jump();
  }

  private fastFall(): void {
    if (!this.grounded && this.jets <= 0 && this.vy > -18) this.vy = -18;
  }

  // ───────────────────────────── main loop ─────────────────────────────
  private frame = (t: number): void => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const rawDt = Math.min(0.05, this.last ? (t - this.last) / 1000 : 0);
    this.last = t;
    this.clock += rawDt;
    this.frameDt = this.phase === "pause" ? 0 : rawDt;
    this.measureFps(rawDt);
    this.pollInput();
    this.poseInput(t, rawDt);

    const scale = this.slowmo > 0 ? 0.45 : 1;
    this.slowmo = Math.max(0, this.slowmo - rawDt);
    const dt = rawDt * scale;

    if (this.phase === "play") {
      this.acc += dt;
      let n = 0;
      while (this.acc >= STEP && n < 5) {
        this.step(STEP);
        this.acc -= STEP;
        n += 1;
      }
    } else if (this.phase === "countdown") {
      const before = Math.ceil(this.countdown);
      this.countdown -= rawDt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after >= 1 && after < this.lastBeep) {
        this.lastBeep = after;
        this.audio.beep(false);
      }
      if (this.countdown <= 0) {
        this.phase = "play";
        this.audio.beep(true);
        this.toast("GO", undefined, "volt");
        this.publish(true);
      }
      this.ambient(rawDt, this.speed * 0.25);
    } else if (this.phase === "over") {
      this.crashT = Math.min(1, this.crashT + rawDt * 3);
      this.ambient(rawDt, 0);
    } else if (this.phase === "pause") {
      this.ambient(0, 0);
    } else {
      this.ambient(rawDt, 7);
    }

    this.scoreMusic();
    this.updateCamera(rawDt);
    this.draw();
    (window as unknown as { __mrpReady?: boolean }).__mrpReady = true;
    this.publish(false);
  };

  private scoreMusic(): void {
    const ph = this.phase;
    const speedF = Math.max(0, Math.min(1, (this.speed - 12) / 16));
    let intensity = 0;
    if (ph === "play" || ph === "pause") intensity = this.surge > 0 || this.jets > 0 ? 4 : this.speed < 15 ? 1 : this.speed < 19.5 ? 2 : 3;
    else if (ph === "countdown") intensity = 1;
    this.audio.score({
      intensity,
      tempo: ph === "play" || ph === "pause" ? 118 + speedF * 22 : 110,
      muffle: ph === "pause" || ph === "over" || this.stumbleT > 0,
      on: true,
    });
  }

  /** Menu / countdown: the world drifts and the runner jogs. */
  private ambient(dt: number, v: number): void {
    const dz = v * dt;
    this.world.update(dz, this.pal, this.clock);
    for (const o of this.obs) o.z += dz;
    for (const c of this.coins) if (c.active) c.z += dz;
    for (const p of this.picks) p.z += dz;
    this.sparks.update(dt, dz);
    this.runPhase += dt * (v > 0 ? 9 : 0);
    this.px += (LANES[this.lane]! - this.px) * (1 - Math.exp(-12 * dt));
    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      this.py = Math.max(0, this.py + this.vy * dt);
      if (this.py <= 0) this.grounded = true;
    }
  }

  private step(dt: number): void {
    this.runTime += dt;
    // Speed ramps up and eases toward a ceiling
    const target = this.tut ? 10 : 12 + 16 * (1 - Math.exp(-this.distance / 2600));
    this.speed += (target - this.speed) * Math.min(1, dt * 0.8);
    if (this.stumbleT > 0) this.speed = Math.max(10, this.speed - dt * 6);
    if (this.remoteActive || this.usePose) this.fit.seconds += dt;
    const v = this.tutFreeze() ? 0 : this.speed * (this.jets > 0 ? 1.15 : 1);
    const dz = v * dt;
    this.distance += dz;

    // Score
    const mult = this.save.level * (this.surge > 0 ? 2 : 1);
    this.score += dz * mult;

    // Tier + district
    const ti = TIERS.reduce((acc, t, i) => (this.distance >= t.at ? i : acc), 0);
    if (ti !== this.tierIdx) {
      this.tierIdx = ti;
      this.toast(TIERS[ti]!.name.toUpperCase(), "Speed up", "paper");
      this.audio.power();
      this.fovKick = 6;
    }
    const dPos = this.distance / 900;
    const di = Math.floor(dPos) % DISTRICTS.length;
    if (di !== this.districtIdx) {
      this.districtIdx = di;
      this.toast(DISTRICTS[di]!.name, "Entering district", "volt");
    }
    const frac = dPos - Math.floor(dPos);
    const blend = Math.max(0, (frac - 0.85) / 0.15);
    lerpPalette(this.pal, DISTRICTS[di]!.pal, DISTRICTS[(di + 1) % DISTRICTS.length]!.pal, blend * blend * (3 - 2 * blend));

    // Player lateral: springy, slightly overshooting lane changes
    const tx = LANES[this.lane]!;
    const k = 260;
    const damp = 26;
    this.pvx += ((tx - this.px) * k - this.pvx * damp) * dt;
    this.px += this.pvx * dt;

    // Vertical
    if (this.jets > 0) {
      this.jets -= dt;
      this.py += (5.4 - this.py) * (1 - Math.exp(-3 * dt));
      this.vy = 0;
      this.grounded = false;
      if (this.jets <= 0) {
        this.jets = 0;
        this.vy = 2;
        this.invuln = Math.max(this.invuln, 1.6);
        this.toast("Jets out", undefined, "paper");
      }
    } else {
      const gnd = this.groundAt(this.px);
      if (this.grounded) {
        if (gnd.h > this.py + 0.005 && (gnd.ramp || gnd.h - this.py < 0.6)) this.py = gnd.h; // walk up ramps / onto roofs
        else if (gnd.h < this.py - 0.05) {
          // ran off the end of a roof
          this.grounded = false;
          this.vy = 0;
          this.coyote = 0.1;
        }
      }
      if (!this.grounded) {
        const g = this.vy > 0 ? GRAVITY : GRAVITY * 1.25; // snappier fall
        this.vy -= g * dt;
        this.py += this.vy * dt;
        const floor = gnd.ramp || this.py >= gnd.h - 0.6 ? gnd.h : 0;
        if (this.py <= floor && this.vy <= 0) {
          this.py = floor;
          this.vy = 0;
          this.grounded = true;
          this.coyote = 0.08;
          this.audio.land();
          this.sparks.burst(this.px, floor + 0.05, 0.2, this.pal.rail, 6, 2.5, 0.5);
          this.trauma = Math.min(1, this.trauma + 0.08 * this.save.settings.shake);
        }
      }
      this.groundH = this.grounded ? this.py : gnd.ramp || this.py >= gnd.h - 0.6 ? gnd.h : 0;
    }
    this.coyote = Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0) {
      this.jumpBuffer -= dt;
      if (this.grounded) this.tryJump();
    }
    this.jetsBlend += ((this.jets > 0 ? 1 : 0) - this.jetsBlend) * (1 - Math.exp(-6 * dt));

    // Duck / slide
    this.slideTimer = Math.max(0, this.slideTimer - dt);
    const wasDucking = this.ducking;
    this.ducking = this.jets <= 0 && (this.slideTimer > 0 || this.poseDuck);
    if (this.ducking && !wasDucking && this.grounded) this.audio.slide();
    this.duckBlend += ((this.ducking && this.grounded ? 1 : 0) - this.duckBlend) * (1 - Math.exp(-18 * dt));

    // Timers
    this.invuln = Math.max(0, this.invuln - dt);
    this.stumbleT = Math.max(0, this.stumbleT - dt);
    this.stumbleWindow = Math.max(0, this.stumbleWindow - dt);
    this.magnet = Math.max(0, this.magnet - dt);
    this.surge = Math.max(0, this.surge - dt);
    if (this.combo > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }
    this.fovKick *= Math.exp(-2.5 * dt);
    this.runPhase += dt * (6 + this.speed * 0.42) * (this.grounded ? 1 : 0.4);

    this.world.update(dz, this.pal, this.clock);
    if (this.tut) this.tutUpdate(dt);
    else this.generate(dt, v);
    this.moveObstacles(dt, dz);
    this.moveCoins(dt, dz);
    this.movePickups(dt, dz);
    this.sparks.update(dt, dz);
    if (!this.tut) this.trackMissions();
  }

  // ───────────────────────────── generator ─────────────────────────────
  // ───────────────────────────── tutorial ─────────────────────────────
  private tutUpdate(dt: number): void {
    const t = this.tut;
    if (!t) return;
    const step = TUTORIAL[t.step]!;
    t.t += dt;
    const advance = () => {
      this.audio.mission();
      this.toast(t.retry ? "Got it" : "Nice!", undefined, "volt");
      t.step += 1;
      t.obs = null;
      t.t = 0;
      t.retry = 0;
      this.publish(true);
    };
    switch (step.kind) {
      case "lane0":
      case "lane2":
      case "lane1": {
        const want = step.kind === "lane0" ? 0 : step.kind === "lane2" ? 2 : 1;
        if (this.lane === want && t.t > 0.6) advance();
        break;
      }
      case "crate":
      case "bar":
      case "wall":
      case "ramp": {
        if (!t.obs) {
          if (t.t < 0.8) break;
          const lane = this.lane;
          this.spawnObstacle(step.kind === "ramp" ? "train" : step.kind, lane, -38, step.kind === "ramp" ? 20 : 0, 0, step.kind === "ramp");
          t.obs = this.obs[this.obs.length - 1]!;
          if (step.kind === "ramp") {
            for (let i = 0; i < 4; i += 1) this.addCoin(LANES[lane]!, ROOF * (i / 4) + 0.9, -38 + RAMP * (1 - i / 4));
            for (let zc = -39.5; zc > -57; zc -= 2.6) this.addCoin(LANES[lane]!, ROOF + 0.9, zc);
          }
        } else if (t.obs.passed || (t.obs.kind === "train" && t.obs.z - t.obs.len > 0.5)) {
          if (!t.obs.hit) advance();
        }
        break;
      }
      case "done":
        if (t.t > 3.2) this.endTutorial();
        break;
    }
  }

  /** In the tutorial the world waits at each obstacle until you make the move. */
  private tutFreeze(): boolean {
    const t = this.tut;
    if (!t?.obs || t.obs.passed || t.obs.hit) return false;
    const o = t.obs;
    // pause close enough that a jump started now clears it
    const at = o.kind === "wall" ? -6 : -3.2;
    if (o.z < at) return false;
    if (o.kind === "crate") return this.grounded;
    if (o.kind === "bar") return !this.ducking;
    if (o.kind === "wall") return Math.abs(this.px - LANES[o.lane]!) < 1.4;
    return false;
  }

  private tutRetry(): void {
    const t = this.tut;
    if (!t) return;
    t.retry += 1;
    this.audio.stumble();
    this.toast("Try again", TUTORIAL[t.step]!.kind === "bar" ? "Stay low until it's fully past" : undefined, "heat");
    // respawn the same lesson
    if (t.obs) {
      this.removeObstacle(t.obs);
      this.obs = this.obs.filter((o) => o !== t.obs);
    }
    t.obs = null;
    t.t = 0;
    this.invuln = 0.6;
  }

  private endTutorial(): void {
    this.save.seenTutorial = true;
    commitSave();
    this.toast("Tutorial complete", "Here we go", "volt");
    this.beginRun();
  }

  private generate(dt: number, v: number): void {
    this.rowTimer += dt;
    const d = Math.min(1, this.distance / 5000);
    const interval = Math.max(0.62, 1.2 - d * 0.55);
    if (this.rowTimer < interval) return;
    this.rowTimer = 0;
    this.rowCount += 1;
    const now = this.runTime;
    const rnd = this.rnd;
    const blocked = (l: number) => this.blockedUntil[l]! > now;
    const riding = this.rideUntil > now;

    // Breather row every so often: coins only
    if (!riding && this.rowCount % 14 === 0) {
      this.prevPathHurdle = false;
      this.coinLine(this.pathLane, SPAWN_Z, 8, 0.9, v * interval * 0.9);
      this.laneQuiet = this.laneQuiet.map((q) => q + 1);
      return;
    }

    // Choose the guaranteed path lane (locked while it runs over a train roof)
    const prev = this.pathLane;
    let path = prev;
    if (!riding) {
      const options = [prev - 1, prev, prev + 1].filter((l) => l >= 0 && l <= 2 && !blocked(l));
      if (options.length) {
        const stay = !blocked(prev) && rnd() < 0.45;
        path = stay ? prev : options[Math.floor(rnd() * options.length)]!;
      } else path = [0, 1, 2].find((l) => !blocked(l)) ?? 1;
    }
    this.pathLane = path;

    const cells: (Obstacle["kind"] | null)[] = [null, null, null];
    const ramps = [false, false, false];
    let trainLane = -1;
    // Sometimes the path itself goes up a ramp and along the roofs
    if (!riding && path === prev && !blocked(path) && this.distance > 250 && rnd() < 0.12 + d * 0.08) {
      cells[path] = "train";
      ramps[path] = true;
      trainLane = path;
    }
    for (let l = 0; l < 3; l += 1) {
      if (blocked(l) || cells[l]) continue;
      if (l === path) {
        // Fairness: no back-to-back hurdles in the same lane when rows come fast
        if (path === prev && this.prevPathHurdle && interval < 0.95) continue;
        const r = rnd();
        if (r < 0.28 + d * 0.15) cells[l] = "crate";
        else if (r < 0.48 + d * 0.22) cells[l] = "bar";
        continue;
      }
      const r = rnd();
      const pTrain = this.distance > 120 ? 0.1 + d * 0.12 : 0;
      if (r < pTrain && trainLane < 0) {
        cells[l] = "train";
        ramps[l] = this.distance > 250 && rnd() < 0.35;
        trainLane = l;
      } else if (r < pTrain + 0.22 + d * 0.12) cells[l] = "wall";
      else if (r < pTrain + 0.42 + d * 0.15) cells[l] = "crate";
      else if (r < pTrain + 0.58 + d * 0.15) cells[l] = "bar";
    }

    for (let l = 0; l < 3; l += 1) {
      const kind = cells[l];
      if (!kind) {
        this.laneQuiet[l] = this.laneQuiet[l]! + 1;
        continue;
      }
      const quiet = this.laneQuiet[l]!;
      this.laneQuiet[l] = 0;
      if (kind === "train") {
        const len = [14, 20, 28][Math.floor(rnd() * 3)]!;
        const moving = !ramps[l] && d > 0.12 && quiet >= 3 && rnd() < 0.35 + d * 0.3;
        const vz = moving ? 7 + d * 6 : 0;
        const z = moving ? SPAWN_Z - 40 : SPAWN_Z;
        this.spawnObstacle("train", l, z, len, vz, ramps[l]);
        const rel = v + vz;
        this.blockedUntil[l] = now + (Math.abs(z - SPAWN_Z) + len + (ramps[l] ? RAMP : 0) + 8) / rel + 0.15;
        if (ramps[l]) {
          // coins up the ramp and along the roof
          for (let i = 0; i < 4; i += 1) {
            const f = 1 - i / 4;
            this.addCoin(LANES[l]!, ROOF * (1 - f) + 0.9, SPAWN_Z + RAMP * f);
          }
          for (let zc = SPAWN_Z - 1.5; zc > SPAWN_Z - len + 1; zc -= 2.6) this.addCoin(LANES[l]!, ROOF + 0.9, zc);
          if (l === path) this.rideUntil = now + (len + RAMP) / v;
        }
      } else this.spawnObstacle(kind, l, SPAWN_Z, 0, 0);
    }

    // Coins along the path, arcs over hurdles
    const gap = v * interval;
    const pk = riding || ramps[path] ? null : cells[path];
    this.prevPathHurdle = pk === "crate" || pk === "bar";
    if (!riding && !ramps[path]) {
      if (pk === "crate") this.coinArc(path, SPAWN_Z + 3.5, v);
      else if (pk === "bar") this.coinLine(path, SPAWN_Z + 3, 3, 0.45, 2.2);
      else if (rnd() < 0.75) this.coinLine(path, SPAWN_Z - 1, 4, 0.9, gap / 5);
    }

    // Power-ups
    if (this.distance > 80 && rnd() < 0.07) {
      const free = [0, 1, 2].filter((l) => !cells[l] && !blocked(l));
      if (free.length) {
        const l = free[Math.floor(rnd() * free.length)]!;
        const kinds: Pickup["kind"][] = this.distance > 400 ? ["shield", "magnet", "surge", "jets"] : ["shield", "magnet", "surge"];
        this.spawnPickup(kinds[Math.floor(rnd() * kinds.length)]!, l, SPAWN_Z - gap * 0.5);
      }
    }
  }

  /** Height of whatever is under the player: rail bed, a ramp, or a train roof. */
  private groundAt(px: number): { h: number; ramp: boolean } {
    let h = 0;
    let ramp = false;
    for (const o of this.obs) {
      if (o.kind !== "train" || Math.abs(px - LANES[o.lane]!) > 0.95) continue;
      const front = o.z;
      const back = o.z - o.len;
      if (back < 0.25 && front > -0.25) {
        if (ROOF >= h) {
          h = ROOF;
          ramp = false;
        }
      } else if (o.ramp && front <= -0.25 && front + RAMP > 0) {
        const rh = (ROOF * (front + RAMP)) / RAMP;
        if (rh > h) {
          h = rh;
          ramp = true;
        }
      }
    }
    return { h, ramp };
  }

  private spawnObstacle(kind: Obstacle["kind"], lane: number, z: number, len: number, vz: number, ramp = false): void {
    const prop = this.props.take(kind, len, ramp);
    const depth = kind === "train" ? len : kind === "wall" ? 0.9 : 0.35;
    const o: Obstacle = { kind, lane, z, prevZ: z, len, depth, vz, prop, hit: false, passed: false, horned: false, ramp };
    prop.obj.position.set(LANES[lane]!, 0, z);
    this.obs.push(o);
  }

  private removeObstacle(o: Obstacle): void {
    this.props.give(o.prop);
  }

  private coinLine(lane: number, z: number, n: number, y: number, spacing: number): void {
    for (let i = 0; i < n; i += 1) this.addCoin(LANES[lane]!, y, z - i * spacing);
  }

  private coinArc(lane: number, zCenter: number, v: number): void {
    // matches the jump arc at current speed
    const air = (2 * JUMP_V) / GRAVITY;
    const span = v * air;
    for (let i = 0; i < 7; i += 1) {
      const f = i / 6;
      const t = f * air;
      const y = 0.9 + JUMP_V * t - 0.5 * GRAVITY * t * t;
      this.addCoin(LANES[lane]!, Math.max(0.9, y), zCenter - f * span + span / 2);
    }
  }

  private addCoin(x: number, y: number, z: number): void {
    const c = this.coins.find((k) => !k.active);
    if (!c) return;
    c.active = true;
    c.x = x;
    c.y = y;
    c.z = z;
    c.pull = 0;
  }

  private spawnPickup(kind: Pickup["kind"], lane: number, z: number): void {
    const prop = this.props.take(kind);
    this.picks.push({ kind, lane, z, y: 1.1, prop, active: true });
  }

  // ───────────────────────────── collisions ─────────────────────────────
  private moveObstacles(dt: number, dz: number): void {
    const height = this.ducking && this.grounded ? DUCK_H : STAND_H;
    const pyTop = this.py + height;
    const crateTop = this.usePose || this.remoteActive ? 0.55 : 0.85; // motion assist
    for (const o of this.obs) {
      o.prevZ = o.z;
      o.z += dz + o.vz * dt;
      o.prop.obj.position.z = o.z;
      if (o.kind === "train") {
        // headlights pulse on moving trains
        if (o.vz > 0 && o.prop.lights) for (const l of o.prop.lights) l.scale.setScalar(1 + Math.sin(this.clock * 14) * 0.25);
        if (o.vz > 0 && !o.horned && o.z > -60) {
          o.horned = true;
          this.audio.horn();
        }
      }
      if (o.hit) continue;
      const front = o.kind === "train" ? o.z : o.z + o.depth / 2;
      const back = o.kind === "train" ? o.z - o.len : o.z - o.depth / 2;
      const prevFront = o.kind === "train" ? o.prevZ : o.prevZ + o.depth / 2;
      const zOver = front > -0.3 && back < 0.3;
      const zOverPrev = prevFront > -0.3 && (o.kind === "train" ? o.prevZ - o.len : o.prevZ - o.depth / 2) < 0.3;
      const ox = LANES[o.lane]!;
      const ow = o.kind === "bar" ? 1.0 : 0.98;
      const xOver = Math.abs(this.px - ox) < HALF_W + ow;
      const [y0, y1] = o.kind === "crate" ? [0, crateTop] : o.kind === "bar" ? [1.28, 1.85] : o.kind === "wall" ? [0, 3] : [0, o.ramp ? ROOF - 0.45 : ROOF - 0.02];
      const yOver = this.py < y1 && pyTop > y0;

      if (!o.passed && back > 0.35) {
        o.passed = true;
        this.onPassed(o);
      }
      if (!(zOver && xOver && yOver) || this.god) continue;
      if (this.invuln > 0) continue;

      // Side bump: we slid into something we were already beside.
      if (zOverPrev && Math.abs(this.px - ox) > 0.55) {
        if (this.tut) {
          this.lane = this.laneFrom;
          this.invuln = 0.5;
          continue;
        }
        this.sideBump(o);
        continue;
      }
      o.hit = true;
      if (this.tut) {
        this.tutRetry();
        continue;
      }
      if (o.kind === "crate" || o.kind === "bar") this.stumble(o.kind === "crate" ? "Tripped on a hurdle" : "Clipped a beam");
      else this.crash(o.kind === "train" ? "Hit by the train" : "Ran into a barrier", o);
    }
    // recycle
    for (let i = this.obs.length - 1; i >= 0; i -= 1) {
      const o = this.obs[i]!;
      const back = o.kind === "train" ? o.z - o.len : o.z;
      if (back > 14) {
        this.removeObstacle(o);
        this.obs.splice(i, 1);
      }
    }
  }

  private onPassed(o: Obstacle): void {
    if (o.hit) return;
    const ox = LANES[o.lane]!;
    const same = Math.abs(this.px - ox) < 1.1;
    if (same && o.kind === "bar") {
      this.stats.ducks += 1;
      this.reward("SLIDE", 15);
    } else if (same && o.kind === "crate") {
      this.reward("HOP", 10);
    } else if (!same && Math.abs(this.px - ox) < 2.9 && (o.kind === "wall" || o.kind === "train") && this.clock - this.laneChangedAt < 0.55) {
      this.near += 1;
      this.reward("CLOSE CALL", 40);
      this.runner.react?.("Surprised", 0.7);
      this.audio.near();
      this.slowmo = 0.12;
      this.trauma = Math.min(1, this.trauma + 0.15 * this.save.settings.shake);
    }
  }

  private reward(label: string, pts: number): void {
    this.combo += 1;
    this.comboT = 3;
    const bonus = pts * this.save.level * Math.min(8, this.combo);
    this.score += bonus;
    if (this.combo >= 3 && this.combo % 3 === 0) this.toast(`${label} ×${this.combo}`, `+${bonus}`, "heat");
  }

  private sideBump(o: Obstacle): void {
    // bounce back to where we came from
    this.lane = this.laneFrom === this.lane ? Math.max(0, Math.min(2, this.lane + (this.px < LANES[o.lane]! ? -1 : 1))) : this.laneFrom;
    this.pvx = (LANES[this.lane]! - this.px) * 6;
    this.stumble("Scraped the side");
    this.invuln = 0.5;
  }

  private stumble(why: string): void {
    if (this.shield) {
      this.shieldPop();
      return;
    }
    if (this.stumbleWindow > 0) {
      this.crash(why + " — twice", null);
      return;
    }
    this.stumbleT = 0.8;
    this.stumbleWindow = 6;
    this.combo = 0;
    this.invuln = Math.max(this.invuln, 0.5);
    this.trauma = Math.min(1, this.trauma + 0.45 * this.save.settings.shake);
    this.audio.stumble();
    this.sparks.burst(this.px, 0.8, 0, new THREE.Color(0xff5c2a), 14, 4);
    this.toast("STUMBLE", "One more and you're down", "heat");
    this.runner.react?.("Angry", 1.2);
  }

  private shieldPop(): void {
    this.shield = false;
    this.invuln = 1;
    this.trauma = Math.min(1, this.trauma + 0.35 * this.save.settings.shake);
    this.audio.near();
    this.sparks.burst(this.px, 1, 0, new THREE.Color(0x7fe6ff), 30, 6);
    this.toast("SHIELD BROKE", undefined, "paper");
  }

  private crash(why: string, o: Obstacle | null): void {
    if (this.shield) {
      this.shieldPop();
      if (o) o.hit = true;
      this.invuln = 1.5;
      return;
    }
    this.wreck = why;
    this.phase = "over";
    this.crashT = 0;
    this.trauma = Math.min(1, 0.5 + 0.5 * this.save.settings.shake);
    this.audio.crash();
    this.sparks.burst(this.px, 1, 0, new THREE.Color(0xff5c2a), 40, 7);
    this.finishRun();
  }

  // ───────────────────────────── coins & pickups ─────────────────────────────
  private moveCoins(dt: number, dz: number): void {
    const height = this.ducking && this.grounded ? DUCK_H : STAND_H;
    for (const c of this.coins) {
      if (!c.active) continue;
      c.z += dz;
      if (this.magnet > 0 && c.z > -16 && c.z < 1) {
        c.pull = Math.min(1, c.pull + dt * 4);
        const k = 1 - Math.exp(-10 * dt);
        c.x += (this.px - c.x) * k;
        c.y += (this.py + 1 - c.y) * k;
        c.z += (0 - c.z) * k * 0.6;
      }
      if (Math.abs(c.z) < 0.7 && Math.abs(c.x - this.px) < 0.85 && c.y > this.py - 0.3 && c.y < this.py + height + 0.3) {
        c.active = false;
        this.coinsRun += 1;
        this.score += 5 * this.save.level;
        this.audio.coin();
        this.sparks.burst(c.x, c.y, c.z, new THREE.Color(0xffc83a), 5, 2.5, 1);
      } else if (c.z > 6) c.active = false;
    }
    if (this.jets > 0 && Math.random() < dt * 6) this.addCoin(LANES[Math.floor(Math.random() * 3)]!, 5.4, SPAWN_Z + 40);
  }

  private movePickups(dt: number, dz: number): void {
    for (const p of this.picks) {
      if (!p.active) continue;
      p.z += dz;
      const obj = p.prop.obj;
      obj.position.set(LANES[p.lane]!, p.y + Math.sin(this.clock * 3 + p.z) * 0.15, p.z);
      const spin = obj.userData.spin as THREE.Object3D | undefined;
      if (spin) spin.rotation.y += dt * 3;
      const ring = obj.userData.ring as THREE.Object3D | undefined;
      if (ring) ring.lookAt(this.camera.position);
      if (Math.abs(p.z) < 0.8 && Math.abs(LANES[p.lane]! - this.px) < 1 && this.py < p.y + 0.8) {
        p.active = false;
        this.collect(p.kind);
      }
      if (p.z > 8) p.active = false;
      if (!p.active) this.props.give(p.prop);
    }
    this.picks = this.picks.filter((p) => p.active);
  }

  private collect(kind: Pickup["kind"]): void {
    this.stats.powerups += 1;
    this.audio.power();
    const col = new THREE.Color(kind === "shield" ? 0x7fe6ff : kind === "magnet" ? 0xff3c3c : kind === "surge" ? 0xff8a2a : 0xd6ff3c);
    this.sparks.burst(this.px, 1.2, 0, col, 24, 5);
    if (kind === "shield") {
      this.shield = true;
      this.toast("SHIELD", "Absorbs one hit", "paper");
    } else if (kind === "magnet") {
      this.magnet = 10;
      this.toast("MAGNET", "Coins come to you", "heat");
    } else if (kind === "surge") {
      this.surge = 10;
      this.toast("SCORE ×2", "10 seconds", "heat");
    } else {
      this.jets = 6.5;
      this.slideTimer = 0;
      this.toast("JETS", "Fly over everything", "volt");
      this.fovKick = 8;
    }
  }

  // ───────────────────────────── missions / end ─────────────────────────────
  private runValue(kind: MissionKind): number {
    switch (kind) {
      case "coins":
        return this.coinsRun;
      case "distance":
        return Math.floor(this.distance);
      case "jumps":
        return this.stats.jumps;
      case "ducks":
        return this.stats.ducks;
      case "lanes":
        return this.stats.lanes;
      case "near":
        return this.near;
      case "score":
        return Math.floor(this.score);
      case "powerups":
        return this.stats.powerups;
    }
  }

  private trackMissions(): void {
    for (const m of this.save.missions) {
      if (m.done) continue;
      const v = this.runValue(m.kind);
      if (v > m.progress) m.progress = Math.min(m.target, v);
      if (v >= m.target) {
        m.done = true;
        this.audio.mission();
        this.toast("MISSION COMPLETE", missionText(m), "volt");
        commitSave();
      }
    }
  }

  private finishRun(): void {
    const s = this.save;
    const scored = Math.floor(this.score);
    if (this.fit.seconds > 5) {
      const key = today();
      const day = s.fitness.days[key] ?? { min: 0, kcal: 0, jumps: 0, squats: 0, steps: 0 };
      day.min += this.fit.seconds / 60;
      day.kcal += estimateKcal(this.fit.seconds, this.fit.jumps + this.fit.squats, s.fitness.weightKg);
      day.jumps += this.fit.jumps;
      day.squats += this.fit.squats;
      day.steps += this.fit.steps;
      s.fitness.days[key] = day;
    }
    if (this.daily) {
      if (s.daily.date !== today()) s.daily = { date: today(), best: 0, runs: 0 };
      s.daily.runs += 1;
      if (scored > s.daily.best) s.daily.best = scored;
    }
    this.newBest = scored > s.bestScore;
    if (this.newBest) s.bestScore = scored;
    if (this.distance > s.bestDistance) s.bestDistance = Math.floor(this.distance);
    s.coins += this.coinsRun;
    s.coinsLife += this.coinsRun;
    s.runs += 1;
    if (s.missions.every((m) => m.done)) {
      s.level = Math.min(30, s.level + 1);
      const fresh = [] as typeof s.missions;
      for (let i = 0; i < 3; i += 1) fresh.push(newMission(s.level, fresh.map((m) => m.kind)));
      s.missions = fresh;
      this.toast(`LEVEL ${s.level}`, `Score multiplier ×${s.level}`, "volt");
    }
    commitSave();
    this.publish(true);
  }

  // ───────────────────────────── rendering ─────────────────────────────
  private updateCamera(dt: number): void {
    const k = 1 - Math.exp(-6 * dt);
    // Title screen: swing the camera so the runner sits on the right, clear of the menu
    const menuShot = this.phase === "menu" || this.phase === "boot" ? 1 : 0;
    this.menuBlend += (menuShot - this.menuBlend) * (1 - Math.exp(-3 * dt));
    this.camX += (this.px * 0.72 - this.menuBlend * 2.4 - this.camX) * k;
    const jetLift = this.jetsBlend * 3;
    this.camY += (3.1 + this.py * 0.32 + jetLift - this.camY) * (1 - Math.exp(-4 * dt));
    const shake = this.trauma * this.trauma * 0.35;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake;
    const crashBack = this.phase === "over" ? this.crashT * 2.5 : 0;
    this.camera.position.set(this.camX + sx, this.camY + sy + crashBack * 0.4, 6.2 + crashBack);
    this.camera.lookAt(this.px * 0.85 - this.menuBlend * 3.6, 1.25 + this.py * 0.35 + jetLift * 0.6 - this.menuBlend * 0.2, -9);
    const speedF = Math.max(0, (this.speed - 12) / 16);
    const fov = 60 + speedF * 12 + this.fovKick + (this.surge > 0 ? 2 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }
  }

  private draw(): void {
    const r = this.runner;
    r.root.position.set(this.px, this.py, 0);
    r.animate({
      speed: this.speed,
      mode: this.phase === "menu" || this.phase === "boot" ? "run" : this.phase === "countdown" || this.phase === "calibrate" || this.phase === "pause" ? "idle" : "run",
      phase: this.runPhase,
      air: this.grounded ? 0 : this.jets > 0 ? 0 : 1,
      vy: this.vy,
      duck: this.duckBlend,
      lean: Math.max(-1, Math.min(1, this.pvx / 14)),
      crash: this.phase === "over" ? this.crashT : 0,
      stumble: Math.min(1, this.stumbleT * 1.5),
      jets: this.jetsBlend,
      time: this.clock,
    }, this.frameDt);
    r.setShadow(this.py, this.groundH);
    r.setShield(this.shield, this.clock);
    this.coinsGfx.draw(this.coins, this.clock * 4);
    if (this.bloom) this.bloom.strength = 0.5 + (this.surge > 0 ? 0.2 : 0);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(2, rect.width);
    const h = Math.max(2, rect.height);
    this.camera.aspect = w / h;
    // Keep the three lanes in view on portrait phones
    this.camera.zoom = w / h < 1 ? Math.max(0.62, w / h / 0.9) : 1;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  }

  private applyQuality(): void {
    const dpr = window.devicePixelRatio || 1;
    const cap = this.quality === "high" ? 2 : this.quality === "medium" ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(dpr, cap));
    if (this.quality === "high") {
      if (!this.composer) {
        const size = new THREE.Vector2();
        this.renderer.getSize(size);
        const rt = new THREE.WebGLRenderTarget(size.x || 2, size.y || 2, { type: THREE.HalfFloatType, samples: 4 });
        this.composer = new EffectComposer(this.renderer, rt);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x || 2, size.y || 2), 0.5, 0.4, 0.92);
        this.composer.addPass(this.bloom);
        this.composer.addPass(new OutputPass());
      }
    } else if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloom = null;
    }
    this.resize();
  }

  private measureFps(dt: number): void {
    this.fpsAcc += dt;
    this.fpsFrames += 1;
    if (this.fpsAcc >= 1) {
      this.fps = Math.round(this.fpsFrames / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      if (this.save.settings.quality === "auto" && this.phase === "play" && this.clock - this.autoCheckedAt > 3) {
        this.lowFpsFor = this.fps < 42 ? this.lowFpsFor + 1 : 0;
        if (this.lowFpsFor >= 3 && this.quality !== "low") {
          this.quality = this.quality === "high" ? "medium" : "low";
          this.applyQuality();
          this.autoCheckedAt = this.clock;
          this.lowFpsFor = 0;
        }
      }
    }
  }

  // ───────────────────────────── HUD ─────────────────────────────
  private toast(text: string, sub: string | undefined, tone: Toast["tone"]): void {
    this.toastId += 1;
    this.toasts.push({ id: this.toastId, text, sub, tone });
    if (this.toasts.length > 3) this.toasts.shift();
    const id = this.toastId;
    window.setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.publish(true);
    }, 2200);
    this.publish(true);
  }

  private publish(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastPub < 90) return;
    this.lastPub = now;
    const s = this.save;
    const dbg = this.tracker?.debug;
    const calib = this.remoteActive ? (this.remote?.calib ?? (this.remote?.lane !== null ? 1 : 0)) : dbg?.calib ?? 0;
    const framing = this.remoteActive ? (this.remote?.framing ?? "ok") : dbg?.framing ?? "none";
    this.onHud({
      ...INITIAL_HUD,
      phase: this.phase,
      score: Math.floor(this.score),
      best: s.bestScore,
      bestDistance: s.bestDistance,
      distance: Math.floor(this.distance),
      coinsRun: this.coinsRun,
      coinsLife: s.coins,
      combo: this.combo,
      multiplier: s.level * (this.surge > 0 ? 2 : 1),
      near: this.near,
      speed: this.speed,
      tier: TIERS[this.tierIdx]!.name,
      shield: this.shield,
      magnet: this.magnet,
      surge: this.surge,
      jets: this.jets,
      stumble: this.stumbleWindow,
      tracking: this.tracking,
      camOn: this.usePose && s.settings.showCam,
      status: this.status,
      bootError: this.bootError,
      wreck: this.wreck,
      newBest: this.newBest,
      hint: "",
      countdown: this.countdown,
      calib,
      framing,
      armsHold: this.armsHold,
      canContinue: this.phase === "over" && this.continues < 3 && s.coins >= this.continueCost(),
      continueCost: this.continueCost(),
      level: s.level,
      toasts: [...this.toasts],
      runStats: { ...this.stats },
      fps: this.fps,
      tutorial: this.tut
        ? {
            prompt: TUTORIAL[this.tut.step]!.prompt,
            sub: TUTORIAL[this.tut.step]!.sub,
            step: this.tut.step,
            total: TUTORIAL.length,
            wait: this.tutFreeze(),
          }
        : null,
      daily: this.daily,
      dailyBest: s.daily.date === today() ? s.daily.best : 0,
      body: this.usePose || this.remoteActive,
      fit: {
        seconds: this.fit.seconds,
        kcal: estimateKcal(this.fit.seconds, this.fit.jumps + this.fit.squats, s.fitness.weightKg),
        jumps: this.fit.jumps,
        squats: this.fit.squats,
        steps: this.fit.steps,
      },
    });
  }
}

export function mountGame(canvas: HTMLCanvasElement, video: HTMLVideoElement, onHud: (h: Hud) => void): GameHandle {
  return new Game3D(canvas, video, onHud);
}

export type { Kind };
