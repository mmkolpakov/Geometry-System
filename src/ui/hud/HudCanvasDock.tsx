import { Eye, Gauge, Maximize, Minimize, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { useBrowserFullscreen } from "../../hooks/useBrowserFullscreen";
import { useObservatoryStore } from "../../state/observatoryStore";

export function getCanvasDockLabels(locale: "ru" | "en" | "zh-CN") {
  if (locale === "ru") {
    return {
      pause: "Пауза",
      play: "Пуск",
      reset: "Сброс",
      truth: "Наука",
      clean: "Чисто",
      fullscreen: "Экран",
    };
  }
  if (locale === "zh-CN") {
    return {
      pause: "暂停",
      play: "播放",
      reset: "重置",
      truth: "科学",
      clean: "纯净",
      fullscreen: "全屏",
    };
  }
  return {
    pause: "Pause",
    play: "Play",
    reset: "Reset",
    truth: "Truth",
    clean: "Clean",
    fullscreen: "Full",
  };
}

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
  const labels = getCanvasDockLabels(locale);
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
      className={`obs-bar pointer-events-auto max-w-full flex-wrap justify-end items-center gap-1 self-end rounded-xl px-1.5 py-1 text-xs shadow-lg ${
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
          className="obs-touch-target inline-flex items-center gap-1.5 rounded-lg bg-amber/12 px-2 py-1.5 text-[12px] font-medium text-amber-bright transition hover:bg-amber/22"
        >
          {isPlaying ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
          <span>{isPlaying ? labels.pause : labels.play}</span>
        </button>
      )}
      <div className="flex items-center border-x border-white/10 px-0.5">
        <button
          type="button"
          data-testid="zoom-in-button"
          onClick={() => requestCameraZoom(1)}
          title={ui.zoomIn}
          aria-label={ui.zoomIn}
          className="obs-touch-target flex items-center justify-center rounded-lg px-1.5 py-1.5 text-[#d5e0ee] transition hover:bg-white/10 hover:text-white"
        >
          <ZoomIn size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="zoom-out-button"
          onClick={() => requestCameraZoom(-1)}
          title={ui.zoomOut}
          aria-label={ui.zoomOut}
          className="obs-touch-target flex items-center justify-center rounded-lg px-1.5 py-1.5 text-[#d5e0ee] transition hover:bg-white/10 hover:text-white"
        >
          <ZoomOut size={13} aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        data-testid="reset-camera-button"
        onClick={requestCameraReset}
        title={ui.resetView}
        aria-label={ui.resetView}
        className="obs-touch-target inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-[#d5e0ee] transition hover:bg-white/10 hover:text-white"
      >
        <RotateCcw size={13} aria-hidden="true" />
        <span className="hidden md:inline">{labels.reset}</span>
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
        className={`obs-touch-target inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] transition hover:bg-white/10 ${
          truthOverlay
            ? "bg-[#e8cfa0]/18 text-[#f6e7c6]"
            : "text-[#d5e0ee] hover:text-[#f6e7c6]"
        }`}
      >
        <Gauge size={13} aria-hidden="true" />
        <span className="hidden md:inline">{labels.truth}</span>
      </button>
      <button
        type="button"
        data-testid="dock-presentation-button"
        onClick={togglePresentationMode}
        title={`${ui.presentation} (H)`}
        aria-label={ui.presentation}
        className="obs-touch-target inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-[#d5e0ee] transition hover:bg-white/10 hover:text-amber-bright"
      >
        <Eye size={13} aria-hidden="true" />
        <span className="hidden md:inline">{labels.clean}</span>
        <kbd className="hidden rounded border border-white/18 bg-white/6 px-1 font-mono-tabular text-[11px] leading-tight text-[#c8d4e4] md:inline">
          H
        </kbd>
      </button>
      {fullscreenSupported && (
        <button
          type="button"
          data-testid="fullscreen-button"
          aria-pressed={isFullscreen}
          onClick={toggleFullscreen}
          title={`${isFullscreen ? ui.exitFullscreen : ui.enterFullscreen} (F)`}
          aria-label={isFullscreen ? ui.exitFullscreen : ui.enterFullscreen}
          className={`obs-touch-target inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] transition hover:bg-white/10 ${
            isFullscreen
              ? "text-amber-bright"
              : "text-[#d5e0ee] hover:text-amber-bright"
          }`}
        >
          {isFullscreen ? <Minimize size={13} aria-hidden="true" /> : <Maximize size={13} aria-hidden="true" />}
          <kbd className="hidden rounded border border-white/18 bg-white/6 px-1 font-mono-tabular text-[11px] leading-tight text-[#c8d4e4] md:inline">
            F
          </kbd>
        </button>
      )}
    </div>
  );
}
