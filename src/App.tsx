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
  const curvatureK = useObservatoryStore((s) => s.curvatureK);
  const cosmologyPreset = useObservatoryStore((s) => s.cosmologyPreset);
  const dimMode = useObservatoryStore((s) => s.dimMode);
  const pocketMassWithdrawnPct = useObservatoryStore(
    (s) => s.pocketMassWithdrawnPct,
  );
  const cccProgress = useObservatoryStore((s) => s.cccProgress);

  const physics = usePhysicsWorker();

  // Sync HTML lang attribute
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Sync compact URL state while preserving existing #hash
  useEffect(() => {
    const query = serializeObservatoryQuery(useObservatoryStore.getState());
    window.history.replaceState(null, "", `?${query}${window.location.hash}`);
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
    curvatureK,
    cosmologyPreset,
    dimMode,
    pocketMassWithdrawnPct,
    cccProgress,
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
      const st = useObservatoryStore.getState();
      if (st.presentationMode || st.sagaMapOpen || labels.length === 0) {
        if (container.childElementCount > 0) container.textContent = "";
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const hudOccludesLeft = !st.hudCollapsed && vw >= 768;

      const existing = new Map<string, HTMLElement>();
      for (const el of Array.from(container.children) as HTMLElement[]) {
        const id = el.dataset.lid;
        if (id) existing.set(id, el);
      }
      const seen = new Set<string>();
      const placed: { x: number; y: number }[] = [];

      for (const lbl of labels) {
        if (!lbl.visible) continue;
        // Skip labels behind the floating left frosted-glass HUD inspector
        if (hudOccludesLeft && lbl.x < 490 && lbl.y > 56 && lbl.y < vh - 58) {
          continue;
        }
        const lx = Math.max(48, Math.min(vw - 48, lbl.x));
        let ly = Math.max(66, Math.min(vh - 72, lbl.y));

        // Up to 3 passes of non-overlapping vertical separation
        for (let pass = 0; pass < 3; pass++) {
          let adjusted = false;
          for (const prev of placed) {
            if (Math.abs(lx - prev.x) < 135 && Math.abs(ly - prev.y) < 22) {
              ly = prev.y - 22;
              if (ly < 66) ly = prev.y + 22;
              adjusted = true;
            }
          }
          if (!adjusted) break;
        }
        ly = Math.max(66, Math.min(vh - 72, ly));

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
        el.style.background = "rgba(5, 7, 12, 0.68)";
        el.style.border = lbl.accent
          ? "1px solid rgba(227, 180, 105, 0.4)"
          : "1px solid rgba(255,255,255,0.1)";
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
    audioRef.current.setEnabled(audioEnabled, useObservatoryStore.getState().act);
  }, [audioEnabled]);

  useEffect(() => {
    audioRef.current?.update(act, act === "three-suns" ? 0.6 : 0.25);
  }, [act]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  // Global keyboard shortcuts using layout-independent e.code (works on RU/ZH/EN keyboards)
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
      if (st.sagaMapOpen) {
        if (e.key === "Escape" || e.code === "KeyM") st.toggleSagaMap();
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
