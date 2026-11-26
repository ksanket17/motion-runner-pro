import { useEffect, useState } from "react";

type WakeLockSentinelLike = { release: () => Promise<void> };

/** Keep the screen awake while `on` is true (TV and phone both dim otherwise). */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };
    if (!nav.wakeLock) return;
    let lock: WakeLockSentinelLike | null = null;
    let dead = false;
    const grab = () => {
      nav.wakeLock
        ?.request("screen")
        .then((l) => {
          if (dead) void l.release();
          else lock = l;
        })
        .catch(() => {});
    };
    grab();
    const onVis = () => {
      if (document.visibilityState === "visible") grab();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Exposes the browser's "install app" prompt when it's available. */
export function useInstallPrompt(): { canInstall: boolean; install: () => void; ios: boolean } {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const standalone =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches ||
      window.matchMedia?.("(display-mode: fullscreen)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone;
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", on);
    const done = () => setEvt(null);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", on);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  return {
    canInstall: Boolean(evt) && !standalone,
    ios,
    install: () => {
      if (!evt) return;
      void evt.prompt();
      void evt.userChoice.finally(() => setEvt(null));
    },
  };
}

export const isTouch = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
