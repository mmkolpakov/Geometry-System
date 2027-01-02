import { SlidersHorizontal } from "lucide-react";
import { Suspense, lazy } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import { CANON_MANIFEST } from "../../content/canonManifest";
import { isCanonicalSolarSystem } from "../../content/directorPresets";
import { UI_STRINGS } from "../../content/uiStrings";
import { getStarSystemPreset } from "../../data/starSystems";
import { ASTRO } from "../../domain/constants";
import { solarYearsToJulianDate } from "../../domain/epochLifecycle";
import { solarDate } from "../../domain/systems";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import { useConsoleNudge } from "../../hooks/useConsoleNudge";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { useObservatoryStore } from "../../state/observatoryStore";
import { triggerActPhenomenon } from "./actPhenomenon";

const loadQuietPostActionTray = () =>
  import("./QuietPostActionTray").then((m) => ({
    default: m.QuietPostActionTray,
  }));
const QuietPostActionTray = lazy(loadQuietPostActionTray);

function solarKicker(year: number, locale: "ru" | "en" | "zh-CN") {
  const name = year <= 1964
    ? { ru: "Начало космической эры", en: "Dawn of the Space Age", "zh-CN": "航天时代的开端" }
    : year >= 1968 && year <= 1979
      ? { ru: "База «Красный берег»", en: "Red Coast Base", "zh-CN": "红岸基地" }
      : year >= 1980 && year <= 2001
        ? { ru: "Эпоха «Мира» и шаттлов", en: "Mir & Shuttle Era", "zh-CN": "和平号与航天飞机时代" }
        : year >= 2333
          ? { ru: "Эра бункеров", en: "Bunker Era", "zh-CN": "掩体纪元" }
          : year >= 2271
            ? { ru: "Эра вещания", en: "Broadcast Era", "zh-CN": "广播纪元" }
            : year >= 2070
              ? { ru: "Эра кризиса и сдерживания", en: "Crisis & Deterrence Era", "zh-CN": "危机与威慑纪元" }
              : { ru: "Солнечная система", en: "Solar System", "zh-CN": "太阳系" };
  return `${name[locale]} · ${year}`;
}

export const QUIET_STORY_SCRIM_STYLE = {
  background:
    "radial-gradient(ellipse 92% 92% at 18% 100%, color-mix(in oklab, var(--color-canvas) 96%, transparent) 0%, color-mix(in oklab, var(--color-canvas) 78%, transparent) 46%, color-mix(in oklab, var(--color-canvas) 34%, transparent) 72%, transparent 94%)",
} as const;

