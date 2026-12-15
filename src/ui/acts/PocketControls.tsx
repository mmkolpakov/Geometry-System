import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluatePocketMassLedger } from "../../domain/sagaPhysics";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { SliderControl } from "../components/SliderControl";
import { PocketMassChart } from "../ScientificPlots";

export function PocketControls({ depth }: { depth: DepthLevel }) {
  const { locale, pocketMassWithdrawnPct, wormholeThroat, patch } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        pocketMassWithdrawnPct: s.pocketMassWithdrawnPct,
        wormholeThroat: s.wormholeThroat,
        patch: s.patch,
      })),
    );

  const ui = UI_STRINGS[locale];
  const ledger = evaluatePocketMassLedger(pocketMassWithdrawnPct);
  const statusText = ledger.recollapsePreserved
    ? depth === "L1"
      ? ui.pocketRecollapseOkL1
      : ui.pocketRecollapseOk
    : depth === "L1"
      ? ui.pocketHeatDeathL1
      : ui.pocketHeatDeath;

  return (
    <div className="space-y-3">
      <SliderControl
        label={
          depth === "L1" ? ui.pocketWithdrawnL1Label : ui.pocketWithdrawnLabel
        }
        valueText={`${pocketMassWithdrawnPct}%`}
        min={0}
        max={44}
        step={1}
        value={pocketMassWithdrawnPct}
        onChange={(v) => patch({ pocketMassWithdrawnPct: Math.round(v) })}
      />

      <SliderControl
        label={depth === "L1" ? ui.wormholeThroatL1Label : ui.wormholeThroatLabel}
        valueText={`b₀ = ${wormholeThroat.toFixed(2)}`}
        tone="cyan"
        min={0.25}
        max={1.1}
        step={0.05}
        value={wormholeThroat}
        hint={depth === "L1" ? undefined : ui.controlHints.wormhole}
        onChange={(v) => patch({ wormholeThroat: v })}
      />

      <PocketMassChart
        massWithdrawnPct={pocketMassWithdrawnPct}
        title={ui.pocketChartTitle}
        statusText={statusText}
      />
    </div>
  );
}
