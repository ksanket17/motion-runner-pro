import type { AudioEngine } from "@/game/audio";
import { J, type Person, type Pt } from "@/kids/body";
import { background, drawAvatar, drawBubble, drawFruit, drawHands, drawPoseFigure, Fx, star, type Ctx, type FruitKind, type Theme } from "@/kids/draw";
import { DanceParty, FunnyMirror, Goalie, WhackAMole } from "@/kids/games2";

export type GameId = "bubbles" | "fruit" | "copy" | "mirror" | "dance" | "moles" | "goalie";

export interface KidGame {
  readonly id: GameId;
  readonly theme: Theme;
  /** Free play with no timer or score (Funny Mirror). */
  readonly untimed?: boolean;
  score: number;
  /** Spoken + shown before the round. */
  readonly instruction: string;
  stars(): 0 | 1 | 2 | 3;
  update(dt: number, t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine, left: number): void;
  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void;
  demo(ctx: Ctx, t: number, W: number, H: number): void;
}

export const GAME_INFO: Record<GameId, { title: string; age: string; color: string; instruction: string; song: "bubbles" | "fruit" | "copy" | "anthem" }> = {
  mirror: { title: "Funny Mirror", age: "2+", color: "#ff5ca8", instruction: "Funny Mirror! Move around and see your costume. Touch the star for a new one!", song: "bubbles" },
  bubbles: { title: "Bubble Pop", age: "3+", color: "#3cc8ff", instruction: "Pop the bubbles with your hands!", song: "bubbles" },
  moles: { title: "Whack-a-Mole", age: "3+", color: "#5be37a", instruction: "Whack-a-Mole! Bonk the moles with your hands. Don't bonk the bunny!", song: "fruit" },
  fruit: { title: "Fruit Chop", age: "4+", color: "#ff8a2a", instruction: "Swipe your hands to chop the fruit! Don't touch the spiky ball.", song: "fruit" },
  dance: { title: "Dance Party", age: "4+", color: "#ffd23c", instruction: "Dance Party! Touch the glowing circles when the rings shrink, right on the beat!", song: "copy" },
  goalie: { title: "Goalie", age: "4+", color: "#3cc8ff", instruction: "Goalie! Stop the balls with your hands. Watch the ring!", song: "anthem" },
  copy: { title: "Copy Me", age: "4+", color: "#a259ff", instruction: "Copy the shape! Make your body match it.", song: "copy" },
};

/** Order of the cards on the home screen. */
export const GAME_ORDER: GameId[] = ["mirror", "bubbles", "moles", "fruit", "dance", "goalie", "copy"];

function handR(p: Person): number {
  return p.pointer ? 34 : Math.max(40, p.size) * 0.3;
}

function* hands(people: Person[]) {
  for (const p of people) for (const h of p.hands) if (h.ok) yield { p, h, r: handR(p) };
}

function drawPeople(ctx: Ctx, people: Person[], t: number, trails = false): void {
  for (const p of people) drawAvatar(ctx, p, t);
  for (const p of people) drawHands(ctx, p, t, trails);
}

// ═════════════════════════ Bubble Pop ═════════════════════════

type Bubble = { x: number; y: number; r: number; vy: number; phase: number; hue: number; kind: "normal" | "gold" | "star" };

export class BubblePop implements KidGame {
  readonly id = "bubbles" as const;
  readonly theme = "sky" as const;
  readonly instruction = GAME_INFO.bubbles.instruction;
  score = 0;
  private bubbles: Bubble[] = [];
  private spawn = 0;
  private elapsed = 0;
  private pops = 0;

  stars(): 0 | 1 | 2 | 3 {
    return this.score >= 55 ? 3 : this.score >= 32 ? 2 : this.score >= 12 ? 1 : 0;
  }

