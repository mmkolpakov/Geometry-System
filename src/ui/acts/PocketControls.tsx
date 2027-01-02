import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluatePocketMassLedger } from "../../domain/sagaPhysics";
import {
  WORMHOLE_VIEW_IDS,
  useObservatoryStore,
  type DepthLevel,
  type WormholeViewId,
} from "../../state/observatoryStore";
import { SegmentedControl } from "../primitives/PlatformPrimitives";
import { SliderControl } from "../primitives/PlatformPrimitives";
import { PocketMassChart } from "../ScientificPlots";

export function getPocketCriticalityKey(omegaTot: number): "almost" | "closed" | "open" {
  if (omegaTot >= 0.98 && omegaTot <= 1.02) return "almost";
  return omegaTot > 1.02 ? "closed" : "open";
}

export function PocketControls({ depth }: { depth: DepthLevel }) {
  const {
    locale,
    pocketMassWithdrawnPct,
    wormholeThroat,
    wormholeView,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      pocketMassWithdrawnPct: s.pocketMassWithdrawnPct,
      wormholeThroat: s.wormholeThroat,
      wormholeView: s.wormholeView,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const ledger = evaluatePocketMassLedger(pocketMassWithdrawnPct);
  const criticalityKey = getPocketCriticalityKey(1 - ledger.effectiveOmegaK);
  const statusText = ledger.recollapsePreserved
    ? depth === "L1"
      ? ui.pocketRecollapseOkL1
      : ui.pocketRecollapseOk
    : depth === "L1"
      ? ui.pocketHeatDeathL1
      : ui.pocketHeatDeath;
  const criticalityText = criticalityKey === "almost"
    ? ui.pocketCriticalityAlmost
    : criticalityKey === "closed"
      ? ui.pocketCriticalityClosed
      : ui.pocketCriticalityBelow;

  return (
    <div className="space-y-3">
      <SegmentedControl
        value={wormholeView}
        onChange={(id) => patch({ wormholeView: id as WormholeViewId })}
        options={WORMHOLE_VIEW_IDS.map((id) => ({
          id,
          label: ui.wormholeViewLabels[id],
        }))}
      />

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

      <div className="obs-card flex items-center justify-between rounded-xl px-3 py-1.5 font-mono-tabular text-xs">
        <span className="text-ink-secondary">
          Ω<sub>m</sub> = {ledger.effectiveOmegaM.toFixed(2)}
        </span>
        <span className={ledger.recollapsePreserved ? "text-amber" : "text-cyan"}>
          Ω<sub>tot</sub> ≈ {(1 - ledger.effectiveOmegaK).toFixed(2)} · {criticalityText}
        </span>
      </div>

      <PocketMassChart
        massWithdrawnPct={pocketMassWithdrawnPct}
        title={ui.pocketChartTitle}
        statusText={statusText}
      />
    </div>
  );
}
