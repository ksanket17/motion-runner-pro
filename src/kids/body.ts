/**
 * Turns raw body points (from this device's camera or a phone) into mirrored,
 * smoothed on-screen players with stable identities, palms and hand speeds.
 */

// Joint order matches KID_JOINTS in pose.ts
export const J = { nose: 0, lSh: 1, rSh: 2, lEl: 3, rEl: 4, lWr: 5, rWr: 6, lHip: 7, rHip: 8, lKn: 9, rKn: 10, lAn: 11, rAn: 12 } as const;

export type Pt = { x: number; y: number; ok: boolean };
export type Hand = { x: number; y: number; vx: number; vy: number; speed: number; ok: boolean; trail: { x: number; y: number }[] };
export type Person = {
  id: number;
  color: string;
  j: Pt[];
  hands: [Hand, Hand];
  size: number; // shoulder width on screen (px)
  torso: number; // shoulder→hip (px)
  lastSeen: number;
  pointer?: boolean;
};

export const PLAYER_COLORS = ["#ff5ca8", "#3cc8ff", "#ffb020"];

type Target = { pts: (Pt | null)[]; t: number };

export class Bodies {
  people: Person[] = [];
  private targets = new Map<number, Target>();
  private nextId = 1;
  private pointer: { x: number; y: number; t: number; down: boolean } | null = null;
  lastData = -Infinity;

  /**
   * Feed one camera frame of people. `raw` is per person 13 joints × (x, y)
   * in 0–1 (raw, un-mirrored camera coords; -1 = missing). `aspect` is camera w/h.
   */
  feed(raw: number[][], aspect: number, W: number, H: number, now: number): void {
    this.lastData = now;
    const mapped = raw.map((p) => this.map(p, aspect, W, H));
    const used = new Set<number>();
    for (const pts of mapped) {
      const c = center(pts);
      if (!c) continue;
      // match to the nearest existing player
      let best: Person | null = null;
      let bestD = W * 0.22;
      for (const per of this.people) {
        if (used.has(per.id) || per.pointer) continue;
        const pc = center(this.targets.get(per.id)?.pts ?? per.j);
        if (!pc) continue;
        const d = Math.hypot(pc.x - c.x, pc.y - c.y);
        if (d < bestD) {
          bestD = d;
          best = per;
        }
      }
      if (!best) {
        best = this.spawn(pts);
      }
      used.add(best.id);
      best.lastSeen = now;
      this.targets.set(best.id, { pts, t: now });
    }
  }

  setPointer(x: number, y: number, down: boolean, now: number): void {
    this.pointer = { x, y, t: now, down };
  }

  /** Advance smoothing; call every frame. */
  update(dt: number, now: number): void {
    // drop players not seen for a while
    this.people = this.people.filter((p) => p.pointer || now - p.lastSeen < 900);
    const a = 1 - Math.exp(-dt * 16);
    for (const per of this.people) {
      if (per.pointer) continue;
      const tg = this.targets.get(per.id);
      if (!tg) continue;
      tg.pts.forEach((p, i) => {
        const cur = per.j[i]!;
        if (!p) {
          cur.ok = false;
          return;
        }
        if (!cur.ok && (cur.x === 0 && cur.y === 0)) {
          cur.x = p.x;
          cur.y = p.y;
        }
        cur.x += (p.x - cur.x) * a;
        cur.y += (p.y - cur.y) * a;
        cur.ok = true;
      });
      const ls = per.j[J.lSh]!;
      const rs = per.j[J.rSh]!;
      if (ls.ok && rs.ok) per.size += (Math.max(30, Math.hypot(ls.x - rs.x, ls.y - rs.y)) - per.size) * a;
      const lh = per.j[J.lHip]!;
      const rh = per.j[J.rHip]!;
      if (ls.ok && rs.ok && lh.ok && rh.ok) {
        const t = Math.hypot((ls.x + rs.x) / 2 - (lh.x + rh.x) / 2, (ls.y + rs.y) / 2 - (lh.y + rh.y) / 2);
        per.torso += (Math.max(40, t) - per.torso) * a;
      }
      this.palm(per.hands[0], per.j[J.lEl]!, per.j[J.lWr]!, dt);
      this.palm(per.hands[1], per.j[J.rEl]!, per.j[J.rWr]!, dt);
    }

    // mouse / touch acts as a hand when no body is tracked
    const p = this.pointer;
    const anyBody = this.people.some((x) => !x.pointer);
    let ptr = this.people.find((x) => x.pointer);
    if (p && !anyBody && now - p.t < 4000) {
      if (!ptr) {
        ptr = this.blank(0, "#ffffff");
        ptr.pointer = true;
        this.people.push(ptr);
      }
      const h = ptr.hands[0];
      const nvx = (p.x - h.x) / Math.max(dt, 1e-3);
      const nvy = (p.y - h.y) / Math.max(dt, 1e-3);
      h.vx = h.vx * 0.5 + nvx * 0.5;
      h.vy = h.vy * 0.5 + nvy * 0.5;
      h.speed = Math.hypot(h.vx, h.vy);
      h.x = p.x;
      h.y = p.y;
      h.ok = true;
      h.trail.push({ x: h.x, y: h.y });
      if (h.trail.length > 10) h.trail.shift();
      ptr.hands[1].ok = false;
      ptr.size = 80;
      ptr.lastSeen = now;
    } else if (ptr) {
      this.people = this.people.filter((x) => !x.pointer);
    }
  }

