import { SlidersHorizontal } from "lucide-react";
import { useSyncExternalStore } from "react";
import { CANON_MANIFEST } from "../../content/canonManifest";
import { getEffectiveDirectorCameraPresets } from "../../content/directorPresets";
import { TOMOKO_ACT_GUIDES } from "../../content/tomokoGuide";
import { TOMOKO_UI } from "../../content/tomokoUiStrings";
import type { ObservatoryActMeta } from "../../content/types";
import { UI_STRINGS } from "../../content/uiStrings";
import type { StarSystemPresetV1 } from "../../data/starSystems";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { ConsoleNudgeState } from "../../hooks/useConsoleNudge";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { useTomokoSpeech } from "../../hooks/useTomokoSpeech";
import {
  getLiveConsequence,
  subscribeLiveConsequence,
} from "../../state/liveConsequence";
import { ACT_ORDER, useObservatoryStore, type Locale } from "../../state/observatoryStore";
import { triggerActPhenomenon } from "./actPhenomenon";

export function QuietPostActionTray({
  currentAct,
  locale,
  testMode,
  hudCollapsed,
  consoleNudge,
  directorPresetId,
  activeStarSystemId,
  customStarSystem,
  activeStarSystemPreset,
  isExoAct1,
  physics,
  onPulseSound,
  requestDirectorPreset,
  setTomokoOpen,
  stepAct,
}: {
  currentAct: ObservatoryActMeta;
  locale: Locale;
  testMode: boolean;
  hudCollapsed: boolean;
  consoleNudge: ConsoleNudgeState;
  directorPresetId: string | null;
  activeStarSystemId: string;
  customStarSystem: StarSystemPresetV1 | null;
  activeStarSystemPreset: StarSystemPresetV1;
  isExoAct1: boolean;
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
  requestDirectorPreset: (id: string) => void;
  setTomokoOpen: (open: boolean) => void;
  stepAct: (delta: 1 | -1) => void;
}) {
  const ui = UI_STRINGS[locale];
  const manifest = CANON_MANIFEST[currentAct.id];
  const liveConsequence = useSyncExternalStore(
    subscribeLiveConsequence,
    getLiveConsequence,
    () => null,
  );
  const effectiveCameraPresets = getEffectiveDirectorCameraPresets(
    currentAct.id,
    activeStarSystemId,
    customStarSystem,
  );
  const activePreset =
    effectiveCameraPresets.find((p) => p.id === directorPresetId) ??
    effectiveCameraPresets[0];
  const guide = TOMOKO_ACT_GUIDES[currentAct.id];
  const tomokoUi = TOMOKO_UI[locale];

  const speech = useTomokoSpeech({
    locale,
    text: guide.greeting[locale],
    enabled: false,
    actId: currentAct.id,
    isGreeting: true,
  });

  const replayLabel = ui.archAudit.replay;
  const consoleLabel = ui.archAudit.console;
  const voiceButtonLabel = `${tomokoUi.name} — ${speech.active ? tomokoUi.voiceOn : tomokoUi.voiceOff}`;
  const nextActIdx = (ACT_ORDER.indexOf(currentAct.id) + 1) % ACT_ORDER.length;
  const nextActNum = String(nextActIdx + 1).padStart(2, "0");

  const handleReplay = () => {
    triggerActPhenomenon(currentAct.id, {
      physics,
      onPulseSound,
      allowCameraMove: false,
      replay: true,
    });
  };

  const handleCycleCamera = () => {
    const presets = effectiveCameraPresets;
    if (!presets.length) return;
    const idx = presets.findIndex((p) => p.id === activePreset?.id);
    const next = presets[(idx + 1) % presets.length];
    requestDirectorPreset(next.id);
    onPulseSound("chime");
  };

  const handleToggleVoice = () => {
    if (speech.active) {
      speech.stop();
    } else {
      speech.speakNow(guide.greeting[locale]);
    }
  };

  return (
    <section
      data-testid="quiet-postaction-tray"
      className="obs-tray pointer-events-auto fixed inset-x-0 bottom-0 z-20 px-3 py-2.5 sm:px-10 sm:py-3.5"
    >
      {/* Single stacked column below lg keeps every row inside the viewport; 4-column instrument row from lg */}
      <div className="grid grid-cols-1 items-center gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1.1fr)_1px_minmax(0,1fr)_auto] lg:gap-5">
        {/* Tomoko 4:5 museum narrator card (no AI circle, no animate-pulse) */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
          <button
            type="button"
            onClick={() => setTomokoOpen(true)}
            aria-label={tomokoUi.name}
            title={tomokoUi.name}
            className="obs-tomoko-frame h-[48px] w-[38px] shrink-0 transition hover:border-amber-bright sm:h-[58px] sm:w-[46px]"
          >
            <img
              src="./images/tomoko-avatar.webp"
              alt=""
              draggable={false}
              className="block h-full w-full object-cover object-top"
            />
          </button>
          <div className="min-w-0 flex-1">
            <div className="mb-0.5 flex items-center gap-2 sm:mb-1 sm:gap-2.5">
              <span
                className="min-w-0 truncate text-label text-ink-primary"
                style={{ fontVariationSettings: '"wght" 560' }}
              >
                {tomokoUi.name}
              </span>
              <button
                type="button"
                data-testid="quiet-tomoko-play"
                aria-pressed={speech.active}
                aria-label={voiceButtonLabel}
                title={voiceButtonLabel}
                onClick={handleToggleVoice}
                className="shrink-0 rounded-sharp border border-amber/45 px-2 py-0.5 font-mono-tabular text-micro text-amber-bright transition hover:border-amber-bright"
              >
                {speech.active
                  ? `■ ${currentAct.index}`
                  : `▶ ${currentAct.index}`}
              </button>
              {speech.active && speech.duration > 0 && (
                <span className="h-[2px] w-14 overflow-hidden rounded-full bg-white/12">
                  <span
                    className="block h-full bg-amber-bright transition-[width] duration-150"
                    style={{ width: `${Math.round(speech.progress * 100)}%` }}
                  />
                </span>
              )}
            </div>
            <p className="text-micro leading-[1.34] text-ink-body sm:text-caption sm:leading-snug">
              {guide.greeting[locale]}
            </p>
          </div>
        </div>

        <div className="hidden h-12 w-px bg-white/14 lg:block" />

        {/* Verified live consequence or static metrology readout (zero extra overlays, <=0.5 Hz phase updates) */}
        {(() => {
          const activeLive =
            !testMode && liveConsequence && liveConsequence.act === currentAct.id
              ? liveConsequence
              : null;
          const headlineTone =
            activeLive?.severity === "critical"
              ? "text-danger"
              : activeLive?.severity === "memorial"
                ? "text-accent-muted"
                : "text-amber-bright";
          const fallbackHeadline = isExoAct1
            ? activeStarSystemPreset.name[locale]
            : manifest.postFormula[locale];
          const exoPlanetCount = activeStarSystemPreset.planets.length;
          const fallbackSubline = isExoAct1
            ? ui.archAudit.exoBodies.replace("{count}", String(exoPlanetCount)).replace("{epoch}", activeStarSystemPreset.epoch)
            : manifest.postSub[locale];
          return (
            <div
              data-testid="quiet-consequence-readout"
              className="flex min-h-[4.5rem] min-w-0 flex-col justify-center font-mono-tabular transition-opacity duration-200 sm:min-h-[4.75rem]"
              data-consequence-phase={activeLive?.phaseKey ?? "static"}
            >
              <div
                className={`line-clamp-2 whitespace-normal break-words text-label font-medium leading-ui transition-colors duration-200 sm:text-body ${headlineTone}`}
              >
                {activeLive ? activeLive.headline[locale] : fallbackHeadline}
              </div>
              <div className="mt-1 line-clamp-2 whitespace-normal break-words text-caption leading-ui text-ink-body">
                {activeLive ? activeLive.subline[locale] : fallbackSubline}
              </div>
            </div>
          );
        })()}

        {/* Signature Director camera switch + Next Chapter (single clean row on mobile >=360px) */}
        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end sm:gap-2">
          {effectiveCameraPresets.length > 1 && activePreset && (
            <button
              type="button"
              data-testid="director-camera-preset-button"
              onClick={handleCycleCamera}
              title={`${ui.archAudit.viewPrefix}${activePreset.label[locale]}`}
              className={["obs-btn-ghost min-h-[40px] sm:min-h-[36px] min-w-0 max-w-full overflow-hidden px-2",
                "py-1.5 text-left text-micro leading-tight sm:px-3 sm:py-2 sm:text-caption sm:leading-snug"].join(" ")}
            >
              <span className="min-w-0 truncate leading-tight sm:whitespace-normal sm:break-words">
                <span className="hidden sm:inline">
                  {ui.archAudit.viewPrefix}
                </span>
                {activePreset.label[locale]}
              </span>
            </button>
          )}
          <button
            type="button"
            data-testid="act-replay-button"
            onClick={handleReplay}
            aria-label={`↻ ${replayLabel}`}
            title={replayLabel}
            className="obs-btn-ghost min-h-[40px] sm:min-h-[36px] min-w-0 shrink-0 px-2.5 py-1.5 text-left text-caption leading-snug sm:py-2"
          >
            <span aria-hidden="true">↻</span>
            <span className="hidden sm:inline">{replayLabel}</span>
          </button>
          <button
            type="button"
            data-testid="hud-expand-button"
            data-console-nudge={consoleNudge.active ? "hop" : undefined}
            data-console-nudge-static={consoleNudge.staticHint ? "true" : undefined}
            onClick={() => useObservatoryStore.getState().toggleHudCollapsed()}
            aria-expanded={!hudCollapsed}
            aria-controls={!hudCollapsed ? "observatory-inspector" : undefined}
            aria-label={`${consoleLabel} (C)`}
            title={`${consoleLabel} (C)`}
            className={["obs-console-nudge inline-flex min-h-[44px] sm:min-h-[36px] min-w-0 shrink-0 items-center",
              "justify-center gap-1.5 rounded-sharp border border-accent/34 bg-accent/10 px-2 py-1.5 text-left",
              "font-mono-tabular text-micro font-medium leading-snug text-accent-strong transition hover:border-accent-strong/75 hover:bg-accent/18 hover:text-ink-strong sm:px-2.5 sm:py-2 sm:text-caption"].join(" ")}
          >
            <SlidersHorizontal size={12} aria-hidden="true" className="hidden shrink-0 sm:inline" />
            <span aria-hidden="true" className="sm:hidden">⌃</span>
            {consoleNudge.hasPip && (
              <span aria-hidden="true" className="obs-console-nudge-pip" />
            )}
            <span>{consoleLabel}</span>
            <kbd className="obs-kbd-hint hidden rounded border border-accent/30 bg-accent/12 px-1 font-mono-tabular text-micro leading-tight text-accent-strong xl:inline">
              C
            </kbd>
          </button>
          {(() => {
            const nextChapterLabel =
              ui.archAudit.nextChapter.replace("{number}", nextActNum);
            return (
              <button
                type="button"
                data-testid="quiet-next-chapter-button"
                aria-label={nextChapterLabel}
                title={nextChapterLabel}
                onClick={() => stepAct(1)}
                className="obs-btn-ghost min-h-[40px] sm:min-h-[36px] min-w-0 shrink-0 px-2 py-1.5 text-left text-micro leading-snug sm:px-3 sm:py-2 sm:text-caption"
              >
                <span className="whitespace-nowrap leading-snug">
                  <span className="sm:hidden">{nextActNum}</span>
                  <span className="hidden sm:inline">{nextChapterLabel}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-amber-bright">
                  →
                </span>
              </button>
            );
          })()}
        </div>
      </div>
    </section>
  );
}
