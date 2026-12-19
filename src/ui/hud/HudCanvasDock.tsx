import { Eye, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore } from "../../state/observatoryStore";

export function HudCanvasDock() {
  const {
    locale,
    act,
    hudCollapsed,
    solarPlaying,
    triplePlaying,
    dimMode,
    dimPlaying,
    flattenAnimating,
    requestCameraZoom,
    requestCameraReset,
    togglePresentationMode,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      hudCollapsed: s.hudCollapsed,
      solarPlaying: s.solarPlaying,
      triplePlaying: s.triplePlaying,
      dimMode: s.dimMode,
      dimPlaying: s.dimPlaying,
      flattenAnimating: s.flattenAnimating,
      requestCameraZoom: s.requestCameraZoom,
      requestCameraReset: s.requestCameraReset,
      togglePresentationMode: s.togglePresentationMode,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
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
      className={`obs-bar pointer-events-auto mb-1 items-center gap-0.5 self-end rounded-xl p-1 text-xs shadow-lg ${
        !hudCollapsed ? "hidden md:flex" : "flex"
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
        data-testid="dock-presentation-button"
        onClick={togglePresentationMode}
        title={ui.presentation}
        aria-label={ui.presentation}
        className="obs-touch-target flex items-center justify-center rounded-lg p-1.5 text-ink-secondary transition hover:bg-white/10 hover:text-amber-bright"
      >
        <Eye size={14} />
      </button>
    </div>
  );
}