  update(dt: number, t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine): void {
    this.elapsed += dt;
    this.spawn -= dt;
    const players = Math.max(1, people.filter((p) => !p.pointer).length);
    if (this.spawn <= 0) {
      this.spawn = Math.max(0.28, 0.85 - this.elapsed * 0.008) / players;
      const roll = Math.random();
      const kind: Bubble["kind"] = roll < 0.07 ? "gold" : roll < 0.15 ? "star" : "normal";
      const r = H * (kind === "normal" ? 0.05 + Math.random() * 0.045 : 0.075);
      this.bubbles.push({ x: W * (0.1 + Math.random() * 0.8), y: H + r, r, vy: -H * (0.1 + Math.random() * 0.07 + this.elapsed * 0.0012), phase: Math.random() * 6, hue: Math.floor(Math.random() * 360), kind });
    }
    for (const b of this.bubbles) {
      b.y += b.vy * dt;
      b.x += Math.sin(t * 1.6 + b.phase) * 22 * dt;
    }
    // pop on touch (hands — and heads, for the littlest ones)
    for (const b of this.bubbles) {
      if (b.y < -b.r) continue;
      let hit: string | null = null;
      for (const { p, h, r } of hands(people)) {
        if (Math.hypot(h.x - b.x, h.y - b.y) < b.r + r * 0.9) hit = p.color;
      }
      if (!hit) {
        for (const p of people) {
          const n = p.j[J.nose]!;
          if (!p.pointer && n.ok && Math.hypot(n.x - b.x, n.y - b.y) < b.r + p.size * 0.45) hit = p.color;
        }
      }
      if (hit) {
        const pts = b.kind === "gold" ? 3 : b.kind === "star" ? 2 : 1;
        this.score += pts;
        this.pops += 1;
        sfx.pop(this.pops);
        fx.ring(b.x, b.y, b.r, "rgba(255,255,255,0.9)");
        fx.burst(b.x, b.y, b.kind === "gold" ? "#ffd23c" : `hsl(${b.hue},90%,75%)`, 10, 260, b.kind === "normal" ? "dot" : "star");
        fx.text(b.x, b.y - b.r, `+${pts}`, b.kind === "gold" ? "#ffd23c" : "#ffffff", 44);
        if (this.pops % 10 === 0) {
          fx.text(W / 2, H * 0.3, ["Super!", "Wow!", "Amazing!", "Pop star!"][(this.pops / 10) % 4]!, "#ffd23c", 80);
          sfx.star();
        }
        b.y = -9999;
      }
    }
    this.bubbles = this.bubbles.filter((b) => b.y > -b.r * 2);
  }

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "sky", W, H, t);
    for (const p of people) drawAvatar(ctx, p, t);
    for (const b of this.bubbles) drawBubble(ctx, b.x, b.y, b.r, b.hue, b.kind, t);
    for (const p of people) drawHands(ctx, p, t);
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    const cyc = t % 2.2;
    const bx = W / 2 + W * 0.08;
    const by = H * 0.55;
    if (cyc < 1.3) drawBubble(ctx, bx, by - cyc * 20, H * 0.09, 200, "normal", t);
    else if (cyc < 1.5) {
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(bx, by - 26, H * 0.09 * (1 + (cyc - 1.3) * 4), 0, Math.PI * 2);
      ctx.stroke();
    }
    const f = Math.min(1, cyc / 1.3);
    demoHand(ctx, W / 2 - W * 0.12 + (bx - (W / 2 - W * 0.12)) * ease(f), H * 0.7 + (by - 26 - H * 0.7) * ease(f), H * 0.05);
  }
}

// ═════════════════════════ Fruit Chop ═════════════════════════

type Fruit = { kind: FruitKind; x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; cut: boolean };
type Half = { kind: FruitKind; x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; side: 1 | 2; life: number };

const FRUITS: FruitKind[] = ["apple", "orange", "melon", "lemon", "plum"];
const JUICE: Record<FruitKind, string> = { apple: "#ff4d4d", orange: "#ffab2e", melon: "#ff5a6e", lemon: "#ffe640", plum: "#a259ff", spiky: "#7b5cff" };

export class FruitChop implements KidGame {
  readonly id = "fruit" as const;
  readonly theme = "kitchen" as const;
  readonly instruction = GAME_INFO.fruit.instruction;
  score = 0;
  private fruits: Fruit[] = [];
  private halves: Half[] = [];
  private spawn = 0.6;
  private elapsed = 0;
  private comboT = 0;
  private combo = 0;

  stars(): 0 | 1 | 2 | 3 {
    return this.score >= 40 ? 3 : this.score >= 24 ? 2 : this.score >= 8 ? 1 : 0;
  }

