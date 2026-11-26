import { useEffect, useRef } from "react";
import { BONES, type PoseDebug } from "@/game/pose";

type Props = {
  video: HTMLVideoElement | null;
  getDebug: () => PoseDebug | null;
  lane?: number | null;
  className?: string;
  /** Draw the target box for calibration. */
  guide?: boolean;
  accent?: string;
};

/** Mirrored camera feed with the tracked skeleton drawn on top. */
export function PoseOverlay({ video, getDebug, lane = null, className, guide = false, accent = "#d6ff3c" }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const laneRef = useRef(lane);
  laneRef.current = lane;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(rect.width * dpr));
      const h = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#05070a";
      ctx.fillRect(0, 0, w, h);

      // cover-fit the video, mirrored
      let vw = 4;
      let vh = 3;
      if (video && video.readyState >= 2 && video.videoWidth) {
        vw = video.videoWidth;
        vh = video.videoHeight;
      }
      const s = Math.max(w / vw, h / vh);
      const dw = vw * s;
      const dh = vh * s;
      const ox = (w - dw) / 2;
      const oy = (h - dh) / 2;
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      if (video && video.readyState >= 2) {
        ctx.globalAlpha = 0.75;
        ctx.drawImage(video, ox, oy, dw, dh);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      const map = (x: number, y: number): [number, number] => [w - (ox + x * dw), oy + y * dh];

      const dbg = getDebug();
      if (guide) {
        const good = dbg?.framing === "ok";
        ctx.strokeStyle = good ? accent : "rgba(255,255,255,0.5)";
        ctx.setLineDash([14 * dpr, 10 * dpr]);
        ctx.lineWidth = 3 * dpr;
        const bw = Math.min(w * 0.42, h * 0.5);
        ctx.strokeRect((w - bw) / 2, h * 0.06, bw, h * 0.88);
        ctx.setLineDash([]);
      }

      if (dbg) {
        for (const other of dbg.others) drawSkeleton(ctx, other, map, "rgba(255,255,255,0.25)", 3 * dpr);
        if (dbg.landmarks) {
          const col = dbg.calib >= 1 ? accent : "#eef3ea";
          drawSkeleton(ctx, dbg.landmarks, map, col, 5 * dpr);
          // head
          const n = dbg.landmarks[0];
          if (n && (n.visibility ?? 1) > 0.4) {
            const [x, y] = map(n.x, n.y);
            ctx.beginPath();
            ctx.arc(x, y, 14 * dpr, 0, Math.PI * 2);
            ctx.strokeStyle = col;
            ctx.lineWidth = 4 * dpr;
            ctx.stroke();
          }
        }
      }

      // lane strip
      const l = laneRef.current;
      if (l !== null && l !== undefined) {
        const seg = w / 3;
        for (let i = 0; i < 3; i += 1) {
          ctx.fillStyle = i === l ? accent : "rgba(255,255,255,0.18)";
          ctx.fillRect(i * seg + 4 * dpr, h - 8 * dpr, seg - 8 * dpr, 5 * dpr);
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [video, getDebug, guide, accent]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  lm: { x: number; y: number; visibility?: number }[],
  map: (x: number, y: number) => [number, number],
  color: string,
  width: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const [a, b] of BONES) {
    const p = lm[a];
    const q = lm[b];
    if (!p || !q || (p.visibility ?? 1) < 0.35 || (q.visibility ?? 1) < 0.35) continue;
    const [x1, y1] = map(p.x, p.y);
    const [x2, y2] = map(q.x, q.y);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.fillStyle = color;
  for (const i of [11, 12, 23, 24, 25, 26, 27, 28, 15, 16]) {
    const p = lm[i];
    if (!p || (p.visibility ?? 1) < 0.35) continue;
    const [x, y] = map(p.x, p.y);
    ctx.beginPath();
    ctx.arc(x, y, width * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const FRAMING_TEXT: Record<string, string> = {
  none: "Step in front of the camera",
  ok: "Hold still…",
  "too-close": "Step back — show your hips and knees",
  "need-hips": "Step back so your hips are in shot",
  "too-far": "Come a little closer",
  "off-left": "Move a little to your right",
  "off-right": "Move a little to your left",
};
