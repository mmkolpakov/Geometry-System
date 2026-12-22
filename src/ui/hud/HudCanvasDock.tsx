import { Eye, Gauge, Maximize, Minimize, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { useBrowserFullscreen } from "../../hooks/useBrowserFullscreen";
import { useObservatoryStore } from "../../state/observatoryStore";

export function HudCanvasDock() {
  const {
    locale,
    act,
    hudCollapsed,
    tomokoOpen,
    solarPlaying,
    triplePlaying,
    dimMode,
    dimPlaying,
    flattenAnimating,
    truthOverlay,
    requestCameraZoom,
    requestCameraReset,
    togglePresentationMode,
    toggleTruthOverlay,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      hudCollapsed: s.hudCollapsed,
      tomokoOpen: s.tomokoOpen,
      solarPlaying: s.solarPlaying,
      triplePlaying: s.triplePlaying,
      dimMode: s.dimMode,
      dimPlaying: s.dimPlaying,
      flattenAnimating: s.flattenAnimating,
      truthOverlay: s.truthOverlay,
      requestCameraZoom: s.requestCameraZoom,
      requestCameraReset: s.requestCameraReset,
      togglePresentationMode: s.togglePresentationMode,
      toggleTruthOverlay: s.toggleTruthOverlay,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const { supported: fullscreenSupported, isFullscreen, toggleFullscreen } =
    useBrowserFullscreen();
  const hasPlayToggle =
    act === "red-coast" ||
    act === "three-suns" ||
    act === "surface-sky" ||
    act === "dimensions";

  const isPlaying =
    act === "red-coast"
      ? solarPlaying
      : act === "dimensions"
        ? dimMode === "flatten2d"
          ? flattenAnimating
          : dimPlaying
        : triplePlaying;

  const togglePlay = () => {
    if (act === "red-coast") patch({ solarPlaying: !solarPlaying });
    else if (act === "dimensions") {
      if (dimMode === "flatten2d") patch({ flattenAnimating: !flattenAnimating });
      else patch({ dimPlaying: !dimPlaying });
    } else patch({ triplePlaying: !triplePlaying });
  };

  return (
    <div
      data-testid="global-transport-dock"
      data-hud-role="transport-dock"
      className={`obs-bar pointer-events-auto max-w-full flex-wrap justify-end items-center gap-0.5 self-end rounded-xl p-1 text-xs shadow-lg ${
        !hudCollapsed || tomokoOpen ? "hidden md:flex" : "flex"
      }`}
    >
      {hasPlayToggle && (
        <button
          type="button"
          data-testid="global-play-toggle"
          onClick={togglePlay}
          title={isPlaying ? ui.pause : ui.play}
          aria-label={isPlaying ? ui.pause : ui.play}
          className="obs-touch-target flex items-center justify-center rounded-lg p-1.5 text-amber-bright transition hover:bg-white/10"
        >
          {isPlaying ? <Pause size={14} /> : <Play size={14} />}
        </button>
      )}
      <button
        type="button"
        data-testid="zoom-in-button"
        onClick={() => requestCameraZoom(1)}
        title={ui.zoomIn}
        aria-label={ui.zoomIn}
        className="obs-touch-target flex items-center justify-center rounded-lg p-1.5 text-ink-secondary transition hover:bg-white/10 hover:text-white"
      >
        <ZoomIn size={14} />
      </button>
      <button
        type="button"
        data-testid="zoom-out-button"
        onClick={() => requestCameraZoom(-1)}
        title={ui.zoomOut}
        aria-label={ui.zoomOut}
        className="obs-touch-target flex items-center justify-center rounded-lg p-1.5 text-ink-secondary transition hover:bg-white/10 hover:text-white"
      >
        <ZoomOut size={14} />
      </button>
      <button
        type="button"
        data-testid="reset-camera-button"
        onClick={requestCameraReset}
        title={ui.resetView}
        aria-label={ui.resetView}
        className="obs-touch-target flex items-center justify-center rounded-lg p-1.5 text-ink-secondary transition hover:bg-white/10 hover:text-white"
      >
        <RotateCcw size={14} />
      </button>
      <button
        type="button"
        data-testid="truth-overlay-toggle"
        aria-pressed={truthOverlay}
        onClick={toggleTruthOverlay}
        title={
          locale === "ru"
            ? "Режим «Наука» (без bloom + физические константы)"
            : locale === "zh-CN"
              ? "科学模式（关闭辉光 + 物理参数）"
              : "Science Truth Overlay (bloom off + live telemetry)"
        }
        aria-label={
          locale === "ru" ? "Режим Наука" : locale === "zh-CN" ? "科学模式" : "Science mode"
        }
        className={`obs-touch-target flex items-center justify-center rounded-lg p-1.5 transition hover:bg-white/10 ${
          truthOverlay
            ? "bg-cyan/18 text-cyan-bright"
            : "text-ink-secondary hover:text-cyan-bright"
        }`}
      >
        <Gauge size={14} />
      </button>
      <button
        type="button"
        data-testid="dock-presentation-button"
        onClick={togglePresentationMode}
        title={ui.presentation}
        aria-label={ui.presentation}
        className="obs-touch-target flex items-center justify-center rounded-lg p-1.5 text-ink-secondary transition hover:bg-white/10 hover:text-amber-bright"
      >
        <Eye size={14} />
      </button>
      {fullscreenSupported && (
        <button
          type="button"
          data-testid="fullscreen-button"
          aria-pressed={isFullscreen}
          onClick={toggleFullscreen}
          title={isFullscreen ? ui.exitFullscreen : ui.enterFullscreen}
          aria-label={isFullscreen ? ui.exitFullscreen : ui.enterFullscreen}
          className={`obs-touch-target flex items-center justify-center rounded-lg p-1.5 transition hover:bg-white/10 ${
            isFullscreen
              ? "text-amber-bright"
              : "text-ink-secondary hover:text-amber-bright"
          }`}
        >
          {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
        </button>
      )}
    </div>
  );
}
