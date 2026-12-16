import { UI_STRINGS } from "../../content/uiStrings";
import { presetModelAuPerUnit } from "../../domain/nbody3d";
import { evaluateCCCStage } from "../../domain/sagaPhysics";
import { useObservatoryStore } from "../../state/observatoryStore";

/** Isolated 41Hz scale telemetry badge preventing full HUD tree re-renders during Surface simulation. */
export function CompactScaleReadout({ className = "" }: { className?: string }) {
  const readout = useObservatoryStore((s) => {
    const ui = UI_STRINGS[s.locale];
    switch (s.act) {
      case "red-coast":
        return s.solarPhysicalScale
          ? `${ui.scalePhysical} · 0.4–30 ${ui.units.au}`
          : `${ui.scaleOverview} · 0.4–170 ${ui.units.au}`;
      case "three-suns":
        return `1 u ≈ ${presetModelAuPerUnit(s.triplePreset).toFixed(2)} ${ui.units.au}`;
      case "surface-sky":
        return `${ui.tempLabel}: ${s.sim.sky.equilibriumTempK.toFixed(0)} K · ${s.surfaceFov.toFixed(0)}°`;
      case "droplet-qcd":
        return s.dropletView === "pasta" ? "fm (10⁻¹⁵ m)" : "3.5 m · 10³ km";
      case "dark-forest":
        return `1 u = 1 ${ui.units.ly}`;
      case "photoid-time":
        return `r_s/r = ${s.dilationRsRatio.toFixed(2)}`;
      case "geometry-cosmos":
        return s.warpMode
          ? `v_s = ${s.warpBeta.toFixed(2)}c`
          : `K = ${s.curvatureK.toFixed(2)}`;
      case "dimensions":
        return s.dimMode === "slice4d"
          ? `w = ${s.sliceW.toFixed(2)}`
          : `π = ${Math.round(s.flattenProgress * 100)}%`;
      case "pocket-universe":
        return `b₀ = ${s.wormholeThroat.toFixed(2)} · −${s.pocketMassWithdrawnPct}%`;
      case "redemption-time":
        return `${evaluateCCCStage(s.cccProgress).effectiveDimensions.toFixed(1)}D · CCC`;
    }
  });

  return <span className={className}>{readout}</span>;
}
