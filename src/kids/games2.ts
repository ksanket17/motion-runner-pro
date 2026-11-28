import type { AudioEngine } from "@/game/audio";
import { J, type Person, type Pt } from "@/kids/body";
import { background, drawAvatar, drawHands, star, Fx, type Ctx } from "@/kids/draw";
import type { KidGame } from "@/kids/games";

const handR = (p: Person) => (p.pointer ? 34 : Math.max(40, p.size) * 0.3);

function* hands(people: Person[]) {
  for (const p of people) for (const h of p.hands) if (h.ok) yield { p, h, r: handR(p) };
}

function shoulderMid(p: Person): Pt | null {
  const a = p.j[J.lSh]!;
  const b = p.j[J.rSh]!;
  return a.ok && b.ok ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ok: true } : null;
}

function headOf(p: Person): Pt | null {
  const n = p.j[J.nose]!;
  if (n.ok) return { x: n.x, y: n.y - Math.max(40, p.size) * 0.12, ok: true };
  const m = shoulderMid(p);
  return m ? { x: m.x, y: m.y - p.size * 0.85, ok: true } : null;
}

// ═════════════════════════ Funny Mirror (Mirrorama-style free play) ═════════════════════════

type Costume = "hero" | "royal" | "dino" | "robot" | "twin" | "paint";
const COSTUMES: { id: Costume; name: string; say: string }[] = [
  { id: "hero", name: "Superhero", say: "You're a superhero! Put your arms up to fly!" },
  { id: "royal", name: "Royal", say: "Your majesty! Wave your magic wand!" },
  { id: "dino", name: "Dinosaur", say: "Rawr! Open your arms wide to roar!" },
  { id: "robot", name: "Robot", say: "Beep boop! Move like a robot!" },
  { id: "twin", name: "Twin", say: "Look, you have a twin! Can you catch it?" },
  { id: "paint", name: "Magic Paint", say: "Paint the air with your hands!" },
];

export class FunnyMirror implements KidGame {
  readonly id = "mirror" as const;
  readonly theme = "mirror" as const;
  readonly instruction = "Funny Mirror! Move around and see your costume. Touch the star for a new one!";
  readonly untimed = true;
  score = 0;
  private idx = 0;
  private sinceChange = 0;
  private starHold = 0;
  private roarCd = 0;
  private beepCd = 0;
  private history = new Map<number, { t: number; j: Pt[] }[]>();
  private paint: { x: number; y: number; hue: number; life: number; r: number }[] = [];
  private announced = -1;
  private star = { x: 0, y: 0, r: 0 };

  constructor(private say: (s: string) => void) {}

  get costume(): Costume {
    return COSTUMES[this.idx]!.id;
  }

  get label(): string {
    return COSTUMES[this.idx]!.name;
  }

  next(): void {
    this.idx = (this.idx + 1) % COSTUMES.length;
    this.sinceChange = 0;
    this.paint = [];
  }

  stars(): 0 | 1 | 2 | 3 {
    return 3;
  }

