import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import {
  Activity,
  CalendarDays,
  Camera,
  GraduationCap,
  Coins as CoinsIcon,
  Download,
  Gamepad2,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Shirt,
  Smartphone,
  Target,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { mountGame, type GameHandle, type RemoteInput } from "@/game3d/engine";
import { mountSprint } from "@/game/sprint";
import { INITIAL_HUD, type Hud, type Quality, type Settings } from "@/game/types";
import { getSave, commitSave, missionText, SKINS, streak, lastDays, type SaveData } from "@/game/save";
import { RoomBus } from "@/lib/bus";
import { PhonePad } from "@/components/phone-pad";
import { PoseOverlay, FRAMING_TEXT } from "@/components/pose-overlay";
import { useInstallPrompt, useWakeLock, isTouch } from "@/lib/device";

const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeCode(): string {
  let s = "";
  for (let i = 0; i < 4; i += 1) s += ALPH[Math.floor(Math.random() * ALPH.length)];
  return s;
}

type Panel = null | "missions" | "shop" | "options" | "howto" | "phone" | "fitness";
type Mode = "runner" | "sprint";

function useSave(): [SaveData, () => void] {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener("mrp-save", on);
    return () => window.removeEventListener("mrp-save", on);
  }, []);
  return [getSave(), () => setTick((t) => t + 1)];
}

