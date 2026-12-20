import { Minimize2, SlidersHorizontal } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { SCENE_CONTRACTS } from "../../content/sceneContracts";
import { TOMOKO_UI } from "../../content/tomokoGuide";
import { UI_STRINGS } from "../../content/uiStrings";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import {
  parseObservatoryQuery,
  useObservatoryStore,
} from "../../state/observatoryStore";
import { ActControls } from "../acts/actRegistry";
import { CompactScaleReadout } from "./CompactScaleReadout";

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
    tomokoOpen,
    toggleHudCollapsed,
    setTomokoOpen,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      depth: s.depth,
      act: s.act,
      hudCollapsed: s.hudCollapsed,
      tomokoOpen: s.tomokoOpen,
      toggleHudCollapsed: s.toggleHudCollapsed,
      setTomokoOpen: s.setTomokoOpen,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const tomokoUi = TOMOKO_UI[locale];
  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];

  if (hudCollapsed) {
    return (
      <div
        className={`pointer-events-auto flex-wrap items-center gap-1.5 ${
          tomokoOpen ? "hidden md:flex" : "flex"
        }`}
      >
        <button
          type="button"
          data-testid="hud-expand-button"
          onClick={toggleHudCollapsed}
          className="obs-panel obs-touch-target flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium text-amber-bright transition hover:border-amber/60"
        >
          <SlidersHorizontal size={14} />
          <span>{tomokoUi.controlsHeading}</span>
          <span className="font-mono-tabular text-ink-muted">
            {currentAct.index}
          </span>
        </button>

        {!tomokoOpen && (
          <button
            type="button"
            data-testid="mobile-tomoko-launcher"
            onClick={() => setTomokoOpen(true)}
            className="obs-panel obs-touch-target flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border-cyan/35 px-2.5 py-2 text-xs font-medium text-cyan-bright transition hover:border-amber/60 md:hidden"
          >
            <img
              src="./images/tomoko-avatar.webp"
              alt=""
              width={20}
              height={20}
              className="h-5 w-5 rounded-full object-cover ring-1 ring-amber/50"
            />
            <span>{tomokoUi.openButton}</span>
          </button>
        )}

        <span className="obs-bar hidden rounded-xl px-2.5 py-2 font-mono-tabular text-xs text-cyan sm:inline-block md:hidden">
          <CompactScaleReadout />
        </span>
      </div>
    );
  }

  return (
    <aside
      data-hud-role="inspector"
      data-testid="observatory-inspector"
      aria-label={tomokoUi.controlsHeading}
      className="obs-panel pointer-events-auto flex max-h-[46dvh] w-full min-w-0 max-w-full flex-col overflow-hidden rounded-2xl p-3 text-ink-primary md:max-h-full md:w-[292px] md:p-3.5 lg:w-[324px] xl:w-[344px]"
    >
      {/* Control Deck Header */}
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-mono-tabular font-semibold text-amber">
              {currentAct.index} / {OBSERVATORY_ACTS.length}
            </span>
            <span className="text-ink-muted">·</span>
            <span className="truncate text-cyan">
              {ui.epistemic[currentAct.epistemic]}
            </span>
          </div>
          <h1 className="mt-0.5 font-editorial text-base leading-snug font-medium text-ink-primary md:mt-1 md:text-lg">
            {currentAct.title[locale]}
          </h1>
          {SCENE_CONTRACTS[currentAct.id]?.storyBeats.length ? (
            <div
              data-testid="quick-story-beats"
              className="mt-1.5 flex flex-wrap gap-1"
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
                    }
                    if (aimTarget) {
                      useObservatoryStore.getState().requestSurfaceAim(aimTarget);
                    }
                    onPulseSound("chime");
                  }}
                  className="rounded-md border border-cyan/25 bg-cyan/8 px-2 py-0.5 text-[10px] font-medium text-cyan-bright transition hover:border-amber/55 hover:bg-amber/15 hover:text-amber-bright"
                >
                  {beat.label[locale]}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={toggleHudCollapsed}
          title={ui.hidePanel}
          aria-label={ui.hidePanel}
          className="obs-touch-target flex shrink-0 items-center justify-center rounded-lg p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-white"
        >
          <Minimize2 size={14} />
        </button>
      </div>

      {/* Pure Simulation Controls Area */}
      <div
        id="hud-panel-controls"
        data-hud-section="controls"
        className="obs-controls obs-scroll mt-2.5 min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-white/10 pt-2.5 pr-1"
      >
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wider uppercase text-ink-muted">
          <span>{ui.controlsSectionTitle}</span>
          <CompactScaleReadout className="font-mono-tabular text-[11px] font-normal normal-case text-cyan lg:hidden" />
        </div>
        <ActControls
          actId={currentAct.id}
          depth={depth}
          physics={physics}
          onPulseSound={onPulseSound}
        />
      </div>
    </aside>
  );
}
