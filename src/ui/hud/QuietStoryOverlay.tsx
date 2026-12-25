import { SlidersHorizontal } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { CANON_MANIFEST } from "../../content/canonManifest";
import {
  getEffectiveDirectorCameraPresets,
  isCanonicalSolarSystem,
} from "../../content/directorPresets";
import { TOMOKO_ACT_GUIDES, TOMOKO_UI } from "../../content/tomokoGuide";
import { getStarSystemPreset } from "../../data/starSystems";
import { ASTRO } from "../../domain/constants";
import { solarYearsToJulianDate } from "../../domain/epochLifecycle";
import { solarDate } from "../../domain/systems";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { useTomokoSpeech } from "../../hooks/useTomokoSpeech";
import {
  getLiveConsequence,
  subscribeLiveConsequence,
} from "../../state/liveConsequence";
import { ACT_ORDER, useObservatoryStore } from "../../state/observatoryStore";
import { triggerActPhenomenon } from "./actPhenomenon";

function solarKicker(year: number, locale: "ru" | "en" | "zh-CN") {
  const name = year <= 1964
    ? { ru: "Начало космической эры", en: "Dawn of the Space Age", "zh-CN": "航天时代的开端" }
    : year >= 1968 && year <= 1979
      ? { ru: "База «Красный берег»", en: "Red Coast Base", "zh-CN": "红岸基地" }
      : year >= 1980 && year <= 2001
        ? { ru: "Эпоха «Мира» и шаттлов", en: "Mir & Shuttle Era", "zh-CN": "和平号与航天飞机时代" }
        : year >= 2271
          ? { ru: "Эра бункеров", en: "Bunker Era", "zh-CN": "掩体纪元" }
          : year >= 2071
            ? { ru: "Эра кризиса и сдерживания", en: "Crisis & Deterrence Era", "zh-CN": "危机与威慑纪元" }
            : { ru: "Солнечная система", en: "Solar System", "zh-CN": "太阳系" };
  return `${name[locale]} · ${year}`;
}

export const QUIET_STORY_SCRIM_STYLE = {
  background:
    "radial-gradient(ellipse 84% 88% at 10% 100%, rgba(4,6,10,0.92) 0%, rgba(4,6,10,0.60) 44%, rgba(4,6,10,0.18) 70%, rgba(4,6,10,0) 94%)",
} as const;

/**
 * Quiet 2026->2030 spatial storytelling layer (Cycle 8 + Cycle 9):
 * - Before action (0s): 1 crisp fact line + 1 tactile keycap CTA (zero patronizing AI subcaptions).
 * - After action: replaces CTA with a compact 1-row instrument tray containing Tomoko's 4:5 museum card
 *   (canonical line + audio playback), verified physics readout, signature camera preset switcher, and Next Chapter.
 * Hidden automatically when either right drawer (Tomoko or Console) is expanded so free3D stays >= 75%.
 */
