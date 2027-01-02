import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import type { Locale } from "../../state/observatoryStore";
import {
  getStarSystemPreset,
  computeStarSystemHash,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
  type StarSystemPresetV1,
} from "../../data/starSystems";
import {
  formatEarthDuration,
  presetDaysPerSimUnit,
  presetModelAuPerUnit,
} from "../../domain/nbody3d";
import {
  computePhotoidImpactFromExponent,
  evaluateCCCStage,
  SUN_BINDING_ENERGY_J,
} from "../../domain/sagaPhysics";
import { useObservatoryStore } from "../../state/observatoryStore";

/**
 * Locale-aware fixed-decimal formatter: Russian reads decimals with a comma
 * ("1,42 а.е.", "0,0 сут."), en / zh-CN keep the dot. Keeps every number in the
 * readout on one separator so a Russian screen never mixes "3,5 м" and "0.0 сут.".
 */
function formatNum(value: number, digits: number, locale: Locale): string {
  const text = value.toFixed(digits);
  return text.replace(".", UI_STRINGS[locale].archAudit.decimalSeparator);
}

/** Same rule for exponential notation (mantissa separator only). */
function formatExp(value: number, digits: number, locale: Locale): string {
  const text = value.toExponential(digits);
  return text.replace(".", UI_STRINGS[locale].archAudit.decimalSeparator);
}

function formatAuEdge(au: number, locale: Locale): string {
  const digits = au < 0.2 ? 2 : au < 10 ? 1 : 0;
  return formatNum(au, digits, locale);
}

/**
 * Formats the live orbital span in AU for whichever StarSystemV1 preset is active in Act 01
 * (Solar System overview 0.4–170 AU / physical 0.4–30 AU; TRAPPIST-1 0.01–0.06 AU; custom presets dynamic).
 */
export function formatStarSystemSpanAu(
  preset: StarSystemPresetV1,
  solarPhysicalScale: boolean,
  locale: Locale,
  auUnit: string,
): string {
  if (preset.id === SOLAR_SYSTEM_PRESET.id) {
    return solarPhysicalScale
      ? `${formatNum(0.4, 1, locale)}–30 ${auUnit}`
      : `${formatNum(0.4, 1, locale)}–170 ${auUnit}`;
  }
  let minAu = Number.POSITIVE_INFINITY;
  let maxAu = 0;
  for (const p of preset.planets) {
    const a = p.semimajorAu;
    if (Number.isFinite(a) && a > 0) {
      if (a < minAu) minAu = a;
      if (a > maxAu) maxAu = a;
    }
  }
  if (!Number.isFinite(minAu) || maxAu <= 0) {
    return `${formatNum(0.1, 1, locale)}–1 ${auUnit}`;
  }
  if (Math.abs(maxAu - minAu) < 1e-4) {
    return `${formatAuEdge(maxAu, locale)} ${auUnit}`;
  }
  return `${formatAuEdge(minAu, locale)}–${formatAuEdge(maxAu, locale)} ${auUnit}`;
}

/** Isolated 41Hz scale telemetry badge preventing React selector identity thrashing. */
export function CompactScaleReadout({ className = "" }: { className?: string }) {
  const {
    locale,
    act,
    solarPhysicalScale,
    activeStarSystemId,
    customStarSystem,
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
    gwRipples,
    warpBeta,
    curvatureK,
    dimMode,
    dimObject,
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
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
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
      gwRipples: s.gwRipples,
      warpBeta: s.warpBeta,
      curvatureK: s.curvatureK,
      dimMode: s.dimMode,
      dimObject: s.dimObject,
      sliceW: s.sliceW,
      flattenProgress: s.act === "dimensions" ? s.flattenProgress : 0,
      pocketMassWithdrawnPct: s.pocketMassWithdrawnPct,
      wormholeThroat: s.wormholeThroat,
      cccProgress: s.cccProgress,
    })),
  );

  const ui = UI_STRINGS[locale];
  const activePreset = getStarSystemPreset(activeStarSystemId, customStarSystem);
  const isCanonicalSolar = activePreset.id === SOLAR_SYSTEM_PRESET.id && computeStarSystemHash(activePreset) === SOLAR_SYSTEM_PRESET_HASH;
  let readout: React.ReactNode;
  switch (act) {
    case "red-coast": {
      const preset = getStarSystemPreset(activeStarSystemId, customStarSystem);
      const span = formatStarSystemSpanAu(preset, solarPhysicalScale, locale, ui.units.au);
      readout = `${solarPhysicalScale && isCanonicalSolar ? ui.scalePhysical : ui.scaleOverview} · ${span}`;
      break;
    }
    case "three-suns":
      readout =
        `1 ${ui.scaleUnitLabel} ≈ ${formatNum(presetModelAuPerUnit(triplePreset), 2, locale)} ` +
        `${ui.units.au} · ${formatEarthDuration(simTime * presetDaysPerSimUnit(triplePreset), locale)}`;
      break;
    case "surface-sky": {
      const solUnit = ui.archAudit.solUnit;
      readout = `${ui.tempLabel}: ${formatNum(equilibriumTempK, 0, locale)} K · ${formatNum(elapsedRotations, 1, locale)} ${solUnit}`;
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
        const imp = computePhotoidImpactFromExponent(photoidMassExp, photoidSpeedNines);
        const ratio = imp.kineticEnergyJ / SUN_BINDING_ENERGY_J;
        readout = (
          <>
            E<sub>k</sub>/U<sub>☉</sub> ={" "}
            {ratio >= 100 ? formatExp(ratio, 1, locale) : formatNum(ratio, 2, locale)}
          </>
        );
      } else {
        readout = (
          <>
            r<sub>s</sub>/r = {formatNum(dilationRsRatio, 2, locale)}
          </>
        );
      }
      break;
    case "geometry-cosmos":
      readout = warpMode ? (
        <>
          v<sub>s</sub> = {formatNum(warpBeta, 2, locale)}c
        </>
      ) : gwRipples ? (
        "GW h₊ / hₓ"
      ) : (
        `K = ${formatNum(curvatureK, 2, locale)}`
      );
      break;
    case "dimensions":
      readout =
        dimMode === "slice4d"
          ? dimObject === "hopf"
            ? "S³ → S²"
            : `w = ${formatNum(sliceW, 2, locale)}`
          : `2D: ${Math.round(flattenProgress * 100)}%`;
      break;
    case "pocket-universe":
      readout = `b₀ = ${formatNum(wormholeThroat, 2, locale)} · −${pocketMassWithdrawnPct}%`;
      break;
    case "redemption-time":
      readout = `${formatNum(evaluateCCCStage(cccProgress).effectiveDimensions, 1, locale)}D · CCC`;
      break;
  }

  return <span className={className}>{readout}</span>;
}
