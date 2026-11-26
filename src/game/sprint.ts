import type { GameHandle, RemoteInput } from "@/game3d/engine";
import { PoseTracker } from "@/game/pose";
import type { Hud } from "@/game/types";
import { cabinet, pushHud, view } from "@/game/cabinets";

const RACE_S = 20;
const BEST_KEY = "mrp-spot-best";

type Racer = { x: number; base: number; steps: number; shown: number; pop: number };

export function mountSprint(canvas: HTMLCanvasElement, video: HTMLVideoElement, onHud: (h: Hud) => void): GameHandle {
  let dead = false;
  let raf = 0;
  let phase: Hud["phase"] = "menu";
  let mode: "menu" | "count" | "race" | "over" = "menu";
  let left = 3;
  let clock = 0;
  let last = 0;
  let remoteAt = 0;
  let best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
  let stream: MediaStream | null = null;
  const tracker = new PoseTracker();
  let trackerOn = false;
  const racers: Racer[] = [];
  const history: { t: number; n: number }[] = [];

  const totals = () => racers.map((r) => r.shown);
  const leader = () => totals().reduce((m, n) => Math.max(m, n), 0);

  const publish = () => {
    const scores = totals();
    const top = leader();
    const tie = scores.length > 1 && scores[0] === scores[1];
    const who = scores.length < 2 ? `${top} taps` : tie ? "Tie" : scores[0]! > scores[1]! ? "Left side wins" : "Right side wins";
    pushHud(onHud, {
      phase,
      score: top,
      best,
      status: mode === "count" ? "Get set" : mode === "race" ? `${Math.ceil(left)}s` : mode === "over" ? who : "Run in place",
      hint: "Lift one knee, then the other. Put the foot back down. That is one tap.",
      wreck: mode === "over" ? who : "",
      newBest: mode === "over" && top >= best && top > 0,
    });
  };

  const apply = (steps: number[], xs: number[], racing: boolean) => {
    steps.forEach((count, i) => {
      const x = xs[i] ?? i * 0.5;
      let racer = racers.find((r) => Math.abs(r.x - x) < 0.22);
      if (!racer) {
        if (racers.length >= 2) return;
        racer = { x, base: count, steps: count, shown: 0, pop: 0 };
        racers.push(racer);
      }
      if (count + 1 < racer.steps) racer.base = count - racer.shown;
      const jump = count - racer.steps;
      if (racing && jump > 2) {
        racer.base += jump;
        racer.steps = count;
        return;
      }
      const prev = racer.shown;
      racer.steps = count;
      racer.x = racer.x * 0.75 + x * 0.25;
      if (racing) {
        racer.shown = Math.max(0, count - racer.base);
        if (racer.shown > prev) racer.pop = 1;
      } else {
        racer.base = count;
        racer.shown = 0;
      }
    });
    racers.sort((a, b) => a.x - b.x);
  };

  const finish = () => {
    mode = "over";
    phase = "over";
    const top = leader();
    if (top > best) {
      best = top;
      localStorage.setItem(BEST_KEY, String(best));
    }
    publish();
  };

  const tick = (now: number) => {
    if (dead) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    if (phase === "pause") {
      const box = view(canvas);
      draw(box, racers, mode, left, best, rate());
      return;
    }
    if (trackerOn && now - remoteAt > 600 && video.readyState >= 2) {
      const frame = tracker.tick(video, now, 1, false);
      apply(frame.runners.map((r) => r.steps), frame.runners.map((r) => r.x), mode === "race");
    }
    if (mode === "count") {
      left -= dt;
      if (left <= 0) {
        mode = "race";
        left = RACE_S;
        for (const racer of racers) {
          racer.base = racer.steps;
          racer.shown = 0;
        }
      }
    } else if (mode === "race") {
      left -= dt;
      clock += dt;
      history.push({ t: clock, n: leader() });
      while (history.length && clock - history[0]!.t > 1) history.shift();
      if (left <= 0) finish();
    }
    for (const racer of racers) racer.pop = Math.max(0, racer.pop - dt * 4);
    const box = view(canvas);
    draw(box, racers, mode, left, best, rate());
    if (mode === "count" || mode === "race") {
      if (Math.floor(now / 200) !== Math.floor((now - dt * 1000) / 200)) publish();
    }
  };

  const rate = () => {
    if (history.length < 2) return 0;
    const a = history[0]!;
    const b = history[history.length - 1]!;
    const dt = b.t - a.t;
    return dt > 0.2 ? (b.n - a.n) / dt : 0;
  };

  const bootCamera = async () => {
    if (trackerOn) return;
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    video.srcObject = stream;
    await video.play();
    await tracker.init();
    trackerOn = true;
  };

  const begin = () => {
    racers.length = 0;
    history.length = 0;
    mode = "count";
    phase = "play";
    left = 3;
    clock = 0;
    publish();
  };

  raf = requestAnimationFrame(tick);
  publish();

  return cabinet({
    destroy: () => {
      dead = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      tracker.close();
    },
    playFromPhone: (input: RemoteInput) => {
      remoteAt = performance.now();
      if (mode === "menu") begin();
      apply(input.steps ?? [], input.xs ?? [], mode === "race");
    },
    startLocalPlay: begin,
    startLocalCamera: () => {
      void bootCamera().then(begin).catch(() => {
        pushHud(onHud, { phase: "menu", status: "Use the phone camera. This screen has no camera.", hint: "Lift your knees in front of the phone." });
      });
    },
    pause: () => {
      if (phase === "play") {
        phase = "pause";
        publish();
      }
    },
    resume: () => {
      if (phase === "pause") {
        phase = "play";
        publish();
      }
    },
    restart: begin,
    menu: () => {
      mode = "menu";
      phase = "menu";
      publish();
    },
  });
}