export function QuietStoryOverlay({
  physics,
  onPulseSound,
}: {
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    act,
    locale,
    testMode,
    hudCollapsed,
    tomokoOpen,
    tourOpen,
    actActionDone,
    directorPresetId,
    activeStarSystemId,
    customStarSystem,
    markActActionDone,
    requestDirectorPreset,
    setTomokoOpen,
    stepAct,
  } = useObservatoryStore(
    useShallow((s) => ({
      act: s.act,
      locale: s.locale,
      testMode: s.testMode,
      hudCollapsed: s.hudCollapsed,
      tomokoOpen: s.tomokoOpen,
      tourOpen: s.tourOpen,
      actActionDone: s.actActionDone,
      directorPresetId: s.directorPresetId,
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
      markActActionDone: s.markActActionDone,
      requestDirectorPreset: s.requestDirectorPreset,
      setTomokoOpen: s.setTomokoOpen,
      stepAct: s.stepAct,
    })),
  );
  const liveConsequence = useSyncExternalStore(
    subscribeLiveConsequence,
    getLiveConsequence,
    () => null,
  );

  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const manifest = CANON_MANIFEST[currentAct.id];
  const activeStarSystemPreset = getStarSystemPreset(
    activeStarSystemId,
    customStarSystem,
  );
  const isExoAct1 =
    currentAct.id === "red-coast" &&
    !isCanonicalSolarSystem(activeStarSystemPreset);
  // J2000 starts at noon. Subscribe to the noon of each UTC day.
  const epochYears = useObservatoryStore((s) =>
    currentAct.id === "red-coast" && !isExoAct1
      ? Math.round(s.solarYears * ASTRO.JULIAN_YEAR_DAYS) / ASTRO.JULIAN_YEAR_DAYS
      : null,
  );
  const effectiveCameraPresets = getEffectiveDirectorCameraPresets(
    currentAct.id,
    activeStarSystemId,
    customStarSystem,
  );
  const entryMetaTop = isExoAct1
    ? activeStarSystemPreset.name[locale]
    : manifest.entryMetaTop[locale];
  let kicker = manifest.kicker[locale];
  let entryMetaBottom = isExoAct1
    ? activeStarSystemPreset.epoch
    : manifest.entryMetaBottom[locale];
  if (epochYears !== null) {
    const date = solarDate(epochYears);
    const epoch = { ru: "эпоха", en: "epoch", "zh-CN": "历元" }[locale];
    kicker = solarKicker(date.getUTCFullYear(), locale);
    entryMetaBottom = `${epoch} ${date.toISOString().slice(0, 10)} (JD ${solarYearsToJulianDate(epochYears).toFixed(1)})`;
  }
  const entryMetaParts = entryMetaBottom.split(/(\d{4}-\d{2}-\d{2}|\(JD\s*\/?\s*[^)]+\))/g);
  const guide = TOMOKO_ACT_GUIDES[currentAct.id];
  const tomokoUi = TOMOKO_UI[locale];
  const isDone = Boolean(actActionDone[currentAct.id]);

  const speech = useTomokoSpeech({
    locale,
    text: guide.greeting[locale],
    enabled: false,
    actId: currentAct.id,
    isGreeting: true,
  });

  // Hide lower story overlay while a side drawer or onboarding tour is open
  if (!hudCollapsed || tomokoOpen || tourOpen) return null;

  const activePreset =
    effectiveCameraPresets.find((p) => p.id === directorPresetId) ??
    effectiveCameraPresets[0];

  const handlePrimaryAction = () => {
    markActActionDone(currentAct.id);
    triggerActPhenomenon(currentAct.id, {
      physics,
      onPulseSound,
      allowCameraMove: true,
    });
  };

  const replayLabel = locale === "ru" ? "Повтор" : locale === "zh-CN" ? "重播" : "Replay";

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

  const nextActIdx = (ACT_ORDER.indexOf(currentAct.id) + 1) % ACT_ORDER.length;
  const nextActNum = String(nextActIdx + 1).padStart(2, "0");
  const consoleLabel =
    locale === "ru" ? "Пульт" : locale === "zh-CN" ? "控制台" : "Console";

  if (!isDone) {
    return (
      <section
        data-testid="quiet-entry-overlay"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20"
      >
        <div className="obs-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-[280px] sm:h-[340px]" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[360px] sm:h-[440px]"
          style={QUIET_STORY_SCRIM_STYLE}
        />
        <div className="relative flex flex-col justify-end gap-4 px-4 pb-4 sm:flex-row sm:items-end sm:justify-between sm:px-10 sm:pb-10">
          <div className="pointer-events-auto min-w-0 max-w-[40rem]">
            <div className="mb-2 flex items-center gap-2.5 text-[13px] text-[#e5ebf2] drop-shadow-[0_1px_4px_rgba(4,6,10,0.95)] sm:mb-3 sm:text-[14.5px]">
              <span className="font-mono-tabular text-amber-bright">
                {currentAct.index}
              </span>
              <span className="text-ink-muted">—</span>
              <span className="min-w-0 break-words">{kicker}</span>
            </div>
            <h1
              className="mb-4 min-h-[84px] max-w-[21ch] break-words text-[24px] leading-[1.09] tracking-[-0.024em] text-ink-primary sm:mb-6 sm:min-h-0 sm:text-[42px] lg:text-[46px]"
              style={{
                fontVariationSettings: '"wght" 565',
                textWrap: "balance",
                marginLeft: "-0.025em",
              }}
            >
              {manifest.heroPrefix[locale]}
              <span className="whitespace-nowrap text-amber-bright">{manifest.heroHighlight[locale]}</span>
              {manifest.heroSuffix[locale]}
            </h1>
            <button
              type="button"
              data-testid="quiet-primary-cta"
              onClick={handlePrimaryAction}
              className="obs-btn-key w-full sm:w-auto"
            >
              <span>{manifest.ctaLabel[locale]}</span>
              <span aria-hidden="true" className="font-mono-tabular text-[#3a2e1a]">
                →
              </span>
            </button>
          </div>

          <div className="pointer-events-auto self-end flex w-full items-center justify-between gap-2.5 text-left sm:w-auto min-w-0 max-w-full break-words rounded-xl border border-[#e8cfa0]/20 bg-[#0b0a08]/82 px-3.5 py-2 font-mono-tabular text-[12px] leading-snug text-[#f2ece0] drop-shadow-[0_1px_6px_rgba(4,6,10,0.98)] backdrop-blur-md sm:text-[12.5px]">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-medium text-[#f2ddb2]">
                {entryMetaTop}
              </span>
              <span aria-hidden="true" className="text-[#8e8474]">·</span>
              <span className="text-[#dfd7c8]">
                {entryMetaParts.map((part, index) =>
                  part.startsWith("(JD") ? (
                    <span key={index} className="hidden lg:inline text-[#b8ae9c]">{part}</span>
                  ) : /^\d{4}-\d{2}-\d{2}$/.test(part) ? (
                    <span key={`${part}-${index}`} className="whitespace-nowrap">
                      {part}
                    </span>
                  ) : (
                    part
                  ),
                )}
              </span>
            </div>
            <span aria-hidden="true" className="hidden text-[#8e8474] sm:inline">
              │
            </span>
            <button
              type="button"
              data-testid="hud-expand-button"
              onClick={() => useObservatoryStore.getState().toggleHudCollapsed()}
              aria-expanded={!hudCollapsed}
              aria-controls="observatory-inspector"
              aria-label={consoleLabel}
              title={`${consoleLabel} (C)`}
              className="obs-touch-target inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[#e8cfa0]/34 bg-[#e8cfa0]/10 px-2.5 py-1 text-[12px] font-medium text-[#f2ddb2] transition hover:border-[#f2ddb2]/75 hover:bg-[#e8cfa0]/18 hover:text-[#fffaf0]"
            >
              <SlidersHorizontal size={12} aria-hidden="true" className="hidden shrink-0 sm:inline" />
              <span aria-hidden="true" className="sm:hidden">⌃</span>
              <span>{consoleLabel}</span>
              <kbd className="hidden rounded border border-[#e8cfa0]/30 bg-[#e8cfa0]/12 px-1 font-mono-tabular text-[11px] leading-tight text-[#f2ddb2] sm:inline">
                C
              </kbd>
            </button>
          </div>
        </div>
      </section>
    );
  }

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
                className="min-w-0 truncate text-[13px] text-ink-primary sm:text-[13.5px]"
                style={{ fontVariationSettings: '"wght" 560' }}
              >
                {tomokoUi.name}
              </span>
              <button
                type="button"
                data-testid="quiet-tomoko-play"
                aria-pressed={speech.active}
                onClick={handleToggleVoice}
                className="shrink-0 rounded-[2px] border border-amber/45 px-2 py-0.5 font-mono-tabular text-[11px] text-amber-bright transition hover:border-amber-bright sm:text-[11.5px]"
              >
                {speech.active
                  ? `■ ${currentAct.index}`
                  : `▶ ${currentAct.index}`}
              </button>
            </div>
            <p className="text-[11.75px] leading-[1.34] text-[#dde2e7] sm:text-[12.5px] sm:leading-snug">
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
              ? "text-[#ffb878]"
              : activeLive?.severity === "memorial"
                ? "text-[#e6d5b5]"
                : "text-[#f7cf8d]";
          const fallbackHeadline = isExoAct1
            ? activeStarSystemPreset.name[locale]
            : manifest.postFormula[locale];
          const exoPlanetCount = activeStarSystemPreset.planets.length;
          const fallbackSubline = isExoAct1
            ? locale === "ru"
              ? `${exoPlanetCount} тел в пресете · ${activeStarSystemPreset.epoch}`
              : locale === "zh-CN"
                ? `预设含 ${exoPlanetCount} 颗天体 · ${activeStarSystemPreset.epoch}`
                : `${exoPlanetCount} catalogued bodies · ${activeStarSystemPreset.epoch}`
            : manifest.postSub[locale];
          return (
            <div
              className="min-w-0 font-mono-tabular"
              data-consequence-phase={activeLive?.phaseKey ?? "static"}
            >
              <div
                className={`whitespace-normal break-words text-[13.5px] font-medium leading-snug sm:text-[14.5px] ${headlineTone}`}
              >
                {activeLive ? activeLive.headline[locale] : fallbackHeadline}
              </div>
              <div className="mt-1 whitespace-normal break-words text-[12.5px] leading-snug text-[#d2d8e0]">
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
              title={`${locale === "ru" ? "Ракурс: " : locale === "zh-CN" ? "机位: " : "View: "}${activePreset.label[locale]}`}
              className="obs-btn-ghost min-h-[40px] sm:min-h-[36px] min-w-0 max-w-full overflow-hidden px-2 py-1.5 text-left text-[11.5px] leading-tight sm:px-3 sm:py-2 sm:text-[12px] sm:leading-snug"
            >
              <span className="min-w-0 truncate leading-tight sm:whitespace-normal sm:break-words">
                <span className="hidden sm:inline">
                  {locale === "ru" ? "Ракурс: " : locale === "zh-CN" ? "机位: " : "View: "}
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
            className="obs-btn-ghost min-h-[40px] sm:min-h-[36px] min-w-0 shrink-0 px-2.5 py-1.5 text-left text-[12px] leading-snug sm:py-2"
          >
            <span aria-hidden="true">↻</span>
            <span className="hidden sm:inline">{replayLabel}</span>
          </button>
          <button
            type="button"
            data-testid="hud-expand-button"
            onClick={() => useObservatoryStore.getState().toggleHudCollapsed()}
            aria-expanded={!hudCollapsed}
            aria-controls="observatory-inspector"
            aria-label={consoleLabel}
            title={`${consoleLabel} (C)`}
            className="obs-btn-ghost min-h-[44px] sm:min-h-[36px] min-w-0 shrink-0 px-2 py-1.5 text-left text-[11.5px] leading-snug sm:px-2.5 sm:py-2 sm:text-[12px]"
          >
            <SlidersHorizontal size={12} aria-hidden="true" className="hidden shrink-0 sm:inline" />
            <span aria-hidden="true" className="sm:hidden">⌃</span>
            <span>{consoleLabel}</span>
          </button>
          {(() => {
            const nextChapterLabel =
              locale === "ru"
                ? `Глава ${nextActNum}`
                : locale === "zh-CN"
                  ? `第 ${nextActNum} 章`
                  : `Ch. ${nextActNum}`;
            return (
              <button
                type="button"
                data-testid="quiet-next-chapter-button"
                aria-label={nextChapterLabel}
                title={nextChapterLabel}
                onClick={() => stepAct(1)}
                className="obs-btn-ghost min-h-[40px] sm:min-h-[36px] min-w-0 shrink-0 px-2 py-1.5 text-left text-[11.5px] leading-snug sm:px-3 sm:py-2 sm:text-[12px]"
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