export function RunnerApp({ room = "", sharedRoom, onHome }: { room?: string; sharedRoom?: string; onHome?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const gameRef = useRef<GameHandle | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [pad, setPad] = useState(room.length === 4);
  const [mode, setMode] = useState<Mode>("runner");
  const [panel, setPanel] = useState<Panel>(null);
  const [hostCode, setHostCode] = useState<string | null>(sharedRoom ?? null);
  const [qr, setQr] = useState("");
  const [phoneLink, setPhoneLink] = useState<"wait" | "live" | "down">("wait");
  const [save] = useSave();
  const install = useInstallPrompt();
  const touch = isTouch();

  useWakeLock(hud.phase === "play" || hud.phase === "countdown" || hud.phase === "calibrate" || hostCode !== null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !video || pad) return;
    const game = mode === "runner" ? mountGame(canvas, video, setHud) : mountSprint(canvas, video, setHud);
    gameRef.current = game;
    setSettings(game.getSettings());
    return () => {
      game.destroy();
      gameRef.current = null;
    };
  }, [pad, mode, video]);

  useEffect(() => {
    if (!hostCode || pad) return;
    const relay = new URLSearchParams(window.location.search).get("relay");
    const url = `${window.location.origin}${import.meta.env.BASE_URL}?room=${hostCode}${relay ? `&relay=${encodeURIComponent(relay)}` : ""}`;
    void QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#07090d", light: "#eef3ea" } }).then(setQr);
    const bus = new RoomBus(
      hostCode.toLowerCase(),
      "tv",
      (msg: RemoteInput) => {
        setPhoneLink((prev) => {
          if (prev !== "live") setPanel((p) => (p === "phone" ? null : p));
          return "live";
        });
        gameRef.current?.playFromPhone(msg);
      },
      (status) => {
        if (status === "down") setPhoneLink("down");
      },
    );
    bus.start();
    return () => {
      bus.close();
      gameRef.current?.setRemote(null);
    };
  }, [hostCode, pad, mode]);

  const getDebug = useCallback(() => gameRef.current?.getDebug() ?? null, []);

  if (pad) return <PhonePad initialCode={room} onClose={() => setPad(false)} />;

  const g = () => gameRef.current;
  const phase = hud.phase;
  const inRun = phase === "play" || phase === "countdown";
  const camMode = hud.tracking !== "off";
  const remoteMode = hostCode !== null && phoneLink === "live";

  const fillScreen = () => {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
    else void document.exitFullscreen?.();
  };

  const openPhoneLink = () => {
    setPhoneLink("wait");
    setHostCode(sharedRoom ?? makeCode());
    setPanel("phone");
  };

  return (
    <div className="app-fill overflow-hidden bg-ink text-paper">
      <div
        className="stage"
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (!swipe.current) return;
          const dx = e.clientX - swipe.current.x;
          const dy = e.clientY - swipe.current.y;
          swipe.current = null;
          g()?.pointer(dx, dy);
        }}
      >
        <canvas key={mode} ref={canvasRef} className="h-full w-full block" aria-label={mode === "runner" ? "Motion Runner track" : "Spot Sprint"} />
        <video ref={setVideo} playsInline muted autoPlay className="cam-hidden" />
      </div>

      {/* Toasts */}
      <div className="toasts" aria-live="polite">
        {(inRun ? hud.toasts : []).map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`}>
            <span className="toast-text">{t.text}</span>
            {t.sub ? <span className="toast-sub">{t.sub}</span> : null}
          </div>
        ))}
      </div>

      {/* In-run HUD */}
      {mode === "runner" && (inRun || phase === "pause") ? (
        <>
          <header className="hud-top tv-safe">
            <div>
              <div className="score">{hud.score.toLocaleString()}</div>
              <div className="hud-row">
                <span className={`mult ${hud.surge > 0 ? "mult-hot" : ""}`}>×{hud.multiplier}</span>
                <span className="muted">{hud.distance} m · {hud.tier}</span>
              </div>
            </div>
            <div className="hud-right">
              <div className="coins">
                <span className="coin-dot" />
                {hud.coinsRun}
              </div>
              <button type="button" aria-label="Pause" className="btn-icon" onClick={() => g()?.pause()}>
                <Pause size={22} />
              </button>
            </div>
          </header>
          <div className="powerups tv-safe">
            {hud.shield ? <Power label="Shield" color="#7fe6ff" /> : null}
            {hud.magnet > 0 ? <Power label="Magnet" color="#ff4d4d" left={hud.magnet / 10} /> : null}
            {hud.surge > 0 ? <Power label="×2" color="#ff8a2a" left={hud.surge / 10} /> : null}
            {hud.jets > 0 ? <Power label="Jets" color="#d6ff3c" left={hud.jets / 6.5} /> : null}
            {hud.combo >= 2 ? <span className="combo">combo {hud.combo}</span> : null}
          </div>
          {hud.stumble > 0 ? <div className="vignette" style={{ opacity: Math.min(0.9, hud.stumble / 6) }} /> : null}
          {camMode && settings?.showCam !== false ? (
            <div className="pip">
              <PoseOverlay video={video} getDebug={getDebug} lane={getDebug()?.lane ?? null} className="pip-canvas" />
              <span className={`pip-dot ${hud.tracking === "live" ? "on" : ""}`} />
            </div>
          ) : null}
          {remoteMode ? <div className="pip pip-phone"><Smartphone size={18} /> Phone {hud.tracking === "live" ? "tracking" : "looking…"}</div> : null}
          {phase === "countdown" ? (
            <div className="countdown" key={Math.ceil(hud.countdown)}>
              {Math.max(1, Math.ceil(hud.countdown))}
            </div>
          ) : null}
          {hud.tutorial && phase === "play" ? (
            <div className={`tut ${hud.tutorial.wait ? "tut-wait" : ""}`}>
              <div className="tut-dots">
                {Array.from({ length: hud.tutorial.total }, (_, i) => (
                  <span key={i} className={i < hud.tutorial!.step ? "done" : i === hud.tutorial!.step ? "now" : ""} />
                ))}
              </div>
              <div className="tut-prompt">{hud.tutorial.prompt}</div>
              <div className="tut-sub">{hud.tutorial.sub}</div>
            </div>
          ) : null}
          {hud.daily ? <div className="daily-tag tv-safe">DAILY RUN</div> : null}
          {touch && phase === "play" && !camMode && !remoteMode && !hud.tutorial ? <p className="swipe-hint">Swipe to dodge · up to jump · down to slide</p> : null}
        </>
      ) : null}

      {/* Calibration */}
      {phase === "calibrate" ? (
        <Overlay>
          <div className="calib">
            {remoteMode ? (
              <div className="calib-phone">
                <Smartphone size={56} />
                <p className="kicker">PHONE IS WATCHING</p>
              </div>
            ) : (
              <PoseOverlay video={video} getDebug={getDebug} guide className="calib-cam" />
            )}
            <div className="calib-side">
              <p className="kicker">GET IN POSITION</p>
              <h2 className="title">{hud.calib >= 1 ? "Locked on." : FRAMING_TEXT[hud.framing] ?? "Step in front of the camera"}</h2>
              <Ring value={hud.calib} />
              <ul className="howto-list">
                <li><b>Jump</b> to clear hurdles</li>
                <li><b>Crouch</b> to slide under beams</li>
                <li><b>Step or lean</b> left and right to switch lanes</li>
                <li><b>Raise both hands</b> to restart or resume</li>
              </ul>
              <p className="muted small">Stand 2–3 m back with your whole body in view. Nothing leaves your device.</p>
              <div className="row">
                <button type="button" className="btn" onClick={() => g()?.calibrate()}>
                  <RotateCcw size={18} /> Re-scan
                </button>
                <button type="button" className="btn" onClick={() => g()?.menu()}>
                  Back
                </button>
              </div>
            </div>
          </div>
        </Overlay>
      ) : null}

      {/* Pause */}
      {phase === "pause" && settings ? (
        <Overlay>
          <div className="panel">
            <p className="kicker">PAUSED</p>
            <h2 className="title">{hud.status === "Step back into view" ? "Step back into view" : "Take a breath."}</h2>
            {camMode ? <p className="muted">Raise both hands to resume{hud.armsHold > 0 ? ` · ${Math.round(hud.armsHold * 100)}%` : ""}</p> : null}
            <div className="row">
              <button type="button" className="btn btn-volt" onClick={() => g()?.resume()}>
                <Play size={18} /> Resume
              </button>
              <button type="button" className="btn" onClick={() => g()?.restart()}>
                <RotateCcw size={18} /> Restart
              </button>
              <button type="button" className="btn" onClick={() => g()?.menu()}>
                Menu
              </button>
            </div>
            <Options settings={settings} onChange={setSettings} game={g()} compact />
          </div>
        </Overlay>
      ) : null}

      {/* Game over */}
      {phase === "over" && mode === "runner" ? (
        <Overlay>
          <div className="panel over">
            <div className="over-main">
              <p className="kicker warn">{hud.wreck || "WRECKED"}</p>
              <h2 className="title">{hud.daily ? (hud.score >= hud.dailyBest ? "Daily best!" : "Daily run") : hud.newBest ? "New best!" : "Run over"}</h2>
              <div className="big">{hud.score.toLocaleString()}</div>
              <div className="stats">
                <Stat label="Distance" value={`${hud.distance} m`} />
                <Stat label="Coins" value={`${hud.coinsRun}`} />
                <Stat label="Close calls" value={`${hud.near}`} />
                <Stat label="Jumps" value={`${hud.runStats.jumps}`} />
                <Stat label="Slides" value={`${hud.runStats.ducks}`} />
                <Stat label={hud.daily ? "Today's best" : "Best"} value={(hud.daily ? hud.dailyBest : hud.best).toLocaleString()} />
              </div>
              {hud.body && hud.fit.seconds > 5 ? (
                <div className="workout">
                  <Activity size={18} />
                  <span>
                    <b>≈{Math.round(hud.fit.kcal)} kcal</b> · {(hud.fit.seconds / 60).toFixed(1)} min active · {hud.fit.jumps} jumps · {hud.fit.squats} squats · {hud.fit.steps} side steps
                  </span>
                </div>
              ) : null}
            </div>
            <div className="over-side">
              <p className="kicker">MISSIONS · LEVEL {hud.level}</p>
              <Missions save={save} />
              <div className="row">
                <button type="button" className="btn btn-volt" onClick={() => g()?.restart()} autoFocus>
                  <RotateCcw size={18} /> Run again
                </button>
                {hud.canContinue ? (
                  <button type="button" className="btn btn-coin" onClick={() => g()?.continueRun()}>
                    <span className="coin-dot" /> Continue · {hud.continueCost}
                  </button>
                ) : null}
                <button type="button" className="btn" onClick={() => g()?.menu()}>
                  Menu
                </button>
              </div>
              {camMode || remoteMode ? (
                <p className="muted small">Or raise both hands{hud.armsHold > 0 ? ` · ${Math.round(hud.armsHold * 100)}%` : ""}</p>
              ) : null}
            </div>
          </div>
        </Overlay>
      ) : null}

      {/* Sprint end screen */}
      {phase === "over" && mode === "sprint" ? (
        <Overlay>
          <div className="panel">
            <p className="kicker">ROUND OVER</p>
            <h2 className="title">{hud.newBest ? "New best" : hud.wreck || "That's the round"}</h2>
            <div className="big">{hud.score}</div>
            <div className="row">
              <button type="button" className="btn btn-volt" onClick={() => g()?.restart()}>Again</button>
              <button type="button" className="btn" onClick={() => setMode("runner")}>Back to Runner</button>
            </div>
          </div>
        </Overlay>
      ) : null}

      {/* Main menu */}
      {phase === "menu" || phase === "boot" ? (
        <div className={`menu-wrap tv-safe${mode === "sprint" ? " solid" : ""}`}>
          <div className="menu-top">
            <div className="chips">
              <span className="chip"><Trophy size={15} /> {save.bestScore.toLocaleString()}</span>
              <span className="chip"><span className="coin-dot" /> {save.coins.toLocaleString()}</span>
              <span className="chip">Lv {save.level} · ×{save.level}</span>
            </div>
            <div className="row">
              {onHome ? (
                <button type="button" className="btn btn-sm" onClick={onHome}>
                  ← All games
                </button>
              ) : null}
              {install.canInstall ? (
                <button type="button" className="btn btn-sm" onClick={install.install}>
                  <Download size={16} /> Install app
                </button>
              ) : null}
              <button type="button" aria-label="Full screen" className="btn-icon" onClick={fillScreen}>
                <Maximize size={20} />
              </button>
            </div>
          </div>

          {mode === "runner" ? (
            <section className="menu">
              <p className="kicker">YOUR BODY IS THE CONTROLLER</p>
              <h1 className="logo">
                MOTION<br />
                <span>RUNNER</span>
              </h1>
              {hud.bootError ? <p className="warn">{hud.bootError}</p> : null}
              <div className="menu-actions">
                <button type="button" className="btn btn-volt btn-lg" disabled={phase === "boot"} onClick={() => g()?.startLocalCamera()} autoFocus>
                  <Camera size={22} /> {phase === "boot" ? hud.status : "Play with camera"}
                </button>
                <button type="button" className="btn btn-lg" onClick={openPhoneLink}>
                  <Smartphone size={22} /> Phone as camera
                </button>
                <button type="button" className="btn btn-lg" onClick={() => g()?.startLocalPlay()}>
                  <Gamepad2 size={22} /> Keys · remote · pad
                </button>
              </div>
              <div className="menu-tiles">
                <Tile icon={<CalendarDays size={20} />} label="Daily run" sub={save.daily.best ? `Today ${save.daily.best.toLocaleString()}` : "Same course for all"} onClick={() => g()?.startDaily()} />
                <Tile icon={<Target size={20} />} label="Missions" sub={`${save.missions.filter((m) => m.done).length}/3 done`} onClick={() => setPanel("missions")} />
                <Tile icon={<Activity size={20} />} label="Fitness" sub={streak(save.fitness) ? `${streak(save.fitness)}-day streak` : "Track workouts"} onClick={() => setPanel("fitness")} />
                <Tile icon={<Shirt size={20} />} label="Runners" sub={`${save.skins.length}/${SKINS.length} owned`} onClick={() => setPanel("shop")} />
                <Tile icon={<GraduationCap size={20} />} label="Tutorial" sub="Learn the moves" onClick={() => g()?.startTutorial()} />
                <Tile icon={<Users size={20} />} label="Party" sub="Spot Sprint" onClick={() => setMode("sprint")} />
                <Tile icon={<Settings2 size={20} />} label="Options" sub="Sound, tracking" onClick={() => setPanel("options")} />
              </div>
              <button type="button" className="linkish" onClick={() => setPad(true)}>
                I'm on my phone and have a TV code
              </button>
            </section>
          ) : (
            <section className="menu">
              <p className="kicker">PARTY MODE</p>
              <h1 className="logo">
                SPOT<br />
                <span>SPRINT</span>
              </h1>
              <p className="lede">Run on the spot for 20 seconds. Fastest knees win. Two players can go side by side.</p>
              <div className="menu-actions">
                <button type="button" className="btn btn-volt btn-lg" onClick={() => g()?.startLocalCamera()}>
                  <Camera size={22} /> Use this camera
                </button>
                <button type="button" className="btn btn-lg" onClick={openPhoneLink}>
                  <Smartphone size={22} /> Phone as camera
                </button>
                <button type="button" className="btn btn-lg" onClick={() => setMode("runner")}>
                  Back to Runner
                </button>
              </div>
            </section>
          )}
          {install.ios ? <p className="muted small center">On iPhone: Share → Add to Home Screen to install.</p> : null}
        </div>
      ) : null}

      {/* Panels */}
      {panel && (phase === "menu" || phase === "boot" || panel === "phone") ? (
        <Overlay onClose={() => { setPanel(null); if (panel === "phone" && phoneLink !== "live" && !sharedRoom) setHostCode(null); }}>
          <div className="panel wide">
            <button type="button" aria-label="Close" className="btn-icon close" onClick={() => { setPanel(null); if (panel === "phone" && phoneLink !== "live" && !sharedRoom) setHostCode(null); }}>
              <X size={20} />
            </button>
            {panel === "missions" ? (
              <>
                <p className="kicker">LEVEL {save.level}</p>
                <h2 className="title">Missions</h2>
                <p className="muted">Finish all three to level up. Each level raises your score multiplier.</p>
                <Missions save={save} />
              </>
            ) : null}
            {panel === "shop" ? <Shop onPick={() => g()?.refreshSkin()} /> : null}
            {panel === "fitness" ? <FitnessPanel /> : null}
            {panel === "options" && settings ? <Options settings={settings} onChange={setSettings} game={g()} /> : null}
            {panel === "phone" && hostCode ? (
              <div className="pair">
                <div>
                  <p className="kicker">{phoneLink === "live" ? "PHONE CONNECTED" : "SCAN WITH YOUR PHONE"}</p>
                  <h2 className="title">Phone as camera</h2>
                  <ol className="howto-list">
                    <li>Scan the code, or open this site on the phone and enter <b>{hostCode}</b>.</li>
                    <li>Prop the phone up below the TV, facing you.</li>
                    <li>Step back until your whole body is on the phone screen.</li>
                  </ol>
                  {phoneLink === "down" ? <p className="warn">Can't reach the relay. Check the internet connection, then try again.</p> : null}
                  {phoneLink === "live" ? (
                    <button type="button" className="btn btn-volt" onClick={() => setPanel(null)}>
                      Continue
                    </button>
                  ) : null}
                </div>
                <div className="qr">
                  {qr ? <img src={qr} alt={`QR code for room ${hostCode}`} /> : null}
                  <p className="code">{hostCode}</p>
                </div>
              </div>
            ) : null}
          </div>
        </Overlay>
      ) : null}
    </div>
  );
}

function Overlay({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <section
      className="overlay"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </section>
  );
}

function Tile({ icon, label, sub, onClick }: { icon: ReactNode; label: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" className="tile" onClick={onClick}>
      {icon}
      <span className="tile-label">{label}</span>
      <span className="tile-sub">{sub}</span>
    </button>
  );
}

function Power({ label, color, left }: { label: string; color: string; left?: number }) {
  return (
    <span className="power" style={{ borderColor: color, color }}>
      {label}
      {left !== undefined ? <span className="power-bar" style={{ width: `${Math.max(0, Math.min(1, left)) * 100}%`, background: color }} /> : null}
    </span>
  );
}

function Ring({ value }: { value: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <svg className="calib-ring" viewBox="0 0 80 80" aria-label={`Calibration ${Math.round(value * 100)}%`}>
      <circle cx="40" cy="40" r={r} stroke="rgba(255,255,255,0.12)" strokeWidth="6" fill="none" />
      <circle cx="40" cy="40" r={r} stroke="#d6ff3c" strokeWidth="6" fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - value)} strokeLinecap="round" transform="rotate(-90 40 40)" />
      <text x="40" y="46" textAnchor="middle" fill="#eef3ea" fontSize="18" fontWeight="700">{Math.round(value * 100)}%</text>
    </svg>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

function Missions({ save }: { save: SaveData }) {
  return (
    <ul className="missions">
      {save.missions.map((m, i) => (
        <li key={i} className={m.done ? "done" : ""}>
          <span className="mcheck">{m.done ? "✓" : i + 1}</span>
          <span className="mtext">{missionText(m)}</span>
          <span className="mprog">
            <span style={{ width: `${Math.min(1, m.progress / m.target) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Shop({ onPick }: { onPick: () => void }) {
  const [save, bump] = useSave();
  return (
    <>
      <p className="kicker">
        <CoinsIcon size={14} /> {save.coins.toLocaleString()} COINS
      </p>
      <h2 className="title">Runners</h2>
      <div className="skins">
        {SKINS.map((s) => {
          const owned = save.skins.includes(s.id);
          const active = save.skin === s.id;
          const afford = save.coins >= s.cost;
          const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
          return (
            <button
              key={s.id}
              type="button"
              className={`skin ${active ? "active" : ""}`}
              disabled={!owned && !afford}
              onClick={() => {
                if (!owned) {
                  if (!afford) return;
                  save.coins -= s.cost;
                  save.skins.push(s.id);
                }
                save.skin = s.id;
                commitSave();
                bump();
                onPick();
              }}
            >
              <span className="swatch" style={{ background: `linear-gradient(135deg, ${hex(s.suit)} 55%, ${hex(s.accent)} 55%)` }} />
              <span className="skin-name">{s.name}</span>
              <span className="skin-cost">{active ? "Running" : owned ? "Select" : `${s.cost.toLocaleString()} coins`}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function Options({ settings, onChange, game, compact = false }: { settings: Settings; onChange: (s: Settings) => void; game: GameHandle | null; compact?: boolean }) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const qualities: Quality[] = ["auto", "low", "medium", "high"];
  return (
    <div className={compact ? "options compact" : "options"}>
      {!compact ? <h2 className="title">Options</h2> : null}
      <Slider label="Motion sensitivity" min={0.6} max={1.6} value={settings.sensitivity} onChange={(v) => { set({ sensitivity: v }); game?.setSensitivity(v); }} />
      <Slider label="Music" value={settings.music} onChange={(v) => { set({ music: v }); game?.setMusic(v); }} />
      <Slider label="Effects" value={settings.sfx} onChange={(v) => { set({ sfx: v }); game?.setSfx(v); }} />
      <Slider label="Screen shake" value={settings.shake} onChange={(v) => { set({ shake: v }); game?.setShake(v); }} />
      <div className="opt-row">
        <span>Graphics</span>
        <div className="seg">
          {qualities.map((q) => (
            <button key={q} type="button" className={settings.quality === q ? "on" : ""} onClick={() => { set({ quality: q }); game?.setQuality(q); }}>
              {q}
            </button>
          ))}
        </div>
      </div>
      <label className="opt-row">
        <span>Show camera in game</span>
        <input type="checkbox" checked={settings.showCam} onChange={(e) => { set({ showCam: e.target.checked }); game?.setShowCam(e.target.checked); }} />
      </label>
      <label className="opt-row">
        <span>Swap left and right</span>
        <input type="checkbox" checked={settings.invertLean} onChange={(e) => { set({ invertLean: e.target.checked }); game?.setInvert(e.target.checked); }} />
      </label>
      <MotionProfileRow game={game} />
      <div className="row">
        <button type="button" className="btn" onClick={() => game?.calibrate()}>
          <RotateCcw size={18} /> Recalibrate body
        </button>
        <button type="button" className="btn" onClick={() => game?.resetMotion()}>
          Reset motion learning
        </button>
      </div>
    </div>
  );
}

function Slider({ label, value, onChange, min = 0, max = 1 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <label className="opt-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function MotionProfileRow({ game }: { game: GameHandle | null }) {
  const p = game?.getDebug()?.profile;
  if (!p || p.samples < 3) return <p className="muted small">Motion learning: watches your moves and tunes jump, crouch and lean detection to you as you play.</p>;
  const word = (v: number) => (v < 0.9 ? "smaller" : v > 1.1 ? "bigger" : "average");
  return (
    <p className="muted small">
      Tuned to you — jumps {word(p.jump)} (×{p.jump.toFixed(2)}), crouches {word(p.duck)} (×{p.duck.toFixed(2)}), leans {word(p.lane)} (×{p.lane.toFixed(2)}).
    </p>
  );
}

function FitnessPanel() {
  const [save, bump] = useSave();
  const f = save.fitness;
  const days = lastDays(f, 7);
  const todayStats = days[days.length - 1]!.stats;
  const maxMin = Math.max(5, ...days.map((d) => d.stats.min));
  const week = days.reduce((a, d) => ({ min: a.min + d.stats.min, kcal: a.kcal + d.stats.kcal }), { min: 0, kcal: 0 });
  return (
    <>
      <p className="kicker">{streak(f) ? `${streak(f)}-DAY STREAK` : "START A STREAK TODAY"}</p>
      <h2 className="title">Fitness</h2>
      <div className="stats">
        <Stat label="Today" value={`${todayStats.min.toFixed(1)} min`} />
        <Stat label="Burned today" value={`≈${Math.round(todayStats.kcal)} kcal`} />
        <Stat label="Jumps · squats" value={`${todayStats.jumps} · ${todayStats.squats}`} />
        <Stat label="This week" value={`${week.min.toFixed(0)} min`} />
        <Stat label="Week burn" value={`≈${Math.round(week.kcal)} kcal`} />
        <Stat label="Streak" value={`${streak(f)} days`} />
      </div>
      <div className="week" aria-label="Active minutes, last 7 days">
        {days.map((d) => (
          <div key={d.date} className="week-col">
            <span className="week-bar">
              <span style={{ height: `${(d.stats.min / maxMin) * 100}%` }} />
            </span>
            <span className="week-label">{d.label}</span>
          </div>
        ))}
      </div>
      <label className="opt-row">
        <span>Body weight for calorie estimate (kg)</span>
        <input
          type="number"
          className="num"
          min={25}
          max={200}
          value={f.weightKg}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (v >= 25 && v <= 200) {
              f.weightKg = v;
              commitSave();
              bump();
            }
          }}
        />
      </label>
      <p className="muted small">Counts camera and phone runs. Calories are an estimate based on activity level and body weight. Everything stays on this device.</p>
    </>
  );
}
