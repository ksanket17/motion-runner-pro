export type Phase = "menu" | "boot" | "calibrate" | "countdown" | "play" | "pause" | "over";

export type Tracking = "off" | "calibrating" | "live" | "lost";

export type Block = "crate" | "bar" | "wall" | "train";

export type Pickup = "coin" | "shield" | "magnet" | "surge" | "jets";

export type Kind = Block | Pickup;

export type Quality = "auto" | "low" | "medium" | "high";

export type Settings = {
  shake: number;
  sfx: number;
  music: number;
  sensitivity: number;
  invertLean: boolean;
  quality: Quality;
  showCam: boolean;
};

export type Toast = { id: number; text: string; sub?: string; tone: "volt" | "heat" | "paper" };

export type Hud = {
  phase: Phase;
  score: number;
  best: number;
  bestDistance: number;
  distance: number;
  coinsRun: number;
  coinsLife: number;
  combo: number;
  multiplier: number;
  near: number;
  speed: number;
  tier: string;
  shield: boolean;
  magnet: number;
  surge: number;
  jets: number;
  stumble: number;
  tracking: Tracking;
  camOn: boolean;
  status: string;
  bootError: string | null;
  wreck: string;
  newBest: boolean;
  hint: string;
  countdown: number;
  calib: number;
  framing: string;
  armsHold: number;
  canContinue: boolean;
  continueCost: number;
  level: number;
  toasts: Toast[];
  runStats: { jumps: number; ducks: number; lanes: number; powerups: number };
  fps: number;
  tutorial: { prompt: string; sub: string; step: number; total: number; wait: boolean } | null;
  daily: boolean;
  dailyBest: number;
  body: boolean;
  fit: { seconds: number; kcal: number; jumps: number; squats: number; steps: number };
};

export const DEFAULT_SETTINGS: Settings = {
  shake: 0.75,
  sfx: 0.85,
  music: 0.55,
  sensitivity: 1,
  invertLean: false,
  quality: "auto",
  showCam: true,
};

export const INITIAL_HUD: Hud = {
  phase: "menu",
  score: 0,
  best: 0,
  bestDistance: 0,
  distance: 0,
  coinsRun: 0,
  coinsLife: 0,
  combo: 0,
  multiplier: 1,
  near: 0,
  speed: 1,
  tier: "Drift",
  shield: false,
  magnet: 0,
  surge: 0,
  jets: 0,
  stumble: 0,
  tracking: "off",
  camOn: false,
  status: "Ready",
  bootError: null,
  wreck: "",
  newBest: false,
  hint: "",
  countdown: 0,
  calib: 0,
  framing: "none",
  armsHold: 0,
  canContinue: false,
  continueCost: 0,
  level: 1,
  toasts: [],
  runStats: { jumps: 0, ducks: 0, lanes: 0, powerups: 0 },
  fps: 60,
  tutorial: null,
  daily: false,
  dailyBest: 0,
  body: false,
  fit: { seconds: 0, kcal: 0, jumps: 0, squats: 0, steps: 0 },
};
