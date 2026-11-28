import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { AudioEngine } from "@/game/audio";
import { PoseTracker, packPeople } from "@/game/pose";
import type { RemoteInput } from "@/game3d/engine";
import { Bodies } from "@/kids/body";
import { background, drawAvatar, drawHands, Fx } from "@/kids/draw";
import { GAME_INFO, GAME_ORDER, makeGame, type GameId, type KidGame } from "@/kids/games";
import type { FunnyMirror } from "@/kids/games2";
import { PhoneLink, phoneUrl, tvRoom } from "@/kids/link";
import { say } from "@/kids/voice";
import { RunnerApp } from "@/components/runner-app";
import { useWakeLock } from "@/lib/device";

type Screen = "start" | "home" | "setup" | "intro" | "play" | "results" | "runner";
const ROUND = 60;
const INTRO = 4.2; // seconds of demo before the 3-2-1
const BEST_KEY = "mrp-kids-best";

function loadBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

export function KidsApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bodies = useRef(new Bodies()).current;
  const fx = useRef(new Fx()).current;
  const audio = useRef<AudioEngine | null>(null);
  const tracker = useRef<PoseTracker | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const link = useRef<PhoneLink | null>(null);
  const gameRef = useRef<KidGame | null>(null);
  const size = useRef({ W: 1280, H: 720 });
  const st = useRef({ screen: "start" as Screen, phaseT: 0, left: ROUND, paused: false, noBody: 0, pending: null as GameId | null });
  const hover = useRef(new Map<string, number>());

  const [screen, setScreenState] = useState<Screen>("start");
  const [game, setGame] = useState<GameId | null>(null);
  const [hud, setHud] = useState({ score: 0, left: ROUND, players: 0, noBody: false, phone: false, camera: false, count: 0 });
  const [qr, setQr] = useState("");
  const [result, setResult] = useState({ score: 0, stars: 0, best: false });
  const [camError, setCamError] = useState("");
  const [paused, setPaused] = useState(false);
  const code = useRef(tvRoom()).current;

  useWakeLock(screen !== "start");

  const setScreen = useCallback((s: Screen) => {
    st.current.screen = s;
    st.current.phaseT = 0;
    hover.current.clear();
    setScreenState(s);
  }, []);

  // ── audio (needs a first button press on TVs) ──
  const unlock = useCallback(() => {
    if (!audio.current) {
      audio.current = new AudioEngine();
      audio.current.setMusic(0.5);
      audio.current.setSfx(0.9);
    }
    audio.current.unlock();
  }, []);

  // ── phone link: always listening on this TV's code ──
  useEffect(() => {
    if (screen === "runner") return;
    let lastCmd = -1;
    const l = new PhoneLink(code, (m: RemoteInput) => {
      if (typeof m.cmdSeq === "number" && m.cmdSeq !== lastCmd) {
        // the first message only sets the baseline (so a reconnect doesn't replay an old press)
        const first = lastCmd === -1;
        lastCmd = m.cmdSeq;
        if (!first && m.cmd) window.dispatchEvent(new CustomEvent("mrp-cmd", { detail: m.cmd }));
      }
      if (m.lm && m.lm.length) {
        const { W, H } = size.current;
        bodies.feed(
          m.lm.map((p) => p.map((n) => (n < 0 ? -1 : n / 1000))),
          m.ar ?? 0.75,
          W,
          H,
          performance.now(),
        );
      }
    });
    l.start();
    link.current = l;
    return () => {
      l.stop();
      link.current = null;
    };
  }, [screen === "runner", code, bodies]);

  useEffect(() => {
    void QRCode.toDataURL(phoneUrl(code), { margin: 1, width: 420, color: { dark: "#2a1360", light: "#ffffff" } }).then(setQr);
  }, [code]);

  // ── this device's camera ──
  const startCamera = useCallback(async () => {
    unlock();
    setCamError("");
    try {
      if (!stream.current) {
        stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        const v = videoRef.current!;
        v.srcObject = stream.current;
        await v.play();
      }
      if (!tracker.current) {
        const t = new PoseTracker();
        await t.init();
        tracker.current = t;
      }
      const pending = st.current.pending;
      if (pending) beginGame(pending);
      else setScreen("home");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setCamError(/denied|notallowed|permission/i.test(msg) ? "Camera permission was blocked." : /fetch|network|load/i.test(msg) ? "Couldn't load body tracking — check the internet." : "This device has no camera. Use a phone instead.");
    }
  }, [unlock, setScreen]);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    tracker.current?.close();
    tracker.current = null;
  }, []);

  const hasSource = () => Boolean(tracker.current) || Boolean(link.current?.live) || performance.now() - bodies.lastData < 2500;

  const beginGame = useCallback(
    (id: GameId) => {
      unlock();
      st.current.pending = null;
      gameRef.current = makeGame(id, say);
      st.current.left = ROUND;
      st.current.noBody = 0;
      fx.parts = [];
      fx.texts = [];
      setGame(id);
      setPaused(false);
      st.current.paused = false;
      setScreen("intro");
      say(GAME_INFO[id].instruction);
    },
    [unlock, setScreen, fx],
  );

  const pick = useCallback(
    (id: GameId | "runner") => {
      unlock();
      audio.current?.ui();
      if (id === "runner") {
        stopCamera();
        setScreen("runner");
        return;
      }
      if (!hasSource()) {
        st.current.pending = id;
        setScreen("setup");
        say("Let's connect a camera first!");
        return;
      }
      beginGame(id);
    },
    [unlock, beginGame, setScreen, stopCamera],
  );

  const finish = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const best = loadBest();
    const isBest = g.score > (best[g.id] ?? 0);
    if (isBest) {
      best[g.id] = g.score;
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(best));
      } catch {
        /* ignore */
      }
    }
    const stars = g.stars();
    setResult({ score: g.score, stars, best: isBest });
    fx.confetti(size.current.W, 160);
    audio.current?.cheer();
    say(stars >= 3 ? "Amazing! Three stars!" : stars === 2 ? "Great job! Two stars!" : stars === 1 ? "Well done! You got a star!" : "Good try! Let's play again!");
    setScreen("results");
  }, [fx, setScreen]);

  const pauseGame = useCallback((on: boolean) => {
    const s = st.current.screen;
    if (s !== "play" && s !== "intro") return;
    st.current.paused = on;
    setPaused(on);
    if (on) say("Paused");
  }, []);

  const toMenu = useCallback(() => {
    st.current.paused = false;
    setPaused(false);
    window.speechSynthesis?.cancel();
    setScreen("home");
  }, [setScreen]);

  // phone buttons
  useEffect(() => {
    const on = (e: Event) => {
      const cmd = (e as CustomEvent<string>).detail;
      if (cmd === "menu") toMenu();
      else if (st.current.screen === "play" || st.current.screen === "intro") pauseGame(!st.current.paused);
    };
    window.addEventListener("mrp-cmd", on);
    return () => window.removeEventListener("mrp-cmd", on);
  }, [toMenu, pauseGame]);

  // TV remotes' Back button often navigates the page back — catch that and pause instead
  useEffect(() => {
    if (screen !== "play" && screen !== "intro") return;
    history.pushState({ mrpGame: true }, "");
    const onPop = () => {
      if (st.current.screen === "play" || st.current.screen === "intro") {
        pauseGame(true);
        history.pushState({ mrpGame: true }, "");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [screen, pauseGame]);

  // ── keyboard / TV remote ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      unlock();
      const s = st.current.screen;
      if (s === "runner") return;
      if (s === "start" && (e.key === "Enter" || e.key === " " || e.code === "Enter")) {
        e.preventDefault();
        setScreen("home");
        say("Hi! Pick a game. Hold your hand over it, or press OK.");
        return;
      }
      if (e.key === "Escape" || e.key === "Backspace" || e.key === "GoBack" || e.key === "BrowserBack" || e.keyCode === 461 || e.keyCode === 10009) {
        e.preventDefault();
        if (s === "play" || s === "intro") pauseGame(!st.current.paused);
        else if (s !== "home") setScreen("home");
        return;
      }
      // remote OK/Enter during a round (nothing focused) opens the pause menu
      if ((s === "play" || s === "intro") && !st.current.paused && (e.key === "Enter" || e.keyCode === 13) && !(document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault();
        pauseGame(true);
        return;
      }
      // arrow-key focus moving between big buttons (TV remotes)
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        const items = Array.from(document.querySelectorAll<HTMLElement>("[data-nav]"));
        if (!items.length) return;
        e.preventDefault();
        const cur = document.activeElement as HTMLElement | null;
        const i = cur ? items.indexOf(cur) : -1;
        if (i < 0) {
          items[0]!.focus();
          return;
        }
        const r0 = cur!.getBoundingClientRect();
        let best: HTMLElement | null = null;
        let bestD = Infinity;
        for (const el of items) {
          if (el === cur) continue;
          const r = el.getBoundingClientRect();
          const dx = r.left + r.width / 2 - (r0.left + r0.width / 2);
          const dy = r.top + r.height / 2 - (r0.top + r0.height / 2);
          const ok = e.key === "ArrowLeft" ? dx < -5 : e.key === "ArrowRight" ? dx > 5 : e.key === "ArrowUp" ? dy < -5 : dy > 5;
          if (!ok) continue;
          const d = Math.hypot(dx, dy) + (e.key === "ArrowLeft" || e.key === "ArrowRight" ? Math.abs(dy) * 2 : Math.abs(dx) * 2);
          if (d < bestD) {
            bestD = d;
            best = el;
          }
        }
        best?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unlock, setScreen, pauseGame]);

  // focus first button when a menu appears (remote users)
  useEffect(() => {
    const id = window.setTimeout(() => {
      if ((screen === "play" || screen === "intro") && !paused) {
        (document.activeElement as HTMLElement | null)?.blur?.();
        return;
      }
      document.querySelector<HTMLElement>("[data-nav]")?.focus();
    }, 80);
    return () => window.clearTimeout(id);
  }, [screen, paused]);

  // ── main loop ──
  useEffect(() => {
    if (screen === "runner") return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const top = topRef.current!;
    const tctx = top.getContext("2d")!;
    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const S = st.current;
      // size
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const W = window.innerWidth;
      const H = window.innerHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      size.current = { W, H };
      if (top.width !== canvas.width || top.height !== canvas.height) {
        top.width = canvas.width;
        top.height = canvas.height;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      tctx.clearRect(0, 0, top.width, top.height);
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // bodies from this device's camera
      const v = videoRef.current;
      if (tracker.current && v && v.readyState >= 2) {
        const frame = tracker.current.tick(v, now, 1, false);
        void frame;
        const people = packPeople(tracker.current.people());
        if (people.length || now - bodies.lastData > 300) bodies.feed(people.map((p) => p.map((n) => (n < 0 ? -1 : n / 1000))), (v.videoWidth || 4) / (v.videoHeight || 3), W, H, now);
      }
      bodies.update(dt, now);
      const people = bodies.people;
      const real = bodies.bodies;

      S.phaseT += S.paused ? 0 : dt;
      const g = gameRef.current;
      ctx.save();
      if (fx.shake > 0) ctx.translate((Math.random() - 0.5) * fx.shake * 18, (Math.random() - 0.5) * fx.shake * 18);

      if ((S.screen === "intro" || S.screen === "play") && g) {
        if (S.screen === "intro") {
          background(ctx, g.theme, W, H, t);
          ctx.globalAlpha = 0.5;
          for (const p of people) drawAvatar(ctx, p, t);
          ctx.globalAlpha = 1;
          // demo card
          ctx.fillStyle = "rgba(255,255,255,0.22)";
          roundRect(ctx, W / 2 - H * 0.32, H * 0.28, H * 0.64, H * 0.5, 30);
          ctx.fill();
          g.demo(ctx, t, W, H);
          for (const p of people) drawHands(ctx, p, t);
          const cd = S.phaseT - INTRO;
          if (cd > 0) {
            const n = 3 - Math.floor(cd);
            const prev = 3 - Math.floor(cd - dt);
            if (n !== prev && n >= 1) audio.current?.beep(false);
            if (n >= 1) bigText(ctx, String(n), W / 2, H * 0.55, H * 0.35, "#ffd23c", 1 - (cd % 1) * 0.3);
            if (cd >= 3) {
              audio.current?.beep(true);
              fx.text(W / 2, H * 0.45, "GO!", "#5be37a", H * 0.22);
              setScreen("play");
            }
          }
        } else {
          const visible = real.length > 0 || people.some((p) => p.pointer);
          S.noBody = visible ? 0 : S.noBody + dt;
          const waiting = S.noBody > 1.2;
          if (!S.paused && !waiting) {
            if (!g.untimed) S.left -= dt;
            g.update(dt, t, people, W, H, fx, audio.current ?? new AudioEngine(), S.left);
          }
          g.draw(ctx, t, people, W, H);
          if (S.left <= 0 && !g.untimed) finish();
        }
      } else {
        background(ctx, "home", W, H, t);
        for (const p of people) drawAvatar(ctx, p, t);
        for (const p of people) drawHands(ctx, p, t);
      }
      fx.update(dt);
      fx.draw(ctx);
      ctx.restore();

      // hand-hover selection on menus (Kinect-style); hands drawn above the menu cards
      const menu = S.screen === "home" || S.screen === "results" || S.screen === "setup" || S.paused;
      if (menu) for (const p of real) drawHands(tctx, p, t);
      // grace period after any screen change, so arms still moving from a round can't press anything
      const graceOver = S.phaseT > 2.5 || S.paused;
      if (menu && real.length && graceOver) {
        const els = Array.from(document.querySelectorAll<HTMLElement>("[data-hover]"));
        const touched = new Set<string>();
        for (const p of real) {
          for (const h of p.hands) {
            if (!h.ok) continue;
            // only a deliberate, fairly still hand counts — not a swipe passing through
            const steady = h.speed < Math.max(40, p.size) * 5;
            for (const el of els) {
              const r = el.getBoundingClientRect();
              if (h.x >= r.left && h.x <= r.right && h.y >= r.top && h.y <= r.bottom) {
                const id = el.dataset.hover!;
                touched.add(id);
                const v2 = (hover.current.get(id) ?? 0) + (steady ? dt / 2 : 0);
                hover.current.set(id, v2);
                // filling ring around the hand
                tctx.strokeStyle = "#ffd23c";
                tctx.lineWidth = 10;
                tctx.lineCap = "round";
                tctx.beginPath();
                tctx.arc(h.x, h.y, Math.max(40, p.size) * 0.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, v2));
                tctx.stroke();
                if (v2 >= 1) {
                  hover.current.clear();
                  el.click();
                }
              }
            }
          }
        }
        for (const [id, v2] of hover.current) if (!touched.has(id)) hover.current.set(id, Math.max(0, v2 - dt * 2));
        for (const el of els) el.style.setProperty("--p", String(Math.min(1, hover.current.get(el.dataset.hover!) ?? 0)));
      }

      // music
      // soundtrack: each game has its own song; it builds verse → chorus → final-seconds rush
      const inGame = (S.screen === "intro" || S.screen === "play") && g;
      const played = ROUND - S.left;
      audio.current?.kids({
        song: inGame ? GAME_INFO[g!.id].song : "menu",
        level: S.screen === "play" ? (g?.untimed ? 1 : S.left <= 10 ? 3 : played < 8 ? 1 : 2) : 0,
        muffle: S.paused || (S.screen === "play" && S.noBody > 1.2),
        on: S.screen !== "start",
      });

      if (now - hudAt > 120) {
        hudAt = now;
        setHud({
          score: g?.score ?? 0,
          left: Math.max(0, Math.ceil(S.left)),
          players: real.length,
          noBody: S.screen === "play" && S.noBody > 1.2,
          phone: Boolean(link.current?.live),
          camera: Boolean(tracker.current),
          count: S.screen === "intro" ? Math.max(0, INTRO - S.phaseT) : 0,
        });
      }
      (window as unknown as { __mrpReady?: boolean }).__mrpReady = true;
      (window as unknown as { __kids?: object }).__kids = {
        screen: () => S.screen,
        score: () => gameRef.current?.score ?? 0,
        players: () => bodies.bodies.length,
        setLeft: (n: number) => (S.left = n),
        code,
      };
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [screen === "runner", bodies, fx, finish, setScreen]);

  // pointer = a hand when there's no camera (touch screens, testing)
  const onPointer = (e: React.PointerEvent) => bodies.setPointer(e.clientX, e.clientY, e.buttons > 0, performance.now());

  // when a phone connects during setup, carry on to the chosen game
  useEffect(() => {
    if (screen === "setup" && hud.phone && st.current.pending) {
      say("Phone connected! Let's play!");
      beginGame(st.current.pending);
    }
  }, [screen, hud.phone, beginGame]);

  if (screen === "runner") {
    return <RunnerApp sharedRoom={code} onHome={() => setScreen("home")} />;
  }

  const best = loadBest();
  const sourceLabel = hud.phone ? "Phone camera connected" : hud.camera ? "Camera on" : "No camera yet";

  return (
    <div className="kids" onPointerMove={onPointer} onPointerDown={onPointer}>
      <canvas ref={canvasRef} className="kids-canvas" />
      <video ref={videoRef} className="cam-hidden" playsInline muted autoPlay />
      <canvas ref={topRef} className="kids-top" />

      {screen === "start" ? (
        <div className="k-start" onClick={() => { unlock(); setScreen("home"); say("Hi! Pick a game. Hold your hand over it, or press OK."); }}>
          <h1 className="k-logo">
            Motion<br />
            <span>Party</span>
          </h1>
          <button type="button" className="k-btn k-btn-big" data-nav autoFocus>
            Press OK to start
          </button>
          <p className="k-sub">Move your body to play · for kids and grown-ups</p>
        </div>
      ) : null}

      {screen === "home" ? (
        <div className="k-home">
          <div className="k-top">
            <h1 className="k-title">Motion Party</h1>
            <button type="button" className={`k-pill ${hud.phone || hud.camera ? "on" : ""}`} data-nav onClick={() => setScreen("setup")}>
              {sourceLabel}
              {hud.players ? ` · ${hud.players} player${hud.players > 1 ? "s" : ""}` : ""}
            </button>
          </div>
          <div className="k-cards">
            {GAME_ORDER.map((id) => (
              <button key={id} type="button" className={`k-card k-${id}`} data-nav data-hover={id} onClick={() => pick(id)}>
                <span className="k-card-art">
                  <CardArt id={id} />
                </span>
                <span className="k-card-title">{GAME_INFO[id].title}</span>
                <span className="k-card-sub">
                  Ages {GAME_INFO[id].age}
                  {best[id] ? ` · best ${best[id]}` : ""}
                </span>
                <span className="k-hover" />
              </button>
            ))}
            <button type="button" className="k-card k-runner" data-nav data-hover="runner" onClick={() => pick("runner")}>
              <span className="k-card-art">
                <CardArt id="runner" />
              </span>
              <span className="k-card-title">Runner</span>
              <span className="k-card-sub">Ages 7+</span>
              <span className="k-hover" />
            </button>
          </div>
          <p className="k-tip">✋ Hold your hand still over a game to start it — or use the remote</p>
        </div>
      ) : null}

      {screen === "setup" ? (
        <div className="k-panel-wrap">
          <div className="k-panel k-setup">
            <div>
              <h2 className="k-h2">Use a phone as the camera</h2>
              <ol className="k-steps">
                <li>Scan this code with a phone</li>
                <li>Stand the phone below the TV, facing you</li>
                <li>Step back so your whole body is on the phone screen</li>
              </ol>
              <p className="k-code">
                Code <b>{code}</b>
              </p>
              <p className={`k-status ${hud.phone ? "on" : ""}`}>{hud.phone ? "✓ Phone connected!" : "Waiting for the phone…"}</p>
              <div className="k-row">
                {typeof navigator !== "undefined" && "mediaDevices" in navigator ? (
                  <button type="button" className="k-btn" data-nav data-hover="cam" onClick={() => void startCamera()}>
                    Use this screen's camera
                    <span className="k-hover" />
                  </button>
                ) : null}
                <button type="button" className="k-btn k-btn-ghost" data-nav onClick={() => (st.current.pending ? beginGame(st.current.pending) : setScreen("home"))}>
                  {st.current.pending ? "Play with touch / mouse" : "Back"}
                </button>
              </div>
              {camError ? <p className="k-error">{camError}</p> : null}
            </div>
            <div className="k-qr">{qr ? <img src={qr} alt={`QR code for TV code ${code}`} /> : null}</div>
          </div>
        </div>
      ) : null}

      {screen === "intro" && game ? (
        <div className="k-intro">
          <h2 className="k-intro-title" style={{ color: GAME_INFO[game].color }}>
            {GAME_INFO[game].title}
          </h2>
          {hud.count > 0 ? <p className="k-intro-say">{GAME_INFO[game].instruction}</p> : null}
        </div>
      ) : null}

      {screen === "play" && game ? (
        <>
          <div className="k-hud">
            {gameRef.current?.untimed ? (
              <>
                <button type="button" className="k-menu-btn k-next" data-nav onClick={() => (gameRef.current as FunnyMirror | null)?.next()}>
                  ✨ New costume
                </button>
                <div style={{ flex: 1 }} />
              </>
            ) : (
              <>
                <div className="k-score">
                  <StarIcon /> {hud.score}
                </div>
                <div className="k-timer">
                  <span style={{ width: `${(hud.left / ROUND) * 100}%`, background: hud.left <= 10 ? "#ff8a2a" : "#5be37a" }} />
                  <b>{hud.left}</b>
                </div>
              </>
            )}
            <button type="button" className="k-menu-btn" data-nav onClick={() => pauseGame(true)}>
              ❚❚ Menu
            </button>
          </div>
          {hud.noBody ? (
            <div className="k-banner">
              <b>Step in front of the camera!</b>
              <span>The game waits for you</span>
            </div>
          ) : null}
        </>
      ) : null}

      {paused && (screen === "play" || screen === "intro") ? (
        <div className="k-panel-wrap">
          <div className="k-panel k-center">
            <h2 className="k-h2">Paused</h2>
            <div className="k-row">
              <button type="button" className="k-btn" data-nav data-hover="resume" onClick={() => pauseGame(false)}>
                ▶ Keep playing
                <span className="k-hover" />
              </button>
              <button type="button" className="k-btn k-btn-ghost" data-nav data-hover="menu" onClick={toMenu}>
                ⌂ Back to games
                <span className="k-hover" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {screen === "results" && game ? (
        <div className="k-panel-wrap">
          <div className="k-panel k-center k-results">
            <h2 className="k-h2">{result.stars >= 3 ? "Amazing!" : result.stars === 2 ? "Great job!" : result.stars === 1 ? "Well done!" : "Good try!"}</h2>
            <div className="k-stars">
              {[0, 1, 2].map((i) => (
                <span key={i} className={i < result.stars ? "got" : ""} style={{ animationDelay: `${0.3 + i * 0.35}s` }}>
                  <StarIcon />
                </span>
              ))}
            </div>
            <p className="k-big-score">
              {result.score} <small>points{result.best ? " · new best!" : ""}</small>
            </p>
            <div className="k-row">
              <button type="button" className="k-btn k-btn-big" data-nav data-hover="again" onClick={() => beginGame(game)}>
                Play again
                <span className="k-hover" />
              </button>
              <button type="button" className="k-btn k-btn-ghost" data-nav data-hover="games" onClick={() => setScreen("home")}>
                Other games
                <span className="k-hover" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
      <path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z" fill="currentColor" />
    </svg>
  );
}

function CardArt({ id }: { id: GameId | "runner" }) {
  if (id === "bubbles")
    return (
      <svg viewBox="0 0 120 90">
        <circle cx="40" cy="50" r="24" fill="rgba(255,255,255,.35)" stroke="#fff" strokeWidth="3" />
        <circle cx="82" cy="34" r="17" fill="rgba(255,255,255,.35)" stroke="#fff" strokeWidth="3" />
        <circle cx="86" cy="70" r="11" fill="rgba(255,220,90,.7)" stroke="#fff" strokeWidth="3" />
        <ellipse cx="32" cy="40" rx="7" ry="4" fill="#fff" transform="rotate(-35 32 40)" />
      </svg>
    );
  if (id === "fruit")
    return (
      <svg viewBox="0 0 120 90">
        <circle cx="45" cy="50" r="22" fill="#ff4d4d" />
        <path d="M45 28 l3 -10" stroke="#6b3d14" strokeWidth="4" />
        <ellipse cx="54" cy="22" rx="8" ry="4" fill="#3fbf4a" />
        <circle cx="85" cy="58" r="17" fill="#ffab2e" />
        <path d="M20 80 L104 18" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".85" />
      </svg>
    );
  if (id === "mirror")
    return (
      <svg viewBox="0 0 120 90">
        <ellipse cx="60" cy="47" rx="36" ry="40" fill="rgba(255,255,255,.25)" stroke="#fff" strokeWidth="4" />
        <path d="M44 30 l6 -12 l10 9 l10 -9 l6 12 z" fill="#ffd23c" />
        <circle cx="60" cy="46" r="13" fill="#ffd9b8" />
        <circle cx="55" cy="44" r="2.5" fill="#2a1f3d" />
        <circle cx="65" cy="44" r="2.5" fill="#2a1f3d" />
        <path d="M54 51 q6 5 12 0" stroke="#2a1f3d" strokeWidth="2.5" fill="none" />
        <path d="M96 16 l3 7 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1z" fill="#fff" />
      </svg>
    );
  if (id === "moles")
    return (
      <svg viewBox="0 0 120 90">
        <ellipse cx="60" cy="74" rx="40" ry="11" fill="#5b3a1a" />
        <ellipse cx="60" cy="52" rx="20" ry="22" fill="#8b5a3c" />
        <ellipse cx="60" cy="60" rx="12" ry="10" fill="#d9b08c" />
        <circle cx="53" cy="46" r="3" fill="#1d1030" />
        <circle cx="67" cy="46" r="3" fill="#1d1030" />
        <ellipse cx="60" cy="53" rx="4" ry="3" fill="#ff7aa8" />
        <ellipse cx="60" cy="78" rx="40" ry="7" fill="#8a5a2b" />
        <circle cx="96" cy="22" r="10" fill="#fff" />
      </svg>
    );
  if (id === "dance")
    return (
      <svg viewBox="0 0 120 90">
        <circle cx="32" cy="30" r="13" fill="#ff5ca8" />
        <circle cx="32" cy="30" r="22" fill="none" stroke="#fff" strokeWidth="3" />
        <circle cx="88" cy="30" r="13" fill="#3cc8ff" />
        <circle cx="60" cy="68" r="13" fill="#ffd23c" />
        <path d="M54 14 v18 a5 5 0 1 1 -3 -4 v-14 h12 v4z" fill="#fff" />
      </svg>
    );
  if (id === "goalie")
    return (
      <svg viewBox="0 0 120 90">
        <path d="M14 82 V16 H106 V82" fill="none" stroke="#fff" strokeWidth="6" />
        <path d="M14 30 H106 M14 46 H106 M14 62 H106 M36 16 V82 M60 16 V82 M84 16 V82" stroke="rgba(255,255,255,.3)" strokeWidth="2" />
        <circle cx="74" cy="50" r="15" fill="#fff" stroke="#1d1030" strokeWidth="2" />
        <path d="M74 42 l6 4 -2 7 h-8 l-2 -7z" fill="#1d1030" />
      </svg>
    );
  if (id === "copy")
    return (
      <svg viewBox="0 0 120 90" stroke="#fff" strokeWidth="7" strokeLinecap="round" fill="none">
        <circle cx="60" cy="18" r="9" fill="#fff" stroke="none" />
        <path d="M60 30 L60 58 M60 34 L36 14 M60 34 L84 14 M60 58 L42 84 M60 58 L78 84" />
      </svg>
    );
  return (
    <svg viewBox="0 0 120 90">
      <path d="M10 85 L50 30 L70 30 L110 85 Z" fill="rgba(255,255,255,.25)" />
      <path d="M58 30 L58 85" stroke="#fff" strokeWidth="3" strokeDasharray="6 6" />
      <circle cx="60" cy="52" r="8" fill="#fff" />
      <path d="M60 60 L60 74 M60 64 L50 70 M60 64 L70 58 M60 74 L52 84 M60 74 L68 84" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bigText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, scale: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = `800 ${Math.round(size)}px Syne, Outfit, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "rgba(40,10,70,0.7)";
  ctx.strokeText(s, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(s, 0, 0);
  ctx.restore();
}
