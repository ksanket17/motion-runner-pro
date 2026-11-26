import { StrictMode, Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { RunnerApp } from "@/components/runner-app";
import "./styles.css";

function roomFromUrl(): string {
  const raw = new URLSearchParams(window.location.search).get("room") ?? "";
  return raw.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase();
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="app-fill tv-safe" style={{ justifyContent: "center", gap: 16 }}>
        <p className="kicker warn">SOMETHING BROKE</p>
        <h1 className="title">Motion Runner hit an error.</h1>
        <p className="muted">{this.state.error.message}</p>
        <button type="button" className="btn btn-volt" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );
  }
}

// TV browsers (LG webOS, Samsung Tizen…) hold on to stale offline copies, so no service worker there —
// and remove any that an earlier version installed.
const isTV = /Web0S|webOS|Tizen|SMART-TV|SmartTV|NetCast|HbbTV|BRAVIA|AFT/i.test(navigator.userAgent);
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  if (isTV) {
    void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
    if ("caches" in window) void caches.keys().then((ks) => ks.forEach((k) => void caches.delete(k)));
  } else registerSW({ immediate: true });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary>
      <RunnerApp room={roomFromUrl()} />
    </Boundary>
  </StrictMode>,
);
