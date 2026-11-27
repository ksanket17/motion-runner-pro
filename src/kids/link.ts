import { RoomBus } from "@/lib/bus";
import type { RemoteInput } from "@/game3d/engine";

const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KEY = "mrp-tv-room";

/** This TV's pairing code — kept so a phone that joined once can rejoin without rescanning. */
export function tvRoom(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && /^[A-Z0-9]{4}$/.test(saved)) return saved;
  } catch {
    /* ignore */
  }
  let s = "";
  for (let i = 0; i < 4; i += 1) s += ALPH[Math.floor(Math.random() * ALPH.length)];
  try {
    localStorage.setItem(KEY, s);
  } catch {
    /* ignore */
  }
  return s;
}

export function phoneUrl(code: string): string {
  const relay = new URLSearchParams(window.location.search).get("relay");
  return `${window.location.origin}${import.meta.env.BASE_URL}?room=${code}${relay ? `&relay=${encodeURIComponent(relay)}` : ""}`;
}

/** Listens for a phone on this TV's code. */
export class PhoneLink {
  private bus: RoomBus | null = null;
  lastMsg = -Infinity;
  status: "wait" | "linked" | "down" = "wait";

  constructor(
    readonly code: string,
    private onInput: (m: RemoteInput) => void,
  ) {}

  start(): void {
    if (this.bus) return;
    this.bus = new RoomBus(
      this.code.toLowerCase(),
      "tv",
      (m) => {
        this.lastMsg = performance.now();
        this.status = "linked";
        this.onInput(m);
      },
      (s) => {
        if (s === "down") this.status = "down";
      },
    );
    this.bus.start();
  }

  stop(): void {
    this.bus?.close();
    this.bus = null;
  }

  get live(): boolean {
    return performance.now() - this.lastMsg < 3000;
  }
}
