import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  formatEarthDuration,
  presetDaysPerSimUnit,
  presetModelAuPerUnit,
} from "../../domain/nbody3d";
import {
  computePhotoidImpact,
  evaluateCCCStage,
  SUN_BINDING_ENERGY_J,
} from "../../domain/sagaPhysics";
import { useObservatoryStore } from "../../state/observatoryStore";

/** Isolated 41Hz scale telemetry badge preventing React selector identity thrashing. */
export function CompactScaleReadout({ className = "" }: { className?: string }) {
  const {
    locale,
    act,
    solarPhysicalScale,
    triplePreset,
    simTime,
    elapsedRotations,
    equilibriumTempK,
    dropletView,
    photoidMode,
    photoidMassExp,
    photoidSpeedNines,
    dilationRsRatio,
    warpMode,
    warpBeta,
    curvatureK,
    dimMode,
    sliceW,
    flattenProgress,
    pocketMassWithdrawnPct,
    wormholeThroat,
    cccProgress,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      solarPhysicalScale: s.solarPhysicalScale,
      triplePreset: s.triplePreset,
      simTime: s.act === "three-suns" ? s.sim.time : 0,
      elapsedRotations: s.act === "surface-sky" ? s.sim.sky.elapsedRotations : 0,
      equilibriumTempK: s.act === "surface-sky" ? s.sim.sky.equilibriumTempK : 0,
      dropletView: s.dropletView,
      photoidMode: s.photoidMode,
      photoidMassExp: s.photoidMassExp,
      photoidSpeedNines: s.photoidSpeedNines,
      dilationRsRatio: s.dilationRsRatio,
      warpMode: s.warpMode,
      warpBeta: s.warpBeta,
      curvatureK: s.curvatureK,
      dimMode: s.dimMode,
      sliceW: s.sliceW,
      flattenProgress: s.act === "dimensions" ? s.flattenProgress : 0,
      pocketMassWithdrawnPct: s.pocketMassWithdrawnPct,
      wormholeThroat: s.wormholeThroat,
      cccProgress: s.cccProgress,
    })),
  );

  const ui = UI_STRINGS[locale];
  let readout: React.ReactNode;
  switch (act) {
    case "red-coast":
      readout = solarPhysicalScale
        ? `${ui.scalePhysical} · 0.4–30 ${ui.units.au}`
        : `${ui.scaleOverview} · 0.4–170 ${ui.units.au}`;
      break;
    case "three-suns":
      readout = `1 ${ui.scaleUnitLabel} ≈ ${presetModelAuPerUnit(triplePreset).toFixed(2)} ${ui.units.au} · ${formatEarthDuration(simTime * presetDaysPerSimUnit(triplePreset), locale)}`;
      break;
    case "surface-sky": {
      const solUnit = locale === "ru" ? "сут." : locale === "zh-CN" ? "日" : "sol";
      readout = `${ui.tempLabel}: ${equilibriumTempK.toFixed(0)} K · ${elapsedRotations.toFixed(1)} ${solUnit}`;
      break;
    }
    case "droplet-qcd":
      readout = dropletView === "pasta" ? ui.dropletScalePasta : ui.dropletScaleExterior;
      break;
    case "dark-forest":
      readout = `1 ${ui.scaleUnitLabel} = 1 ${ui.units.ly}`;
      break;
    case "photoid-time":
      if (photoidMode === "strike") {
        const imp = computePhotoidImpact(Math.pow(10, photoidMassExp), photoidSpeedNines);
        const ratio = imp.kineticEnergyJ / SUN_BINDING_ENERGY_J;
        readout = (
          <>
            E<sub>k</sub>/U<sub>☉</sub> = {ratio >= 100 ? ratio.toExponential(1) : ratio.toFixed(2)}
          </>
        );
      } else {
        readout = (
          <>
            r<sub>s</sub>/r = {dilationRsRatio.toFixed(2)}
          </>
        );
      }
      break;
    case "geometry-cosmos":
      readout = warpMode ? (
        <>
          v<sub>s</sub> = {warpBeta.toFixed(2)}c
        </>
      ) : (
        `K = ${curvatureK.toFixed(2)}`
      );
      break;
    case "dimensions":
      readout =
        dimMode === "slice4d"
          ? `w = ${sliceW.toFixed(2)}`
          : `2D: ${Math.round(flattenProgress * 100)}%`;
      break;
    case "pocket-universe":
      readout = `b₀ = ${wormholeThroat.toFixed(2)} · −${pocketMassWithdrawnPct}%`;
      break;
    case "redemption-time":
      readout = `${evaluateCCCStage(cccProgress).effectiveDimensions.toFixed(1)}D · CCC`;
      break;
  }

  return <span className={className}>{readout}</span>;
}