  update(dt: number, t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine): void {
    if (this.announced !== this.idx) {
      this.announced = this.idx;
      this.say(COSTUMES[this.idx]!.say);
      sfx.sparkle();
      fx.burst(W / 2, H * 0.4, "#ffffff", 30, 500, "star");
    }
    this.sinceChange += dt;
    this.roarCd -= dt;
    this.beepCd -= dt;
    // magic star (top-right): hold a hand on it to change costume
    this.star = { x: W * 0.87, y: H * 0.24, r: H * 0.075 };
    let onStar = false;
    for (const { h, r } of hands(people)) if (Math.hypot(h.x - this.star.x, h.y - this.star.y) < this.star.r + r) onStar = true;
    this.starHold = onStar ? this.starHold + dt : Math.max(0, this.starHold - dt * 2);
    if (this.starHold > 0.8 || this.sinceChange > 40) {
      this.starHold = 0;
      this.next();
    }

    const bodies = people.filter((p) => !p.pointer);
    const now = t;
    for (const p of bodies) {
      // remember poses for the twin
      const hist = this.history.get(p.id) ?? [];
      hist.push({ t: now, j: p.j.map((q) => ({ ...q })) });
      while (hist.length && now - hist[0]!.t > 1.2) hist.shift();
      this.history.set(p.id, hist);
    }

    const c = this.costume;
    for (const p of bodies) {
      const s = Math.max(40, p.size);
      const ls = p.j[J.lSh]!;
      const rs = p.j[J.rSh]!;
      const lw = p.j[J.lWr]!;
      const rw = p.j[J.rWr]!;
      const armsUp = lw.ok && rw.ok && ls.ok && rs.ok && lw.y < ls.y - s * 0.4 && rw.y < rs.y - s * 0.4;
      const armsWide = lw.ok && rw.ok && Math.abs(lw.x - rw.x) > s * 3.2;
      if (c === "hero" && armsUp) {
        for (const h of p.hands) if (h.ok && Math.random() < dt * 30) fx.burst(h.x, h.y, "#ffd23c", 1, 200, "star");
      }
      if (c === "dino" && armsWide && this.roarCd <= 0) {
        this.roarCd = 2.2;
        sfx.roar();
        const hd = headOf(p);
        fx.text(hd ? hd.x : W / 2, hd ? hd.y - s : H * 0.3, "ROAR!", "#5be37a", 90);
        fx.shake = 0.8;
      }
      if (c === "robot" && this.beepCd <= 0 && p.hands.some((h) => h.ok && h.speed > s * 9)) {
        this.beepCd = 0.6;
        sfx.beepBoop();
      }
      if (c === "royal") {
        const wand = p.hands[1].ok ? p.hands[1] : p.hands[0];
        if (wand.ok && wand.speed > s * 4 && Math.random() < dt * 40) fx.burst(wand.x, wand.y - s * 0.6, ["#ffd23c", "#ff9ad5", "#7fe6ff"][Math.floor(Math.random() * 3)]!, 1, 160, "star");
      }
      if (c === "paint") {
        for (const h of p.hands) {
          if (!h.ok) continue;
          this.paint.push({ x: h.x, y: h.y, hue: (t * 90 + p.id * 120) % 360, life: 5, r: s * 0.22 });
        }
      }
    }
    for (const d of this.paint) d.life -= dt;
    this.paint = this.paint.filter((d) => d.life > 0).slice(-1500);
  }

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "mirror", W, H, t);
    const c = this.costume;
    if (c === "paint") {
      for (const d of this.paint) {
        ctx.globalAlpha = Math.min(1, d.life / 2);
        ctx.fillStyle = `hsl(${d.hue},95%,62%)`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    for (const p of people) {
      if (p.pointer) continue;
      if (c === "twin") this.drawTwin(ctx, p, t, W);
      this.drawCostumed(ctx, p, t);
    }
    for (const p of people) drawHands(ctx, p, t, c === "paint");
    // magic star button
    const st = this.star;
    const pulse = 1 + Math.sin(t * 4) * 0.06;
    ctx.save();
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 25;
    ctx.fillStyle = "#ffd23c";
    star(ctx, st.x, st.y, st.r * pulse, st.r * 0.45 * pulse, 5, -Math.PI / 2 + t * 0.6);
    ctx.fill();
    ctx.restore();
    if (this.starHold > 0) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r * 1.35, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.starHold / 0.8));
      ctx.stroke();
    }
    ctx.font = `800 ${Math.round(H * 0.028)}px Outfit, sans-serif`;
    ctx.textAlign = "right";
    ctx.fillStyle = "#fff";
    ctx.fillText("Touch the star for a new costume!", W * 0.97, st.y + st.r * 1.8);
    ctx.textAlign = "center";
    ctx.font = `800 ${Math.round(H * 0.07)}px Syne, Outfit, sans-serif`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = "rgba(60,20,90,0.5)";
    ctx.strokeText(this.label, W / 2, H * 0.92);
    ctx.fillStyle = "#fff";
    ctx.fillText(this.label, W / 2, H * 0.92);
  }

  private drawCostumed(ctx: Ctx, p: Person, t: number): void {
    const c = this.costume;
    const s = Math.max(40, p.size);
    const ls = p.j[J.lSh]!;
    const rs = p.j[J.rSh]!;
    const lh = p.j[J.lHip]!;
    const rh = p.j[J.rHip]!;
    const hd = headOf(p);
    const color: Record<Costume, string> = { hero: "#2f6bff", royal: "#a259ff", dino: "#3fbf4a", robot: "#9aa7b8", twin: p.color, paint: p.color };
    // things behind the body
    if (c === "hero" && ls.ok && rs.ok) {
      const wave = Math.sin(t * 6) * s * 0.25;
      const bottom = (lh.ok ? lh.y : ls.y + p.torso) + p.torso * 1.1;
      ctx.fillStyle = "#e8233a";
      ctx.beginPath();
      ctx.moveTo(ls.x, ls.y);
      ctx.lineTo(rs.x, rs.y);
      ctx.quadraticCurveTo(rs.x + s * 0.9, (rs.y + bottom) / 2, rs.x + s * 0.8 + wave, bottom);
      ctx.lineTo(ls.x - s * 0.8 - wave, bottom);
      ctx.quadraticCurveTo(ls.x - s * 0.9, (ls.y + bottom) / 2, ls.x, ls.y);
      ctx.closePath();
      ctx.fill();
    }
    if (c === "dino" && lh.ok && rh.ok) {
      const hx = (lh.x + rh.x) / 2;
      const hy = (lh.y + rh.y) / 2;
      const sw = Math.sin(t * 3) * s * 0.4;
      ctx.fillStyle = "#2f9a3a";
      ctx.beginPath();
      ctx.moveTo(hx - s * 0.3, hy - s * 0.2);
      ctx.quadraticCurveTo(hx + s * 1.6, hy + s * 0.2, hx + s * 2.4 + sw, hy - s * 0.6);
      ctx.quadraticCurveTo(hx + s * 1.4, hy + s * 0.7, hx + s * 0.3, hy + s * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    drawAvatar(ctx, { ...p, color: color[c] }, t);
    // things in front
    if (!hd) return;
    if (c === "hero") {
      ctx.fillStyle = "#1d1030";
      ctx.beginPath();
      ctx.ellipse(hd.x, hd.y - s * 0.02, s * 0.5, s * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      for (const ex of [-0.18, 0.18]) {
        ctx.beginPath();
        ctx.ellipse(hd.x + ex * s, hd.y - s * 0.02, s * 0.09, s * 0.06, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const m = shoulderMid(p);
      if (m) {
        ctx.fillStyle = "#ffd23c";
        star(ctx, m.x, m.y + p.torso * 0.35, s * 0.28, s * 0.12, 5);
        ctx.fill();
      }
    }
    if (c === "royal") {
      const cy = hd.y - s * 0.42;
      ctx.fillStyle = "#ffcf2a";
      ctx.beginPath();
      ctx.moveTo(hd.x - s * 0.4, cy + s * 0.15);
      ctx.lineTo(hd.x - s * 0.42, cy - s * 0.25);
      ctx.lineTo(hd.x - s * 0.2, cy - s * 0.05);
      ctx.lineTo(hd.x, cy - s * 0.35);
      ctx.lineTo(hd.x + s * 0.2, cy - s * 0.05);
      ctx.lineTo(hd.x + s * 0.42, cy - s * 0.25);
      ctx.lineTo(hd.x + s * 0.4, cy + s * 0.15);
      ctx.closePath();
      ctx.fill();
      for (const [gx, col] of [[-0.22, "#ff5ca8"], [0, "#3cc8ff"], [0.22, "#5be37a"]] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(hd.x + gx * s, cy + s * 0.03, s * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      const wand = p.hands[1].ok ? p.hands[1] : p.hands[0];
      if (wand.ok) {
        ctx.strokeStyle = "#f5e6c8";
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.moveTo(wand.x, wand.y);
        ctx.lineTo(wand.x, wand.y - s * 0.6);
        ctx.stroke();
        ctx.fillStyle = "#ffd23c";
        star(ctx, wand.x, wand.y - s * 0.7, s * 0.22, s * 0.1, 5, t * 2);
        ctx.fill();
      }
    }
    if (c === "dino") {
      ctx.fillStyle = "#1f7a2a";
      for (let i = -2; i <= 2; i += 1) {
        const x = hd.x + i * s * 0.18;
        const y = hd.y - s * 0.5 + Math.abs(i) * s * 0.06;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.1, y + s * 0.08);
        ctx.lineTo(x, y - s * 0.2);
        ctx.lineTo(x + s * 0.1, y + s * 0.08);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#fff";
      for (const tx of [-0.12, 0.12]) {
        ctx.beginPath();
        ctx.moveTo(hd.x + tx * s - s * 0.05, hd.y + s * 0.22);
        ctx.lineTo(hd.x + tx * s, hd.y + s * 0.34);
        ctx.lineTo(hd.x + tx * s + s * 0.05, hd.y + s * 0.22);
        ctx.fill();
      }
    }
    if (c === "robot") {
      const w = s * 1.0;
      ctx.fillStyle = "#c3ccd8";
      ctx.strokeStyle = "#5d6878";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.rect(hd.x - w / 2, hd.y - w * 0.55, w, w * 0.95);
      ctx.fill();
      ctx.stroke();
      const blink = (Math.floor(t * 3) % 2) === 0;
      for (const ex of [-0.22, 0.22]) {
        ctx.fillStyle = blink ? "#3cf0ff" : "#1aa8c0";
        ctx.beginPath();
        ctx.arc(hd.x + ex * w, hd.y - w * 0.12, w * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#5d6878";
      ctx.fillRect(hd.x - w * 0.25, hd.y + w * 0.15, w * 0.5, w * 0.08);
      ctx.strokeStyle = "#5d6878";
      ctx.beginPath();
      ctx.moveTo(hd.x, hd.y - w * 0.55);
      ctx.lineTo(hd.x, hd.y - w * 0.85);
      ctx.stroke();
      ctx.fillStyle = Math.sin(t * 8) > 0 ? "#ff3c3c" : "#ffd23c";
      ctx.beginPath();
      ctx.arc(hd.x, hd.y - w * 0.9, w * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTwin(ctx: Ctx, p: Person, t: number, W: number): void {
    const hist = this.history.get(p.id);
    if (!hist || hist.length < 2) return;
    const target = t - 0.7;
    const frame = hist.find((h) => h.t >= target) ?? hist[0]!;
    const off = Math.max(40, p.size) * 2.6 * (p.j[J.lSh]!.x > W / 2 ? -1 : 1);
    const twin: Person = { ...p, id: p.id + 1000, color: "#ffb020", j: frame.j.map((q) => ({ ...q, x: q.x + off })), hands: [{ ...p.hands[0], ok: false }, { ...p.hands[1], ok: false }] };
    ctx.globalAlpha = 0.85;
    drawAvatar(ctx, twin, t + 3);
    ctx.globalAlpha = 1;
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    // cycle through costume names with a spinning magic star (no emoji: TV fonts lack them)
    const k = Math.floor(t / 1.1) % COSTUMES.length;
    ctx.fillStyle = "#ffd23c";
    star(ctx, W / 2, H * 0.47, H * 0.08, H * 0.035, 5, t * 2);
    ctx.fill();
    ctx.font = `800 ${Math.round(H * 0.06)}px Syne, Outfit, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.fillText(COSTUMES[k]!.name, W / 2, H * 0.64);
  }
}

// ═════════════════════════ Dance Party (Starri-style rhythm) ═════════════════════════

type Target = { x: number; y: number; tHit: number; r: number; color: string; done: boolean; result?: "perfect" | "good" | "miss"; fade: number; pid: number; side: number };

const SPOTS: [number, number][] = [
  [-1.5, -1.9],
  [1.5, -1.9],
  [-2.4, -0.3],
  [2.4, -0.3],
  [-1.6, 1.3],
  [1.6, 1.3],
  [0, -2.6],
];
const PATTERN = [0, 1, 2, 3, 0, 1, 6, 6, 4, 5, 2, 3, 1, 0, 3, 2];

export class DanceParty implements KidGame {
  readonly id = "dance" as const;
  readonly theme = "disco" as const;
  readonly instruction = "Dance Party! Touch the glowing circles when the rings shrink — right on the beat!";
  score = 0;
  private targets: Target[] = [];
  private scheduled = new Set<number>();
  private n = 0;
  private combo = 0;
  private ownClock = 0;
  private elapsed = 0;

  stars(): 0 | 1 | 2 | 3 {
    return this.score >= 70 ? 3 : this.score >= 40 ? 2 : this.score >= 12 ? 1 : 0;
  }

  update(dt: number, _t: number, people: Person[], _W: number, _H: number, fx: Fx, sfx: AudioEngine): void {
    this.elapsed += dt;
    this.ownClock += dt;
    const bodies = people.filter((p) => !p.pointer);
    const actors = bodies.length ? bodies : people;
    let { times, beat } = sfx.beats(6);
    let now = sfx.now();
    if (!times.length) {
      // no music running: keep our own beat
      beat = 60 / 118;
      now = this.ownClock;
      const k = Math.ceil(now / beat);
      times = Array.from({ length: 6 }, (_, i) => (k + i) * beat);
    }
    const lead = beat * 2.2; // how early a target appears
    // a target every 2 beats (every beat after 30 s)
    const every = this.elapsed > 30 ? 1 : 2;
    for (const tb of times) {
      const key = Math.round(tb / beat);
      if (key % every !== 0 || this.scheduled.has(key)) continue;
      if (tb - now > lead || tb - now < beat * 0.9) continue;
      if (!actors.length) continue;
      this.scheduled.add(key);
      const p = actors[this.n % actors.length]!;
      const m = shoulderMid(p) ?? (p.hands[0].ok ? { x: p.hands[0].x, y: p.hands[0].y + 100, ok: true } : null);
      if (!m) continue;
      const s = Math.max(40, p.size);
      const spot = SPOTS[PATTERN[this.n % PATTERN.length]!]!;
      this.n += 1;
      this.targets.push({ x: m.x + spot[0] * s, y: m.y + spot[1] * s, tHit: tb, r: s * 0.55, color: spot[0] < 0 ? "#ff5ca8" : spot[0] > 0 ? "#3cc8ff" : "#ffd23c", done: false, fade: 0, pid: p.id, side: spot[0] });
    }
    for (const tg of this.targets) {
      if (tg.done) {
        tg.fade += dt;
        continue;
      }
      const dtHit = now - tg.tHit;
      if (dtHit > 0.36) {
        tg.done = true;
        tg.result = "miss";
        this.combo = 0;
        continue;
      }
      if (dtHit < -0.4) continue;
      for (const { h, r } of hands(people)) {
        if (Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r + r * 0.6) {
          tg.done = true;
          const perfect = Math.abs(dtHit) < 0.16;
          tg.result = perfect ? "perfect" : "good";
          this.combo += 1;
          const pts = (perfect ? 2 : 1) + (this.combo >= 8 ? 1 : 0);
          this.score += pts;
          sfx.pop(this.n);
          fx.burst(tg.x, tg.y, tg.color, perfect ? 18 : 10, perfect ? 420 : 260, perfect ? "star" : "dot");
          fx.text(tg.x, tg.y - tg.r, perfect ? "Perfect!" : "Good!", perfect ? "#ffd23c" : "#ffffff", perfect ? 52 : 40);
          if (this.combo > 0 && this.combo % 8 === 0) {
            fx.text(_W / 2, _H * 0.25, `${this.combo} in a row!`, "#5be37a", 70);
            sfx.star();
          }
          break;
        }
      }
    }
    this.targets = this.targets.filter((tg) => !tg.done || tg.fade < 0.5);
    this.lastNow = now;
  }

  private lastNow = 0;

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "disco", W, H, t);
    for (const p of people) drawAvatar(ctx, p, t);
    const now = this.lastNow;
    for (const tg of this.targets) {
      const a = tg.done ? Math.max(0, 1 - tg.fade * 2) : 1;
      ctx.globalAlpha = a;
      if (tg.done && tg.result === "miss") ctx.globalAlpha = a * 0.4;
      // glowing pad
      ctx.save();
      ctx.shadowColor = tg.color;
      ctx.shadowBlur = 30;
      ctx.fillStyle = tg.color;
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, tg.r * (tg.done && tg.result !== "miss" ? 1 + tg.fade : 1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      star(ctx, tg.x, tg.y, tg.r * 0.45, tg.r * 0.2, 5);
      ctx.fill();
      // shrinking timing ring
      if (!tg.done) {
        const f = Math.max(0, (tg.tHit - now) / 1.2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(tg.x, tg.y, tg.r * (1 + f * 2.2), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    for (const p of people) drawHands(ctx, p, t, true);
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    const cyc = t % 1.6;
    const x = W / 2 + W * 0.06;
    const y = H * 0.5;
    const r = H * 0.06;
    ctx.save();
    ctx.shadowColor = "#3cc8ff";
    ctx.shadowBlur = 25;
    ctx.fillStyle = "#3cc8ff";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const f = Math.max(0, 1 - cyc / 1.2);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, r * (1 + f * 2.2), 0, Math.PI * 2);
    ctx.stroke();
    const hf = Math.min(1, cyc / 1.2);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x - W * 0.14 * (1 - hf), y + H * 0.15 * (1 - hf), H * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ═════════════════════════ Whack-a-Mole ═════════════════════════

type Hole = { x: number; y: number; up: number; state: "down" | "rising" | "up" | "hit" | "sinking"; t: number; stay: number; kind: "mole" | "gold" | "bunny" };

const HOLES: [number, number][] = [
  [0.14, 0.45],
  [0.3, 0.27],
  [0.5, 0.2],
  [0.7, 0.27],
  [0.86, 0.45],
  [0.24, 0.72],
  [0.76, 0.72],
];

export class WhackAMole implements KidGame {
  readonly id = "moles" as const;
  readonly theme = "garden" as const;
  readonly instruction = "Whack-a-Mole! Bonk the moles with your hands. Don't bonk the bunny!";
  score = 0;
  private holes: Hole[] = HOLES.map(([x, y]) => ({ x, y, up: 0, state: "down", t: 0, stay: 1, kind: "mole" }));
  private spawn = 0.8;
  private elapsed = 0;
  private bonks = 0;

  stars(): 0 | 1 | 2 | 3 {
    return this.score >= 32 ? 3 : this.score >= 18 ? 2 : this.score >= 6 ? 1 : 0;
  }

  update(dt: number, _t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine): void {
    this.elapsed += dt;
    this.spawn -= dt;
    const upCount = this.holes.filter((h) => h.state !== "down").length;
    if (this.spawn <= 0 && upCount < (this.elapsed > 25 ? 3 : 2)) {
      this.spawn = Math.max(0.45, 1.1 - this.elapsed * 0.01);
      const free = this.holes.filter((h) => h.state === "down");
      const h = free[Math.floor(Math.random() * free.length)];
      if (h) {
        const r = Math.random();
        h.kind = this.elapsed > 6 && r < 0.12 ? "bunny" : r < 0.22 ? "gold" : "mole";
        h.state = "rising";
        h.t = 0;
        h.stay = Math.max(1.0, 1.9 - this.elapsed * 0.012);
      }
    }
    const R = H * 0.085;
    for (const h of this.holes) {
      h.t += dt;
      if (h.state === "rising") {
        h.up = Math.min(1, h.t / 0.18);
        if (h.up >= 1) {
          h.state = "up";
          h.t = 0;
        }
      } else if (h.state === "up") {
        if (h.t > h.stay) {
          h.state = "sinking";
          h.t = 0;
        }
      } else if (h.state === "hit") {
        if (h.t > 0.55) {
          h.state = "sinking";
          h.t = 0;
        }
      } else if (h.state === "sinking") {
        h.up = Math.max(0, 1 - h.t / 0.2);
        if (h.up <= 0) h.state = "down";
      }
      if ((h.state === "up" || (h.state === "rising" && h.up > 0.5)) && h.up > 0.5) {
        const hx = h.x * W;
        const hy = h.y * H - R * 0.5;
        for (const { h: hand, r } of hands(people)) {
          if (Math.hypot(hand.x - hx, hand.y - hy) < R + r * 0.7) {
            h.state = "hit";
            h.t = 0;
            if (h.kind === "bunny") {
              this.score = Math.max(0, this.score - 1);
              sfx.oops();
              fx.text(hx, Math.max(H * 0.22, hy - R), "Not the bunny!", "#ffffff", 46);
            } else {
              const pts = h.kind === "gold" ? 3 : 1;
              this.score += pts;
              this.bonks += 1;
              sfx.bonk();
              fx.burst(hx, hy, h.kind === "gold" ? "#ffd23c" : "#ffffff", 12, 320, "star");
              fx.text(hx, Math.max(H * 0.2, hy - R), `+${pts}`, h.kind === "gold" ? "#ffd23c" : "#ffffff", 48);
              if (this.bonks % 8 === 0) {
                fx.text(W / 2, H * 0.9, ["Bonk-tastic!", "Super whacker!", "Wow!"][(this.bonks / 8) % 3]!, "#ffd23c", 72);
                sfx.star();
              }
            }
            break;
          }
        }
      }
    }
  }

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "garden", W, H, t);
    const R = H * 0.085;
    // players first, so a child's body never hides a mole
    for (const p of people) drawAvatar(ctx, p, t);
    for (const h of this.holes) {
      const x = h.x * W;
      const y = h.y * H;
      ctx.fillStyle = "#8a5a2b";
      ctx.beginPath();
      ctx.ellipse(x, y + R * 0.15, R * 1.35, R * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2a1a0e";
      ctx.beginPath();
      ctx.ellipse(x, y, R * 1.05, R * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      if (h.up > 0) this.drawCritter(ctx, h, x, y, R, t);
      // front lip of the hole hides the critter's bottom
      ctx.fillStyle = "#8a5a2b";
      ctx.beginPath();
      ctx.ellipse(x, y + R * 0.18, R * 1.35, R * 0.3, 0, 0, Math.PI);
      ctx.fill();
    }
    for (const p of people) drawHands(ctx, p, t);
  }

  private drawCritter(ctx: Ctx, h: Hole, x: number, y: number, R: number, t: number): void {
    const rise = h.up * R * 1.3;
    const cy = y - rise + R * 0.4;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - R * 2, y - R * 3, R * 4, R * 3);
    ctx.clip();
    const bunny = h.kind === "bunny";
    const body = bunny ? "#f4f0ff" : h.kind === "gold" ? "#ffc21a" : "#8b5a3c";
    if (bunny) {
      ctx.fillStyle = body;
      for (const ex of [-0.35, 0.35]) {
        ctx.beginPath();
        ctx.ellipse(x + ex * R, cy - R * 1.05, R * 0.2, R * 0.55, ex, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#ffb3cf";
      for (const ex of [-0.35, 0.35]) {
        ctx.beginPath();
        ctx.ellipse(x + ex * R, cy - R * 1.05, R * 0.09, R * 0.38, ex, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(x, cy, R * 0.85, R * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bunny ? "#ffffff" : "#d9b08c";
    ctx.beginPath();
    ctx.ellipse(x, cy + R * 0.3, R * 0.5, R * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const hit = h.state === "hit";
    // eyes
    for (const ex of [-0.3, 0.3]) {
      if (hit && !bunny) {
        ctx.strokeStyle = "#1d1030";
        ctx.lineWidth = R * 0.08;
        const ex0 = x + ex * R;
        const ey0 = cy - R * 0.25;
        ctx.beginPath();
        ctx.moveTo(ex0 - R * 0.1, ey0 - R * 0.1);
        ctx.lineTo(ex0 + R * 0.1, ey0 + R * 0.1);
        ctx.moveTo(ex0 + R * 0.1, ey0 - R * 0.1);
        ctx.lineTo(ex0 - R * 0.1, ey0 + R * 0.1);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#1d1030";
        ctx.beginPath();
        ctx.arc(x + ex * R, cy - R * 0.25, R * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x + ex * R + R * 0.04, cy - R * 0.29, R * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = "#ff7aa8";
    ctx.beginPath();
    ctx.ellipse(x, cy + R * 0.05, R * 0.16, R * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!bunny) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - R * 0.12, cy + R * 0.22, R * 0.11, R * 0.15);
      ctx.fillRect(x + R * 0.01, cy + R * 0.22, R * 0.11, R * 0.15);
    }
    if (h.kind === "gold") {
      ctx.fillStyle = "#ffe680";
      ctx.beginPath();
      ctx.moveTo(x - R * 0.4, cy - R * 0.75);
      ctx.lineTo(x - R * 0.3, cy - R * 1.15);
      ctx.lineTo(x - R * 0.1, cy - R * 0.9);
      ctx.lineTo(x, cy - R * 1.25);
      ctx.lineTo(x + R * 0.1, cy - R * 0.9);
      ctx.lineTo(x + R * 0.3, cy - R * 1.15);
      ctx.lineTo(x + R * 0.4, cy - R * 0.75);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (hit && !bunny) {
      ctx.fillStyle = "#ffd23c";
      for (let i = 0; i < 3; i += 1) {
        const a = t * 6 + (i * Math.PI * 2) / 3;
        star(ctx, x + Math.cos(a) * R * 0.7, cy - R * 1.1 + Math.sin(a) * R * 0.2, R * 0.16, R * 0.07, 5);
        ctx.fill();
      }
    }
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    const R = H * 0.08;
    const x = W / 2 + W * 0.05;
    const y = H * 0.62;
    const cyc = t % 2;
    const hole: Hole = { x: 0, y: 0, up: Math.min(1, cyc / 0.2), state: cyc > 1.1 ? "hit" : "up", t: 0, stay: 1, kind: "mole" };
    ctx.fillStyle = "#2a1a0e";
    ctx.beginPath();
    ctx.ellipse(x, y, R * 1.05, R * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    this.drawCritter(ctx, hole, x, y, R, t);
    const f = Math.min(1, cyc / 1.1);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x - W * 0.15 * (1 - f), y - R * 2.2 + R * 1.2 * f, H * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ═════════════════════════ Goalie ═════════════════════════

type Ball = { sx: number; sy: number; ax: number; ay: number; t: number; dur: number; state: "fly" | "saved" | "goal"; vx: number; vy: number; spin: number; x: number; y: number; r: number; life: number };

export class Goalie implements KidGame {
  readonly id = "goalie" as const;
  readonly theme = "pitch" as const;
  readonly instruction = "Goalie! Stop the balls with your hands. Watch the ring on the ground!";
  score = 0;
  private balls: Ball[] = [];
  private next = 1.2;
  private elapsed = 0;
  private goals = 0;
  private n = 0;

  stars(): 0 | 1 | 2 | 3 {
    return this.score >= 20 ? 3 : this.score >= 12 ? 2 : this.score >= 4 ? 1 : 0;
  }

  update(dt: number, t: number, people: Person[], W: number, H: number, fx: Fx, sfx: AudioEngine): void {
    this.elapsed += dt;
    this.next -= dt;
    const bodies = people.filter((p) => !p.pointer);
    const actors = bodies.length ? bodies : people;
    if (this.next <= 0 && this.balls.filter((b) => b.state === "fly").length < (this.elapsed > 30 ? 2 : 1) && actors.length) {
      this.next = Math.max(1.0, 2.3 - this.elapsed * 0.02);
      const p = actors[this.n % actors.length]!;
      this.n += 1;
      const m = shoulderMid(p) ?? { x: p.hands[0].x, y: p.hands[0].y, ok: true };
      const s = Math.max(40, p.size);
      const side = Math.random() < 0.5 ? -1 : 1;
      const reach = 0.6 + Math.random() * 1.6;
      const ax = Math.max(W * 0.08, Math.min(W * 0.92, m.x + side * reach * s));
      const ay = Math.max(H * 0.15, Math.min(H * 0.85, m.y + (Math.random() * 2.4 - 1.4) * s));
      this.balls.push({ sx: W / 2 + (Math.random() - 0.5) * W * 0.1, sy: H * 0.38, ax, ay, t: 0, dur: Math.max(1.05, 1.8 - this.elapsed * 0.012), state: "fly", vx: 0, vy: 0, spin: 0, x: 0, y: 0, r: H * 0.07, life: 1 });
      sfx.kickBall();
    }
    for (const b of this.balls) {
      if (b.state === "fly") {
        b.t += dt / b.dur;
        const f = Math.min(1, b.t);
        const e = f * f; // accelerates toward you
        b.x = b.sx + (b.ax - b.sx) * e;
        b.y = b.sy + (b.ay - b.sy) * e - Math.sin(f * Math.PI) * H * 0.12;
        b.spin += dt * 10;
        if (f >= 1) {
          // did any part of a player get there?
          let saved = false;
          for (const p of people) {
            const pts: { x: number; y: number }[] = [];
            for (const h of p.hands) if (h.ok) pts.push(h);
            if (!p.pointer) for (const q of p.j) if (q.ok) pts.push(q);
            const lim = b.r + (p.pointer ? 34 : Math.max(40, p.size) * 0.35);
            if (pts.some((q) => Math.hypot(q.x - b.x, q.y - b.y) < lim)) saved = true;
          }
          if (saved) {
            b.state = "saved";
            b.vx = (b.x - W / 2) * 1.5;
            b.vy = -H * 0.9;
            this.score += 1;
            sfx.kickBall();
            sfx.crowd();
            fx.burst(b.x, b.y, "#ffffff", 20, 450, "star");
            fx.text(b.x, b.y - b.r * 1.4, "SAVE!", "#5be37a", 64);
            if (this.score % 5 === 0) {
              fx.text(W / 2, H * 0.2, "Super keeper!", "#ffd23c", 78);
              sfx.star();
            }
          } else {
            b.state = "goal";
            this.goals += 1;
            sfx.whistle();
            fx.text(b.x, b.y - b.r * 1.4, "So close!", "#ffffff", 44);
          }
        }
      } else {
        b.life -= dt * 1.4;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vy += H * 2 * dt;
        b.spin += dt * 14;
        if (b.state === "goal") b.r *= 1 + dt * 1.2;
      }
    }
    this.balls = this.balls.filter((b) => b.state === "fly" || b.life > 0);
    void t;
  }

  draw(ctx: Ctx, t: number, people: Person[], W: number, H: number): void {
    background(ctx, "pitch", W, H, t);
    // landing rings show where each ball will arrive
    for (const b of this.balls) {
      if (b.state !== "fly") continue;
      const f = Math.min(1, b.t);
      ctx.strokeStyle = `rgba(255,210,60,${0.4 + f * 0.6})`;
      ctx.lineWidth = 6 + f * 6;
      ctx.beginPath();
      ctx.arc(b.ax, b.ay, b.r * (2.2 - f * 1.1), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of people) drawAvatar(ctx, p, t);
    for (const b of this.balls) {
      const f = b.state === "fly" ? Math.min(1, b.t) : 1;
      const r = b.r * (0.25 + 0.75 * f * f);
      ctx.globalAlpha = b.state === "fly" ? 1 : Math.max(0, b.life);
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + r * 1.2, r * 0.9, r * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spin);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#1d1030";
      ctx.lineWidth = Math.max(2, r * 0.06);
      ctx.stroke();
      ctx.fillStyle = "#1d1030";
      for (let i = 0; i < 5; i += 1) {
        const a = (i * Math.PI * 2) / 5;
        ctx.beginPath();
        for (let k = 0; k < 5; k += 1) {
          const aa = a + (k * Math.PI * 2) / 5;
          const px = Math.cos(a) * r * 0.62 + Math.cos(aa) * r * 0.2;
          const py = Math.sin(a) * r * 0.62 + Math.sin(aa) * r * 0.2;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      for (let k = 0; k < 5; k += 1) {
        const aa = (k * Math.PI * 2) / 5 - Math.PI / 2;
        const px = Math.cos(aa) * r * 0.25;
        const py = Math.sin(aa) * r * 0.25;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    for (const p of people) drawHands(ctx, p, t);
  }

  demo(ctx: Ctx, t: number, W: number, H: number): void {
    const cyc = t % 2;
    const f = Math.min(1, cyc / 1.2);
    const ax = W / 2 + W * 0.08;
    const ay = H * 0.55;
    const x = W / 2 + (ax - W / 2) * f * f;
    const y = H * 0.35 + (ay - H * 0.35) * f * f;
    const r = H * 0.06 * (0.3 + 0.7 * f * f);
    ctx.strokeStyle = "rgba(255,210,60,0.9)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(ax, ay, H * 0.06 * (2 - f), 0, Math.PI * 2);
    ctx.stroke();
    if (cyc < 1.3) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#1d1030";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ax - W * 0.12 * (1 - f), ay + H * 0.1 * (1 - f), H * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#7a5cff";
    ctx.lineWidth = 5;
    ctx.stroke();
  }
}