  update(dt: number, _t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine): void {
    this.elapsed += dt;
    this.spawn -= dt;
    const g = H * 1.15;
    if (this.spawn <= 0) {
      this.spawn = Math.max(0.55, 1.25 - this.elapsed * 0.012);
      const n = this.elapsed > 20 && Math.random() < 0.4 ? 2 : 1;
      for (let i = 0; i < n; i += 1) {
        const spiky = this.elapsed > 8 && Math.random() < 0.13;
        const x = W * (0.2 + Math.random() * 0.6);
        const apex = H * (0.18 + Math.random() * 0.2);
        const vy = -Math.sqrt(2 * g * (H + 40 - apex));
        const vx = (W / 2 - x) * (0.25 + Math.random() * 0.35);
        this.fruits.push({ kind: spiky ? "spiky" : FRUITS[Math.floor(Math.random() * FRUITS.length)]!, x, y: H + 40, vx, vy, r: H * (spiky ? 0.055 : 0.065), rot: 0, vr: (Math.random() - 0.5) * 4, cut: false });
      }
      sfx.whoosh();
    }
    for (const f of this.fruits) {
      f.vy += g * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
    }
    // chop: a hand moving fast enough through the fruit
    const minSpeed = H * 0.55;
    for (const f of this.fruits) {
      if (f.cut) continue;
      for (const { p, h, r } of hands(people)) {
        const near = Math.hypot(h.x - f.x, h.y - f.y) < f.r + r;
        if (!near) continue;
        if (f.kind === "spiky") {
          f.cut = true;
          this.score = Math.max(0, this.score - 2);
          sfx.oops();
          fx.burst(f.x, f.y, "#b9a6ff", 16, 240);
          fx.text(f.x, f.y - f.r, "Oops!", "#ffffff", 56);
          fx.shake = 0.6;
          break;
        }
        if (h.speed < minSpeed && !p.pointer) continue;
        f.cut = true;
        this.score += 1;
        this.combo = this.comboT > 0 ? this.combo + 1 : 1;
        this.comboT = 0.45;
        sfx.slice();
        const ang = Math.atan2(h.vy, h.vx);
        for (const side of [1, 2] as const) {
          const k = side === 1 ? -1 : 1;
          this.halves.push({ kind: f.kind, x: f.x, y: f.y, vx: f.vx + Math.cos(ang + Math.PI / 2) * 160 * k, vy: f.vy * 0.3 - 120, r: f.r, rot: ang + Math.PI / 2, vr: k * 5, side, life: 1.6 });
        }
        fx.burst(f.x, f.y, JUICE[f.kind], 14, 300);
        fx.text(f.x, f.y - f.r, "+1", "#ffffff", 44);
        if (this.combo >= 2) {
          fx.text(W / 2, H * 0.28, `Combo ×${this.combo}!`, "#ffd23c", 72);
          this.score += 1;
          sfx.star();
        }
        break;
      }
    }
    this.comboT -= dt;
    this.fruits = this.fruits.filter((f) => !f.cut && f.y < H + 120);
    for (const h of this.halves) {
      h.vy += g * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.rot += h.vr * dt;
      h.life -= dt;
    }
    this.halves = this.halves.filter((h) => h.life > 0 && h.y < H + 150);
  }

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "kitchen", W, H, t);
    for (const p of people) drawAvatar(ctx, p, t);
    for (const h of this.halves) drawFruit(ctx, h.kind, h.x, h.y, h.r, h.rot, t, h.side);
    for (const f of this.fruits) drawFruit(ctx, f.kind, f.x, f.y, f.r, f.rot, t);
    for (const p of people) drawHands(ctx, p, t, true);
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    const cyc = t % 2;
    const fx = W / 2;
    const fy = H * 0.55 - Math.sin(Math.min(1, cyc / 1.1) * Math.PI) * H * 0.12;
    if (cyc < 1.05) drawFruit(ctx, "melon", fx, fy, H * 0.07, cyc * 2, t);
    else {
      const d = (cyc - 1.05) * 200;
      drawFruit(ctx, "melon", fx - d, fy + d * 0.5, H * 0.07, 1.6, t, 1);
      drawFruit(ctx, "melon", fx + d, fy + d * 0.5, H * 0.07, 1.6, t, 2);
    }
    const f = Math.max(0, Math.min(1, (cyc - 0.7) / 0.5));
    const hx = fx - W * 0.15 + W * 0.3 * ease(f);
    const hy = fy - H * 0.08 + H * 0.16 * ease(f);
    if (f > 0 && f < 1) {
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = H * 0.05;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fx - W * 0.15, fy - H * 0.08);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    }
    demoHand(ctx, hx, hy, H * 0.05);
  }
}

// ═════════════════════════ Copy Me ═════════════════════════

type Pose = {
  name: string;
  arms: [[number, number], [number, number]] | null; // screen-left arm, screen-right arm (shoulder→wrist), null = any
  legs: "together" | "apart" | "squat" | "any";
  head?: boolean; // hands on head
};

