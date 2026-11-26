import type { GameHandle, RemoteInput } from "@/game3d/engine";
import { DEFAULT_SETTINGS, INITIAL_HUD, type Hud } from "@/game/types";

export type Body = {
  x: number;
  lane: 0 | 1 | 2;
  duck: boolean;
  arms: number;
  jump: boolean;
};

type Draw = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
};

export function view(canvas: HTMLCanvasElement): Draw {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, rect.width);
  const h = Math.max(2, rect.height);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export function readBody(input: RemoteInput, prevJump: number): { body: Body; jump: number } {
  const x = typeof input.x === "number" ? Math.max(-1, Math.min(1, input.x)) : input.lane === 0 ? -0.8 : input.lane === 2 ? 0.8 : 0;
  const lane: 0 | 1 | 2 = input.lane === 0 || input.lane === 2 ? input.lane : x < -0.34 ? 0 : x > 0.34 ? 2 : 1;
  const jumpSeq = input.jumpSeq || 0;
  return {
    body: { x, lane, duck: Boolean(input.duck), arms: input.arms ?? 0, jump: jumpSeq !== prevJump },
    jump: jumpSeq,
  };
}

export function cabinet(partial: Pick<GameHandle, "destroy" | "playFromPhone" | "startLocalPlay" | "pause" | "resume" | "restart" | "menu"> & Partial<GameHandle>): GameHandle {
  const noop = () => {};
  return {
    startLocalCamera: partial.startLocalPlay,
    jump: noop,
    duckPulse: noop,
    setDuck: noop,
    nudge: noop,
    calibrate: noop,
    toggleVideo: noop,
    setRemote: (input) => {
      if (input) partial.playFromPhone(input);
    },
    setSensitivity: noop,
    setShake: noop,
    setSfx: noop,
    setMusic: noop,
    setInvert: noop,
    setQuality: noop,
    setShowCam: noop,
    getSettings: () => ({ ...DEFAULT_SETTINGS }),
    pointer: noop,
    continueRun: noop,
    refreshSkin: noop,
    getDebug: () => null,
    startTutorial: noop,
    startDaily: noop,
    resetMotion: noop,
    ...partial,
  };
}

export function pushHud(onHud: (h: Hud) => void, patch: Partial<Hud>): void {
  onHud({ ...INITIAL_HUD, score: 0, status: "", hint: "", ...patch });
}
