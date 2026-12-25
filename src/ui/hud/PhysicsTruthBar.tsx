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
import { useObservatoryStore, type Locale } from "../../state/observatoryStore";

const TRUTH_COPY: Record<
  Locale,
  {
    badge: string;
    bloomOff: string;
    scaleLog: string;
    scaleReal: string;
    resetImport: string;
    close: string;
  }
> = {
  ru: {
    badge: "НАУКА",
    bloomOff: "Bloom 0 (без кино-засветки)",
    scaleLog: "Лог. сжатие расстояний · радиусы увеличены",
    scaleReal: "Физический масштаб 1:1 · R_☉ / R_⊕ = 109.1",
    resetImport: "Сброс к канону",
    close: "Выключить режим «Наука»",
  },
  en: {
    badge: "SCIENCE",
    bloomOff: "Bloom 0 (photometric)",
    scaleLog: "Log distance compression · exaggerated radii",
    scaleReal: "True 1:1 scale · R_sun / R_earth = 109.1",
    resetImport: "Reset canonical",
    close: "Disable Science mode",
  },
  "zh-CN": {
    badge: "科学模式",
    bloomOff: "辉光关闭 (光度真实)",
    scaleLog: "对数压缩距离 · 放大球体半径",
    scaleReal: "1:1 真实尺度 · R_☉ / R_⊕ = 109.1",
    resetImport: "恢复标准数据",
    close: "关闭科学模式",
  },
};

export function PhysicsTruthBar() {
  const {
    locale,
    act,
    truthOverlay,
    solarPhysicalScale,
    solarYears,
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
      solarPhysicalScale: s.solarPhysicalScale,
      solarYears: s.solarYears,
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

  let telemetry = "";
  if (act === "red-coast") {
    const { preset, isCanonical } = activePresetInfo;
    if (isCanonical) {
      telemetry = `${solarPhysicalScale ? copy.scaleReal : copy.scaleLog} · J2000+${solarYears.toFixed(2)} yr · R_J/R_⊕=11.21`;
    } else {
      const star = preset.stars[0];
      const majorN = preset.planets.filter((p) => p.category === "major").length;
      telemetry = `${preset.name[locale]} · T_eff=${Math.round(star?.tempK ?? 5772)} K · ${majorN} pl. · AgX`;
    }
  } else if (act === "three-suns" || act === "surface-sky") {
    telemetry = `${integrator.toUpperCase()} · ΔE/E₀=${sim.energyDrift.toExponential(1)} · λ=${sim.lyapunovEst.toFixed(3)} · T_eq=${sim.sky.equilibriumTempK.toFixed(1)} K`;
  } else if (act === "dark-forest") {
    const sel = landmarks.find((l) => l.id === selectedLandmarkId);
    const r1936 = Math.max(0, radioYear - 1936);
    const rRedCoast = Math.max(0, radioYear - 1971);
    telemetry = sel
      ? `Gaia DR3 + Hipparcos (≤130 ly) · ${sel.name[locale]} RA ${sel.ra.toFixed(2)}° Dec ${sel.dec.toFixed(2)}° · ${sel.distLy.toFixed(2)} ly · R₁₉₃₆=${r1936} ly · R₁₉₇₁=${rRedCoast} ly`
      : `Gaia DR3 + Hipparcos · 18,657 stars (≤130 ly) · R₁₉₃₆=${r1936} ly · R₁₉₇₁=${rRedCoast} ly`;
  } else if (act === "geometry-cosmos") {
    if (gwRipples && !warpMode) {
      telemetry = `GW Quadrupole · h₊ / hₓ · LIGO O4 / LISA 2035`;
    } else {
      const ok = 1 - omegaM - omegaL;
      telemetry = `FLRW+CPL · Ω_m=${omegaM.toFixed(3)} Ω_Λ=${omegaL.toFixed(3)} Ω_k=${ok.toFixed(3)} · w₀=${w0.toFixed(2)} w_a=${wa.toFixed(2)}`;
    }
  } else if (act === "droplet-qcd") {
    telemetry = `QCD r₀≈1.2 fm · ρ₀=0.16 fm⁻³ · NICER PSR J0437`;
  } else if (act === "photoid-time") {
    telemetry = `SR/GR · E=(γ-1)mc² · dτ/dt=√(1-r_s/r) · I_obs=g³I_emit`;
  } else if (act === "dimensions") {
    telemetry =
      dimMode === "flatten2d"
        ? `2D Foil · ${Math.round(flattenProgress * 100)}% · ℝ³→ℝ²`
        : dimObject === "hopf"
          ? `Hopf Fibration · S³→S² · SO(4)`
          : `4D Cross-Section · w=${sliceW.toFixed(2)} · SO(4) / ℝ⁴→ℝ³`;
  } else if (act === "pocket-universe") {
    const ledger = evaluatePocketMassLedger(pocketMassWithdrawnPct);
    telemetry = `FLRW Closure · Ωeff=${ledger.effectiveOmegaM.toFixed(3)} · ΔM=${ledger.massWithdrawnPct}% · ${ledger.recollapsePreserved ? "closed" : "open"}`;
  } else if (act === "redemption-time") {
    const ccc = evaluateCCCStage(cccProgress);
    let viewLabel: string;
    switch (act10View) {
      case "calabi-yau":
        viewLabel = `Calabi–Yau α=${calabiYauAlpha.toFixed(2)} rad`;
        break;
      case "compactification":
        viewLabel = "M⁴×CY₆ Lattice";
        break;
      case "ccc-aeons":
        viewLabel = "CCC Aeons";
        break;
      default: {
        const _exhaustive: never = act10View;
        viewLabel = String(_exhaustive);
      }
    }
    telemetry = `Penrose CCC · d=${ccc.effectiveDimensions.toFixed(1)}D · log₁₀S=${ccc.logEntropyS.toFixed(1)} · ${viewLabel}`;
  } else {
    telemetry = `AgXToneMapping · c=299,792,458 m/s · G=6.6743×10⁻¹¹`;
  }

  return (
    <div
      data-testid="physics-truth-bar"
      className="pointer-events-auto mx-auto mt-1 flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-xl border border-[#e8cfa0]/35 bg-[#0b0e14]/88 px-2.5 py-1 font-mono-tabular text-[11px] text-[#f1ddb6] shadow-lg backdrop-blur-md"
    >
      <span className="inline-flex items-center gap-1 font-semibold tracking-wider text-[#e8cfa0]">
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
          <span className="rounded bg-amber/15 px-1.5 py-0.5 text-[10px] text-amber-bright">
            {importProvenance.sourceFormat}
          </span>
          <button
            type="button"
            onClick={resetCanonicalConfig}
            className="inline-flex items-center gap-1 rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-ink-secondary hover:border-amber/50 hover:text-white"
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