  /** Real (camera-tracked) players only. */
  get bodies(): Person[] {
    return this.people.filter((p) => !p.pointer);
  }

  private palm(h: Hand, el: Pt, wr: Pt, dt: number): void {
    if (!wr.ok) {
      h.ok = false;
      h.trail.length = 0;
      return;
    }
    const ext = el.ok ? 0.32 : 0;
    const x = wr.x + (wr.x - el.x) * ext;
    const y = wr.y + (wr.y - el.y) * ext;
    if (h.ok) {
      const nvx = (x - h.x) / Math.max(dt, 1e-3);
      const nvy = (y - h.y) / Math.max(dt, 1e-3);
      h.vx = h.vx * 0.55 + nvx * 0.45;
      h.vy = h.vy * 0.55 + nvy * 0.45;
      h.speed = Math.hypot(h.vx, h.vy);
    } else {
      h.vx = h.vy = h.speed = 0;
    }
    h.x = x;
    h.y = y;
    h.ok = true;
    h.trail.push({ x, y });
    if (h.trail.length > 10) h.trail.shift();
  }

  private spawn(pts: (Pt | null)[]): Person {
    const used = new Set(this.people.filter((p) => !p.pointer).map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[this.nextId % PLAYER_COLORS.length]!;
    const per = this.blank(this.nextId++, color);
    pts.forEach((p, i) => {
      if (p) per.j[i] = { ...p };
    });
    this.people.push(per);
    return per;
  }

  private blank(id: number, color: string): Person {
    const hand = (): Hand => ({ x: 0, y: 0, vx: 0, vy: 0, speed: 0, ok: false, trail: [] });
    return {
      id,
      color,
      j: Array.from({ length: 13 }, () => ({ x: 0, y: 0, ok: false })),
      hands: [hand(), hand()],
      size: 90,
      torso: 140,
      lastSeen: 0,
    };
  }

  /**
   * Mirror + fit camera space onto the screen. Where a player stands is spread
   * across the whole width (an upright phone sees a narrow strip), while their
   * body shape keeps its real proportions so the cartoon never looks stretched.
   */
  private map(p: number[], aspect: number, W: number, H: number): (Pt | null)[] {
    const out: (Pt | null)[] = [];
    const shape = H * 1.0;
    const shapeX = shape * aspect * 1.1; // slightly longer arms = easier reach
    const posX = Math.max(W * 1.15, shape * aspect * 1.3);
    // body centre (shoulders, else any visible joint)
    let cx = -1;
    const lsx = p[J.lSh * 2]!;
    const rsx = p[J.rSh * 2]!;
    if (lsx >= 0 && rsx >= 0) cx = (lsx + rsx) / 2;
    else {
      const xs = [];
      for (let i = 0; i < 13; i += 1) if (p[i * 2]! >= 0) xs.push(p[i * 2]!);
      if (xs.length) cx = xs.reduce((a, b) => a + b, 0) / xs.length;
    }
    const mcx = 1 - cx;
    const centerX = W / 2 + (mcx - 0.5) * posX;
    for (let i = 0; i < 13; i += 1) {
      const x = p[i * 2]!;
      const y = p[i * 2 + 1]!;
      if (x < 0 || y < 0 || cx < 0) {
        out.push(null);
        continue;
      }
      const mx = 1 - x;
      out.push({
        x: centerX + (mx - mcx) * shapeX,
        y: H * 0.5 + (y - 0.5) * shape,
        ok: true,
      });
    }
    return out;
  }
}

function center(pts: (Pt | null)[]): { x: number; y: number } | null {
  const a = pts[J.lSh];
  const b = pts[J.rSh];
  if (!a || !b || !a.ok || !b.ok) return null;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
