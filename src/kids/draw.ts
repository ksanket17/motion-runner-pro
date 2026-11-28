import { J, type Person, type Pt } from "@/kids/body";

export type Ctx = CanvasRenderingContext2D;

// ───────────────────────── cartoon avatar ─────────────────────────

function limb(ctx: Ctx, a: Pt, b: Pt, w: number, color: string): void {
  if (!a.ok || !b.ok) return;
  ctx.strokeStyle = "rgba(20,10,40,0.35)";
  ctx.lineWidth = w + 6;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/** Draw a friendly cartoon version of a tracked player. `good` tints limbs green (Copy Me). */
export function drawAvatar(ctx: Ctx, p: Person, t: number, good?: { l: boolean; r: boolean; legs: boolean }): void {
  if (p.pointer) return;
  const s = Math.max(40, p.size);
  const j = p.j;
  const col = p.color;
  const ok = "#5be37a";
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // floor shadow
  const la = j[J.lAn]!;
  const ra = j[J.rAn]!;
  if (la.ok || ra.ok) {
    const fy = Math.max(la.ok ? la.y : 0, ra.ok ? ra.y : 0) + s * 0.15;
    const fx = la.ok && ra.ok ? (la.x + ra.x) / 2 : la.ok ? la.x : ra.x;
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(fx, fy, s * 0.9, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // legs
  const legCol = good?.legs ? ok : shade(col, -0.15);
  limb(ctx, j[J.lHip]!, j[J.lKn]!, s * 0.36, legCol);
  limb(ctx, j[J.lKn]!, j[J.lAn]!, s * 0.32, legCol);
  limb(ctx, j[J.rHip]!, j[J.rKn]!, s * 0.36, legCol);
  limb(ctx, j[J.rKn]!, j[J.rAn]!, s * 0.32, legCol);
  for (const a of [la, ra]) {
    if (!a.ok) continue;
    ctx.fillStyle = "#2a1f3d";
    ctx.beginPath();
    ctx.ellipse(a.x, a.y + s * 0.06, s * 0.24, s * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // torso
  const ls = j[J.lSh]!;
  const rs = j[J.rSh]!;
  const lh = j[J.lHip]!;
  const rh = j[J.rHip]!;
  if (ls.ok && rs.ok) {
    const hipL = lh.ok ? lh : { x: ls.x, y: ls.y + p.torso, ok: true };
    const hipR = rh.ok ? rh : { x: rs.x, y: rs.y + p.torso, ok: true };
    ctx.fillStyle = "rgba(20,10,40,0.35)";
    roundPoly(ctx, [ls, rs, hipR, hipL], s * 0.28, 4);
    ctx.fill();
    ctx.fillStyle = col;
    roundPoly(ctx, [ls, rs, hipR, hipL], s * 0.25, 0);
    ctx.fill();
    // belly patch
    const cx = (ls.x + rs.x + hipL.x + hipR.x) / 4;
    const cy = (ls.y + rs.y + hipL.y + hipR.y) / 4;
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + s * 0.05, s * 0.3, s * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // arms
  const armL = good ? (good.l ? ok : col) : col;
  const armR = good ? (good.r ? ok : col) : col;
  limb(ctx, ls, j[J.lEl]!, s * 0.3, armL);
  limb(ctx, j[J.lEl]!, j[J.lWr]!, s * 0.27, armL);
  limb(ctx, rs, j[J.rEl]!, s * 0.3, armR);
  limb(ctx, j[J.rEl]!, j[J.rWr]!, s * 0.27, armR);

  // head
  const n = j[J.nose]!;
  let hx = n.x;
  let hy = n.y;
  if (!n.ok && ls.ok && rs.ok) {
    hx = (ls.x + rs.x) / 2;
    hy = (ls.y + rs.y) / 2 - s * 0.7;
  }
  if (n.ok || (ls.ok && rs.ok)) {
    const r = s * 0.5;
    hy -= r * 0.25;
    ctx.fillStyle = "rgba(20,10,40,0.35)";
    ctx.beginPath();
    ctx.arc(hx, hy, r + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd9b8";
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
    // hair cap in player colour
    ctx.fillStyle = shade(col, -0.1);
    ctx.beginPath();
    ctx.arc(hx, hy, r, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
    // eyes (blink every few seconds)
    const blink = Math.sin(t * 1.3 + p.id) > 0.97 ? 0.15 : 1;
    for (const ex of [-0.36, 0.36]) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(hx + ex * r, hy + r * 0.05, r * 0.2, r * 0.24 * blink, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2a1f3d";
      ctx.beginPath();
      ctx.arc(hx + ex * r, hy + r * 0.09, r * 0.11 * Math.max(blink, 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
    // cheeks + smile
    ctx.fillStyle = "rgba(255,110,140,0.35)";
    for (const ex of [-0.55, 0.55]) {
      ctx.beginPath();
      ctx.arc(hx + ex * r, hy + r * 0.38, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#2a1f3d";
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.beginPath();
    ctx.arc(hx, hy + r * 0.3, r * 0.3, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

/** Big glove hands — the part kids play with, so they glow. */
export function drawHands(ctx: Ctx, p: Person, t: number, trails = false): void {
  const s = Math.max(40, p.size);
  for (const h of p.hands) {
    if (!h.ok) continue;
    const r = p.pointer ? 34 : s * 0.3;
    if (trails && h.trail.length > 2) {
      ctx.save();
      ctx.lineCap = "round";
      for (let i = 1; i < h.trail.length; i += 1) {
        const a = h.trail[i - 1]!;
        const b = h.trail[i]!;
        const f = i / h.trail.length;
        ctx.strokeStyle = `rgba(255,255,255,${f * 0.6})`;
        ctx.lineWidth = r * 1.4 * f;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    const glow = Math.min(1, h.speed / 1500);
    ctx.save();
    ctx.shadowColor = p.pointer ? "#fff" : p.color;
    ctx.shadowBlur = 12 + glow * 25;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = p.pointer ? "#7a5cff" : p.color;
    ctx.lineWidth = Math.max(4, r * 0.18);
    ctx.beginPath();
    ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
    ctx.stroke();
    // little sparkle so it reads as "magic glove"
    const a = t * 4;
    ctx.fillStyle = p.pointer ? "#7a5cff" : p.color;
    star(ctx, h.x + Math.cos(a) * r * 0.35, h.y + Math.sin(a) * r * 0.35, r * 0.28, r * 0.12, 5);
    ctx.fill();
  }
}

// ───────────────────────── shapes ─────────────────────────

export function star(ctx: Ctx, x: number, y: number, ro: number, ri: number, n: number, rot = -Math.PI / 2): void {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i += 1) {
    const r = i % 2 === 0 ? ro : ri;
    const a = rot + (i * Math.PI) / n;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function roundPoly(ctx: Ctx, pts: { x: number; y: number }[], r: number, grow: number): void {
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const g = pts.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / d) * grow, y: p.y + (dy / d) * grow };
  });
  ctx.beginPath();
  for (let i = 0; i < g.length; i += 1) {
    const a = g[i]!;
    const b = g[(i + 1) % g.length]!;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    ctx.arcTo(b.x, b.y, (b.x + g[(i + 2) % g.length]!.x) / 2, (b.y + g[(i + 2) % g.length]!.y) / 2, r);
  }
  ctx.closePath();
}

export function drawBubble(ctx: Ctx, x: number, y: number, r: number, hue: number, kind: "normal" | "gold" | "star", t: number): void {
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  if (kind === "gold") {
    g.addColorStop(0, "rgba(255,250,210,0.95)");
    g.addColorStop(0.6, "rgba(255,200,60,0.75)");
    g.addColorStop(1, "rgba(255,170,0,0.9)");
  } else {
    g.addColorStop(0, `hsla(${hue},100%,95%,0.55)`);
    g.addColorStop(0.7, `hsla(${hue},90%,75%,0.25)`);
    g.addColorStop(1, `hsla(${hue},95%,60%,0.75)`);
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = kind === "gold" ? "rgba(255,220,120,0.95)" : `hsla(${hue},100%,85%,0.9)`;
  ctx.lineWidth = Math.max(2, r * 0.05);
  ctx.stroke();
  // shine
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  if (kind === "star") {
    ctx.fillStyle = "#ffd23c";
    star(ctx, x, y + Math.sin(t * 3) * r * 0.05, r * 0.45, r * 0.2, 5, -Math.PI / 2 + Math.sin(t * 2) * 0.2);
    ctx.fill();
    ctx.strokeStyle = "#e09a00";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (kind === "gold") {
    ctx.fillStyle = "#fff";
    ctx.font = `800 ${Math.round(r * 0.55)}px Outfit, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("+3", x, y + r * 0.04);
  }
  ctx.restore();
}

export type FruitKind = "apple" | "orange" | "melon" | "lemon" | "plum" | "spiky";

export function drawFruit(ctx: Ctx, kind: FruitKind, x: number, y: number, r: number, rot: number, t: number, half: 0 | 1 | 2 = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  if (half) {
    ctx.beginPath();
    ctx.rect(half === 1 ? -r * 1.5 : 0, -r * 1.5, r * 1.5, r * 3);
    ctx.clip();
  }
  const body: Record<FruitKind, [string, string]> = {
    apple: ["#ff4d4d", "#c41e2a"],
    orange: ["#ffab2e", "#e07800"],
    melon: ["#4fcf5a", "#1f8a33"],
    lemon: ["#ffe640", "#d9b800"],
    plum: ["#a259ff", "#6a2bc2"],
    spiky: ["#7b5cff", "#4a2fb8"],
  };
  const [c1, c2] = body[kind];
  if (kind === "spiky") {
    ctx.fillStyle = c2;
    star(ctx, 0, 0, r * 1.18, r * 0.82, 12, t * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, shade(c1, 0.35));
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.beginPath();
  if (kind === "lemon") ctx.ellipse(0, 0, r * 1.12, r * 0.85, 0, 0, Math.PI * 2);
  else ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(30,10,40,0.35)";
  ctx.lineWidth = 3;
  ctx.stroke();
  if (kind === "melon") {
    ctx.strokeStyle = "#1a6b26";
    ctx.lineWidth = r * 0.12;
    for (const k of [-0.55, 0, 0.55]) {
      ctx.beginPath();
      ctx.ellipse(k * r, 0, r * 0.12, r * 0.95, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (kind === "apple" || kind === "plum") {
    ctx.strokeStyle = "#6b3d14";
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.85);
    ctx.lineTo(r * 0.08, -r * 1.2);
    ctx.stroke();
    ctx.fillStyle = "#3fbf4a";
    ctx.beginPath();
    ctx.ellipse(r * 0.28, -r * 1.05, r * 0.25, r * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (kind === "spiky") {
    // grumpy-but-cute face
    ctx.fillStyle = "#fff";
    for (const ex of [-0.35, 0.35]) {
      ctx.beginPath();
      ctx.arc(ex * r, -r * 0.1, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#1d1030";
    for (const ex of [-0.35, 0.35]) {
      ctx.beginPath();
      ctx.arc(ex * r, -r * 0.05, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#1d1030";
    ctx.lineWidth = r * 0.08;
    ctx.beginPath();
    ctx.arc(0, r * 0.45, r * 0.25, 1.15 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
  }
  // shine
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.4, r * 0.22, r * 0.12, -0.7, 0, Math.PI * 2);
  ctx.fill();
  if (half) {
    // juicy inside on the cut face
    const inside: Record<FruitKind, string> = { apple: "#fff3d6", orange: "#ffc35a", melon: "#ff5a6e", lemon: "#fff59a", plum: "#ffb85a", spiky: "#ccc" };
    ctx.fillStyle = inside[kind];
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.12, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────── effects ─────────────────────────

type Particle = { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; color: string; kind: "dot" | "star" | "ring" | "confetti"; rot: number; vr: number };
type Floater = { x: number; y: number; text: string; life: number; color: string; size: number };

export class Fx {
  parts: Particle[] = [];
  texts: Floater[] = [];
  shake = 0;

  burst(x: number, y: number, color: string, n: number, speed: number, kind: Particle["kind"] = "dot"): void {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, r: 4 + Math.random() * 7, life: 0.6 + Math.random() * 0.5, max: 1.1, color, kind, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10 });
    }
  }

  ring(x: number, y: number, r: number, color: string): void {
    this.parts.push({ x, y, vx: 0, vy: 0, r, life: 0.35, max: 0.35, color, kind: "ring", rot: 0, vr: 0 });
  }

  confetti(W: number, n = 120): void {
    const cols = ["#ff5ca8", "#3cc8ff", "#ffd23c", "#5be37a", "#a259ff", "#ff8a2a"];
    for (let i = 0; i < n; i += 1) {
      this.parts.push({
        x: Math.random() * W,
        y: -20 - Math.random() * 200,
        vx: (Math.random() - 0.5) * 120,
        vy: 120 + Math.random() * 220,
        r: 6 + Math.random() * 8,
        life: 3 + Math.random() * 2,
        max: 5,
        color: cols[i % cols.length]!,
        kind: "confetti",
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 12,
      });
    }
  }

  text(x: number, y: number, text: string, color = "#fff", size = 48): void {
    this.texts.push({ x, y, text, life: 1, color, size });
  }

  update(dt: number): void {
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "confetti") {
        p.vx += Math.sin(p.rot) * 30 * dt;
      } else if (p.kind !== "ring") p.vy += 900 * dt;
      p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const f of this.texts) {
      f.life -= dt * 0.9;
      f.y -= 70 * dt;
    }
    this.texts = this.texts.filter((f) => f.life > 0);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  draw(ctx: Ctx): void {
    for (const p of this.parts) {
      const a = Math.max(0, Math.min(1, p.life / (p.max * 0.5)));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.kind === "ring") {
        const f = 1 - p.life / p.max;
        ctx.lineWidth = 6 * (1 - f) + 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + f * 0.8), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "star") {
        star(ctx, p.x, p.y, p.r * 1.4, p.r * 0.6, 5, p.rot);
        ctx.fill();
      } else if (p.kind === "confetti") {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const f of this.texts) {
      const pop = f.life > 0.85 ? 1 + (f.life - 0.85) * 3 : 1;
      ctx.globalAlpha = Math.min(1, f.life * 2);
      ctx.font = `800 ${Math.round(f.size * pop)}px Syne, Outfit, sans-serif`;
      ctx.lineWidth = 8;
      ctx.strokeStyle = "rgba(30,10,50,0.6)";
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}

// ───────────────────────── backgrounds ─────────────────────────

const bgCache = new Map<string, HTMLCanvasElement>();

export type Theme = "sky" | "kitchen" | "stage" | "home" | "garden" | "pitch" | "disco" | "mirror";

export function background(ctx: Ctx, theme: Theme, W: number, H: number, t: number): void {
  const key = `${theme}-${W}-${H}`;
  let c = bgCache.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    paint(g, theme, W, H);
    bgCache.set(key, c);
    if (bgCache.size > 8) bgCache.delete(bgCache.keys().next().value!);
  }
  ctx.drawImage(c, 0, 0);
  // gentle moving touches
  if (theme === "disco") {
    // floor tiles pulse, mirror-ball glints
    const rows = 4;
    const cols = 10;
    const top = H * 0.78;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const on = (Math.floor(t * 2.2) + r + c) % 3 === 0;
        if (!on) continue;
        ctx.fillStyle = ["rgba(255,92,168,0.45)", "rgba(60,200,255,0.45)", "rgba(255,210,60,0.45)"][(r + c) % 3]!;
        const y0 = top + (r * (H - top)) / rows;
        const y1 = top + ((r + 1) * (H - top)) / rows;
        const w0 = W * (0.7 + r * 0.1);
        const w1 = W * (0.7 + (r + 1) * 0.1);
        const x0 = W / 2 - w0 / 2 + (c * w0) / cols;
        const x1 = W / 2 - w1 / 2 + (c * w1) / cols;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + w0 / cols, y0);
        ctx.lineTo(x1 + w1 / cols, y1);
        ctx.lineTo(x1, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
    for (let i = 0; i < 18; i += 1) {
      const a = t * 0.6 + i * 2.4;
      const x = W / 2 + Math.cos(a) * W * 0.45;
      const y = H * 0.35 + Math.sin(a * 1.3) * H * 0.3;
      ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.25 * Math.sin(t * 5 + i)})`;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#d8dde8";
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.06, H * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  if (theme === "sky" || theme === "home" || theme === "garden" || theme === "mirror") {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (let i = 0; i < 4; i += 1) {
      const x = ((t * (12 + i * 5) + i * W * 0.3) % (W + 400)) - 200;
      cloud(ctx, x, H * (0.1 + i * 0.07), 50 + i * 12);
    }
  }
  if (theme === "stage") {
    for (const sx of [0.2, 0.8]) {
      const a = Math.sin(t * 0.8 + sx * 5) * 0.25;
      const grd = ctx.createLinearGradient(W * sx, 0, W * (0.5 + a), H);
      grd.addColorStop(0, "rgba(255,240,180,0.22)");
      grd.addColorStop(1, "rgba(255,240,180,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(W * sx - 30, 0);
      ctx.lineTo(W * sx + 30, 0);
      ctx.lineTo(W * (0.5 + a) + W * 0.18, H);
      ctx.lineTo(W * (0.5 + a) - W * 0.18, H);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function paint(g: Ctx, theme: string, W: number, H: number): void {
  if (theme === "sky" || theme === "home") {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, theme === "home" ? "#6a5cff" : "#58c6ff");
    s.addColorStop(0.65, theme === "home" ? "#c78bff" : "#b8ecff");
    s.addColorStop(1, theme === "home" ? "#ffb3d9" : "#e8fbff");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    // hills
    const hills: [number, string][] = theme === "home" ? [[0.82, "#8f6bff"], [0.9, "#7a52f0"]] : [[0.8, "#8be38f"], [0.88, "#5fcf6a"]];
    hills.forEach(([y, col], i) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x <= W; x += 20) g.lineTo(x, H * y + Math.sin(x / (180 + i * 90) + i) * H * 0.03);
      g.lineTo(W, H);
      g.closePath();
      g.fill();
    });
  } else if (theme === "garden") {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, "#7fd6ff");
    s.addColorStop(0.5, "#c8f1ff");
    s.addColorStop(0.52, "#8ee07a");
    s.addColorStop(1, "#4fb64a");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    // fence
    g.fillStyle = "#fff4dc";
    for (let x = 0; x < W; x += H * 0.06) {
      g.beginPath();
      g.moveTo(x, H * 0.52);
      g.lineTo(x, H * 0.43);
      g.lineTo(x + H * 0.02, H * 0.41);
      g.lineTo(x + H * 0.04, H * 0.43);
      g.lineTo(x + H * 0.04, H * 0.52);
      g.closePath();
      g.fill();
    }
    g.fillRect(0, H * 0.45, W, H * 0.015);
    // flowers
    for (let i = 0; i < 40; i += 1) {
      const x = (i * 137.5) % W;
      const y = H * (0.6 + ((i * 53) % 37) / 100);
      g.fillStyle = ["#ff5ca8", "#ffd23c", "#ffffff", "#a259ff"][i % 4]!;
      for (let k = 0; k < 5; k += 1) {
        g.beginPath();
        g.arc(x + Math.cos((k * Math.PI * 2) / 5) * 6, y + Math.sin((k * Math.PI * 2) / 5) * 6, 5, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#ffb020";
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fill();
    }
  } else if (theme === "pitch") {
    // stadium crowd
    const s = g.createLinearGradient(0, 0, 0, H * 0.4);
    s.addColorStop(0, "#1b2a5a");
    s.addColorStop(1, "#33478f");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H * 0.4);
    for (let i = 0; i < 900; i += 1) {
      g.fillStyle = ["#ff5ca8", "#ffd23c", "#ffffff", "#3cc8ff", "#ff8a2a"][i % 5]!;
      g.globalAlpha = 0.55;
      g.beginPath();
      g.arc(Math.random() * W, H * 0.04 + Math.random() * H * 0.32, 3 + Math.random() * 2, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // grass stripes (perspective)
    for (let i = 0; i < 10; i += 1) {
      const y0 = H * 0.4 + ((H * 0.6) * i ** 1.6) / 10 ** 1.6;
      const y1 = H * 0.4 + ((H * 0.6) * (i + 1) ** 1.6) / 10 ** 1.6;
      g.fillStyle = i % 2 ? "#3fae4a" : "#4cc257";
      g.fillRect(0, y0, W, y1 - y0 + 1);
    }
    // far goal + penalty spot
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 3;
    g.strokeRect(W / 2 - W * 0.06, H * 0.33, W * 0.12, H * 0.07);
    g.beginPath();
    g.ellipse(W / 2, H * 0.6, W * 0.22, H * 0.05, 0, 0, Math.PI * 2);
    g.stroke();
    // our goal: net behind the player, posts at the edges
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 2;
    for (let x = W * 0.05; x < W * 0.95; x += H * 0.045) {
      g.beginPath();
      g.moveTo(x, H * 0.15);
      g.lineTo(x, H);
      g.stroke();
    }
    for (let y = H * 0.15; y < H; y += H * 0.045) {
      g.beginPath();
      g.moveTo(W * 0.05, y);
      g.lineTo(W * 0.95, y);
      g.stroke();
    }
    g.fillStyle = "#ffffff";
    g.fillRect(W * 0.03, H * 0.13, W * 0.02, H * 0.87);
    g.fillRect(W * 0.95, H * 0.13, W * 0.02, H * 0.87);
    g.fillRect(W * 0.03, H * 0.13, W * 0.94, H * 0.025);
  } else if (theme === "disco") {
    const s = g.createRadialGradient(W / 2, H * 0.3, H * 0.05, W / 2, H * 0.5, H);
    s.addColorStop(0, "#3b1a78");
    s.addColorStop(1, "#0d0626");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#1a0d40";
    g.fillRect(0, H * 0.78, W, H * 0.22);
  } else if (theme === "mirror") {
    const s = g.createLinearGradient(0, 0, W, H);
    s.addColorStop(0, "#ff9ad5");
    s.addColorStop(0.5, "#b38cff");
    s.addColorStop(1, "#7fd6ff");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    // mirror frame
    g.strokeStyle = "rgba(255,255,255,0.7)";
    g.lineWidth = H * 0.025;
    g.beginPath();
    g.ellipse(W / 2, H * 0.52, W * 0.42, H * 0.46, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fill();
  } else if (theme === "kitchen") {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, "#ffcf8a");
    s.addColorStop(1, "#ff9a6a");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    // tiles
    g.strokeStyle = "rgba(255,255,255,0.22)";
    g.lineWidth = 3;
    const tsz = Math.round(H / 9);
    for (let x = 0; x < W; x += tsz) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H * 0.82);
      g.stroke();
    }
    for (let y = 0; y < H * 0.82; y += tsz) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    // wooden counter
    g.fillStyle = "#b8743f";
    g.fillRect(0, H * 0.82, W, H * 0.18);
    g.fillStyle = "#9a5c2c";
    g.fillRect(0, H * 0.82, W, 10);
  } else {
    const s = g.createRadialGradient(W / 2, H * 0.4, H * 0.1, W / 2, H * 0.5, H);
    s.addColorStop(0, "#5a2d9c");
    s.addColorStop(1, "#1a0b3a");
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    // curtains
    for (const side of [0, 1]) {
      const x0 = side ? W * 0.9 : 0;
      const cg = g.createLinearGradient(x0, 0, x0 + W * 0.1, 0);
      cg.addColorStop(0, "#c2163f");
      cg.addColorStop(0.5, "#ff3d6a");
      cg.addColorStop(1, "#a0102f");
      g.fillStyle = cg;
      g.fillRect(x0, 0, W * 0.1, H);
    }
    g.fillStyle = "#3a1f66";
    g.fillRect(0, H * 0.86, W, H * 0.14);
    g.fillStyle = "rgba(255,210,60,0.6)";
    for (let x = W * 0.12; x < W * 0.9; x += W * 0.06) {
      g.beginPath();
      g.arc(x, H * 0.88, 5, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function cloud(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.arc(x + r * 0.9, y + r * 0.1, r * 0.75, 0, Math.PI * 2);
  ctx.arc(x - r * 0.9, y + r * 0.15, r * 0.7, 0, Math.PI * 2);
  ctx.arc(x + r * 0.3, y - r * 0.45, r * 0.65, 0, Math.PI * 2);
  ctx.fill();
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const f = (c: number) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  r = f(r);
  g = f(g);
  b = f(b);
  return `rgb(${r},${g},${b})`;
}

/** Stick-figure pose card used by Copy Me (normalised directions). */
export function drawPoseFigure(
  ctx: Ctx,
  x: number,
  y: number,
  size: number,
  arms: [[number, number], [number, number]],
  legs: "together" | "apart" | "squat",
  handsOnHead: boolean,
  color: string,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const s = size;
  const sq = legs === "squat" ? s * 0.35 : 0;
  const shY = y - s * 0.6 + sq;
  const hipY = y + s * 0.05 + sq;
  ctx.lineWidth = s * 0.16;
  // torso
  ctx.beginPath();
  ctx.moveTo(x, shY);
  ctx.lineTo(x, hipY);
  ctx.stroke();
  // head
  ctx.beginPath();
  ctx.arc(x, shY - s * 0.32, s * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // arms (screen-left arm first)
  const sw = s * 0.25;
  arms.forEach(([dx, dy], i) => {
    const sx = x + (i === 0 ? -sw : sw);
    ctx.beginPath();
    ctx.moveTo(x, shY);
    ctx.lineTo(sx, shY);
    if (handsOnHead) {
      ctx.lineTo(sx + (i === 0 ? -s * 0.1 : s * 0.1), shY - s * 0.3);
      ctx.lineTo(x + (i === 0 ? -s * 0.12 : s * 0.12), shY - s * 0.5);
    } else ctx.lineTo(sx + dx * s * 0.6, shY + dy * s * 0.6);
    ctx.stroke();
  });
  // legs
  const spread = legs === "apart" ? s * 0.45 : legs === "squat" ? s * 0.32 : s * 0.12;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x, hipY);
    if (legs === "squat") {
      ctx.lineTo(x + side * spread, hipY + s * 0.25);
      ctx.lineTo(x + side * spread * 0.8, y + s * 0.75);
    } else ctx.lineTo(x + side * spread, y + s * 0.75);
    ctx.stroke();
  }
  ctx.restore();
}
