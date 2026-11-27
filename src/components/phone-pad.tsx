import { useCallback, useEffect, useRef, useState } from "react";
import { PoseTracker, packPeople } from "@/game/pose";
import { RoomBus } from "@/lib/bus";
import { PoseOverlay, FRAMING_TEXT } from "@/components/pose-overlay";
import { useWakeLock } from "@/lib/device";

type Props = { initialCode?: string; onClose: () => void };

/** Phone-as-camera: runs body tracking on the phone and streams moves to the TV. */
export function PhonePad({ initialCode = "", onClose }: Props) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const trackerRef = useRef<PoseTracker | null>(null);
  const cmdRef = useRef<{ cmd: "pause" | "menu" | undefined; seq: number }>({ cmd: undefined, seq: 0 });
  const [code, setCode] = useState(initialCode);
  const [joined, setJoined] = useState(initialCode.length === 4);
  const [link, setLink] = useState<"connecting" | "linked" | "down">("connecting");
  const [error, setError] = useState("");
  const [status, setStatus] = useState({ framing: "none", calib: 0, lane: null as number | null, duck: false, jumps: 0, taps: [] as number[] });

  useWakeLock(joined);

  useEffect(() => {
    if (!joined || code.length !== 4 || !video) return;
    let dead = false;
    let jumpSeq = 0;
    const tracker = new PoseTracker();
    trackerRef.current = tracker;
    const bus = new RoomBus(code.toLowerCase(), "phone", () => {}, (s) => {
      if (!dead) setLink(s);
    });
    let stream: MediaStream | null = null;
    let raf = 0;
    let lastSend = 0;
    let lastUi = 0;
    let lastKey = "";

    void (async () => {
      try {
        bus.start();
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
          audio: false,
        });
        if (dead) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        await tracker.init();
        if (dead) return;
        const loop = () => {
          if (dead) return;
          raf = requestAnimationFrame(loop);
          const now = performance.now();
          const frame = tracker.tick(video, now, 1, false);
          const s = frame.pose;
          if (s.jump) jumpSeq += 1;
          const dbg = tracker.debug;
          const steps = frame.runners.map((r) => r.steps);
          const xs = frame.runners.map((r) => r.x);
          const key = `${s.lane}|${s.duck}|${jumpSeq}|${steps.join(",")}|${dbg.framing}|${Math.round(dbg.calib * 10)}|${cmdRef.current.seq}`;
          // Send immediately on any change, otherwise a 5 Hz keep-alive.
          // Body outlines stream at ~15 fps for the kids games; controls go out instantly on change.
          if (key !== lastKey || now - lastSend > 66) {
            lastKey = key;
            lastSend = now;
            bus.publish({
              lane: s.seen && tracker.calibrated ? s.lane : null,
              duck: s.seen ? s.duck : false,
              jumpSeq,
              x: s.x,
              arms: s.arms,
              steps,
              xs,
              calib: dbg.calib,
              framing: dbg.framing,
              lm: packPeople(tracker.people()),
              cmd: cmdRef.current.cmd,
              cmdSeq: cmdRef.current.seq,
              ar: video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 0.75,
            });
          }
          if (now - lastUi > 120) {
            lastUi = now;
            setStatus({ framing: dbg.framing, calib: dbg.calib, lane: tracker.calibrated ? s.lane : null, duck: s.duck, jumps: jumpSeq, taps: steps });
          }
        };
        raf = requestAnimationFrame(loop);
      } catch (err) {
        if (dead) return;
        const msg = err instanceof Error ? err.message : "";
        setError(
          /denied|permission|notallowed/i.test(msg)
            ? "Allow the camera so the TV can see you move."
            : /fetch|network|load/i.test(msg)
              ? "Couldn't download body tracking. Connect to the internet once and try again."
              : "Couldn't start the camera on this phone.",
        );
      }
    })();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      tracker.close();
      trackerRef.current = null;
      bus.close();
    };
  }, [joined, code, video]);

  const getDebug = useCallback(() => trackerRef.current?.debug ?? null, []);

  if (!joined) {
    return (
      <main className="app-fill tv-safe phone-join">
        <p className="kicker">PHONE CAMERA</p>
        <h1 className="title">Link to the TV</h1>
        <p className="lede">Enter the four-character code shown on the big screen.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 4) setJoined(true);
          }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="TV code"
            className="code-input"
            placeholder="ABCD"
          />
          <button type="submit" disabled={code.length !== 4} className="btn btn-volt btn-lg">
            Link
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Back
          </button>
        </form>
      </main>
    );
  }

  const laneName = status.lane === 0 ? "Left" : status.lane === 2 ? "Right" : status.lane === 1 ? "Centre" : "—";
  return (
    <main className="app-fill phone-live">
      <video ref={setVideo} className="cam-hidden" playsInline muted autoPlay />
      <PoseOverlay video={video} getDebug={getDebug} guide={status.calib < 1} lane={status.lane} className="phone-cam" />
      <div className="phone-hud tv-safe">
        <div className="phone-top">
          <span className={`pill ${link === "linked" ? "pill-on" : link === "down" ? "pill-bad" : ""}`}>
            {link === "linked" ? `TV ${code} linked` : link === "down" ? "Can't reach the TV" : "Connecting…"}
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Disconnect
          </button>
        </div>
        <div className="phone-bottom">
          {error ? <p className="warn">{error}</p> : null}
          <h2 className="title">{status.calib >= 1 ? (status.duck ? "Sliding" : laneName) : FRAMING_TEXT[status.framing] ?? "Step into view"}</h2>
          {status.calib < 1 ? (
            <div className="bar"><span style={{ width: `${status.calib * 100}%` }} /></div>
          ) : (
            <p className="muted">Jumps sent: {status.jumps}{status.taps.length ? ` · taps ${status.taps.join(" · ")}` : ""}</p>
          )}
          <div className="pad-actions">
            <button type="button" className="btn" onClick={() => (cmdRef.current = { cmd: "pause", seq: cmdRef.current.seq + 1 })}>
              ❚❚ Pause
            </button>
            <button type="button" className="btn" onClick={() => (cmdRef.current = { cmd: "menu", seq: cmdRef.current.seq + 1 })}>
              ⌂ Menu
            </button>
          </div>
          <p className="muted small">Stand the phone below the TV, facing the players. Keep this screen open and watch the TV.</p>
        </div>
      </div>
    </main>
  );
}
