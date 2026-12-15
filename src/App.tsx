import { useEffect, useRef, useState } from "react";
import { computePhotoidImpact, computeTimeDilation } from "./domain/sagaPhysics";
import { UI_STRINGS } from "./content/uiStrings";
import { CosmicAudioEngine, type PulseSoundKind } from "./engine/cosmicAudio";
import { ObservatoryEngine } from "./engine/ObservatoryEngine";
import type { ScreenLabel } from "./engine/types";
import { usePhysicsWorker } from "./hooks/usePhysicsWorker";
import {
  serializeObservatoryQuery,
  useObservatoryStore,
  type CatalogMeta,
  type LandmarkStar,
  type OrbitalCatalog,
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
  const audioVolume = useObservatoryStore((s) => s.audioVolume);
  const audioTheme = useObservatoryStore((s) => s.audioTheme);
  const triplePreset = useObservatoryStore((s) => s.triplePreset);
  const integrator = useObservatoryStore((s) => s.integrator);
  const perturbationVx = useObservatoryStore((s) => s.perturbationVx);
  const radioYear = useObservatoryStore((s) => s.radioYear);
  const dropletView = useObservatoryStore((s) => s.dropletView);
  const solarEra = useObservatoryStore((s) => s.solarEra);
  const warpMode = useObservatoryStore((s) => s.warpMode);
  const curvatureK = useObservatoryStore((s) => s.curvatureK);
  const cosmologyPreset = useObservatoryStore((s) => s.cosmologyPreset);
  const dimMode = useObservatoryStore((s) => s.dimMode);
  const pocketMassWithdrawnPct = useObservatoryStore(
    (s) => s.pocketMassWithdrawnPct,
  );
  const cccProgress = useObservatoryStore((s) => s.cccProgress);
  const photoidSpeedNines = useObservatoryStore((s) => s.photoidSpeedNines);
  const dilationRsRatio = useObservatoryStore((s) => s.dilationRsRatio);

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
    solarEra,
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

      const sorted = labels.slice().sort((a, b) => a.id.localeCompare(b.id));
      for (const lbl of sorted) {
        if (!lbl.visible) continue;
        // Skip labels behind the floating left inspector panel (430px wide + label half-width buffer)
        if (hudOccludesLeft && lbl.x < 520 && lbl.y > 56 && lbl.y < vh - 58) {
          continue;
        }
        const lx = Math.max(48, Math.min(vw - 48, lbl.x));
        let ly = Math.max(66, Math.min(vh - 72, lbl.y));

        // Up to 3 passes of deterministic non-overlapping vertical separation
        for (let pass = 0; pass < 3; pass++) {
          let adjusted = false;
          for (const prev of placed) {
            if (Math.abs(lx - prev.x) < 135 && Math.abs(ly - prev.y) < 24) {
              ly = prev.y - 24;
              if (ly < 66) ly = prev.y + 24;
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
            "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium tracking-wide";
          el.dataset.px = "-999";
          el.dataset.py = "-999";
          container.appendChild(el);
        }
        const prevX = Number(el.dataset.px);
        const prevY = Number(el.dataset.py);
        // Sub-pixel hysteresis prevents label micro-jitter
        if (Math.abs(lx - prevX) > 0.75 || Math.abs(ly - prevY) > 0.75) {
          el.dataset.px = lx.toFixed(1);
          el.dataset.py = ly.toFixed(1);
          el.style.left = `${lx.toFixed(1)}px`;
          el.style.top = `${ly.toFixed(1)}px`;
        }
        el.style.color = lbl.accent ? "#f5d79b" : "#eef2f8";
        el.style.background = "rgba(12, 15, 21, 0.88)";
        el.style.border = lbl.accent
          ? "1px solid rgba(223, 168, 84, 0.52)"
          : "1px solid rgba(255, 255, 255, 0.16)";
        const nextText = lbl.subtext ? `${lbl.text} · ${lbl.subtext}` : lbl.text;
        if (el.textContent !== nextText) el.textContent = nextText;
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
    audioRef.current.setVolume(audioVolume);
    audioRef.current.setTheme(audioTheme);
    audioRef.current.setEnabled(audioEnabled, useObservatoryStore.getState().act);
  }, [audioEnabled]);

  useEffect(() => {
    audioRef.current?.setVolume(audioVolume);
  }, [audioVolume]);

  useEffect(() => {
    audioRef.current?.setTheme(audioTheme);
  }, [audioTheme]);

  useEffect(() => {
    let dilationFactor = 1;
    let tension = act === "three-suns" ? 0.55 : 0.25;
    if (act === "photoid-time") {
      const impact = computePhotoidImpact(1e12, photoidSpeedNines);
      const dil = computeTimeDilation(photoidSpeedNines, dilationRsRatio);
      dilationFactor = 1 / Math.max(1e-6, dil.properTimeRate);
      tension = Math.min(1, Math.log10(impact.gamma + 1) / 8 + dilationRsRatio * 0.4);
    } else if (act === "droplet-qcd") {
      tension = dropletView === "pasta" ? 0.65 : 0.35;
    } else if (act === "pocket-universe") {
      tension = 0.2 + pocketMassWithdrawnPct / 60;
    }
    audioRef.current?.update(act, tension, dilationFactor);
  }, [act, dropletView, pocketMassWithdrawnPct, photoidSpeedNines, dilationRsRatio]);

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
    <main className="relative h-screen w-screen overflow-hidden bg-[#0a0c10]">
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

      {/* Floating Matte Scientific Observatory HUD */}
      <ObservatoryHUD
        physics={physics}
        onPulseSound={(kind?: PulseSoundKind) =>
          audioRef.current?.triggerPulse(kind)
        }
      />
    </main>
  );
}
