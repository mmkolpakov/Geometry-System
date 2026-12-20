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

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
