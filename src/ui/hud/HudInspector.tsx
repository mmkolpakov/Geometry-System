import { ChevronDown, ChevronUp, ExternalLink, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { SCENE_CONTRACTS } from "../../content/sceneContracts";
import { UI_STRINGS } from "../../content/uiStrings";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import {
  parseObservatoryQuery,
  useObservatoryStore,
} from "../../state/observatoryStore";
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

  const [mobileTab, setMobileTab] = useState<"controls" | "theory">("controls");
  const [theoryUpdated, setTheoryUpdated] = useState(false);
  const prevDepthRef = useRef(depth);
  const tabControlsRef = useRef<HTMLButtonElement | null>(null);
  const tabTheoryRef = useRef<HTMLButtonElement | null>(null);
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = mobileTab === "controls" ? "theory" : "controls";
      setMobileTab(next);
      if (next === "theory") {
        setTheoryUpdated(false);
        tabTheoryRef.current?.focus();
      } else {
        tabControlsRef.current?.focus();
      }
    }
  };
  useEffect(() => {
    if (prevDepthRef.current !== depth) {
      prevDepthRef.current = depth;
      if (mobileTab !== "theory") setTheoryUpdated(true);
    }
  }, [depth, mobileTab]);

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
          className="obs-panel obs-touch-target flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium text-amber-bright transition hover:border-amber/60"
        >
          <Maximize2 size={14} />
          <span>{ui.showPanel}</span>
          <span className="font-mono-tabular text-ink-muted">
            {currentAct.index}
          </span>
        </button>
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
      className="obs-panel pointer-events-auto flex max-h-[48dvh] w-full max-w-full flex-col overflow-hidden rounded-2xl p-3 text-ink-primary md:max-h-full md:w-[304px] md:p-3.5 lg:w-[336px] xl:w-[356px] xl:max-w-[368px] xl:p-4"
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
          <h1 className="mt-0.5 font-editorial text-lg leading-snug font-medium text-ink-primary md:mt-1 md:text-xl">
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
                    if (aimTarget) useObservatoryStore.getState().requestSurfaceAim(aimTarget);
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
          className="obs-touch-target shrink-0 flex items-center justify-center rounded-lg p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-white"
        >
          <Minimize2 size={14} />
        </button>
      </div>

      {/* Mobile Bottom-Sheet 2-Tab Switcher (Controls | Theory) */}
      <div
        role="tablist"
        aria-label={ui.controlsSectionTitle}
        className="mt-2 grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/4 p-0.5 md:hidden"
      >
        <button
          ref={tabControlsRef}
          id="hud-tab-controls"
          type="button"
          role="tab"
          aria-selected={mobileTab === "controls"}
          aria-controls="hud-panel-controls"
          tabIndex={mobileTab === "controls" ? 0 : -1}
          data-testid="mobile-tab-controls"
          onClick={() => setMobileTab("controls")}
          onKeyDown={handleTabKeyDown}
          className={`min-h-[44px] rounded-lg px-2 py-1.5 text-xs font-medium transition ${
            mobileTab === "controls"
              ? "bg-amber font-semibold text-canvas"
              : "text-ink-secondary hover:text-white"
          }`}
        >
          {ui.tabControls}
        </button>
        <button
          ref={tabTheoryRef}
          id="hud-tab-theory"
          type="button"
          role="tab"
          aria-selected={mobileTab === "theory"}
          aria-controls="hud-panel-theory"
          tabIndex={mobileTab === "theory" ? 0 : -1}
          data-testid="mobile-tab-theory"
          onClick={() => {
            setMobileTab("theory");
            setTheoryUpdated(false);
          }}
          onKeyDown={handleTabKeyDown}
          className={`relative min-h-[44px] rounded-lg px-2 py-1.5 text-xs font-medium transition ${
            mobileTab === "theory"
              ? "bg-amber font-semibold text-canvas"
              : "text-ink-secondary hover:text-white"
          }`}
        >
          <span>{ui.tabTheory}</span>
          {theoryUpdated && mobileTab !== "theory" && (
            <span
              aria-hidden="true"
              className="ml-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-amber-bright align-middle"
            />
          )}
        </button>
      </div>

      {/* Unified Desktop Scroll Region: Controls FIRST (order-1), Theory collapsible BELOW (order-2); Tabbed on Mobile (< md) */}
      <div className="mt-2 flex min-h-0 flex-1 flex-col md:mt-2.5 md:overflow-y-auto md:obs-scroll md:pr-1">
        {/* Theory Pane */}
        <div
          id="hud-panel-theory"
          role="tabpanel"
          aria-labelledby="hud-tab-theory"
          data-hud-section="theory"
          className={`min-h-0 flex-1 flex-col md:order-2 md:mt-2.5 md:flex-none md:shrink-0 md:border-t md:border-white/10 md:pt-2 ${
            mobileTab === "theory" ? "flex" : "hidden md:flex"
          }`}
        >
          <button
            type="button"
            data-testid="theory-toggle-button"
            aria-expanded={!theoryCollapsed}
            onClick={() => patch({ theoryCollapsed: !theoryCollapsed })}
            className="hidden w-full items-center justify-between text-xs font-semibold tracking-wider uppercase text-ink-muted transition hover:text-ink-primary md:flex"
          >
            <span>{ui.tabTheory}</span>
            {theoryCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>

          <div
            tabIndex={0}
            className={`obs-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain rounded-lg pr-1 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-amber md:mt-2 md:flex-none md:overflow-visible md:pr-0 ${
              theoryCollapsed ? "block md:hidden" : "block"
            }`}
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
                <div className="text-xs leading-relaxed text-ink-primary">
                  <RichInline text={currentAct.l2.copy[locale]} />
                </div>
                {currentAct.l2.equations.map((eq, idx) => (
                  <MathFormula
                    key={idx}
                    latex={eq}
                    className="obs-card rounded-xl px-2.5 py-1.5 text-xs"
                  />
                ))}
              </>
            )}

            {depth === "L3" && (
              <>
                <div className="text-xs leading-relaxed text-ink-primary">
                  <RichInline text={currentAct.l3.copy[locale]} />
                </div>
                {currentAct.l3.equations.map((eq, idx) => (
                  <MathFormula
                    key={idx}
                    latex={eq}
                    className="obs-card rounded-xl px-2.5 py-1.5 text-xs"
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
        </div>

        {/* Interactive Controls Section (rendered first on desktop above Theory) */}
        <div
          id="hud-panel-controls"
          role="tabpanel"
          aria-labelledby="hud-tab-controls"
          data-hud-section="controls"
          className={`obs-scroll min-h-0 flex-1 overflow-y-auto pr-1 md:order-1 md:flex-none md:border-t md:border-white/10 md:pt-2.5 ${
            !theoryCollapsed ? "md:max-h-[48vh] md:overflow-y-auto md:pr-1" : "md:overflow-visible md:pr-0"
          } ${
            mobileTab === "controls" ? "block" : "hidden md:block"
          }`}
        >
          <div className="mb-2 hidden items-center justify-between gap-2 text-xs font-semibold tracking-wider uppercase text-ink-muted md:flex">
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
      </div>
    </aside>
  );
}
