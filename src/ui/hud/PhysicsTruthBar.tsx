import { Gauge, RotateCcw, X } from "lucide-react";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  computeStarSystemHash,
  getStarSystemPreset,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
} from "../../data/starSystems";
import {
  evaluateCCCStage,
  evaluatePocketMassLedger,
} from "../../domain/sagaPhysics";
import {
  useObservatoryStore,
  type Locale,
  type ObservatoryState,
} from "../../state/observatoryStore";

const TRUTH_COPY: Record<
  Locale,
  {
    badge: string;
    bloomOff: string;
    scaleLog: string;
    scalePhysical: string;
    resetImport: string;
    close: string;
  }
> = {
  ru: {
    badge: "НАУКА",
    bloomOff: "Bloom 0 (без кино-засветки)",
    scaleLog: "Схема (Orrery) · сжатые орбиты и увеличенные тела",
  scalePhysical: "Истинная геометрия 1:1 · орбиты, радиусы и углы реальны · маркеры видимости",
    resetImport: "Сброс к канону",
    close: "Выключить режим «Наука»",
  },
  en: {
    badge: "SCIENCE",
    bloomOff: "Bloom 0 (photometric)",
    scaleLog: "Orrery · compressed orbits & enlarged bodies",
  scalePhysical: "True 1:1 geometry · real orbits, radii & angles · visibility markers",
    resetImport: "Reset canonical",
    close: "Disable Science mode",
  },
  "zh-CN": {
    badge: "科学模式",
    bloomOff: "辉光关闭 (光度真实)",
    scaleLog: "示意图（Orrery）· 压缩轨道与放大天体",
  scalePhysical: "真实 1:1 几何 · 轨道、半径与视角均按真实比例 · 可见性标记",
    resetImport: "恢复标准数据",
    close: "关闭科学模式",
  },
};

export interface PhysicsTruthTelemetryInput {
  locale: Locale;
  act: ObservatoryState["act"];
  solarPhysicalScale?: boolean;
  solarYears: number;
  presetName: string;
  starTempK: number;
  majorPlanetCount: number;
  isCanonicalSolar: boolean;
  integrator: ObservatoryState["integrator"];
  energyDrift: number;
  lyapunovEst: number;
  equilibriumTempK: number;
  omegaM: number;
  omegaL: number;
  w0: number;
  wa: number;
  gwRipples: boolean;
  warpMode: boolean;
  warpBeta: number;
  dropletView: ObservatoryState["dropletView"];
  dropletScenario: ObservatoryState["dropletScenario"];
  photoidMode: ObservatoryState["photoidMode"];
  dilationRsRatio: number;
  photoidSpeedNines: number;
  radioYear: number;
  selectedLandmark?: { name: string; ra: number; dec: number; distLy: number } | null;
  dimMode: ObservatoryState["dimMode"];
  dimObject: ObservatoryState["dimObject"];
  sliceW: number;
  flattenProgress: number;
  pocketMassWithdrawnPct: number;
  act10View: ObservatoryState["act10View"];
  cccProgress: number;
  calabiYauAlpha: number;
}

const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

export function formatPhotoidSpeedBeta(nines: number): string {
  if (!Number.isFinite(nines)) return "0.9999c";
  const n = Math.max(1, Math.round(nines));
  if (n <= 6) {
    return `0.${"9".repeat(n)}c`;
  }
  const sup = String(n)
    .split("")
    .map((ch) => SUPERSCRIPT_DIGITS[Number(ch)] ?? ch)
    .join("");
  return `(1−10⁻${sup})c`;
}

