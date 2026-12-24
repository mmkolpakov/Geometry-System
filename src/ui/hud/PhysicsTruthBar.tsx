import { Gauge, RotateCcw, X } from "lucide-react";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  computeStarSystemHash,
  getStarSystemPreset,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
} from "../../data/starSystems";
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
    radioYear,
    landmarks,
    selectedLandmarkId,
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
      radioYear: s.radioYear,
      landmarks: s.landmarks,
      selectedLandmarkId: s.selectedLandmarkId,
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
    telemetry = sel
      ? `Gaia DR3 ICRS · ${sel.name[locale]} RA ${sel.ra.toFixed(2)}° Dec ${sel.dec.toFixed(2)}° · ${sel.distLy.toFixed(2)} ly · R_radio=${Math.max(0, radioYear - 1971)} ly`
      : `Gaia DR3 18,657 stars · R_radio=${Math.max(0, radioYear - 1971)} ly`;
  } else if (act === "geometry-cosmos") {
    const ok = 1 - omegaM - omegaL;
    telemetry = `FLRW+CPL · Ω_m=${omegaM.toFixed(3)} Ω_Λ=${omegaL.toFixed(3)} Ω_k=${ok.toFixed(3)} · w₀=${w0.toFixed(2)} w_a=${wa.toFixed(2)}`;
  } else if (act === "droplet-qcd") {
    telemetry = `QCD r₀≈1.2 fm · ρ₀=0.16 fm⁻³ · NICER PSR J0437`;
  } else if (act === "photoid-time") {
    telemetry = `SR/GR · E=(γ-1)mc² · dτ/dt=√(1-r_s/r) · I_obs=g³I_emit`;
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
