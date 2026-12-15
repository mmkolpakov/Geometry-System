import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluateNuclearPasta } from "../../domain/sagaPhysics";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";

export function DropletControls({
  depth,
  onPulseSound,
}: {
  depth: DepthLevel;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const { locale, dropletView, dropletScenario, dropletBattleActive, pastaLogDensity, patch } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        dropletView: s.dropletView,
        dropletScenario: s.dropletScenario,
        dropletBattleActive: s.dropletBattleActive,
        pastaLogDensity: s.pastaLogDensity,
        patch: s.patch,
      })),
    );

  const ui = UI_STRINGS[locale];
  const pasta = evaluateNuclearPasta(pastaLogDensity);
  const activeScenario =
    dropletView === "exterior"
      ? dropletScenario === "battle" && !dropletBattleActive
        ? "inspect"
        : dropletScenario
      : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          data-testid="droplet-battle-btn"
          aria-pressed={activeScenario === "battle"}
          onClick={() => {
            patch({
              dropletView: "exterior",
              dropletScenario: "battle",
              dropletBattleActive: true,
            });
            onPulseSound("braaam");
          }}
          className={`rounded-lg px-2 py-1.5 text-[11px] leading-tight transition ${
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
            patch({
              dropletView: "exterior",
              dropletScenario: "swordholder",
              dropletBattleActive: false,
            });
            onPulseSound("braaam");
          }}
          className={`rounded-lg px-2 py-1.5 text-[11px] leading-tight transition ${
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
            patch({
              dropletView: "exterior",
              dropletScenario: "inspect",
              dropletBattleActive: false,
            });
            onPulseSound("chime");
          }}
          className={`rounded-lg px-2 py-1.5 text-[11px] leading-tight transition ${
            activeScenario === "inspect"
              ? "bg-cyan font-semibold text-canvas"
              : "bg-white/6 text-ink-secondary hover:bg-white/12 hover:text-ink-primary"
          }`}
        >
          {ui.dropletInspectLabel}
        </button>
      </div>

      <SegmentedControl
        tone="cyan"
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

      <div className="obs-card rounded-xl px-3 py-2 text-xs text-ink-secondary">
        {depth === "L1" ? ui.dropletSpecCardL1 : ui.dropletSpecCard}
      </div>

      {dropletView === "exterior" ? (
        <button
          type="button"
          onClick={() => patch({ dropletView: "pasta" })}
          className="w-full rounded-xl border border-cyan/35 bg-cyan/10 px-3 py-1.5 text-xs text-cyan-bright transition hover:bg-cyan/18"
        >
          {ui.dropletInspectPastaCta}
        </button>
      ) : (
        <div className="space-y-2.5">
          <SliderControl
            label={depth === "L1" ? ui.pastaDensityL1Label : ui.pastaDensityLabel}
            valueText={`10^${pasta.logDensityGcm3.toFixed(2)} g/cm³`}
            tone="cyan"
            min={11.0}
            max={14.55}
            step={0.05}
            value={pastaLogDensity}
            onChange={(v) => patch({ pastaLogDensity: v })}
          />
          <div className="obs-card space-y-1 rounded-xl px-3 py-2 text-xs">
            <div className="font-medium text-amber">
              {ui.pastaPhases[pasta.phase]}
            </div>
            {depth !== "L1" && (
              <div className="flex justify-between font-mono-tabular text-ink-muted">
                <span>n_b = {pasta.baryonNumberDensityFm3.toFixed(3)} fm⁻³</span>
                <span>P_F = {pasta.fermiPressurePa.toExponential(2)} Pa</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
