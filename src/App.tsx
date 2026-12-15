import { useEffect, useRef, useState } from "react";
import { UI_STRINGS } from "./content/uiStrings";
import { computePhotoidImpact, computeTimeDilation } from "./domain/sagaPhysics";
import { cosmicAudio, type PulseSoundKind } from "./engine/cosmicAudio";
import { ObservatoryEngine } from "./engine/ObservatoryEngine";
import type { ScreenLabel } from "./engine/types";
import { usePhysicsWorker } from "./hooks/usePhysicsWorker";
import {
  serializeObservatoryQuery,
  useObservatoryStore,
  type CatalogMeta,
  type LandmarkStar,
  type ObservatoryState,
  type OrbitalCatalog,
  type SpacecraftEntry,
} from "./state/observatoryStore";
import { ObservatoryHUD } from "./ui/ObservatoryHUD";

interface HudBounds {
  inspectorRight: number;
  headerBottom: number;
  footerTop: number;
}

function measureHudBounds(vw: number, vh: number, st: ObservatoryState): HudBounds {
  if (st.hudCollapsed || vw < 768) {
    return { inspectorRight: 0, headerBottom: 60, footerTop: vh - 68 };
  }
  const inspector = document.querySelector<HTMLElement>('[data-hud-role="inspector"]');
  const header = document.querySelector<HTMLElement>('[data-hud-role="topbar"]');
  const footer = document.querySelector<HTMLElement>('[data-hud-role="footer"]');
  const inspectorRight = inspector
    ? Math.ceil(inspector.getBoundingClientRect().right) + 56
    : 480;
  const headerBottom = header
    ? Math.ceil(header.getBoundingClientRect().bottom) + 12
    : 64;
  const footerTop = footer
    ? Math.floor(footer.getBoundingClientRect().top) - 14
    : vh - 72;
  return { inspectorRight, headerBottom, footerTop };
}

let lastBraaamMs = 0;

function maybeTriggerClimaxBraaam(key: string): void {
  const now = performance.now();
  if (now - lastBraaamMs < 4500) return;
  lastBraaamMs = now;
  if (key) cosmicAudio.triggerPulse("braaam");
}

let prevClimaxKey = "";

function syncAudioFromState(state: ObservatoryState): void {
  let dilationFactor = 1;
  let tension = 0.28;
  let climaxKey = "";

  if (state.act === "three-suns") {
    tension = state.triplePreset === "chaotic" ? 0.68 : 0.44;
  } else if (state.act === "surface-sky") {
    tension = surfaceTension(state);
  } else if (state.act === "droplet-qcd") {
    if (state.dropletView === "pasta") {
      tension = 0.65;
    } else if (state.dropletScenario === "battle" || state.dropletScenario === "swordholder") {
      tension = 0.86;
      climaxKey = `droplet-${state.dropletScenario}`;
    } else {
      tension = 0.35;
    }
  } else if (state.act === "photoid-time") {
    const massKg = Math.pow(10, state.photoidMassExp);
    const impact = computePhotoidImpact(massKg, state.photoidSpeedNines);
    const dil = computeTimeDilation(state.photoidSpeedNines, state.dilationRsRatio);
    dilationFactor = 1 / Math.max(1e-6, dil.properTimeRate);
    tension = Math.min(1, Math.log10(impact.gamma + 1) / 7 + state.dilationRsRatio * 0.45);
    if (impact.canUnbindSun) climaxKey = "photoid-unbind";
  } else if (state.act === "dimensions") {
    tension = state.dimMode === "flatten2d" ? 0.25 + state.flattenProgress * 0.72 : 0.52;
    if (state.dimMode === "flatten2d" && state.flattenProgress > 0.65) {
      climaxKey = "dim-flatten";
    }
  } else if (state.act === "pocket-universe") {
    tension = 0.2 + state.pocketMassWithdrawnPct / 50;
  }

  cosmicAudio.update(state.act, tension, dilationFactor);
  if (climaxKey && climaxKey !== prevClimaxKey) {
    prevClimaxKey = climaxKey;
    maybeTriggerClimaxBraaam(climaxKey);
  } else if (!climaxKey) {
    prevClimaxKey = "";
  }
}