const POSES: Pose[] = [
  { name: "Hands up high!", arms: [[-0.45, -1], [0.45, -1]], legs: "any" },
  { name: "Arms out wide!", arms: [[-1, 0], [1, 0]], legs: "any" },
  { name: "Be a star!", arms: [[-0.7, -0.75], [0.7, -0.75]], legs: "apart" },
  { name: "This arm up!", arms: [[0, -1], [0.15, 1]], legs: "any" },
  { name: "That arm up!", arms: [[-0.15, 1], [0, -1]], legs: "any" },
  { name: "Hands on your head!", arms: null, legs: "any", head: true },
  { name: "Squat down low!", arms: null, legs: "squat" },
  { name: "Aeroplane!", arms: [[-1, 0.25], [1, -0.25]], legs: "any" },
];

type Match = { l: boolean; r: boolean; legs: boolean; all: boolean };

export class CopyMe implements KidGame {
  readonly id = "copy" as const;
  readonly theme = "stage" as const;
  readonly instruction = GAME_INFO.copy.instruction;
  score = 0;
  private order: Pose[] = [];
  private idx = 0;
  private hold = 0;
  private timeLeft = 7;
  private celebrate = 0;
  private matches = new Map<number, Match>();
  private announced = -1;

  constructor(private say: (s: string) => void) {
    this.order = [...POSES].sort(() => Math.random() - 0.5);
    // keep the easiest one first
    this.order.sort((a, b) => (a.name === "Hands up high!" ? -1 : b.name === "Hands up high!" ? 1 : 0));
  }

  private get pose(): Pose {
    return this.order[this.idx % this.order.length]!;
  }

  stars(): 0 | 1 | 2 | 3 {
    return this.score >= 7 ? 3 : this.score >= 4 ? 2 : this.score >= 1 ? 1 : 0;
  }

  private check(p: Person, pose: Pose): Match {
    const j = p.j;
    const ls = j[J.lSh]!;
    const rs = j[J.rSh]!;
    if (!ls.ok || !rs.ok) return { l: false, r: false, legs: false, all: false };
    // which arm is on the left of the screen?
    const chains: [Pt, Pt][] = [
      [ls, j[J.lWr]!],
      [rs, j[J.rWr]!],
    ];
    chains.sort((a, b) => a[0].x - b[0].x);
    const n = j[J.nose]!;
    const armOk = (k: 0 | 1): boolean => {
      const [sh, wr] = chains[k]!;
      if (!wr.ok) return false;
      if (pose.head) return n.ok && Math.hypot(wr.x - n.x, wr.y - n.y) < p.size * 1.15 && wr.y < sh.y;
      if (!pose.arms) return true;
      const [tx, ty] = pose.arms[k]!;
      const dx = wr.x - sh.x;
      const dy = wr.y - sh.y;
      const d = Math.hypot(dx, dy) || 1;
      const td = Math.hypot(tx, ty);
      const cos = (dx * tx + dy * ty) / (d * td);
      return cos > 0.78 && d > p.size * 0.6;
    };
    const l = armOk(0);
    const r = armOk(1);
    let legs = true;
    const la = j[J.lAn]!;
    const ra = j[J.rAn]!;
    const lh = j[J.lHip]!;
    const rh = j[J.rHip]!;
    if (pose.legs === "apart") legs = la.ok && ra.ok && Math.abs(la.x - ra.x) > p.size * 1.25;
    if (pose.legs === "squat") {
      const hipY = lh.ok && rh.ok ? (lh.y + rh.y) / 2 : null;
      const ankY = la.ok && ra.ok ? (la.y + ra.y) / 2 : la.ok ? la.y : ra.ok ? ra.y : null;
      legs = hipY !== null && ankY !== null && ankY - hipY < p.torso * 0.95;
    }
    return { l, r, legs, all: l && r && legs };
  }

