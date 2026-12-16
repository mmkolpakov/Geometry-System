import { ChevronDown, ChevronUp, ExternalLink, Maximize2, Minimize2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { UI_STRINGS } from "../../content/uiStrings";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { useObservatoryStore } from "../../state/observatoryStore";
import { ActControls } from "../acts/actRegistry";
import { MathFormula } from "../MathFormula";
import { RichInline } from "../RichInline";
import { CompactScaleReadout } from "./CompactScaleReadout";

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
    spoilerTier,
    act,
    hudCollapsed,
    theoryCollapsed,
    toggleHudCollapsed,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      depth: s.depth,
      spoilerTier: s.spoilerTier,
      act: s.act,
      hudCollapsed: s.hudCollapsed,
      theoryCollapsed: s.theoryCollapsed,
      toggleHudCollapsed: s.toggleHudCollapsed,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];

  if (hudCollapsed) {
    return (
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          data-testid="hud-expand-button"
          onClick={toggleHudCollapsed}
          className="obs-panel obs-touch-target flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-amber-bright transition hover:border-amber/60"
        >
          <Maximize2 size={14} />
          <span>{ui.showPanel}</span>
          <span className="font-mono-tabular text-ink-muted">
            {currentAct.index}
          </span>
        </button>
        <span className="obs-bar rounded-xl px-2.5 py-2 font-mono-tabular text-xs text-cyan md:hidden">
          <CompactScaleReadout />
        </span>
      </div>
    );
  }

  return (
    <aside
      data-hud-role="inspector"
      data-testid="observatory-inspector"
      className="obs-panel pointer-events-auto flex max-h-[58dvh] w-full max-w-full flex-col overflow-hidden rounded-2xl p-3.5 text-ink-primary md:max-h-full md:w-[404px] md:max-w-[432px] md:p-4"
    >
      {/* Inspector Header */}
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono-tabular font-semibold text-amber">
              {currentAct.index} / {OBSERVATORY_ACTS.length}
            </span>
            <span className="text-ink-muted">·</span>
            <span className="text-cyan">
              {ui.epistemic[currentAct.epistemic]}
            </span>
          </div>
          <h1 className="mt-1 font-editorial text-xl leading-snug font-medium text-ink-primary">
            {currentAct.title[locale]}
          </h1>
        </div>

        <button
          type="button"
          onClick={toggleHudCollapsed}
          title={ui.hidePanel}
          aria-label={ui.hidePanel}
          className="obs-touch-target shrink-0 flex items-center justify-center rounded-lg p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-white"
        >
          <Minimize2 size={14} />
        </button>
      </div>

      {/* Collapsible Bounded Theory Card (never pushes interactive controls off-screen) */}
      <div className="mt-2.5 shrink-0 border-t border-white/10 pt-2">
        <button
          type="button"
          data-testid="theory-toggle-button"
          aria-expanded={!theoryCollapsed}
          onClick={() => patch({ theoryCollapsed: !theoryCollapsed })}
          className="flex w-full items-center justify-between text-xs font-semibold tracking-wider uppercase text-ink-muted transition hover:text-ink-primary"
        >
          <span>{ui.tabTheory}</span>
          {theoryCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>

        {!theoryCollapsed && (
          <div
            tabIndex={0}
            className="obs-scroll mt-2 max-h-[21dvh] md:max-h-[28dvh] space-y-2.5 overflow-y-auto rounded-lg pr-1 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-amber"
          >
            <p className="rounded-xl border border-white/8 bg-white/4 px-3 py-2 text-xs leading-relaxed text-ink-secondary">
              {currentAct.storyMotif[spoilerTier][locale]}
            </p>

            {depth === "L1" && (
              <>
                <p className="font-medium text-amber-bright">
                  {currentAct.l1.hook[locale]}
                </p>
                <p className="text-xs leading-relaxed text-ink-primary">
                  {currentAct.l1.copy[locale]}
                </p>
                <p className="rounded-xl border border-cyan/25 bg-cyan/8 px-3 py-2 text-xs text-cyan-bright">
                  {currentAct.l1.tryAction[locale]}
                </p>
              </>
            )}

            {depth === "L2" && (
              <>
                <p className="text-xs leading-relaxed text-ink-primary">
                  <RichInline text={currentAct.l2.copy[locale]} />
                </p>
                {currentAct.l2.equations.map((eq, idx) => (
                  <MathFormula
                    key={idx}
                    latex={eq}
                    className="obs-card rounded-xl px-3 py-1.5 text-xs"
                  />
                ))}
              </>
            )}

            {depth === "L3" && (
              <>
                <p className="text-xs leading-relaxed text-ink-primary">
                  <RichInline text={currentAct.l3.copy[locale]} />
                </p>
                {currentAct.l3.equations.map((eq, idx) => (
                  <MathFormula
                    key={idx}
                    latex={eq}
                    className="obs-card rounded-xl px-3 py-1.5 text-xs"
                  />
                ))}
                {currentAct.l3.citations.length > 0 && (
                  <div className="border-t border-white/10 pt-2">
                    <div className="mb-1 text-xs font-semibold tracking-wider uppercase text-ink-muted">
                      {ui.citationsTitle}
                    </div>
                    <ul className="space-y-1 text-xs">
                      {currentAct.l3.citations.map((cit, idx) => (
                        <li key={idx}>
                          <a
                            href={cit.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-baseline gap-1 text-cyan transition hover:text-cyan-bright hover:underline"
                          >
                            <ExternalLink size={11} className="shrink-0 translate-y-0.5" />
                            <span>
                              {cit.label} ({cit.year})
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Interactive Controls Section (always stays accessible) */}
      <div className="obs-scroll mt-2.5 min-h-0 flex-1 overflow-y-auto border-t border-white/10 pt-2.5 pr-1">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold tracking-wider uppercase text-ink-muted">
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
