import { Camera, Check, Eye, Glasses, Maximize, Minimize, Tag } from "lucide-react";
import { Suspense, lazy, useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../content/uiStrings";
import type { PulseSoundKind } from "../engine/cosmicAudio";
import { useBrowserFullscreen } from "../hooks/useBrowserFullscreen";
import type { PhysicsController } from "../hooks/usePhysicsWorker";
import { useObservatoryStore } from "../state/observatoryStore";
import { EraTitleCard } from "./hud/EraTitleCard";
import { HudTopBar } from "./hud/HudTopBar";
import { QuietStoryOverlay } from "./hud/QuietStoryOverlay";
import { SceneClarityPassport } from "./hud/SceneClarityPassport";
import {
  ACT_AUTO_LIVE_MODE,
  getActControlSignature,
  shouldRunAutoLive,
  triggerActPhenomenon,
} from "./hud/actPhenomenon";

const CompactScaleReadout = lazy(() =>
  import("./hud/CompactScaleReadout").then((m) => ({
    default: m.CompactScaleReadout,
  })),
);
const HudActStepper = lazy(() =>
  import("./hud/HudActStepper").then((m) => ({ default: m.HudActStepper })),
);
const HudCanvasDock = lazy(() =>
  import("./hud/HudCanvasDock").then((m) => ({ default: m.HudCanvasDock })),
);
const HudInspector = lazy(() =>
  import("./hud/HudInspector").then((m) => ({ default: m.HudInspector })),
);
const PhysicsTruthBar = lazy(() =>
  import("./hud/PhysicsTruthBar").then((m) => ({ default: m.PhysicsTruthBar })),
);
const SagaMiniRadar = lazy(() =>
  import("./hud/SagaMiniRadar").then((m) => ({ default: m.SagaMiniRadar })),
);
const TomokoNarratorPanel = lazy(() =>
  import("./hud/TomokoNarratorPanel").then((m) => ({
    default: m.TomokoNarratorPanel,
  })),
);
const OnboardingTour = lazy(() =>
  import("./OnboardingTour").then((m) => ({ default: m.OnboardingTour })),
);
const HelpPopover = lazy(() =>
  import("./HelpPopover").then((m) => ({ default: m.HelpPopover })),
);
const SagaMapOverlay = lazy(() =>
  import("./SagaMapOverlay").then((m) => ({ default: m.SagaMapOverlay })),
);
const ObservatoryLabModal = lazy(() =>
  import("./lab/ObservatoryLabModal").then((m) => ({
    default: m.ObservatoryLabModal,
  })),
);

type PerfTelemetry = {
  fps: number;
  frameMsAvg: number;
  dpr: number;
  drawCalls: number;
};

/**
 * Isolated live telemetry pill: polls the engine's lazy `window.__EPHEMERIS_PERF__`
 * getter on its own 500 ms timer so the rest of the HUD never re-renders.
 */
function FpsMeterBadge() {
  const [perf, setPerf] = useState<PerfTelemetry | null>(null);

  useEffect(() => {
    const read = () => {
      const snap = window.__EPHEMERIS_PERF__;
      if (!snap) return;
      setPerf({
        fps: snap.fps,
        frameMsAvg: snap.frameMsAvg,
        dpr: snap.dpr,
        drawCalls: snap.drawCalls,
      });
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, []);

  if (!perf) return null;

  return (
    <div
      data-testid="fps-meter-pill"
      className="obs-bar pointer-events-none fixed left-3 top-14 z-20 rounded-xl px-2.5 py-1 font-mono-tabular text-micro text-ink-secondary"
    >
      {`${Math.round(perf.fps)} FPS · ${Math.round(perf.frameMsAvg)}ms · ${Number(
        perf.dpr.toFixed(2),
      )}× · ${Math.round(perf.drawCalls)} DC`}
    </div>
  );
}

export function ObservatoryHUD({
  physics,
  onCaptureWallpaper,
  onPulseSound,
  onEnterXR,
  onExitXR,
  onToggleGyro,
}: {
  physics: PhysicsController;
  onCaptureWallpaper?: () => Promise<Blob | null>;
  onPulseSound: (kind?: PulseSoundKind) => void;
  onEnterXR?: () => Promise<boolean>;
  onExitXR?: () => Promise<void>;
  onToggleGyro?: (enable: boolean) => Promise<boolean>;
}) {
  const {
    locale,
    act,
    presentationMode,
    presentationCaptions,
    stereoMode,
    activeModal,
    showFpsMeter,
    truthOverlay,
    hudCollapsed,
    tomokoOpen,
    tourOpen,
    sceneLoading,
    togglePresentationMode,
    togglePresentationCaptions,
    setStereoMode,
    closeModal,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      presentationMode: s.presentationMode,
      presentationCaptions: s.presentationCaptions,
      stereoMode: s.stereoMode,
      activeModal: s.activeModal,
      showFpsMeter: s.showFpsMeter,
      truthOverlay: s.truthOverlay,
      hudCollapsed: s.hudCollapsed,
      tomokoOpen: s.tomokoOpen,
      tourOpen: s.tourOpen,
      sceneLoading: s.sceneLoading,
      togglePresentationMode: s.togglePresentationMode,
      togglePresentationCaptions: s.togglePresentationCaptions,
      setStereoMode: s.setStereoMode,
      closeModal: s.closeModal,
    })),
  );

  const [barVisible, setBarVisible] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    if (!presentationMode) return;
    setBarVisible(true);
    let fadeTimer = window.setTimeout(() => setBarVisible(false), 3600);
    const poke = () => {
      setBarVisible(true);
      window.clearTimeout(fadeTimer);
      fadeTimer = window.setTimeout(() => setBarVisible(false), 3600);
    };
    window.addEventListener("pointermove", poke, { passive: true });
    window.addEventListener("pointerdown", poke, { passive: true });
    window.addEventListener("keydown", poke);
    return () => {
      window.clearTimeout(fadeTimer);
      window.removeEventListener("pointermove", poke);
      window.removeEventListener("pointerdown", poke);
      window.removeEventListener("keydown", poke);
    };
  }, [presentationMode]);

  useEffect(() => {
    if (!savedFlash) return;
    const t = window.setTimeout(() => setSavedFlash(false), 2000);
    return () => window.clearTimeout(t);
  }, [savedFlash]);

  useEffect(() => {
    if (ACT_AUTO_LIVE_MODE[act] !== "auto-live") return;
    const initialSig = getActControlSignature(act, useObservatoryStore.getState());

    const timer = window.setTimeout(() => {
      const state = useObservatoryStore.getState();
      if (!shouldRunAutoLive(act, initialSig, state)) return;
      triggerActPhenomenon(act, {
        physics,
        onPulseSound,
        allowCameraMove: false,
      });
    }, 1150);

    return () => window.clearTimeout(timer);
  }, [act, onPulseSound, physics]);

  const handleSaveWallpaper = async () => {
    if (capturing || !onCaptureWallpaper) return;
    setCapturing(true);
    try {
      const blob = await onCaptureWallpaper();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ephemeris-${act}-4k.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSavedFlash(true);
    } finally {
      setCapturing(false);
    }
  };

  const ui = UI_STRINGS[locale];
  const { supported: fullscreenSupported, isFullscreen, toggleFullscreen } =
    useBrowserFullscreen();
  // Mirror labelOverlay's suppression rule so the toggle can never claim captions are on
  // while the overlay is actually hidden (presentation mode without captions, or SBS/XR stereo).
  const captionsBlockedByStereo = stereoMode === "sbs" || stereoMode === "xr";
  const captionsOnScreen = presentationCaptions && !captionsBlockedByStereo;

  if (presentationMode) {
    return (
      <div className={["pointer-events-none fixed inset-0 z-20 flex flex-col justify-end pt-[max(1rem,env(safe-area-inset-top))]",
        "pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]"].join(" ")}>
        <div
          data-testid="presentation-toolbar"
          onFocus={() => setBarVisible(true)}
          onMouseEnter={() => setBarVisible(true)}
          className={`flex flex-wrap items-center justify-between gap-2 transition-opacity duration-500 ${
            barVisible || capturing || savedFlash ? "opacity-95" : "opacity-35 hover:opacity-100"
          }`}
        >
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="save-wallpaper-4k-button"
              disabled={capturing}
              onClick={() => void handleSaveWallpaper()}
              className={["obs-bar obs-touch-target flex items-center gap-1.5 rounded-xl border-amber/40 px-3",
                "py-2 text-xs font-medium text-amber-bright transition hover:border-amber disabled:opacity-60"].join(" ")}
            >
              {savedFlash ? <Check size={14} className="text-ok" /> : <Camera size={14} />}
              <span>{savedFlash ? ui.wallpaperSaved : ui.saveWallpaper}</span>
            </button>

            <button
              type="button"
              data-testid="presentation-caption-toggle"
              aria-pressed={captionsOnScreen}
              data-captions-visible={captionsOnScreen}
              disabled={captionsBlockedByStereo}
              onClick={togglePresentationCaptions}
              className={`obs-bar obs-touch-target flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs transition ${
                captionsOnScreen
                  ? "border-cyan/50 text-cyan-bright"
                  : "text-ink-secondary hover:text-white"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <Tag size={13} />
              {/* State-true label: "Captions on" only while captions really are on screen */}
              <span>{captionsOnScreen ? ui.showCaptions : ui.hideCaptions}</span>
            </button>

            {(stereoMode === "sbs" || stereoMode === "anaglyph") && (
              <button
                type="button"
                data-testid="stereo-exit-pill"
                onClick={() => setStereoMode("off")}
                className={["obs-bar obs-touch-target flex items-center gap-1.5 rounded-xl",
                  "border-amber/55 px-3 py-2 text-xs font-medium text-amber-bright transition hover:border-amber"].join(" ")}
              >
                <Glasses size={14} />
                <span>{ui.stereo.exitStereo}</span>
              </button>
            )}

            {fullscreenSupported && (
              <button
                type="button"
                data-testid="presentation-fullscreen-button"
                aria-pressed={isFullscreen}
                onClick={toggleFullscreen}
                className={`obs-bar obs-touch-target flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs transition ${
                  isFullscreen
                    ? "border-amber/50 text-amber-bright"
                    : "text-ink-secondary hover:text-white"
                }`}
              >
                {isFullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
                <span>{isFullscreen ? ui.exitFullscreen : ui.enterFullscreen}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="exit-presentation-button"
              onClick={togglePresentationMode}
              className="obs-bar obs-touch-target flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-ink-primary transition hover:border-amber/50"
            >
              <Eye size={14} className="text-amber" />
              <span>{ui.exitPresentation}</span>
            </button>
          </div>

          <span className="obs-bar rounded-xl px-2.5 py-1.5 font-mono-tabular text-xs text-ink-secondary">
            <Suspense fallback={null}>
              <CompactScaleReadout />
            </Suspense>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={["pointer-events-none fixed inset-0 z-20 flex flex-col justify-between",
      "pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))]",
      "pl-[max(0.625rem,env(safe-area-inset-left))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))]"].join(" ")}>
      {/* Adaptive top edge scrim (no blur rectangle, protects brand over bright planetary limbs) */}
      <div className={`obs-scrim-top pointer-events-none fixed inset-x-0 top-0 z-10 ${act === "surface-sky" || act === "pocket-universe" ? "obs-scrim-top--light h-[88px]" : "h-[156px]"}`} />

      <div className="relative z-30">
        <HudTopBar
          onEnterXR={onEnterXR}
          onExitXR={onExitXR}
          onToggleGyro={onToggleGyro}
        />
      </div>
      {truthOverlay && (
        <Suspense fallback={null}>
          <PhysicsTruthBar />
        </Suspense>
      )}

      {showFpsMeter && <FpsMeterBadge />}

      {sceneLoading && (
        <div
          role="status"
          aria-live="polite"
          data-testid="scene-loading-indicator"
          className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
        >
          <div className="obs-bar flex items-center gap-2.5 rounded-full border border-accent/25 bg-panel/88 px-4 py-2 font-mono-tabular text-xs text-accent shadow-xl">
            <span className="h-2 w-2 rounded-full bg-amber motion-safe:animate-pulse" />
            <span>
              {locale === "zh-CN"
                ? "正在加载三维场景…"
                : locale === "en"
                  ? "Loading 3D scene…"
                  : "Загрузка 3D-сцены…"}
            </span>
          </div>
        </div>
      )}

      {/* Mutually exclusive right drawer zone (<= 356px on desktop -> >= 75% free 3D viewport) */}
      <div className="relative z-20 my-1.5 flex min-h-0 min-w-0 flex-1 flex-col items-end justify-end gap-2 md:my-2 md:justify-between">
        {!hudCollapsed && (
          <div className="pointer-events-none hidden lg:block lg:absolute lg:bottom-0 lg:left-0">
            <Suspense fallback={null}>
              <SagaMiniRadar />
            </Suspense>
          </div>
        )}
        {!hudCollapsed && (
          <Suspense fallback={null}>
            <HudInspector physics={physics} onPulseSound={onPulseSound} />
          </Suspense>
        )}
        {tomokoOpen && (
          <Suspense fallback={null}>
            <TomokoNarratorPanel />
          </Suspense>
        )}
        {(!hudCollapsed || tomokoOpen) && (
          <div className="flex shrink-0 items-end justify-end">
            <Suspense fallback={null}>
              <HudCanvasDock />
            </Suspense>
          </div>
        )}
      </div>

      {/* Quiet 2026->2030 Storytelling Layer (0s CTA -> Post-Action with Tomoko 4:5 & Director Camera) */}
      <QuietStoryOverlay physics={physics} onPulseSound={onPulseSound} />
      <SceneClarityPassport />

      {/* Transient 1.8s Cinematic Era Title Card (0 interactive controls) */}
      <EraTitleCard />

      {/* Act stepper shown when Console drawer is expanded */}
      {!hudCollapsed && (
        <div className="relative z-20 hidden md:block">
          <Suspense fallback={null}>
            <HudActStepper />
          </Suspense>
        </div>
      )}

      {tourOpen && activeModal === "none" && (
        <Suspense fallback={null}>
          <OnboardingTour />
        </Suspense>
      )}
      {activeModal === "saga-map" && (
        <Suspense fallback={null}>
          <SagaMapOverlay />
        </Suspense>
      )}
      {activeModal === "help" && (
        <Suspense fallback={null}>
          <HelpPopover open onClose={closeModal} />
        </Suspense>
      )}
      {activeModal === "lab" && (
        <Suspense fallback={null}>
          <ObservatoryLabModal onCaptureWallpaper={onCaptureWallpaper} />
        </Suspense>
      )}
    </div>
  );
}