export function formatPhysicsTruthTelemetry(input: PhysicsTruthTelemetryInput): string {
  const {
    locale,
    act,
    solarYears,
    solarPhysicalScale = false,
    presetName,
    starTempK,
    majorPlanetCount,
    isCanonicalSolar,
    integrator,
    energyDrift,
    lyapunovEst,
    equilibriumTempK,
    omegaM,
    omegaL,
    w0,
    wa,
    gwRipples,
    warpMode,
    warpBeta,
    dropletView,
    dropletScenario,
    photoidMode,
    dilationRsRatio,
    photoidSpeedNines,
    radioYear,
    selectedLandmark,
    dimMode,
    dimObject,
    sliceW,
    flattenProgress,
    pocketMassWithdrawnPct,
    act10View,
    cccProgress,
    calabiYauAlpha,
  } = input;
  const copy = TRUTH_COPY[locale];

  if (act === "red-coast") {
    if (isCanonicalSolar) {
      const scaleLabel = solarPhysicalScale ? copy.scalePhysical : copy.scaleLog;
       return `${scaleLabel} · J2000+${solarYears.toFixed(2)} yr · Rⱼ/R⊕=11.21`;
    }
    return `${presetName} · T=${Math.round(starTempK)} K · ${majorPlanetCount} pl. · AgX`;
  } else if (act === "three-suns" || act === "surface-sky") {
    return `${integrator.toUpperCase()} · ΔE/E₀=${energyDrift.toExponential(1)} · λ=${lyapunovEst.toFixed(3)} · Tₑq=${equilibriumTempK.toFixed(1)} K`;
  } else if (act === "dark-forest") {
    const r1936 = Math.max(0, radioYear - 1936);
    const rRedCoast = Math.max(0, radioYear - 1971);
    return selectedLandmark
      ? `Gaia DR3 + Hipparcos · ${selectedLandmark.name} RA ${selectedLandmark.ra.toFixed(2)}° Dec ${selectedLandmark.dec.toFixed(2)}° · ${selectedLandmark.distLy.toFixed(2)} ly · R₁₉₃₆=${r1936} ly · R₁₉₇₁=${rRedCoast} ly`
      : `Gaia DR3 + Hipparcos · 11,205 stars ≤130 ly (18,657 total) · R₁₉₃₆=${r1936} ly · R₁₉₇₁=${rRedCoast} ly`;
  } else if (act === "geometry-cosmos") {
    if (warpMode) {
      return `Warp Metric (Fuchs et al. 2024) · vₛ=${warpBeta.toFixed(2)}c · ${warpBeta < 1 ? "WEC/NEC satisfied" : "exotic matter (vₛ ≥ c)"}`;
    }
    if (gwRipples) {
      return `GW Quadrupole · h₊ / hₓ · LVK GWTC-5.0 / LISA 2035`;
    }
    const ok = 1 - omegaM - omegaL;
    return `FLRW+CPL · Ωₘ=${omegaM.toFixed(3)} ΩΛ=${omegaL.toFixed(3)} Ωₖ=${ok.toFixed(3)} · w₀=${w0.toFixed(2)} wₐ=${wa.toFixed(2)}`;
  } else if (act === "droplet-qcd") {
    return dropletView === "pasta"
      ? `QCD r₀≈1.2 fm · ρ₀=0.16 fm⁻³ · NICER PSR J0437`
      : dropletScenario === "swordholder"
        ? `Droplet · 3.5 m · T≈0 K · Earth GW-Array Strike`
        : `Droplet · 3.5 m · T≈0 K · Jupiter Doomsday Orbit`;
  } else if (act === "photoid-time") {
    if (photoidMode === "dilation") {
      const grFactor = Math.sqrt(Math.max(0, 1 - dilationRsRatio));
      return `GR/SR · √(1−rₛ/r)=${grFactor.toFixed(3)}× · Iₒ=g³Iₑ · EHT M87*/Sgr A*`;
    }
    const betaStr = formatPhotoidSpeedBeta(photoidSpeedNines);
    return `SR Photoid · E=(γ−1)mc² · v=${betaStr} · relativistic impact`;
  } else if (act === "dimensions") {
    return dimMode === "flatten2d"
      ? `2D Foil · ${Math.round(flattenProgress * 100)}% · ℝ³→ℝ²`
      : dimObject === "hopf"
        ? `Hopf Fibration · S³→S² · SO(4)`
        : `4D Cross-Section · w=${sliceW.toFixed(2)} · SO(4) / ℝ⁴→ℝ³`;
  } else if (act === "pocket-universe") {
    const ledger = evaluatePocketMassLedger(pocketMassWithdrawnPct);
    return `FLRW Closure · Ωeff=${ledger.effectiveOmegaM.toFixed(3)} · ΔM=${ledger.massWithdrawnPct}% · ${ledger.recollapsePreserved ? "closed" : "open"}`;
  } else if (act === "redemption-time") {
    const ccc = evaluateCCCStage(cccProgress);
    let viewLabel: string;
    switch (act10View) {
      case "calabi-yau":
        viewLabel = `Fermat g=6 α=${calabiYauAlpha.toFixed(2)} rad`;
        break;
      case "compactification":
        viewLabel = "Fermat g=6 slice";
        break;
      case "ccc-aeons":
        viewLabel = "CCC Aeons";
        break;
      default: {
        const _exhaustive: never = act10View;
        viewLabel = String(_exhaustive);
      }
    }
    return `Penrose CCC · d=${ccc.effectiveDimensions.toFixed(1)}D · log₁₀S=${ccc.logEntropyS.toFixed(1)} · ${viewLabel}`;
  }
  return `AgXToneMapping · c=299,792,458 m/s · G=6.6743×10⁻¹¹`;
}