  update(dt: number, _t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine): void {
    const bodies = people.filter((p) => !p.pointer);
    if (this.announced !== this.idx) {
      this.announced = this.idx;
      this.say(this.pose.name);
    }
    if (this.celebrate > 0) {
      this.celebrate -= dt;
      if (this.celebrate <= 0) this.next();
      return;
    }
    this.timeLeft -= dt;
    let matched = 0;
    this.matches.clear();
    for (const p of bodies) {
      const m = this.check(p, this.pose);
      this.matches.set(p.id, m);
      if (m.all) matched += 1;
    }
    this.hold = matched > 0 ? this.hold + dt : Math.max(0, this.hold - dt * 2);
    if (this.hold > 0.45) {
      this.score += Math.max(1, matched);
      this.celebrate = 1.3;
      sfx.cheer();
      fx.text(W / 2, H * 0.45, matched > 1 ? "Both of you!" : ["WOW!", "Perfect!", "Brilliant!", "Yes!"][this.score % 4]!, "#ffd23c", 110);
      fx.burst(W / 2, H * 0.45, "#ffd23c", 30, 500, "star");
      for (const p of bodies) if (this.matches.get(p.id)?.all) fx.burst(p.j[J.nose]!.x, p.j[J.nose]!.y, p.color, 20, 400, "star");
      this.say(matched > 1 ? "Both of you, brilliant!" : "Wow!");
    } else if (this.timeLeft <= 0) {
      fx.text(W / 2, H * 0.45, "Next one!", "#ffffff", 80);
      sfx.whoosh();
      this.next();
    }
  }

  private next(): void {
    this.idx += 1;
    this.hold = 0;
    this.timeLeft = 7;
  }

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "stage", W, H, t);
    const pose = this.pose;
    // target pose card
    // pose card sits to the side so it never covers the players
    const cx = Math.min(W * 0.16, H * 0.3);
    const cy = H * 0.36;
    const R = H * 0.14;
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    // countdown ring
    const f = this.celebrate > 0 ? 1 : Math.max(0, this.timeLeft / 7);
    ctx.strokeStyle = this.celebrate > 0 ? "#5be37a" : f < 0.3 ? "#ff8a2a" : "#ffd23c";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f);
    ctx.stroke();
    // hold progress
    if (this.hold > 0 && this.celebrate <= 0) {
      ctx.strokeStyle = "#5be37a";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(cx, cy, R + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.hold / 0.45));
      ctx.stroke();
    }
    const bob = Math.sin(t * 3) * 4;
    drawPoseFigure(ctx, cx, cy + bob, R * 0.75, pose.arms ?? [[-0.2, 1], [0.2, 1]], pose.legs === "any" ? "together" : pose.legs, Boolean(pose.head), this.celebrate > 0 ? "#5be37a" : "#ffffff");
    ctx.font = `800 ${Math.round(H * 0.05)}px Syne, Outfit, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "rgba(20,5,40,0.7)";
    const words = pose.name.split(" ");
    const mid = Math.ceil(words.length / 2);
    const lines = cx < W * 0.3 && words.length > 2 ? [words.slice(0, mid).join(" "), words.slice(mid).join(" ")] : [pose.name];
    lines.forEach((ln, i) => {
      const y = cy + R + H * 0.06 + i * H * 0.06;
      ctx.strokeText(ln, cx, y);
      ctx.fillStyle = "#fff";
      ctx.fillText(ln, cx, y);
    });
    if (this.celebrate > 0) {
      ctx.fillStyle = "#ffd23c";
      for (let i = 0; i < 5; i += 1) {
        const a = t * 2 + (i * Math.PI * 2) / 5;
        star(ctx, cx + Math.cos(a) * R * 1.25, cy + Math.sin(a) * R * 1.25, 18, 8, 5);
        ctx.fill();
      }
    }

    for (const p of people) drawAvatar(ctx, p, t, this.matches.get(p.id) ? { l: this.matches.get(p.id)!.l, r: this.matches.get(p.id)!.r, legs: pose.legs !== "any" && this.matches.get(p.id)!.legs } : undefined);
    for (const p of people) drawHands(ctx, p, t);
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    const k = Math.floor(t / 1.2) % 3;
    const p = POSES[k]!;
    drawPoseFigure(ctx, W / 2, H * 0.52, H * 0.16, p.arms ?? [[-0.2, 1], [0.2, 1]], p.legs === "any" ? "together" : p.legs, Boolean(p.head), "#ffffff");
  }
}

function demoHand(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.save();
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 20;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "#7a5cff";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function ease(f: number): number {
  return f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
}

export function makeGame(id: GameId, say: (s: string) => void): KidGame {
  switch (id) {
    case "bubbles":
      return new BubblePop();
    case "fruit":
      return new FruitChop();
    case "mirror":
      return new FunnyMirror(say);
    case "dance":
      return new DanceParty();
    case "moles":
      return new WhackAMole();
    case "goalie":
      return new Goalie();
    default:
      return new CopyMe(say);
  }
}
