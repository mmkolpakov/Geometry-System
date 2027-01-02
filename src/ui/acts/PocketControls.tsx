import { SliderControl } from "../primitives/PlatformPrimitives";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluatePocketMassLedger } from "../../domain/sagaPhysics";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { PocketMassChart } from "../ScientificPlots";
import { ManifestControls } from "./ManifestControls";
export function getPocketCriticalityKey(omegaTot: number): "almost" | "closed" | "open" {
  if (omegaTot >= 0.98 && omegaTot <= 1.02) return "almost";
  return omegaTot > 1.02 ? "closed" : "open";
}
export function PocketControls({ depth }: { depth: DepthLevel }) {
  const { locale, pocketMassWithdrawnPct, wormholeThroat, patch } = useObservatoryStore(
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
  const statusText = ledger.recollapsePreserved ? (depth === "L1" ? ui.pocketRecollapseOkL1 : ui.pocketRecollapseOk) : depth === "L1" ? ui.pocketHeatDeathL1 : ui.pocketHeatDeath;
  const criticalityText = criticalityKey === "almost" ? ui.pocketCriticalityAlmost : criticalityKey === "closed" ? ui.pocketCriticalityClosed : ui.pocketCriticalityBelow;
  return (
    <div className="space-y-3">
      <ManifestControls actId="pocket-universe" depth={depth} />
      <SliderControl label={depth === "L1" ? ui.wormholeThroatL1Label : ui.wormholeThroatLabel} valueText={`b₀ = ${wormholeThroat.toFixed(2)}`} tone="cyan" min={0.25} max={1.1} step={0.05} value={wormholeThroat} hint={depth === "L1" ? undefined : ui.controlHints.wormhole} onChange={(v) => patch({ wormholeThroat: v })} />
      <div className="obs-card flex items-center justify-between rounded-xl px-3 py-1.5 font-mono-tabular text-xs">
        <span className="text-ink-secondary">
          Ω<sub>m</sub> = {ledger.effectiveOmegaM.toFixed(2)}
        </span>
        <span className={ledger.recollapsePreserved ? "text-amber" : "text-cyan"}>
          Ω<sub>tot</sub> ≈ {(1 - ledger.effectiveOmegaK).toFixed(2)} · {criticalityText}
        </span>
      </div>
      <PocketMassChart massWithdrawnPct={pocketMassWithdrawnPct} title={ui.pocketChartTitle} statusText={statusText} />
    </div>
  );
}
