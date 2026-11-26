export type TapPerson = { x: number; diff: number | null; vis: number };

export type TapSlot = {
  x: number;
  steps: number;
  smooth: number;
  /** 1 = right knee is up, -1 = left knee is up, 0 = both down. */
  phase: -1 | 0 | 1;
  armed: number;
  lastStep: number;
  born: number;
  seen: number;
  frames: number;
};

const ENTER = 0.055;
const EXIT = 0.018;
const MIN_GAP_MS = 200;

export function trackTaps(slots: TapSlot[], people: TapPerson[], now: number): TapSlot[] {
  const ranked = [...people].filter((p) => p.diff !== null && p.vis >= 0.5).sort((a, b) => b.vis - a.vis);
  const kept: TapPerson[] = [];
  for (const person of ranked) {
    if (kept.some((other) => Math.abs(other.x - person.x) < 0.14)) continue;
    kept.push(person);
    if (kept.length === 2) break;
  }

  const used = new Set<TapSlot>();
  for (const person of kept) {
    let slot: TapSlot | undefined;
    let best = 0.2;
    for (const candidate of slots) {
      if (used.has(candidate)) continue;
      const dx = Math.abs(candidate.x - person.x);
      if (dx < best) {
        best = dx;
        slot = candidate;
      }
    }
    if (!slot) {
      if (slots.length >= 2) continue;
      slot = {
        x: person.x,
        steps: 0,
        smooth: 0,
        phase: 0,
        armed: 0,
        lastStep: 0,
        born: now,
        seen: now,
        frames: 0,
      };
      slots.push(slot);
    }
    used.add(slot);
    slot.x = slot.x * 0.8 + person.x * 0.2;
    slot.seen = now;
    const diff = person.diff;
    if (diff === null) continue;
    const jump = Math.abs(diff - slot.smooth);
    if (slot.frames > 4 && jump > 0.22) continue;
    slot.frames += 1;
    slot.smooth = slot.frames < 4 ? diff : slot.smooth * 0.4 + diff * 0.6;
    if (slot.frames < 8 || now - slot.born < 500) continue;

    if (slot.phase === 0) {
      if (slot.smooth > ENTER) slot.armed += 1;
      else if (slot.smooth < -ENTER) slot.armed -= 1;
      else slot.armed = 0;
      if (slot.armed >= 2) {
        slot.phase = 1;
        slot.armed = 0;
      } else if (slot.armed <= -2) {
        slot.phase = -1;
        slot.armed = 0;
      }
    } else if (slot.phase === 1 && slot.smooth < EXIT) {
      slot.phase = 0;
      if (now - slot.lastStep >= MIN_GAP_MS) {
        slot.steps += 1;
        slot.lastStep = now;
      }
    } else if (slot.phase === -1 && slot.smooth > -EXIT) {
      slot.phase = 0;
      if (now - slot.lastStep >= MIN_GAP_MS) {
        slot.steps += 1;
        slot.lastStep = now;
      }
    }
  }

  for (let i = slots.length - 1; i >= 0; i -= 1) {
    if (now - slots[i]!.seen > 2500) slots.splice(i, 1);
  }
  return [...slots].sort((a, b) => a.x - b.x);
}
