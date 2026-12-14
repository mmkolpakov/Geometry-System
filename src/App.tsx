import { useEffect, useRef, useState } from "react";
import { UI_STRINGS } from "./content/uiStrings";
import { CosmicAudioEngine } from "./engine/cosmicAudio";
import { ObservatoryEngine, type ScreenLabel } from "./engine/ObservatoryEngine";
import { usePhysicsWorker } from "./hooks/usePhysicsWorker";
import {
  serializeObservatoryQuery,
  useObservatoryStore,
  type CatalogMeta,
  type LandmarkStar,
  type SpacecraftEntry,
} from "./state/observatoryStore";
import { ObservatoryHUD } from "./ui/ObservatoryHUD";

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<CosmicAudioEngine | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);
  const depth = useObservatoryStore((s) => s.depth);
  const spoilerTier = useObservatoryStore((s) => s.spoilerTier);
  const audioEnabled = useObservatoryStore((s) => s.audioEnabled);
  const triplePreset = useObservatoryStore((s) => s.triplePreset);
  const integrator = useObservatoryStore((s) => s.integrator);
  const perturbationVx = useObservatoryStore((s) => s.perturbationVx);
  const radioYear = useObservatoryStore((s) => s.radioYear);
  const dropletView = useObservatoryStore((s) => s.dropletView);
  const warpMode = useObservatoryStore((s) => s.warpMode);

  const physics = usePhysicsWorker();

  // Sync HTML lang attribute
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Sync compact URL state without polluting browser history stack
  useEffect(() => {
    const query = serializeObservatoryQuery(useObservatoryStore.getState());
    window.history.replaceState(null, "", `?${query}`);
  }, [
    locale,
    act,
    depth,
    spoilerTier,
    triplePreset,
    integrator,
    perturbationVx,
    radioYear,
    dropletView,
    warpMode,
  ]);

  // Load real pre-baked Gaia / NASA Exoplanet Archive / JPL Horizons metadata
  useEffect(() => {
    let cancelled = false;
    async function loadCatalogs() {
      try {
        const [metaRes, lmRes, scRes] = await Promise.all([
          fetch("./data/catalog-meta.json"),
          fetch("./data/landmarks.json"),
          fetch("./data/spacecraft.json"),
        ]);
        if (cancelled) return;
        const meta = (await metaRes.json()) as CatalogMeta;
        const lm = (await lmRes.json()) as { landmarks: LandmarkStar[] };
        const sc = (await scRes.json()) as { spacecraft: SpacecraftEntry[] };
        useObservatoryStore
          .getState()
          .setCatalogData(meta, lm.landmarks ?? [], sc.spacecraft ?? []);
      } catch {
        // Offline / minimal fallback cleanly handled
      }
    }
    void loadCatalogs();
    return () => {
      cancelled = true;
    };
  }, []);

  // Mount unified 100vw x 100vh 3D Observatory Engine
  useEffect(() => {
    if (!hostRef.current) return;
    let engine: ObservatoryEngine | null = null;
    const renderLabels = (labels: ScreenLabel[]) => {
      const container = labelLayerRef.current;
      if (!container) return;
      const pres = useObservatoryStore.getState().presentationMode;
      if (pres || labels.length === 0) {
        if (container.childElementCount > 0) container.textContent = "";
        return;
      }
      // Imperative minimal DOM sync avoids 60fps React reconciliation
      const existing = new Map<string, HTMLElement>();
      for (const el of Array.from(container.children) as HTMLElement[]) {
        const id = el.dataset.lid;
        if (id) existing.set(id, el);
      }
      const seen = new Set<string>();
      const placed: { x: number; y: number }[] = [];
      for (const lbl of labels) {
        if (!lbl.visible) continue;
        // Avoid overlapping adjacent star labels (e.g. Alpha Cen A & Proxima Cen)
        let lx = lbl.x;
        let ly = lbl.y;
        for (const prev of placed) {
          if (Math.abs(lx - prev.x) < 135 && Math.abs(ly - prev.y) < 22) {
            ly = prev.y - 22;
          }
        }
        placed.push({ x: lx, y: ly });
        seen.add(lbl.id);
        let el = existing.get(lbl.id);
        if (!el) {
          el = document.createElement("div");
          el.dataset.lid = lbl.id;
          el.className =
            "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium tracking-wide";
          container.appendChild(el);
        }
        el.style.left = `${lx.toFixed(1)}px`;
        el.style.top = `${ly.toFixed(1)}px`;
        el.style.color = lbl.accent ? "#f5d79b" : "#c5d4e8";
        el.style.background = "rgba(5, 7, 12, 0.55)";
        el.style.border = lbl.accent
          ? "1px solid rgba(227, 180, 105, 0.35)"
          : "1px solid rgba(255,255,255,0.08)";
        el.textContent = lbl.subtext ? `${lbl.text} · ${lbl.subtext}` : lbl.text;
      }
      for (const [id, el] of existing) {
        if (!seen.has(id)) el.remove();
      }
    };

    try {
      engine = new ObservatoryEngine(hostRef.current, renderLabels, () =>
        setWebglUnavailable(true),
      );
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }
    return () => {
      engine?.dispose();
    };
  }, []);

  // Procedural Web Audio engine
  useEffect(() => {
    if (!audioRef.current) audioRef.current = new CosmicAudioEngine();
    audioRef.current.setEnabled(audioEnabled, act);
    return () => {
      // Keep audio alive across act changes; dispose on unmount only
    };
  }, [audioEnabled]);

  useEffect(() => {
    audioRef.current?.update(act, act === "three-suns" ? 0.6 : 0.25);
  }, [act]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  // Global keyboard shortcuts: ArrowLeft / ArrowRight (acts), 1/2/3 (depth), H (clean screen)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const st = useObservatoryStore.getState();
      if (e.key === "ArrowRight") st.stepAct(1);
      else if (e.key === "ArrowLeft") st.stepAct(-1);
      else if (e.key === "1") st.setDepth("L1");
      else if (e.key === "2") st.setDepth("L2");
      else if (e.key === "3") st.setDepth("L3");
      else if (e.key.toLowerCase() === "h") st.togglePresentationMode();
      else if (e.key.toLowerCase() === "m") st.toggleSagaMap();
      else if (e.key === "Escape" && st.sagaMapOpen) st.toggleSagaMap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const ui = UI_STRINGS[locale];

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#05070c]">
      {/* Full-Bleed Continuous 3D Space Canvas */}
      <div
        ref={hostRef}
        data-testid="observatory-canvas"
        className="absolute inset-0 h-full w-full"
      />

      {/* Crisp 3D-Projected Astronomical Labels */}
      <div
        ref={labelLayerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      />

      {/* Graceful WebGL Fallback Notice */}
      {webglUnavailable && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center p-6">
          <div className="obs-glass max-w-md rounded-2xl p-5 text-center">
            <h2 className="font-editorial text-lg text-[#f5f8fd]">
              {ui.webglFallbackTitle}
            </h2>
            <p className="mt-2 text-xs text-[#9fb1c9]">{ui.webglFallbackBody}</p>
          </div>
        </div>
      )}

      {/* Floating Frosted-Glass Scientific Observatory HUD */}
      <ObservatoryHUD
        physics={physics}
        onPulseSound={() => audioRef.current?.triggerPulse()}
      />
    </main>
  );
}