function surfaceTension(state: ObservatoryState): number {
  const teq = state.sim?.sky?.equilibriumTempK ?? 285;
  return teq > 340 || teq < 210 ? 0.78 : 0.48;
}

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const locale = useObservatoryStore((s) => s.locale);
  const physics = usePhysicsWorker();

  // Sync HTML lang attribute
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Subscribe to store outside React render cycle for URL sync & continuous audio modulation
  useEffect(() => {
    let lastQuery = "";
    const syncState = (st: ObservatoryState) => {
      const q = serializeObservatoryQuery(st);
      if (q !== lastQuery) {
        lastQuery = q;
        const target = q
          ? `?${q}${window.location.hash}`
          : `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState(null, "", target);
      }
      syncAudioFromState(st);
    };

    syncState(useObservatoryStore.getState());
    const unsub = useObservatoryStore.subscribe(syncState);
    return () => {
      unsub();
      cosmicAudio.dispose();
    };
  }, []);

  // Load pre-baked Gaia DR3 / NASA Exoplanet Archive / JPL Horizons metadata
  useEffect(() => {
    let cancelled = false;
    async function loadCatalogs() {
      try {
        const [metaRes, lmRes, scRes, orbRes] = await Promise.all([
          fetch("./data/catalog-meta.json"),
          fetch("./data/landmarks.json"),
          fetch("./data/spacecraft.json"),
          fetch("./data/orbitals.json"),
        ]);
        if (cancelled) return;
        const meta = (await metaRes.json()) as CatalogMeta;
        const lm = (await lmRes.json()) as { landmarks: LandmarkStar[] };
        const sc = (await scRes.json()) as { spacecraft: SpacecraftEntry[] };
        const st = useObservatoryStore.getState();
        st.setCatalogData(meta, lm.landmarks ?? [], sc.spacecraft ?? []);
        if (orbRes.ok) {
          const orb = (await orbRes.json()) as OrbitalCatalog;
          st.setOrbitals(orb);
        }
      } catch (err) {
        console.warn("[Kontur] Catalog load fallback:", err);
      }
    }
    void loadCatalogs();
    return () => {
      cancelled = true;
    };
  }, []);

  // Mount unified 100vw x 100vh 3D Observatory Engine + measured HUD occlusion for 3D labels
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let engine: ObservatoryEngine | null = null;
    let cachedBounds = measureHudBounds(
      window.innerWidth,
      window.innerHeight,
      useObservatoryStore.getState(),
    );

    const refreshBounds = () => {
      cachedBounds = measureHudBounds(
        window.innerWidth,
        window.innerHeight,
        useObservatoryStore.getState(),
      );
    };

    const hudResizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(refreshBounds) : null;
    const hudNodes = document.querySelectorAll<HTMLElement>("[data-hud-role]");
    hudNodes.forEach((n) => hudResizeObserver?.observe(n));
    window.addEventListener("resize", refreshBounds);
    const unsubLayout = useObservatoryStore.subscribe((next, prev) => {
      if (
        next.hudCollapsed !== prev.hudCollapsed ||
        next.depth !== prev.depth ||
        next.act !== prev.act ||
        next.locale !== prev.locale
      ) {
        requestAnimationFrame(refreshBounds);
      }
    });

    const renderLabels = (labels: ScreenLabel[]) => {
      const container = labelLayerRef.current;
      if (!container) return;
      const st = useObservatoryStore.getState();
      if (st.presentationMode || st.activeModal !== "none" || labels.length === 0) {
        if (container.childElementCount > 0) container.textContent = "";
        return;
      }

      const vw = window.innerWidth;
      const { inspectorRight, headerBottom, footerTop } = cachedBounds;

      const existing = new Map<string, HTMLElement>();
      for (const el of Array.from(container.children) as HTMLElement[]) {
        const id = el.dataset.lid;
        if (id) existing.set(id, el);
      }
      const seen = new Set<string>();
      const placed: { x: number; y: number }[] = [];

      const sorted = labels.slice().sort((a, b) => a.id.localeCompare(b.id));
      for (const lbl of sorted) {
        if (!lbl.visible) continue;
        if (
          inspectorRight > 0 &&
          lbl.x < inspectorRight &&
          lbl.y > headerBottom - 16 &&
          lbl.y < footerTop + 16
        ) {
          continue;
        }
        const lx = Math.max(48, Math.min(vw - 48, lbl.x));
        let ly = Math.max(headerBottom, Math.min(footerTop, lbl.y));

        for (let pass = 0; pass < 3; pass++) {
          let adjusted = false;
          for (const prev of placed) {
            if (Math.abs(lx - prev.x) < 135 && Math.abs(ly - prev.y) < 24) {
              ly = prev.y - 24;
              if (ly < headerBottom) ly = prev.y + 24;
              adjusted = true;
            }
          }
          if (!adjusted) break;
        }
        ly = Math.max(headerBottom, Math.min(footerTop, ly));

        placed.push({ x: lx, y: ly });
        seen.add(lbl.id);
        let el = existing.get(lbl.id);
        if (!el) {
          el = document.createElement("div");
          el.dataset.lid = lbl.id;
          el.className = "obs-label pointer-events-none absolute top-0 left-0 whitespace-nowrap";
          el.dataset.px = "-999";
          el.dataset.py = "-999";
          container.appendChild(el);
        }
        const prevX = Number(el.dataset.px);
        const prevY = Number(el.dataset.py);
        if (Math.abs(lx - prevX) > 0.75 || Math.abs(ly - prevY) > 0.75) {
          el.dataset.px = lx.toFixed(1);
          el.dataset.py = ly.toFixed(1);
          el.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
        el.dataset.accent = lbl.accent ? "true" : "false";
        const nextText = lbl.subtext ? `${lbl.text} · ${lbl.subtext}` : lbl.text;
        if (el.textContent !== nextText) el.textContent = nextText;
      }
      for (const [id, el] of existing) {
        if (!seen.has(id)) el.remove();
      }
    };

    try {
      engine = new ObservatoryEngine(host, renderLabels, () =>
        setWebglUnavailable(true),
      );
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }
    return () => {
      unsubLayout();
      window.removeEventListener("resize", refreshBounds);
      hudResizeObserver?.disconnect();
      engine?.dispose();
    };
  }, []);

  // Global keyboard shortcuts using layout-independent e.code
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const isTextInput =
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (tag === "INPUT" &&
          !["checkbox", "radio", "range", "button"].includes(
            (el as HTMLInputElement).type,
          ));
      if (isTextInput) return;

      const st = useObservatoryStore.getState();
      if (st.activeModal !== "none") {
        if (e.key === "Escape") st.closeModal();
        else if (e.code === "KeyM" && st.activeModal === "saga-map") st.closeModal();
        return;
      }

      if (e.key === "ArrowRight") st.stepAct(1);
      else if (e.key === "ArrowLeft") st.stepAct(-1);
      else if (e.key === "1") st.setDepth("L1");
      else if (e.key === "2") st.setDepth("L2");
      else if (e.key === "3") st.setDepth("L3");
      else if (e.code === "KeyH") st.togglePresentationMode();
      else if (e.code === "KeyM") st.toggleSagaMap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const ui = UI_STRINGS[locale];

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-canvas">
      <div
        ref={hostRef}
        data-testid="observatory-canvas"
        className="absolute inset-0 h-full w-full"
      />

      <div
        ref={labelLayerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      />

      {webglUnavailable && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center p-6">
          <div className="obs-panel max-w-md rounded-2xl p-5 text-center">
            <h2 className="font-editorial text-lg text-ink-primary">
              {ui.webglFallbackTitle}
            </h2>
            <p className="mt-2 text-xs text-ink-secondary">{ui.webglFallbackBody}</p>
          </div>
        </div>
      )}

      <ObservatoryHUD
        physics={physics}
        onPulseSound={(kind?: PulseSoundKind) => cosmicAudio.triggerPulse(kind)}
      />
    </main>
  );
}