function draw(
  box: { ctx: CanvasRenderingContext2D; w: number; h: number },
  racers: Racer[],
  mode: "menu" | "count" | "race" | "over",
  left: number,
  best: number,
  rate: number,
): void {
  const { ctx, w, h } = box;
  ctx.fillStyle = "#07090d";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#101810";
  ctx.fillRect(0, h * 0.72, w, h);
  ctx.strokeStyle = "#d6ff3c";
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w, h * 0.72);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const cols = Math.max(1, racers.length);
  racers.forEach((racer, i) => {
    const color = i === 0 ? "#d6ff3c" : "#ff5c2a";
    const cx = racers.length < 2 ? w * 0.5 : w * (i === 0 ? 0.28 : 0.72);
    runner(ctx, cx, h * 0.72, color, racer.shown, racer.pop);
    const size = 92 + racer.pop * 18;
    ctx.fillStyle = color;
    ctx.font = `800 ${size}px Syne, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(String(racer.shown), cx, h * 0.42);
    ctx.font = "700 22px Outfit, sans-serif";
    ctx.fillStyle = "#eef3ea";
    ctx.fillText(cols > 1 ? (i === 0 ? "LEFT" : "RIGHT") : "TAPS", cx, h * 0.48);
  });

  if (racers.length === 0) {
    ctx.fillStyle = "#eef3ea";
    ctx.font = "800 64px Syne, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(mode === "count" ? String(Math.ceil(left)) : "0", w / 2, h * 0.42);
    ctx.font = "700 22px Outfit, sans-serif";
    ctx.fillStyle = "#93a090";
    ctx.fillText("Step into the phone camera", w / 2, h * 0.5);
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#d6ff3c";
  ctx.font = "700 22px Outfit, sans-serif";
  ctx.fillText("SPOT SPRINT", 28, 42);
  ctx.fillStyle = "#eef3ea";
  ctx.font = "800 42px Syne, sans-serif";
  const banner = mode === "count" ? String(Math.max(1, Math.ceil(left))) : mode === "race" ? `${Math.max(0, left).toFixed(1)}` : mode === "over" ? "DONE" : "READY";
  ctx.fillText(banner, 28, 92);
  ctx.font = "600 18px Outfit, sans-serif";
  ctx.fillStyle = "#93a090";
  ctx.fillText(mode === "race" ? `${rate.toFixed(1)} taps/sec · best ${best}` : `Best ${best}`, 28, 120);

  if (mode === "race" || mode === "over") {
    const p = mode === "over" ? 1 : 1 - Math.max(0, left) / RACE_S;
    ctx.fillStyle = "#1c261c";
    ctx.fillRect(28, h - 36, w - 56, 10);
    ctx.fillStyle = "#d6ff3c";
    ctx.fillRect(28, h - 36, (w - 56) * p, 10);
  }
  ctx.textAlign = "start";
}

function runner(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, steps: number, pop: number): void {
  const swing = Math.sin(steps * Math.PI) * (28 + pop * 10);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x, y - 150, 16, 0, Math.PI * 2);
  ctx.moveTo(x, y - 132);
  ctx.lineTo(x, y - 70);
  ctx.moveTo(x, y - 110);
  ctx.lineTo(x - 26 - swing * 0.3, y - 70);
  ctx.moveTo(x, y - 110);
  ctx.lineTo(x + 26 + swing * 0.3, y - 70);
  ctx.moveTo(x, y - 70);
  ctx.lineTo(x + swing, y - 8);
  ctx.moveTo(x, y - 70);
  ctx.lineTo(x - swing, y - 8);
  ctx.stroke();
}
