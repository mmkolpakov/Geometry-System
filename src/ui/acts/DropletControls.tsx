import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { evaluateNuclearPasta } from "../../domain/sagaPhysics";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { AdvancedDetails } from "../primitives/PlatformPrimitives";
import { SegmentedControl } from "../primitives/PlatformPrimitives";
import { SliderControl } from "../primitives/PlatformPrimitives";

export function DropletControls({
  depth,
  onPulseSound,
}: {
  depth: DepthLevel;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    locale,
    dropletView,
    dropletScenario,
    pastaLogDensity,
    patch,
    setAct,
    requestFlyToSelected,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      dropletView: s.dropletView,
      dropletScenario: s.dropletScenario,
      pastaLogDensity: s.pastaLogDensity,
      patch: s.patch,
      setAct: s.setAct,
      requestFlyToSelected: s.requestFlyToSelected,
    })),
  );

  const ui = UI_STRINGS[locale];
  const pasta = evaluateNuclearPasta(pastaLogDensity);
  const activeScenario = dropletView === "exterior" ? dropletScenario : null;

  return (
    <div className="space-y-2.5 md:space-y-3">
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          data-testid="droplet-battle-btn"
          aria-pressed={activeScenario === "battle"}
          onClick={() => {
            patch({ dropletView: "exterior", dropletScenario: "battle" });
            onPulseSound("braaam");
          }}
          className={`min-w-0 flex min-h-[40px] items-center justify-center text-center rounded-lg px-2 py-1.5 text-xs leading-tight break-words transition ${
            activeScenario === "battle"
              ? "bg-amber font-semibold text-canvas"
              : "bg-white/6 text-ink-secondary hover:bg-white/12 hover:text-ink-primary"
          }`}
        >
          {ui.dropletBattleLabel}
        </button>

        <button
          type="button"
          data-testid="droplet-swordholder-btn"
          aria-pressed={activeScenario === "swordholder"}
          onClick={() => {
            patch({ dropletView: "exterior", dropletScenario: "swordholder" });
            onPulseSound("braaam");
          }}
          className={`min-w-0 flex min-h-[40px] items-center justify-center text-center rounded-lg px-2 py-1.5 text-xs leading-tight break-words transition ${
            activeScenario === "swordholder"
              ? "bg-amber font-semibold text-canvas"
              : "bg-white/6 text-ink-secondary hover:bg-white/12 hover:text-ink-primary"
          }`}
        >
          {ui.dropletSwordholderLabel}
        </button>

        <button
          type="button"
          data-testid="droplet-inspect-btn"
          aria-pressed={activeScenario === "inspect"}
          onClick={() => {
            patch({ dropletView: "exterior", dropletScenario: "inspect" });
            onPulseSound("chime");
          }}
          className={`min-w-0 flex min-h-[40px] items-center justify-center text-center rounded-lg px-2 py-1.5 text-xs leading-tight break-words transition ${
            activeScenario === "inspect"
              ? "bg-amber font-semibold text-canvas"
              : "bg-white/6 text-ink-secondary hover:bg-white/12 hover:text-ink-primary"
          }`}
        >
          {ui.dropletInspectLabel}
        </button>
      </div>

      <SegmentedControl
        tone="amber"
        value={dropletView}
        onChange={(id) => {
          patch({ dropletView: id });
          onPulseSound("chime");
        }}
        options={[
          { id: "exterior", label: ui.dropletExterior },
          { id: "pasta", label: ui.dropletPasta },
        ]}
      />

      {dropletView === "exterior" ? (
        <div className="space-y-2">
          <div className="obs-card rounded-xl px-3 py-2 text-xs text-ink-secondary">
            {depth === "L1" ? ui.dropletSpecCardL1 : ui.dropletSpecCard}
          </div>
          {/* Kept in the visible action path because the E2E contract clicks it directly. */}
          <button
            type="button"
            data-testid="jump-to-solar-jupiter-btn"
            onClick={() => {
              setAct("red-coast");
              patch({
                solarEra: "crisis-deterrence",
                solarYears: ASTRO.SOLAR_CRISIS_YEARS,
                selectedSolarBody: "doomsday-fleet",
              });
              requestFlyToSelected();
            }}
            className="min-h-[40px] w-full rounded-xl border border-amber/35 bg-amber/10 px-3 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/20"
          >
            {ui.jumpToSolarJupiterBtn}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <SliderControl
            label={depth === "L1" ? ui.pastaDensityL1Label : ui.pastaDensityLabel}
            valueText={
              <>
                10<sup>{pasta.logDensityGcm3.toFixed(2)}</sup> {ui.units.gcm3}
              </>
            }
            tone="cyan"
            min={11.0}
            max={14.55}
            step={0.05}
            value={pastaLogDensity}
            onChange={(v) => patch({ pastaLogDensity: v })}
          />
          <div className="obs-card space-y-1.5 rounded-xl px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-amber">{ui.pastaPhases[pasta.phase]}</span>
              <span className="font-mono-tabular text-micro text-ink-muted">
                ~40 {ui.archAudit.dropletFm}
              </span>
            </div>
            <div className="flex flex-wrap gap-1 text-micro font-mono-tabular text-ink-muted">
              {(["gnocchi", "spaghetti", "lasagna", "anti-lasagna", "uniform-core"] as const).map((ph) => {
                const shortLabel = ui.pastaPhases[ph].split(/[（(]/)[0].trim();
                return (
                  <span
                    key={ph}
                    className={`rounded px-1 py-0.5 ${
                      pasta.phase === ph
                        ? "bg-cyan/20 font-semibold text-cyan-bright"
                        : "bg-white/4 text-ink-muted"
                    }`}
                  >
                    {shortLabel}
                  </span>
                );
              })}
            </div>
          </div>
          <AdvancedDetails locale={locale} count={1}>
            <div className="obs-card space-y-1.5 rounded-xl px-3 py-2 text-xs">
              {depth !== "L1" && (
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 font-mono-tabular text-ink-muted">
                  <span>
                    n<sub>b</sub> = {pasta.baryonNumberDensityFm3.toFixed(3)} {ui.units.fm3}
                  </span>
                  <span>
                    P<sub>F</sub> = {pasta.fermiPressurePa.toExponential(2)} {ui.units.pa}
                  </span>
                </div>
              )}
              <div className="text-micro leading-snug text-ink-muted">
                {ui.archAudit.dropletDescription}
              </div>
            </div>
          </AdvancedDetails>
        </div>
      )}
    </div>
  );
}
