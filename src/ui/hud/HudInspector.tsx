import { X } from "lucide-react";
import { Suspense, useDeferredValue, useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import { SCENE_CONTRACTS } from "../../content/sceneContracts";
import { TOMOKO_UI } from "../../content/tomokoUiStrings";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computeStarSystemHash,
  getStarSystemPreset,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
} from "../../data/starSystems";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import {
  parseObservatoryQuery,
  useObservatoryStore,
} from "../../state/observatoryStore";
import { ActControls } from "../acts/actRegistry";
import { CompactScaleReadout } from "./CompactScaleReadout";
import { triggerActPhenomenon } from "./actPhenomenon";

export function focusInspectorIfExpanded(
  hudCollapsed: boolean,
  el: { focus(options?: FocusOptions): void } | null,
): boolean {
  if (hudCollapsed || !el) return false;
  el.focus({ preventScroll: true });
  return true;
}

/**
 * Pure Simulation Control Deck ("Пульт управления"), separated cleanly from
 * Tomoko's Narrator & Scientific Theory drawer.
 */
export function HudInspector({
  physics,
  onPulseSound,
}: {
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    locale,
    depth,
    act,
    hudCollapsed,
    activeStarSystemId,
    customStarSystem,
    toggleHudCollapsed,
    patch,
    requestFlyToSelected,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      depth: s.depth,
      act: s.act,
      hudCollapsed: s.hudCollapsed,
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
      toggleHudCollapsed: s.toggleHudCollapsed,
      patch: s.patch,
      requestFlyToSelected: s.requestFlyToSelected,
    })),
  );

  const ui = UI_STRINGS[locale];
  const tomokoUi = TOMOKO_UI[locale];
  const arch = ui.archAudit;
  const consoleLabel = arch.console;
  const collapseLabel = arch.collapse;
  const replayLabel = arch.replay;
  const currentAct =
    OBSERVATORY_ACT_META.find((a) => a.id === act) ?? OBSERVATORY_ACT_META[0];
  const activePreset = useMemo(
    () => getStarSystemPreset(activeStarSystemId, customStarSystem),
    [activeStarSystemId, customStarSystem],
  );
  const isCanonicalSolar = useMemo(
    () =>
      activePreset.id === SOLAR_SYSTEM_PRESET.id &&
      computeStarSystemHash(activePreset) === SOLAR_SYSTEM_PRESET_HASH,
    [activePreset],
  );
  const starSystemQuickJumps = useMemo(() => {
    const jumps: { id: string; label: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string | undefined, label: string | undefined) => {
      if (!id || !label || seen.has(id)) return;
      seen.add(id);
      jumps.push({ id, label });
    };

    const primaryStar = activePreset.stars[0];
    add(primaryStar?.id, primaryStar?.name);

    const planets = activePreset.planets
      .filter((planet) => planet.category === "major")
      .slice()
      .sort((a, b) => a.semimajorAu - b.semimajorAu);
    const innermost = planets[0];
    const middleId = activePreset.framePresets.earth.bodyId;
    const middle =
      planets.find((planet) => planet.id === middleId) ??
      planets[Math.floor((planets.length - 1) / 2)];
    const outermost = planets[planets.length - 1];
    add(innermost?.id, innermost?.name);
    add(middle?.id, middle?.name);
    add(outermost?.id, outermost?.name);
    return jumps;
  }, [activePreset]);

  const asideRef = useRef<HTMLElement | null>(null);
  const controlsScrollRef = useRef<HTMLDivElement | null>(null);
  const deferredActId = useDeferredValue(currentAct.id);
  const isActControlsPending = deferredActId !== currentAct.id;

  useEffect(() => {
    focusInspectorIfExpanded(hudCollapsed, asideRef.current);
  }, [hudCollapsed]);

  useEffect(() => {
    if (controlsScrollRef.current) {
      controlsScrollRef.current.scrollTop = 0;
    }
  }, [deferredActId]);

  if (hudCollapsed) {
    return null;
  }

  return (
    <aside
      ref={asideRef}
      id="observatory-inspector"
      tabIndex={-1}
      data-hud-role="inspector"
      data-testid="observatory-inspector"
      aria-label={tomokoUi.controlsHeading}
      className="obs-panel obs-inspector-shell pointer-events-auto flex max-h-[min(62dvh,460px)] w-full min-w-0 max-w-full flex-col overflow-hidden rounded-2xl border-[#e8cfa0]/18 p-3 text-ink-primary focus:outline-none focus-visible:ring-1 focus-visible:ring-amber/60 md:h-full md:max-h-full md:w-[clamp(21rem,23.5vw,32rem)] md:p-4"
    >
      {/* Control Deck Header */}
      <div className="flex shrink-0 items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-nowrap items-center gap-1.5 font-mono-tabular text-[0.71875rem] tracking-[0.06em]">
            <span className="shrink-0 font-semibold text-[#f2ddb2]">
              {currentAct.index} / {OBSERVATORY_ACT_META.length}
            </span>
            {!!ui.epistemic[currentAct.epistemic]?.trim() && (
              <span className="shrink-0 text-[#8e8474]">·</span>
            )}
            <span className="min-w-0 truncate text-[#cfc5b4]">
              {ui.epistemic[currentAct.epistemic]}
            </span>
          </div>
          <h1 className="obs-heading-balance mt-0.5 text-[0.9375rem] leading-tight font-semibold tracking-[-0.02em] text-[#f5f0e6] md:text-[1.0625rem] md:leading-snug">
            {currentAct.title[locale]}
          </h1>
        </div>

        <button
          type="button"
          data-testid="hud-collapse-button"
          onClick={toggleHudCollapsed}
          title={ui.hidePanel}
          aria-label={ui.hidePanel}
          className="obs-touch-target ml-1 flex shrink-0 items-center justify-center rounded-lg p-1.5 text-[#cfc5b4] transition hover:bg-[#e8cfa0]/10 hover:text-[#fffaf0]"
        >
          <X size={15} />
        </button>
      </div>

      {currentAct.id === "red-coast" && !isCanonicalSolar ? (
        <div
          data-testid="quick-story-beats"
          className={`mt-2 grid w-full shrink-0 gap-1.5 pb-0.5 md:flex md:flex-wrap ${
            starSystemQuickJumps.length === 3 ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          {starSystemQuickJumps.map((jump) => (
            <button
              key={jump.id}
              type="button"
              title={jump.label}
              onClick={() => {
                patch({ selectedSolarBody: jump.id, solarFramePreset: null });
                requestFlyToSelected();
                onPulseSound("chime");
              }}
              className="flex min-h-[34px] min-w-0 items-center justify-center rounded-xl border border-[#e8cfa0]/16 bg-[#f5efe2]/[0.04] px-2 py-1 text-center text-[0.65625rem] leading-[1.15] font-medium whitespace-normal text-[#e4dccb] transition hover:border-[#f2ddb2]/55 hover:bg-[#e8cfa0]/14 hover:text-[#fffaf0] md:rounded-full md:px-2.5 md:text-[0.6875rem] [@media(pointer:fine)]:md:min-h-[26px]"
            >
              {jump.label}
            </button>
          ))}
        </div>
      ) : SCENE_CONTRACTS[currentAct.id]?.storyBeats.length ? (
        <div
          data-testid="quick-story-beats"
          className={`mt-2 grid w-full shrink-0 gap-1.5 pb-0.5 md:flex md:flex-wrap ${
            SCENE_CONTRACTS[currentAct.id].storyBeats.length === 3 ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          {SCENE_CONTRACTS[currentAct.id].storyBeats.map((beat) => (
            <button
              key={beat.id}
              type="button"
              title={beat.label[locale]}
              onClick={() => {
                const parsed = parseObservatoryQuery(beat.query);
                delete parsed.locale;
                const aimTarget = parsed.surfaceAimTarget;
                const targetEra = parsed.solarEra;
                delete parsed.surfaceAimTarget;
                patch(parsed);
                if (targetEra) {
                  const st = useObservatoryStore.getState();
                  patch({ solarYearsRev: st.solarYearsRev + 1 });
                  st.requestFlyToSelected();
                }
                if (aimTarget) {
                  useObservatoryStore.getState().requestSurfaceAim(aimTarget);
                }
                onPulseSound("chime");
              }}
              className="flex min-h-[34px] min-w-0 items-center justify-center rounded-xl border border-[#e8cfa0]/16 bg-[#f5efe2]/[0.04] px-2 py-1 text-center text-[0.65625rem] leading-[1.15] font-medium whitespace-normal text-[#e4dccb] transition hover:border-[#f2ddb2]/55 hover:bg-[#e8cfa0]/14 hover:text-[#fffaf0] md:rounded-full md:px-2.5 md:text-[0.6875rem] [@media(pointer:fine)]:md:min-h-[26px]"
            >
              {beat.label[locale]}
            </button>
          ))}
        </div>
      ) : null}

      {/* Pure Simulation Controls Area */}
      <div
        ref={controlsScrollRef}
        id="hud-panel-controls"
        data-hud-section="controls"
        className="obs-controls obs-scroll mt-2 min-h-[132px] flex-1 overflow-y-auto pb-3 overscroll-contain border-t border-[#e8cfa0]/12 pt-2 pr-2 md:mt-3 md:pt-3 md:pr-1"
      >
        <div className="mb-2.5 hidden items-center justify-between gap-2 font-mono-tabular text-[0.65625rem] font-medium tracking-[0.16em] uppercase text-[#a89e8c] md:flex">
          <span>{ui.controlsSectionTitle}</span>
          <CompactScaleReadout className="font-mono-tabular text-[0.71875rem] font-normal normal-case tracking-normal text-[#f2ddb2] lg:hidden" />
        </div>
        <div
          className={`min-h-[240px] transition-opacity duration-150 ${
            isActControlsPending ? "opacity-75" : "opacity-100"
          }`}
        >
          <Suspense
            fallback={
              <div
                data-testid="hud-controls-fallback"
                aria-busy="true"
                className="min-h-[240px] space-y-3 animate-pulse"
              >
                <div className="h-9 rounded-lg bg-white/6" />
                <div className="h-12 rounded-xl bg-white/5" />
                <div className="h-24 rounded-xl bg-white/4" />
              </div>
            }
          >
            <ActControls
              actId={deferredActId}
              depth={depth}
              physics={physics}
              onPulseSound={onPulseSound}
            />
          </Suspense>
        </div>
      </div>

      <div className="mt-1.5 pt-2 flex shrink-0 justify-end gap-2 border-t border-[#e8cfa0]/12 md:mt-2 md:pt-2.5">
        <button
          type="button"
          data-testid="inspector-replay-button"
          onClick={() =>
            triggerActPhenomenon(currentAct.id, {
              physics,
              onPulseSound,
              allowCameraMove: false,
              replay: true,
            })
          }
          title={replayLabel}
          aria-label={`↻ ${replayLabel}`}
          className="obs-touch-target inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e8cfa0]/18 bg-[#f5efe2]/[0.04] px-3 py-1 text-xs font-medium text-[#ece4d6] transition hover:border-[#f2ddb2]/60 hover:text-[#fffaf0]"
        >
          <span aria-hidden="true">↻</span>
          <span>{replayLabel}</span>
        </button>
        <button
          type="button"
          data-testid="hud-expand-button"
          onClick={toggleHudCollapsed}
          aria-expanded={!hudCollapsed}
          aria-controls="observatory-inspector"
          aria-label={`${collapseLabel} ${consoleLabel}`}
          title={`${collapseLabel} ${consoleLabel} (C)`}
          className="obs-touch-target inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#e8cfa0]/34 bg-[#e8cfa0]/10 px-3 py-1 text-xs font-medium text-[#f2ddb2] transition hover:border-[#f2ddb2]/75 hover:bg-[#e8cfa0]/18 hover:text-[#fffaf0]"
        >
          <span aria-hidden="true" className="md:hidden">▾</span>
          <span aria-hidden="true" className="hidden md:inline">›</span>
          <span>{collapseLabel}</span>
        </button>
      </div>
    </aside>
  );
}
