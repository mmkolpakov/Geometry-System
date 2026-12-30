import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { OBSERVATORY_ACT_META } from "./content/actMeta";
import { UI_STRINGS } from "./content/uiStrings";
import { cosmicAudio, type PulseSoundKind } from "./engine/cosmicAudio";
import { resetAudioSyncCache, syncAudioFromState } from "./engine/audioSync";
import { ObservatoryEngine } from "./engine/ObservatoryEngine";
import type { ScreenLabel } from "./engine/types";
import { toggleBrowserFullscreen } from "./hooks/useBrowserFullscreen";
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
import {
  measureHudBounds,
  renderScreenLabels,
  resetScreenLabelOverlay,
  shouldHideScreenLabels,
} from "./ui/labelOverlay";
import { ObservatoryHUD } from "./ui/ObservatoryHUD";
import { AccessibleSceneTree } from "./ui/hud/AccessibleSceneTree";

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ObservatoryEngine | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [sceneLabels, setSceneLabels] = useState<ScreenLabel[]>([]);
  const [cutCurtainPhase, setCutCurtainPhase] = useState<"idle" | "flash" | "fade">("idle");
  const prevActRef = useRef(useObservatoryStore.getState().act);

  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);
  const testMode = useObservatoryStore((s) => s.testMode);
  const physics = usePhysicsWorker();

  // Gate P5: synchronous pre-paint 260ms warm-obsidian cinema cut curtain on cross-act switches
  // (bypassed & cleared immediately under testMode or prefers-reduced-motion; zero stuck states).
  useLayoutEffect(() => {
    if (testMode) {
      prevActRef.current = act;
      setCutCurtainPhase("idle");
      return;
    }
    if (prevActRef.current === act) return;
    prevActRef.current = act;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setCutCurtainPhase("idle");
      return;
    }
    setCutCurtainPhase("flash");
    let raf2 = 0;
    let timer: number | null = null;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setCutCurtainPhase("fade");
        timer = window.setTimeout(() => {
          timer = null;
          setCutCurtainPhase("idle");
        }, 260);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [act, testMode]);

  // Deterministic runs never show the onboarding tour, even when storage is stale.
  useEffect(() => {
    if (testMode) useObservatoryStore.getState().closeTour(true);
  }, [testMode]);

  // Sync HTML lang attribute
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Subscribe to store outside React render cycle for URL sync & continuous audio modulation
  useEffect(() => {
    let lastQuery = serializeObservatoryQuery(useObservatoryStore.getState());
    let urlSyncTimer: number | null = null;
    let lastAudioSyncMs = 0;
    const syncState = (st: ObservatoryState, prev?: ObservatoryState) => {
      const urlFieldsChanged =
        !prev ||
        st.locale !== prev.locale ||
        st.act !== prev.act ||
        st.depth !== prev.depth ||
        st.spoilerTier !== prev.spoilerTier ||
        st.solarEra !== prev.solarEra ||
        st.solarPhysicalScale !== prev.solarPhysicalScale ||
        st.triplePreset !== prev.triplePreset ||
        st.integrator !== prev.integrator ||
        st.perturbationVx !== prev.perturbationVx ||
        st.radioYear !== prev.radioYear ||
        st.dropletView !== prev.dropletView ||
        st.gwRipples !== prev.gwRipples ||
        st.warpMode !== prev.warpMode ||
        st.curvatureK !== prev.curvatureK ||
        st.cosmologyPreset !== prev.cosmologyPreset ||
        st.dimMode !== prev.dimMode ||
        st.pocketMassWithdrawnPct !== prev.pocketMassWithdrawnPct ||
        st.cccProgress !== prev.cccProgress ||
        st.stereoMode !== prev.stereoMode;

      if (urlFieldsChanged) {
        const q = serializeObservatoryQuery(st);
        if (q !== lastQuery) {
          lastQuery = q;
          if (urlSyncTimer !== null) window.clearTimeout(urlSyncTimer);
          urlSyncTimer = window.setTimeout(() => {
            urlSyncTimer = null;
            const target = q
              ? `?${q}${window.location.hash}`
              : `${window.location.pathname}${window.location.hash}`;
            window.history.replaceState(null, "", target);
          }, 550);
        }
      }

      const immediateAudio =
        !prev ||
        st.audioEnabled !== prev.audioEnabled ||
        st.audioTheme !== prev.audioTheme ||
        st.audioVolume !== prev.audioVolume ||
        st.act !== prev.act ||
        st.solarEra !== prev.solarEra ||
        st.dropletView !== prev.dropletView ||
        st.dropletScenario !== prev.dropletScenario ||
        st.dimMode !== prev.dimMode ||
        st.warpMode !== prev.warpMode ||
        st.gwRipples !== prev.gwRipples;

      const nowMs = performance.now();
      if (immediateAudio || nowMs - lastAudioSyncMs >= 100) {
        lastAudioSyncMs = nowMs;
        syncAudioFromState(st);
      }
    };

    syncState(useObservatoryStore.getState());
    const unsub = useObservatoryStore.subscribe((next, prev) => syncState(next, prev));
    return () => {
      if (urlSyncTimer !== null) window.clearTimeout(urlSyncTimer);
      unsub();
      cosmicAudio.dispose();
      resetAudioSyncCache();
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
        const [meta, lm, sc] = await Promise.all([
          metaRes.ok ? (metaRes.json() as Promise<CatalogMeta>) : Promise.resolve(null),
          lmRes.ok ? (lmRes.json() as Promise<{ landmarks: LandmarkStar[] }>) : Promise.resolve(null),
          scRes.ok ? (scRes.json() as Promise<{ spacecraft: SpacecraftEntry[] }>) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        const st = useObservatoryStore.getState();
        if (meta) {
          st.setCatalogData(meta, lm?.landmarks ?? [], sc?.spacecraft ?? []);
        }
        if (orbRes.ok) {
          const orb = (await orbRes.json()) as OrbitalCatalog;
          st.setOrbitals(orb);
        }
      } catch (err) {
        console.warn("[Ephemeris] Catalog load fallback:", err);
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

    // HUD transitions emit bursts of ResizeObserver callbacks: coalesce them into one
    // pending animation frame so layout measurement never thrashes during animations.
    let pendingBoundsRaf: number | null = null;
    const scheduleRefreshBounds = () => {
      if (pendingBoundsRaf !== null) return;
      pendingBoundsRaf = window.requestAnimationFrame(() => {
        pendingBoundsRaf = null;
        refreshBounds();
      });
    };

    const hudResizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(scheduleRefreshBounds)
        : null;
    const attachObservers = () => {
      hudResizeObserver?.disconnect();
      document
        .querySelectorAll<HTMLElement>("[data-hud-role]")
        .forEach((n) => hudResizeObserver?.observe(n));
    };
    let pendingReattachRaf: number | null = null;
    const scheduleReattachAndRefresh = () => {
      if (pendingReattachRaf !== null) return;
      pendingReattachRaf = window.requestAnimationFrame(() => {
        pendingReattachRaf = null;
        attachObservers();
        refreshBounds();
      });
    };
    const matchesHudRoleNode = (node: Node): boolean => {
      if (node.nodeType !== 1) return false;
      const el = node as HTMLElement;
      const role = el.dataset?.hudRole;
      if (role === "inspector" || role === "tomoko" || role) return true;
      return (
        el.childElementCount > 0 &&
        el.querySelector('[data-hud-role="inspector"], [data-hud-role="tomoko"]') !== null
      );
    };
    const hudMutationObserver =
      typeof MutationObserver !== "undefined" && document.body
        ? new MutationObserver((mutations) => {
            for (let i = 0; i < mutations.length; i++) {
              const m = mutations[i];
              if (m.target === labelLayerRef.current) continue;
              for (let j = 0; j < m.addedNodes.length; j++) {
                if (matchesHudRoleNode(m.addedNodes[j])) {
                  scheduleReattachAndRefresh();
                  return;
                }
              }
              for (let j = 0; j < m.removedNodes.length; j++) {
                if (matchesHudRoleNode(m.removedNodes[j])) {
                  scheduleReattachAndRefresh();
                  return;
                }
              }
            }
          })
        : null;
    hudMutationObserver?.observe(document.body, { childList: true, subtree: true });
    attachObservers();
    window.addEventListener("resize", refreshBounds);

    const renderLabels = (labels: ScreenLabel[]) => {
      setSceneLabels((previous) => {
        if (previous.length === labels.length && previous.every((item, index) => item.id === labels[index]?.id && item.text === labels[index]?.text && item.visible === labels[index]?.visible)) return previous;
        return labels.map((label) => ({ ...label }));
      });
      renderScreenLabels(
        labelLayerRef.current,
        labels,
        useObservatoryStore.getState(),
        cachedBounds,
        window.innerWidth,
      );
    };

    const unsubLayout = useObservatoryStore.subscribe((next, prev) => {
      if (next.activeModal !== prev.activeModal && shouldHideScreenLabels(next.activeModal)) {
        renderLabels([]);
      }
      if (
        next.hudCollapsed !== prev.hudCollapsed ||
        next.tomokoOpen !== prev.tomokoOpen ||
        next.theoryCollapsed !== prev.theoryCollapsed ||
        next.presentationMode !== prev.presentationMode ||
        next.presentationCaptions !== prev.presentationCaptions ||
        next.depth !== prev.depth ||
        next.act !== prev.act ||
        next.locale !== prev.locale ||
        next.stereoMode !== prev.stereoMode
      ) {
        scheduleReattachAndRefresh();
      }
    });

    try {
      engine = new ObservatoryEngine(host, renderLabels, () =>
        setWebglUnavailable(true),
      );
      engineRef.current = engine;
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }
    return () => {
      unsubLayout();
      window.removeEventListener("resize", refreshBounds);
      if (pendingBoundsRaf !== null) {
        window.cancelAnimationFrame(pendingBoundsRaf);
        pendingBoundsRaf = null;
      }
      if (pendingReattachRaf !== null) {
        window.cancelAnimationFrame(pendingReattachRaf);
        pendingReattachRaf = null;
      }
      hudMutationObserver?.disconnect();
      hudResizeObserver?.disconnect();
      engineRef.current = null;
      engine?.dispose();
      resetScreenLabelOverlay();
    };
  }, []);

  // Global keyboard shortcuts using layout-independent e.code
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const inputType = tag === "INPUT" ? (el as HTMLInputElement).type : "";
      const isTextInput =
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (tag === "INPUT" &&
          !["checkbox", "radio", "range", "button"].includes(inputType));
      if (isTextInput) return;
      if (
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        (tag === "INPUT" || el?.getAttribute("role") === "slider")
      ) {
        return;
      }

      const st = useObservatoryStore.getState();
      if (st.activeModal !== "none") {
        if (e.key === "Escape") st.closeModal();
        else if (e.code === "KeyM" && st.activeModal === "saga-map") st.closeModal();
        return;
      }
      if (
        document.querySelector(
          '[data-testid="settings-popover"], [data-testid="music-deck-popover"], [data-testid="stereo-xr-popover"]',
        ) !== null
      ) {
        return;
      }
      if (e.key === "Escape") {
        if (st.stereoMode === "sbs" || st.stereoMode === "anaglyph") {
          st.setStereoMode("off");
          return;
        }
        if (st.presentationMode) {
          st.togglePresentationMode();
          return;
        }
      }

      const canvasFocused = el?.closest?.('[data-testid="observatory-canvas"], [data-testid="accessible-scene-tree"]') !== null;
      if (canvasFocused && (e.key.startsWith("Arrow") || e.code === "Equal" || e.code === "Minus" || e.code === "NumpadAdd" || e.code === "NumpadSubtract")) {
        if (engineRef.current?.handleKeyboardKey(e.code)) e.preventDefault();
        return;
      }
      if (e.key === "ArrowRight") st.stepAct(1);
      else if (e.key === "ArrowLeft") st.stepAct(-1);
      else if (e.key === "1") st.setDepth("L1");
      else if (e.key === "2") st.setDepth("L2");
      else if (e.key === "3") st.setDepth("L3");
      else if (st.characterShortcutsEnabled && (e.code === "KeyH" || e.code === "KeyP")) st.togglePresentationMode();
      else if (st.characterShortcutsEnabled && e.code === "KeyF") void toggleBrowserFullscreen();
      else if (st.characterShortcutsEnabled && e.code === "KeyT" && !st.presentationMode && !e.repeat) st.toggleTomoko();
      else if (st.characterShortcutsEnabled && e.code === "KeyC" && !st.presentationMode && !e.repeat) st.toggleHudCollapsed();
      else if (st.characterShortcutsEnabled && e.code === "KeyM" && !st.presentationMode) st.toggleSagaMap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleCaptureWallpaper = useCallback(
    () => (engineRef.current ? engineRef.current.captureWallpaperPng() : Promise.resolve(null)),
    [],
  );
  const handleEnterXR = useCallback(
    () => (engineRef.current ? engineRef.current.enterXR() : Promise.resolve(false)),
    [],
  );
  const handleExitXR = useCallback(
    () => (engineRef.current ? engineRef.current.exitXR() : Promise.resolve()),
    [],
  );
  const handleToggleGyro = useCallback(
    (enable: boolean) =>
      engineRef.current ? engineRef.current.toggleGyro(enable) : Promise.resolve(false),
    [],
  );
  const handlePulseSound = useCallback(
    (kind?: PulseSoundKind) => cosmicAudio.triggerPulse(kind),
    [],
  );

  const ui = UI_STRINGS[locale];
  const activeActSpec = OBSERVATORY_ACT_META.find((a) => a.id === act) ?? OBSERVATORY_ACT_META[0];
  const canvasAriaLabel = `${activeActSpec.title[locale]} — ${activeActSpec.cosmosMotif[locale]}`;
  const handleCanvasKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === "Tab") return;
    if (event.key.startsWith("Arrow") || event.code === "Equal" || event.code === "Minus" || event.code === "NumpadAdd" || event.code === "NumpadSubtract") {
      if (engineRef.current?.handleKeyboardKey(event.code)) event.preventDefault();
    }
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-canvas">
      <div
        ref={hostRef}
        data-testid="observatory-canvas"
        role="application"
        aria-label={canvasAriaLabel}
        tabIndex={0}
        onKeyDown={handleCanvasKeyDown}
        className="absolute inset-0 h-full w-full"
      />

      <AccessibleSceneTree
        labels={sceneLabels}
        onActivate={(id) => engineRef.current?.activateLabel(id) ?? false}
        onCameraKey={(code) => engineRef.current?.handleKeyboardKey(code) ?? false}
      />

      <div
        ref={labelLayerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      />

      {cutCurtainPhase !== "idle" && (
        <div
          data-testid="act-transition-curtain"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20"
          style={{
            backgroundColor: "#05070d",
            opacity: cutCurtainPhase === "flash" ? 0.82 : 0,
            transition:
              cutCurtainPhase === "fade"
                ? "opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)"
                : "none",
          }}
        />
      )}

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
        onCaptureWallpaper={handleCaptureWallpaper}
        onEnterXR={handleEnterXR}
        onExitXR={handleExitXR}
        onToggleGyro={handleToggleGyro}
        onPulseSound={handlePulseSound}
      />
    </main>
  );
}
