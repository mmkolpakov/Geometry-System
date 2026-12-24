import { SlidersHorizontal } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { CANON_MANIFEST } from "../../content/canonManifest";
import { TOMOKO_ACT_GUIDES, TOMOKO_UI } from "../../content/tomokoGuide";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { useTomokoSpeech } from "../../hooks/useTomokoSpeech";
import { ACT_ORDER, useObservatoryStore } from "../../state/observatoryStore";
import { triggerActPhenomenon } from "./actPhenomenon";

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
    hudCollapsed,
    tomokoOpen,
    actActionDone,
    directorPresetId,
    markActActionDone,
    requestDirectorPreset,
    setTomokoOpen,
    stepAct,
  } = useObservatoryStore(
    useShallow((s) => ({
      act: s.act,
      locale: s.locale,
      hudCollapsed: s.hudCollapsed,
      tomokoOpen: s.tomokoOpen,
      actActionDone: s.actActionDone,
      directorPresetId: s.directorPresetId,
      markActActionDone: s.markActActionDone,
      requestDirectorPreset: s.requestDirectorPreset,
      setTomokoOpen: s.setTomokoOpen,
      stepAct: s.stepAct,
    })),
  );

  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const manifest = CANON_MANIFEST[currentAct.id];
  const entryMetaBottom = manifest.entryMetaBottom[locale];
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

  // Hide lower story overlay while a side drawer is open to protect free 3D viewport >= 75%
  if (!hudCollapsed || tomokoOpen) return null;

  const activePreset =
    manifest.cameraPresets.find((p) => p.id === directorPresetId) ??
    manifest.cameraPresets[0];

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
    const presets = manifest.cameraPresets;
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
              <span className="min-w-0 break-words">{manifest.kicker[locale]}</span>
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
              <span className="text-amber-bright">{manifest.heroHighlight[locale]}</span>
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

          <div className="pointer-events-auto self-end flex w-full items-center justify-between gap-2 text-left sm:w-auto sm:block min-w-0 max-w-full break-words rounded-xl border border-[#e8cfa0]/20 bg-[#0b0a08]/82 px-3.5 py-2 font-mono-tabular text-[12px] leading-relaxed text-balance text-[#f2ece0] drop-shadow-[0_1px_6px_rgba(4,6,10,0.98)] backdrop-blur-md sm:text-right sm:text-[13px]">
            <div className="hidden font-medium text-[#f2ddb2] sm:block">
              {manifest.entryMetaTop[locale]}
            </div>
            <div className="hidden text-[12px] text-[#cfc5b4] sm:block">
              {locale === "ru"
                ? "Вращайте мышью · клик по телу — перелёт"
                : locale === "zh-CN"
                  ? "拖动旋转 · 点击天体飞掠"
                  : "Drag to orbit · click a body to fly"}
            </div>
            <div className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1 sm:justify-end">
              <span>
                <span className="sm:hidden">{`${manifest.entryMetaTop[locale]} — `}</span>
                {entryMetaParts.map((part, index) =>
                  part.startsWith("(JD") ? (
                    <span key={index} className="hidden sm:inline">{part}</span>
                  ) : /^\d{4}-\d{2}-\d{2}$/.test(part) ? (
                    <span key={`${part}-${index}`} className="whitespace-nowrap">
                      {part}
                    </span>
                  ) : (
                    part
                  ),
                )}
              </span>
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
                className="obs-touch-target inline-flex min-h-[44px] sm:min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#e8cfa0]/34 bg-[#e8cfa0]/10 px-2.5 py-1 text-[12px] font-medium text-[#f2ddb2] transition hover:border-[#f2ddb2]/75 hover:bg-[#e8cfa0]/18 hover:text-[#fffaf0]"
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
        </div>
      </section>
    );
  }

  return (
    <section
      data-testid="quiet-postaction-tray"
      className="obs-tray pointer-events-auto fixed inset-x-0 bottom-0 z-20 px-4 py-3 sm:px-10 sm:py-3.5"
    >
      {/* Single stacked column below lg keeps every row inside the viewport; 4-column instrument row from lg */}
      <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-[minmax(0,1.1fr)_1px_minmax(0,1fr)_auto] lg:gap-5">
        {/* Tomoko 4:5 museum narrator card (no AI circle, no animate-pulse) */}
        <div className="flex min-w-0 items-center gap-3.5">
          <button
            type="button"
            onClick={() => setTomokoOpen(true)}
            aria-label={tomokoUi.name}
            title={tomokoUi.name}
            className="obs-tomoko-frame h-[58px] w-[46px] shrink-0 transition hover:border-amber-bright"
          >
            <img
              src="./images/tomoko-avatar.webp"
              alt=""
              draggable={false}
              className="block h-full w-full object-cover object-top"
            />
          </button>
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2.5">
              <span
                className="min-w-0 truncate text-[13.5px] text-ink-primary"
                style={{ fontVariationSettings: '"wght" 560' }}
              >
                {tomokoUi.name}
              </span>
              <button
                type="button"
                data-testid="quiet-tomoko-play"
                aria-pressed={speech.active}
                onClick={handleToggleVoice}
                className="shrink-0 rounded-[2px] border border-amber/45 px-2 py-0.5 font-mono-tabular text-[11.5px] text-amber-bright transition hover:border-amber-bright"
              >
                {speech.active
                  ? `■ ${currentAct.index}`
                  : `▶ ${currentAct.index}`}
              </button>
            </div>
            <p className="line-clamp-3 text-[12.5px] leading-snug text-[#dde2e7] sm:line-clamp-2 lg:line-clamp-none">
              {guide.greeting[locale]}
            </p>
          </div>
        </div>

        <div className="hidden h-12 w-px bg-white/14 lg:block" />

        {/* Verified physics & metrology readout */}
        <div className="min-w-0 font-mono-tabular">
          <div className="whitespace-normal break-words text-[13.5px] font-medium leading-snug text-[#f7cf8d] sm:text-[14.5px]">
            {manifest.postFormula[locale]}
          </div>
          <div className="mt-1 whitespace-normal break-words text-[12.5px] leading-snug text-[#d2d8e0]">
            {manifest.postSub[locale]}
          </div>
        </div>

        {/* Signature Director camera switch + Next Chapter */}
        <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-2 sm:w-auto sm:justify-end">
          {manifest.cameraPresets.length > 1 && activePreset && (
            <button
              type="button"
              data-testid="director-camera-preset-button"
              onClick={handleCycleCamera}
              className="obs-btn-ghost h-auto min-w-0 max-w-full whitespace-normal break-words py-2 text-left leading-snug"
            >
              <span className="min-w-0 whitespace-normal break-words leading-snug">
                {locale === "ru" ? "Ракурс: " : locale === "zh-CN" ? "机位: " : "View: "}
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
            className="obs-btn-ghost min-h-[36px] min-w-0 shrink-0 px-2.5 py-2 text-left text-[12px] leading-snug"
          >
            <span aria-hidden="true">↻</span>
            <span>{replayLabel}</span>
          </button>
          <button
            type="button"
            data-testid="hud-expand-button"
            onClick={() => useObservatoryStore.getState().toggleHudCollapsed()}
            aria-expanded={!hudCollapsed}
            aria-controls="observatory-inspector"
            aria-label={consoleLabel}
            title={`${consoleLabel} (C)`}
            className="obs-btn-ghost min-h-[44px] sm:min-h-[36px] min-w-0 shrink-0 px-2.5 py-2 text-left text-[12px] leading-snug"
          >
            <SlidersHorizontal size={12} aria-hidden="true" className="hidden shrink-0 sm:inline" />
            <span aria-hidden="true" className="sm:hidden">⌃</span>
            <span>{consoleLabel}</span>
          </button>
          <button
            type="button"
            data-testid="quiet-next-chapter-button"
            onClick={() => stepAct(1)}
            className="obs-btn-ghost h-auto min-w-0 max-w-full whitespace-normal break-words py-2 text-left leading-snug"
          >
            <span className="min-w-0 whitespace-normal break-words leading-snug">
              {locale === "ru"
                ? `Глава ${nextActNum}`
                : locale === "zh-CN"
                  ? `第 ${nextActNum} 章`
                  : `Ch. ${nextActNum}`}
            </span>
            <span aria-hidden="true" className="shrink-0 text-amber-bright">
              →
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
