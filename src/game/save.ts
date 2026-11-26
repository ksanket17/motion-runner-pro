import { DEFAULT_SETTINGS, type Quality, type Settings } from "@/game/types";

const KEY = "mrp-save-v2";
const OLD_KEY = "mrp-save-v1";

export type MissionKind = "coins" | "distance" | "jumps" | "ducks" | "lanes" | "near" | "score" | "powerups";

export type Mission = { kind: MissionKind; target: number; progress: number; done: boolean };

export type SaveData = {
  version: 2;
  bestScore: number;
  bestDistance: number;
  coins: number;
  coinsLife: number;
  runs: number;
  level: number;
  missions: Mission[];
  skins: string[];
  skin: string;
  settings: Settings;
  seenTutorial: boolean;
  fitness: Fitness;
  daily: { date: string; best: number; runs: number };
};

export type DayStats = { min: number; kcal: number; jumps: number; squats: number; steps: number };
export type Fitness = { weightKg: number; days: Record<string, DayStats> };

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Deterministic seed for the daily challenge — same course for everyone today. */
export function dailySeed(date = today()): number {
  let h = 2166136261;
  for (const ch of `mrp-daily-${date}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Consecutive days (ending today or yesterday) with at least a minute of movement. */
export function streak(f: Fitness): number {
  const d = new Date();
  if (!((f.days[today(d)]?.min ?? 0) >= 1)) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((f.days[today(d)]?.min ?? 0) >= 1) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function lastDays(f: Fitness, n = 7): { date: string; label: string; stats: DayStats }[] {
  const out = [];
  const d = new Date();
  d.setDate(d.getDate() - (n - 1));
  for (let i = 0; i < n; i += 1) {
    const key = today(d);
    out.push({ date: key, label: d.toLocaleDateString(undefined, { weekday: "short" }), stats: f.days[key] ?? { min: 0, kcal: 0, jumps: 0, squats: 0, steps: 0 } });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** Rough energy estimate: MET 5 baseline, up to 8 with lots of jumping/squatting. */
export function estimateKcal(seconds: number, actions: number, weightKg: number): number {
  const min = seconds / 60;
  if (min <= 0) return 0;
  const met = 5 + Math.min(3, actions / min / 12);
  return (met * 3.5 * weightKg * min) / 200;
}

export const SKINS: { id: string; name: string; cost: number; suit: number; accent: number; trail: number }[] = [
  { id: "volt", name: "Volt", cost: 0, suit: 0x3a4c60, accent: 0xd6ff3c, trail: 0xd6ff3c },
  { id: "ember", name: "Ember", cost: 400, suit: 0x5a2a1c, accent: 0xff5c2a, trail: 0xff8a3c },
  { id: "glacier", name: "Glacier", cost: 900, suit: 0x24506e, accent: 0x7fe6ff, trail: 0xa0f0ff },
  { id: "phantom", name: "Phantom", cost: 1800, suit: 0x2a2440, accent: 0xb48cff, trail: 0x9a6bff },
  { id: "solar", name: "Solar", cost: 3200, suit: 0x5c4a12, accent: 0xffd23c, trail: 0xffe680 },
  { id: "koi", name: "Neon Koi", cost: 6000, suit: 0x5a1e44, accent: 0xff4fa3, trail: 0x4fffd8 },
];

const MISSION_TEXT: Record<MissionKind, (n: number) => string> = {
  coins: (n) => `Collect ${n} coins in one run`,
  distance: (n) => `Run ${n} m in one run`,
  jumps: (n) => `Jump ${n} times in one run`,
  ducks: (n) => `Duck under ${n} bars in one run`,
  lanes: (n) => `Change lanes ${n} times in one run`,
  near: (n) => `Get ${n} close calls in one run`,
  score: (n) => `Score ${n.toLocaleString()} in one run`,
  powerups: (n) => `Grab ${n} power-ups in one run`,
};

export function missionText(m: Mission): string {
  return MISSION_TEXT[m.kind](m.target);
}

const KINDS: MissionKind[] = ["coins", "distance", "jumps", "ducks", "lanes", "near", "score", "powerups"];

export function newMission(level: number, avoid: MissionKind[]): Mission {
  const pool = KINDS.filter((k) => !avoid.includes(k));
  const kind = pool[Math.floor(Math.random() * pool.length)]!;
  const g = 1 + (level - 1) * 0.35;
  const base: Record<MissionKind, number> = {
    coins: 60,
    distance: 500,
    jumps: 10,
    ducks: 6,
    lanes: 20,
    near: 4,
    score: 5000,
    powerups: 2,
  };
  let target = Math.round(base[kind] * g);
  if (kind === "distance") target = Math.round(target / 50) * 50;
  if (kind === "score") target = Math.round(target / 500) * 500;
  return { kind, target, progress: 0, done: false };
}

function freshMissions(level: number): Mission[] {
  const out: Mission[] = [];
  for (let i = 0; i < 3; i += 1) out.push(newMission(level, out.map((m) => m.kind)));
  return out;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || "null") as { bestScore?: number; bestDistance?: number; coinsLife?: number } | null;
      const base: SaveData = {
        version: 2,
        bestScore: num(old?.bestScore),
        bestDistance: num(old?.bestDistance),
        coins: num(old?.coinsLife),
        coinsLife: num(old?.coinsLife),
        runs: 0,
        level: 1,
        missions: freshMissions(1),
        skins: ["volt"],
        skin: "volt",
        settings: { ...DEFAULT_SETTINGS },
        seenTutorial: false,
        fitness: { weightKg: 70, days: {} },
        daily: { date: today(), best: 0, runs: 0 },
      };
      if (reducedMotion()) base.settings.shake = 0;
      return base;
    }
    const p = JSON.parse(raw) as Partial<SaveData>;
    const s: Partial<Settings> = p.settings ?? {};
    const level = Math.max(1, Math.min(30, num(p.level, 1)));
    const quality: Quality = s.quality === "low" || s.quality === "medium" || s.quality === "high" ? s.quality : "auto";
    return {
      version: 2,
      bestScore: num(p.bestScore),
      bestDistance: num(p.bestDistance),
      coins: num(p.coins),
      coinsLife: num(p.coinsLife),
      runs: num(p.runs),
      level,
      missions: Array.isArray(p.missions) && p.missions.length === 3 ? p.missions : freshMissions(level),
      skins: Array.isArray(p.skins) && p.skins.length ? p.skins.filter((x) => SKINS.some((k) => k.id === x)) : ["volt"],
      skin: SKINS.some((k) => k.id === p.skin) ? p.skin! : "volt",
      seenTutorial: Boolean(p.seenTutorial),
      fitness: {
        weightKg: clamp(num(p.fitness?.weightKg, 70), 25, 200),
        days: p.fitness?.days && typeof p.fitness.days === "object" ? p.fitness.days : {},
      },
      daily: p.daily && p.daily.date === today() ? { date: p.daily.date, best: num(p.daily.best), runs: num(p.daily.runs) } : { date: today(), best: 0, runs: 0 },
      settings: {
        shake: clamp(num(s.shake, DEFAULT_SETTINGS.shake), 0, 1),
        sfx: clamp(num(s.sfx, DEFAULT_SETTINGS.sfx), 0, 1),
        music: clamp(num(s.music, DEFAULT_SETTINGS.music), 0, 1),
        sensitivity: clamp(num(s.sensitivity, DEFAULT_SETTINGS.sensitivity), 0.6, 1.6),
        invertLean: Boolean(s.invertLean),
        quality,
        showCam: s.showCam !== false,
      },
    };
  } catch {
    return { ...loadDefaults() };
  }
}

function loadDefaults(): SaveData {
  return {
    version: 2,
    bestScore: 0,
    bestDistance: 0,
    coins: 0,
    coinsLife: 0,
    runs: 0,
    level: 1,
    missions: freshMissions(1),
    skins: ["volt"],
    skin: "volt",
    settings: { ...DEFAULT_SETTINGS },
    seenTutorial: false,
    fitness: { weightKg: 70, days: {} },
    daily: { date: today(), best: 0, runs: 0 },
  };
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    window.dispatchEvent(new Event("mrp-save"));
  } catch {
    /* private mode */
  }
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

// Shared in-memory save so the engine and the menus never fight over it.
let current: SaveData | null = null;

export function getSave(): SaveData {
  if (!current) current = loadSave();
  return current;
}

export function commitSave(): void {
  if (current) writeSave(current);
}