/**
 * Quiet spatial storytelling layer:
 * - Before action (0s): 1 crisp fact line + 1 tactile keycap CTA (zero patronizing AI subcaptions).
 * - After action: lazy-loads the compact 1-row instrument tray containing Tomoko's 4:5 museum card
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
  const ui = UI_STRINGS[locale];
  const currentAct =
    OBSERVATORY_ACT_META.find((a) => a.id === act) ?? OBSERVATORY_ACT_META[0];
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
  const topSegments = entryMetaTop
    .split(/\s+·\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const bottomSegments = entryMetaBottom
    .split(/\s+·\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const isDone = Boolean(actActionDone[currentAct.id]);
  const consoleNudge = useConsoleNudge();

  // Hide lower story overlay while a side drawer or onboarding tour is open
  if (!hudCollapsed || tomokoOpen || tourOpen) return null;

  const handlePrimaryAction = () => {
    void loadQuietPostActionTray();
    markActActionDone(currentAct.id);
    triggerActPhenomenon(currentAct.id, {
      physics,
      onPulseSound,
      allowCameraMove: true,
    });
  };

  const consoleLabel = ui.archAudit.console;

  if (!isDone) {
    return (
      <section
        data-testid="quiet-entry-overlay"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 max-h-[31.9dvh] overflow-y-auto overscroll-contain"
      >
        <div className="obs-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-[32vh] sm:h-[340px]" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[32vh] sm:h-[440px]"
          style={QUIET_STORY_SCRIM_STYLE}
        />
        <div className="relative flex flex-col justify-end gap-2 px-4 pb-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:px-10 sm:pb-10">
          <div className="pointer-events-auto min-w-0 max-w-[40rem]">
            <div className="mb-2 flex items-center gap-2.5 text-label text-ink-primary drop-shadow-[0_1px_4px] drop-shadow-canvas/95 sm:mb-3 sm:text-body">
              <span className="min-w-0 break-words">{kicker}</span>
            </div>
            <h1
              className="mb-2 min-h-0 max-w-[21ch] break-words text-title leading-display tracking-display text-ink-primary obs-story-shadow sm:mb-6 sm:min-h-0 sm:text-display"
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
              onPointerEnter={() => void loadQuietPostActionTray()}
              onFocus={() => void loadQuietPostActionTray()}
              onClick={handlePrimaryAction}
              className="obs-btn-key w-full sm:w-auto"
            >
              <span>{manifest.ctaLabel[locale]}</span>
              <span aria-hidden="true" className="font-mono-tabular text-cta-ink">
                →
              </span>
            </button>
          </div>

          <div className={["pointer-events-auto self-end flex w-full items-center justify-between gap-2.5 text-left sm:w-auto min-w-0 max-w-full break-words rounded-xl border",
            "border-accent/20 bg-panel-bar/82 px-3.5 py-2 font-mono-tabular text-caption leading-snug text-ink-warm drop-shadow-[0_1px_6px] drop-shadow-canvas/98 backdrop-blur-md"].join(" ")}>
            <div className="min-w-0 overflow-hidden">
              <div className="-ml-4 flex flex-wrap items-baseline gap-y-0.5">
                {topSegments.map((seg, segIdx) => (
                  <span
                    key={`top-${segIdx}`}
                    className={`relative max-w-full pl-4 font-medium text-accent-strong ${
                      seg.length <= 28 ? "whitespace-nowrap" : ""
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-0 w-4 select-none text-center text-ink-warm-muted"
                    >
                      ·
                    </span>
                    {seg}
                  </span>
                ))}
                {bottomSegments.map((seg, segIdx) => {
                  const subParts = seg.split(/(\d{4}-\d{2}-\d{2}|\(JD\s*\/?\s*[^)]+\))/g);
                  return (
                    <span
                      key={`bot-${segIdx}`}
                      className="relative max-w-full pl-4 text-ink-warm-body"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-0 top-0 w-4 select-none text-center text-ink-warm-muted"
                      >
                        ·
                      </span>
                      {subParts.map((part, index) =>
                        part.startsWith("(JD") ? (
                          <span key={index} className="hidden lg:inline text-ink-warm-muted">
                            {part}
                          </span>
                        ) : /^\d{4}-\d{2}-\d{2}$/.test(part) ? (
                          <span key={`${part}-${index}`} className="whitespace-nowrap">
                            {part}
                          </span>
                        ) : (
                          part
                        ),
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
            <span aria-hidden="true" className="hidden text-ink-warm-muted sm:inline">
              │
            </span>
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
              className={["obs-touch-target obs-console-nudge inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-accent/34",
                "bg-accent/10 px-2 py-1 text-caption font-medium text-accent-strong transition hover:border-accent-strong/75 hover:bg-accent/18 hover:text-ink-strong"].join(" ")}
            >
              <SlidersHorizontal size={12} aria-hidden="true" className="hidden shrink-0 sm:inline" />
              <span aria-hidden="true" className="sm:hidden">⌃</span>
              {consoleNudge.hasPip && (
                <span aria-hidden="true" className="obs-console-nudge-pip" />
              )}
              <span>{consoleLabel}</span>
              <kbd className="hidden rounded border border-accent/30 bg-accent/12 px-1 font-mono-tabular text-micro leading-tight text-accent-strong sm:inline">
                C
              </kbd>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <Suspense fallback={null}>
      <QuietPostActionTray
        currentAct={currentAct}
        locale={locale}
        testMode={testMode}
        hudCollapsed={hudCollapsed}
        consoleNudge={consoleNudge}
        directorPresetId={directorPresetId}
        activeStarSystemId={activeStarSystemId}
        customStarSystem={customStarSystem}
        activeStarSystemPreset={activeStarSystemPreset}
        isExoAct1={isExoAct1}
        physics={physics}
        onPulseSound={onPulseSound}
        requestDirectorPreset={requestDirectorPreset}
        setTomokoOpen={setTomokoOpen}
        stepAct={stepAct}
      />
    </Suspense>
  );
}
