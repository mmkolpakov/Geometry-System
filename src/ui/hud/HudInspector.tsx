import { X } from "lucide-react";
import { Suspense, useDeferredValue, useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { COMPACT_EPISTEMIC_LABELS, OBSERVATORY_ACT_META } from "../../content/actMeta";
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
import { useObservatoryStore } from "../../state/observatoryStore";
import { ActControls } from "../acts/actRegistry";
import { CompactScaleReadout } from "./CompactScaleReadout";
import { applyStoryBeatQuery, triggerActPhenomenon } from "./actPhenomenon";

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
  const deferredActId = useDeferredValue(currentAct.id);
  const isActControlsPending = deferredActId !== currentAct.id;

  useEffect(() => {
    focusInspectorIfExpanded(hudCollapsed, asideRef.current);
  }, [hudCollapsed]);

  useEffect(() => {
    if (asideRef.current) asideRef.current.scrollTop = 0;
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
      className={["obs-panel obs-inspector-shell obs-scroll pointer-events-auto mt-auto",
        "h-[clamp(7rem,calc(33dvh-132px),27dvh)] max-h-[min(62dvh,460px)] w-full min-h-0 min-w-0 max-w-full overflow-y-auto",
        "overscroll-contain rounded-2xl border-accent/18 px-3 py-1.5 text-ink-primary focus:outline-none focus-visible:ring-1 focus-visible:ring-amber/60 md:h-[31.9dvh] md:w-[clamp(21rem,23.5vw,32rem)] md:p-3.5 xl:p-4"].join(" ")}
    >
      {/* Control Deck Header */}
      <div className="flex shrink-0 items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-nowrap items-center gap-1.5 font-mono-tabular text-micro tracking-caps">
            <span className="shrink-0 font-semibold text-accent-strong">
              {currentAct.index} / {OBSERVATORY_ACT_META.length}
            </span>
            {!!ui.epistemic[currentAct.epistemic]?.trim() && (
              <span className="shrink-0 text-ink-warm-muted">·</span>
            )}
            <span
              title={ui.epistemic[currentAct.epistemic]}
              className="min-w-0 truncate text-ink-warm-muted 2xl:hidden"
            >
              {COMPACT_EPISTEMIC_LABELS[currentAct.epistemic]?.[locale] ??
                ui.epistemic[currentAct.epistemic]}
            </span>
            <span className="hidden min-w-0 truncate text-ink-warm-muted 2xl:inline">
              {ui.epistemic[currentAct.epistemic]}
            </span>
          </div>
          <h1 className="obs-heading-balance mt-0.5 text-lead leading-tight font-semibold tracking-tight text-ink-warm md:text-subtitle md:leading-snug">
            {currentAct.title[locale]}
          </h1>
        </div>

        <button
          type="button"
          data-testid="hud-collapse-button"
          onClick={toggleHudCollapsed}
          title={ui.hidePanel}
          aria-label={ui.hidePanel}
          className="obs-touch-target ml-1 flex shrink-0 items-center justify-center rounded-lg p-1.5 text-ink-warm-muted transition hover:bg-accent/10 hover:text-ink-strong"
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
              className={["obs-touch-target flex min-h-[34px] min-w-0 items-center justify-center rounded-xl border",
                "border-accent/16 bg-ink-warm/[0.04] px-2 py-1 text-center text-micro leading-[1.15] font-medium",
                "whitespace-normal text-ink-warm transition hover:border-accent-strong/55 hover:bg-accent/14 hover:text-ink-strong md:rounded-full md:px-2.5 [@media(pointer:fine)]:md:min-h-[26px] min-h-[44px]"].join(" ")}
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
                applyStoryBeatQuery(beat.query);
                onPulseSound("chime");
              }}
              className={["obs-touch-target flex min-h-[34px] min-w-0 items-center justify-center rounded-xl border",
                "border-accent/16 bg-ink-warm/[0.04] px-2 py-1 text-center text-micro leading-[1.15] font-medium",
                "whitespace-normal text-ink-warm transition hover:border-accent-strong/55 hover:bg-accent/14 hover:text-ink-strong md:rounded-full md:px-2.5 [@media(pointer:fine)]:md:min-h-[26px] min-h-[44px]"].join(" ")}
            >
              {beat.label[locale]}
            </button>
          ))}
        </div>
      ) : null}

      {/* Pure Simulation Controls Area */}
      <div
        id="hud-panel-controls"
        data-hud-section="controls"
        className="obs-controls mt-2 pb-3 border-t border-accent/12 pt-2 pr-2 md:mt-3 md:pt-3 md:pr-1"
      >
        <div className="mb-2.5 hidden items-center justify-between gap-2 font-mono-tabular text-micro font-medium tracking-label uppercase text-ink-warm-muted md:flex">
          <span>{ui.controlsSectionTitle}</span>
          <CompactScaleReadout className="font-mono-tabular text-micro font-normal normal-case tracking-normal text-accent-strong lg:hidden" />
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

      <div className="mt-1.5 pt-2 flex shrink-0 justify-end gap-2 border-t border-accent/12 md:mt-2 md:pt-2.5">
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
          className={["obs-touch-target inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-accent/18",
            "bg-ink-warm/[0.04] px-3 py-1 text-xs font-medium text-ink-warm transition hover:border-accent-strong/60 hover:text-ink-strong"].join(" ")}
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
          className={["obs-touch-target inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-accent/34 bg-accent/10 px-3",
            "py-1 text-xs font-medium text-accent-strong transition hover:border-accent-strong/75 hover:bg-accent/18 hover:text-ink-strong"].join(" ")}
        >
          <span aria-hidden="true" className="md:hidden">▾</span>
          <span aria-hidden="true" className="hidden md:inline">›</span>
          <span>{collapseLabel}</span>
        </button>
      </div>
    </aside>
  );
}