export function PhysicsTruthBar() {
  const {
    locale,
    act,
    truthOverlay,
    solarYears,
    solarPhysicalScale,
    activeStarSystemId,
    customStarSystem,
    integrator,
    sim,
    omegaM,
    omegaL,
    w0,
    wa,
    gwRipples,
    warpMode,
    warpBeta,
    dropletView,
    dropletScenario,
    photoidMode,
    dilationRsRatio,
    photoidSpeedNines,
    radioYear,
    landmarks,
    selectedLandmarkId,
    dimMode,
    dimObject,
    sliceW,
    flattenProgress,
    pocketMassWithdrawnPct,
    act10View,
    cccProgress,
    calabiYauAlpha,
    importProvenance,
    toggleTruthOverlay,
    resetCanonicalConfig,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      truthOverlay: s.truthOverlay,
      solarYears: s.solarYears,
      solarPhysicalScale: s.solarPhysicalScale,
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
      integrator: s.integrator,
      sim: s.sim,
      omegaM: s.omegaM,
      omegaL: s.omegaL,
      w0: s.w0,
      wa: s.wa,
      gwRipples: s.gwRipples,
      warpMode: s.warpMode,
      warpBeta: s.warpBeta,
      dropletView: s.dropletView,
      dropletScenario: s.dropletScenario,
      photoidMode: s.photoidMode,
      dilationRsRatio: s.dilationRsRatio,
      photoidSpeedNines: s.photoidSpeedNines,
      radioYear: s.radioYear,
      landmarks: s.landmarks,
      selectedLandmarkId: s.selectedLandmarkId,
      dimMode: s.dimMode,
      dimObject: s.dimObject,
      sliceW: s.sliceW,
      flattenProgress: s.flattenProgress,
      pocketMassWithdrawnPct: s.pocketMassWithdrawnPct,
      act10View: s.act10View,
      cccProgress: s.cccProgress,
      calabiYauAlpha: s.calabiYauAlpha,
      importProvenance: s.importProvenance,
      toggleTruthOverlay: s.toggleTruthOverlay,
      resetCanonicalConfig: s.resetCanonicalConfig,
    })),
  );

  const activePresetInfo = useMemo(() => {
    const preset = getStarSystemPreset(activeStarSystemId, customStarSystem);
    const isCanonical =
      preset.id === SOLAR_SYSTEM_PRESET.id &&
      computeStarSystemHash(preset) === SOLAR_SYSTEM_PRESET_HASH;
    return { preset, isCanonical };
  }, [activeStarSystemId, customStarSystem]);

  if (!truthOverlay) return null;
  const copy = TRUTH_COPY[locale];
  const { preset, isCanonical } = activePresetInfo;
  const star = preset.stars[0];
  const majorN = preset.planets.filter((p) => p.category === "major").length;
  const sel = landmarks.find((l) => l.id === selectedLandmarkId);
  const telemetry = formatPhysicsTruthTelemetry({
    locale,
    act,
    solarYears,
    solarPhysicalScale,
    presetName: preset.name[locale],
    starTempK: star?.tempK ?? 5772,
    majorPlanetCount: majorN,
    isCanonicalSolar: isCanonical,
    integrator,
    energyDrift: sim.energyDrift,
    lyapunovEst: sim.lyapunovEst,
    equilibriumTempK: sim.sky.equilibriumTempK,
    omegaM,
    omegaL,
    w0,
    wa,
    gwRipples,
    warpMode,
    warpBeta,
    dropletView,
    dropletScenario,
    photoidMode,
    dilationRsRatio,
    photoidSpeedNines,
    radioYear,
    selectedLandmark: sel
      ? { name: sel.name[locale], ra: sel.ra, dec: sel.dec, distLy: sel.distLy }
      : null,
    dimMode,
    dimObject,
    sliceW,
    flattenProgress,
    pocketMassWithdrawnPct,
    act10View,
    cccProgress,
    calabiYauAlpha,
  });

  return (
    <div
      data-testid="physics-truth-bar"
      className={["pointer-events-auto mx-auto mt-1 flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-xl",
        "border border-accent/35 bg-surface/88 px-2.5 py-1 font-mono-tabular text-micro text-accent-strong shadow-lg backdrop-blur-md"].join(" ")}
    >
      <span className="inline-flex items-center gap-1 font-semibold tracking-wider text-accent">
        <Gauge size={12} />
        {copy.badge}
      </span>
      <span className="hidden text-ink-muted sm:inline">·</span>
      <span className="hidden text-ink-secondary sm:inline">{copy.bloomOff}</span>
      <span className="text-ink-muted">·</span>
      <span className="truncate text-ink-primary">{telemetry}</span>
      {importProvenance && (
        <>
          <span className="text-ink-muted">·</span>
          <span className="rounded bg-amber/15 px-1.5 py-0.5 text-micro text-amber-bright">
            {importProvenance.sourceFormat}
          </span>
          <button
            type="button"
            onClick={resetCanonicalConfig}
            className="inline-flex items-center gap-1 rounded border border-white/15 px-1.5 py-0.5 text-micro text-ink-secondary hover:border-amber/50 hover:text-white"
          >
            <RotateCcw size={10} />
            {copy.resetImport}
          </button>
        </>
      )}
      <button
        type="button"
        onClick={toggleTruthOverlay}
        title={copy.close}
        aria-label={copy.close}
        className="ml-0.5 rounded p-0.5 text-ink-muted hover:bg-white/10 hover:text-white"
      >
        <X size={12} />
      </button>
    </div>
  );
}
