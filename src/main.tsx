import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

// Auto-recover cleanly if a live deploy invalidates a lazy-loaded JS chunk in an open browser tab
window.addEventListener("vite:preloadError", (event) => {
  try {
    const key = "ephemeris:chunk-reload-ts";
    const lastTs = Number(window.sessionStorage.getItem(key) ?? "0");
    if (!Number.isFinite(lastTs) || Date.now() - lastTs > 15_000) {
      event.preventDefault();
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    // Ignore storage errors and allow default handling
  }
});

interface ErrorBoundaryState {
  hasError: boolean;
}

class ObservatoryErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error("[Ephemeris] Unhandled UI boundary error:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[#03050a] px-6 text-center text-[#eaf2ff]">
          <h1 className="text-lg font-medium">Ephemeris Observatory</h1>
          <p className="max-w-md text-sm text-[#9fb2cc]">
            A rendering module encountered an unexpected error. Reload to restore the observatory session.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm hover:bg-white/15"
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ObservatoryErrorBoundary>
      <App />
    </ObservatoryErrorBoundary>
  </React.StrictMode>,
);
