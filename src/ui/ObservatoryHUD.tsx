import { memo, useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { useShallow } from "zustand/react/shallow";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Link2,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { getActSpec, OBSERVATORY_ACTS } from "../content/acts";
import { UI_STRINGS } from "../content/uiStrings";
import { createTriangle } from "../domain/geometry";
import {
  COSMOLOGY_PRESETS,
  darkForestLatency,
  hypersphereSliceRadius,
  integrateCosmology,
} from "../domain/frontier";
import {
  classifyWarpDrive,
  computePhotoidImpact,
  computeTimeDilation,
  evaluateCCCStage,
  evaluateNuclearPasta,
  evaluatePocketMassLedger,
} from "../domain/sagaPhysics";
import { solarDate, SYSTEM_BODIES } from "../domain/systems";
import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { PhysicsController } from "../hooks/usePhysicsWorker";
import {
  serializeObservatoryQuery,
  useObservatoryStore,
  type AudioThemeId,
  type DepthLevel,
  type Locale,
  type SolarEra,
  type SpoilerTier,
} from "../state/observatoryStore";
import { HelpPopover } from "./HelpPopover";
import { MathFormula } from "./MathFormula";
import { OnboardingTour } from "./OnboardingTour";
import { SagaMapOverlay } from "./SagaMapOverlay";
import {
  CCCEntropyPlot,
  CosmologyPlot,
  EnergyDriftPlot,
  GaiaHRDiagram,
  GWBenchmarkChart,
  NoCommPanel,
  PocketMassChart,
  PoincarePlot,
  StoneLeighChart,
} from "./ScientificPlots";

const EPISTEMIC_STYLE = {
  verified: "border-[#6ec4db]/40 bg-[#6ec4db]/12 text-[#9de0f2]",
  "frontier-2026": "border-[#e3b469]/45 bg-[#e3b469]/12 text-[#f4d498]",
  "fiction-bridge": "border-white/20 bg-white/8 text-[#c7d3e3]",
  "book4-bridge": "border-[#a89cf2]/45 bg-[#a89cf2]/12 text-[#d6ceff]",
} as const;

/** Render inline markdown (**bold**, *italic*, `code`) AND inline KaTeX ($...$) cleanly (memoized). */
const RichInline = memo(function RichInline({ text }: { text: string }) {
  const rendered = useMemo(() => {
    const parts = text.split(/(\$[^$]+\$|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    return parts.map((part, i) => {
      if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
        const math = part.slice(1, -1);
        const html = katex.renderToString(math, {
          displayMode: false,
          throwOnError: false,
          strict: false,
        });
        return (
          <span
            key={i}
            className="mx-0.5 inline-block align-baseline text-[#f3f7fd]"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={i} className="font-semibold text-[#f3f7fd]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return (
          <em key={i} className="italic text-[#dce6f4]">
            {part.slice(1, -1)}
          </em>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={i}
            className="rounded bg-white/12 px-1.5 py-0.5 font-mono text-xs text-[#9ee1f5]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={i}>{part}</span>;
    });
  }, [text]);

  return <>{rendered}</>;
});

export function ObservatoryHUD({
  physics,
  onPulseSound,
}: {
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const s = useObservatoryStore(
    useShallow((st) => ({
      locale: st.locale,
      depth: st.depth,
      spoilerTier: st.spoilerTier,
      act: st.act,
      presentationMode: st.presentationMode,
      audioEnabled: st.audioEnabled,
      audioVolume: st.audioVolume,
      audioTheme: st.audioTheme,
      hudCollapsed: st.hudCollapsed,
      catalogMeta: st.catalogMeta,
      landmarks: st.landmarks,
      spacecraft: st.spacecraft,
      orbitals: st.orbitals,
      hrStars: st.hrStars,

      solarEra: st.solarEra,
      solarYears: st.act === "red-coast" ? st.solarYears : 26.952,
      solarPhysicalScale: st.solarPhysicalScale,
      solarPlaying: st.solarPlaying,
      selectedSolarBody: st.selectedSolarBody,
      lightPulseActive: st.lightPulseActive,
      lightPulseHours: st.act === "red-coast" ? st.lightPulseHours : 0.14,

      triplePreset: st.triplePreset,
      integrator: st.integrator,
      triplePlaying: st.triplePlaying,
      tripleSpeed: st.tripleSpeed,
      perturbationVx: st.perturbationVx,
      showPotentialGrid: st.showPotentialGrid,
      showVectors: st.showVectors,
      sim:
        st.act === "three-suns" || st.act === "surface-sky" ? st.sim : null,
      ensembleResult: st.ensembleResult,
      ensembleRunning: st.ensembleRunning,

      dropletView: st.dropletView,
      dropletBattleActive: st.dropletBattleActive,
      pastaLogDensity: st.pastaLogDensity,

      radioYear: st.radioYear,
      selectedLandmarkId: st.selectedLandmarkId,
      techDoublingYears: st.techDoublingYears,
      aliceAngleDeg: st.aliceAngleDeg,

      photoidMassExp: st.photoidMassExp,
      photoidSpeedNines: st.photoidSpeedNines,
      dilationRsRatio: st.dilationRsRatio,

      curvatureK: st.curvatureK,
      triangleScale: st.triangleScale,
      gwRipples: st.gwRipples,
      warpMode: st.warpMode,
      warpBeta: st.warpBeta,
      cosmologyPreset: st.cosmologyPreset,
      w0: st.w0,
      wa: st.wa,
      omegaM: st.omegaM,
      omegaL: st.omegaL,

      dimMode: st.dimMode,
      sliceW: st.sliceW,
      flattenProgress: st.flattenProgress,

      pocketMassWithdrawnPct: st.pocketMassWithdrawnPct,
      wormholeThroat: st.wormholeThroat,

      cccProgress: st.cccProgress,
      calabiYauAlpha: st.calabiYauAlpha,

      setLocale: st.setLocale,
      setDepth: st.setDepth,
      setSpoilerTier: st.setSpoilerTier,
      setAct: st.setAct,
      stepAct: st.stepAct,
      togglePresentationMode: st.togglePresentationMode,
      toggleSagaMap: st.toggleSagaMap,
      toggleAudio: st.toggleAudio,
      setAudioVolume: st.setAudioVolume,
      setAudioTheme: st.setAudioTheme,
      toggleHudCollapsed: st.toggleHudCollapsed,
      requestCameraReset: st.requestCameraReset,
      requestFlyToSelected: st.requestFlyToSelected,
      patch: st.patch,
      setCosmologyPreset: st.setCosmologyPreset,
    })),
  );

  const ui = UI_STRINGS[s.locale];
  const act = getActSpec(s.act);
  const [copied, setCopied] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const activeNavRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    activeNavRef.current?.scrollIntoView({
      behavior: "auto",
      inline: "center",
      block: "nearest",
    });
  }, [s.act]);

  const actIdx = OBSERVATORY_ACTS.findIndex((a) => a.id === s.act);

  const solarDateLabel = useMemo(() => {
    const d = solarDate(s.solarYears);
    const fmtLocale =
      s.locale === "zh-CN" ? "zh-CN" : s.locale === "en" ? "en-US" : "ru-RU";
    return d.toLocaleDateString(fmtLocale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  }, [s.solarYears, s.locale]);

  // Continuous angle sum across K in [-1, +1] matching the continuous 3D surface morph
  const continuousAngleSumDeg = useMemo(() => {
    if (s.curvatureK >= 0) {
      const sph = createTriangle("sphere", s.triangleScale);
      return 180 + s.curvatureK * (sph.angleSum - 180);
    }
    const hyp = createTriangle("hyperbolic", s.triangleScale);
    return 180 + -s.curvatureK * (hyp.angleSum - 180);
  }, [s.curvatureK, s.triangleScale]);

  const cosmoTrack = useMemo(
    () =>
      integrateCosmology({
        omegaM: s.omegaM,
        omegaL: s.omegaL,
        w0: s.w0,
        wa: s.wa,
        h0KmSMpc: COSMOLOGY_PRESETS[s.cosmologyPreset].h0KmSMpc,
      }),
    [s.omegaM, s.omegaL, s.w0, s.wa, s.cosmologyPreset],
  );

  const selectedLandmark = useMemo(
    () =>
      s.landmarks.find((l) => l.id === s.selectedLandmarkId) ??
      s.landmarks[0] ??
      null,
    [s.landmarks, s.selectedLandmarkId],
  );

  const dfGame = useMemo(
    () =>
      darkForestLatency(
        selectedLandmark?.distLy ?? 4.37,
        s.techDoublingYears,
      ),
    [selectedLandmark, s.techDoublingYears],
  );
  const pastaState = useMemo(
    () => evaluateNuclearPasta(s.pastaLogDensity),
    [s.pastaLogDensity],
  );
  const photoidMetrics = useMemo(
    () =>
      computePhotoidImpact(Math.pow(10, s.photoidMassExp), s.photoidSpeedNines),
    [s.photoidMassExp, s.photoidSpeedNines],
  );
  const dilationMetrics = useMemo(
    () => computeTimeDilation(s.photoidSpeedNines, s.dilationRsRatio),
    [s.photoidSpeedNines, s.dilationRsRatio],
  );
  const warpClass = useMemo(() => classifyWarpDrive(s.warpBeta), [s.warpBeta]);
  const pocketLedger = useMemo(
    () => evaluatePocketMassLedger(s.pocketMassWithdrawnPct),
    [s.pocketMassWithdrawnPct],
  );
  const cccStage = useMemo(
    () => evaluateCCCStage(s.cccProgress),
    [s.cccProgress],
  );

  async function handleShare() {
    const url = `${location.origin}${location.pathname}?${serializeObservatoryQuery(useObservatoryStore.getState())}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(ui.share, url);
    }
  }

  function handleExportCsv() {
    const sim = useObservatoryStore.getState().sim;
    const rows = [
      "id,kind,mass,x,y,z,vx,vy,vz",
      ...sim.bodies.map(
        (b) =>
          `${b.id},${b.kind},${b.mass},${b.pos.join(",")},${b.vel.join(",")}`,
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = `kontur-${s.triplePreset}-t${sim.time.toFixed(2)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  if (s.presentationMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-end p-4">
        <button
          type="button"
          onClick={s.togglePresentationMode}
          className="obs-bar pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2 text-xs text-[#d4dce7] transition hover:border-white/25 hover:text-white"
        >
          <Eye size={14} />
          <span>{ui.exitPresentation}</span>
        </button>
      </div>
    );
  }

  const storyText = act.storyMotif[s.spoilerTier][s.locale];
  const radioRadiusLy = Math.max(0, s.radioYear - 1936);
  const reachedLandmarks = s.landmarks.filter(
    (l) => !l.fictionalMarker && l.distLy <= radioRadiusLy,
  ).length;

  const numLocale =
    s.locale === "zh-CN" ? "zh-CN" : s.locale === "en" ? "en-US" : "ru-RU";
  const simSnapshot = s.sim;

  const scaleReadout =
    s.act === "red-coast"
      ? `${ui.solarEras[s.solarEra].short} · ${
          s.solarPhysicalScale ? ui.scalePhysical : ui.scaleOverview
        }`
      : s.act === "dark-forest"
        ? ui.darkForestScaleFmt(
            (s.catalogMeta?.starCount ?? 18657).toLocaleString(numLocale),
          )
        : s.act === "three-suns" && simSnapshot
          ? s.depth === "L1"
            ? `${ui.presets[s.triplePreset]} · t = ${simSnapshot.time.toFixed(1)}`
            : `G = 1 · ${s.integrator.toUpperCase()} · t = ${simSnapshot.time.toFixed(2)}`
          : s.act === "surface-sky" && simSnapshot
            ? s.depth === "L1"
              ? `${Math.round(simSnapshot.sky.equilibriumTempK - 273.15)}°C · ×${simSnapshot.sky.totalFluxSolar.toFixed(1)} ☀`
              : `T_eq = ${Math.round(simSnapshot.sky.equilibriumTempK)} K · F = ${simSnapshot.sky.totalFluxSolar.toFixed(2)} S⊕`
            : s.act === "droplet-qcd"
              ? s.dropletView === "exterior"
                ? s.locale === "ru"
                  ? "~3,5 м · сильное взаимодействие"
                  : s.locale === "zh-CN"
                    ? "~3.5 米 · 强相互作用"
                    : "~3.5 m · strong-force hull"
                : s.depth === "L1"
                  ? ui.pastaPhases[pastaState.phase]
                  : `ρ = 10^${pastaState.logDensityGcm3.toFixed(2)} g/cm³ · P_F = ${pastaState.fermiPressurePa.toExponential(1)} Pa`
              : s.act === "photoid-time"
                ? s.depth === "L1"
                  ? photoidMetrics.canUnbindSun
                    ? ui.photoidUnboundL1
                    : ui.photoidIntactL1
                  : `γ = ${photoidMetrics.gamma.toExponential(2)} · E_k/U_☉ = ${photoidMetrics.ratioToSunBinding.toExponential(1)}`
                : s.act === "geometry-cosmos"
                  ? s.warpMode
                    ? s.depth === "L1"
                      ? `${ui.warpReadout} · ${(s.warpBeta * 100).toFixed(0)}% c`
                      : `${ui.warpReadout} v_s = ${s.warpBeta.toFixed(2)} c`
                    : `K = ${s.curvatureK >= 0 ? "+" : ""}${s.curvatureK.toFixed(2)} · Σ∠ = ${continuousAngleSumDeg.toFixed(1)}°`
                  : s.act === "pocket-universe"
                    ? s.depth === "L1"
                      ? `${ui.pocketWithdrawnL1Label}: ${s.pocketMassWithdrawnPct}%`
                      : `Ω_m = ${pocketLedger.effectiveOmegaM.toFixed(2)} · b₀ = ${s.wormholeThroat.toFixed(2)}`
                    : s.act === "redemption-time"
                      ? s.depth === "L1"
                        ? `${ui.cccEras[cccStage.eraKey]}`
                        : `D_eff ≈ ${cccStage.effectiveDimensions.toFixed(1)} · S ≈ 10^${cccStage.logEntropyS.toFixed(0)}`
                      : s.dimMode === "slice4d"
                        ? `w = ${s.sliceW >= 0 ? "+" : ""}${s.sliceW.toFixed(2)} · r = ${hypersphereSliceRadius(1.05, s.sliceW).toFixed(2)}`
                        : s.depth === "L1"
                          ? `${ui.flattenL1Label}: ${(s.flattenProgress * 100).toFixed(0)}%`
                          : `π: ℝ³ → ℝ² · ${(s.flattenProgress * 100).toFixed(0)}%`;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4">
      {/* TOP INSTRUMENT BAR */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="obs-bar flex items-center gap-2 rounded-xl px-3.5 py-2">
          <img src="./favicon.svg" alt="" className="h-4 w-4 sm:h-5 sm:w-5" />
          <span className="text-xs font-semibold tracking-[0.18em] text-[#f4f7fb]">
            {ui.brand}
          </span>
          <span className="hidden text-xs text-[#b0becf] 2xl:inline">
            · {ui.subtitle}
          </span>
        </div>

        <div
          className="obs-bar flex items-center gap-1 rounded-xl p-1"
          role="group"
          aria-label={ui.depthGroupLabel}
        >
          <span className="hidden px-2 text-xs text-[#b0becf] lg:inline">
            {ui.depthGroupLabel}
          </span>
          {(["L1", "L2", "L3"] as const).map((lvl: DepthLevel) => {
            const active = s.depth === lvl;
            return (
              <button
                key={lvl}
                type="button"
                data-testid={`depth-${lvl}`}
                aria-pressed={active}
                title={ui.depthLabels[lvl].hint}
                onClick={() => s.setDepth(lvl)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
                  active
                    ? "bg-[#dfa854] text-[#0a0c10]"
                    : "text-[#c4d0df] hover:bg-white/8 hover:text-white"
                }`}
              >
                {ui.depthLabels[lvl].short}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="obs-bar hidden cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-[#d4dce7] hover:border-white/25 md:flex">
            <span className="text-[#9eb0c4]">{ui.spoilerGroupLabel}</span>
            <select
              aria-label={ui.spoilerGroupLabel}
              data-testid="spoiler-select"
              value={s.spoilerTier}
              onChange={(e) => s.setSpoilerTier(e.target.value as SpoilerTier)}
              className="cursor-pointer bg-transparent text-xs font-medium text-[#e6ecf5] focus:outline-none"
            >
              <option value="cosmos" className="bg-[#0d1118]">
                {ui.spoilerLabels.cosmos}
              </option>
              <option value="book1" className="bg-[#0d1118]">
                {ui.spoilerLabels.book1}
              </option>
              <option value="trilogy" className="bg-[#0d1118]">
                {ui.spoilerLabels.trilogy}
              </option>
              <option value="redemption" className="bg-[#0d1118]">
                {ui.spoilerLabels.redemption}
              </option>
            </select>
          </label>

          <button
            type="button"
            data-testid="saga-map-button"
            onClick={s.toggleSagaMap}
            title={ui.sagaMap}
            aria-label={ui.sagaMap}
            className="obs-bar flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#e9c47f] transition hover:border-[#dfa854]/50"
          >
            <MapIcon size={14} />
            <span className="hidden xl:inline">{ui.sagaMap}</span>
          </button>

          <div
            className="obs-bar flex items-center gap-0.5 rounded-xl p-0.5"
            role="group"
            aria-label="Language"
          >
            {(
              [
                { id: "ru", label: "RU" },
                { id: "en", label: "EN" },
                { id: "zh-CN", label: "中文" },
              ] as const
            ).map((lang) => (
              <button
                key={lang.id}
                type="button"
                data-testid={`lang-${lang.id}`}
                aria-pressed={s.locale === lang.id}
                onClick={() => s.setLocale(lang.id as Locale)}
                className={`rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  s.locale === lang.id
                    ? "bg-white/16 text-white"
                    : "text-[#b0becf] hover:text-white"
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>

          <div className="obs-bar flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-xs">
            <button
              type="button"
              onClick={s.toggleAudio}
              aria-pressed={s.audioEnabled}
              title={s.audioEnabled ? ui.audioOn : ui.audioOff}
              aria-label={s.audioEnabled ? ui.audioOn : ui.audioOff}
              className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 transition ${
                s.audioEnabled
                  ? "text-[#9ee1f5]"
                  : "text-[#b8c6d8] hover:text-white"
              }`}
            >
              {s.audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span className="hidden sm:inline">
                {s.audioEnabled ? ui.audioShortOn : ui.audioShortOff}
              </span>
            </button>
            {s.audioEnabled && (
              <>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={s.audioVolume}
                  onChange={(e) => s.setAudioVolume(Number(e.target.value))}
                  aria-label={ui.audioVolumeLabel}
                  title={ui.audioVolumeLabel}
                  className="hidden w-14 accent-[#dfa854] md:block"
                />
                <select
                  aria-label={ui.audioThemeLabel}
                  value={s.audioTheme}
                  onChange={(e) => s.setAudioTheme(e.target.value as AudioThemeId)}
                  className="hidden rounded-md border border-white/15 bg-[#0a0d13] px-1.5 py-0.5 text-[11px] text-[#dce6f4] xl:block"
                >
                  {(["auto", "interstellar", "kino-pulse", "solaris-80s"] as const).map(
                    (tid) => (
                      <option key={tid} value={tid}>
                        {ui.audioThemes[tid]}
                      </option>
                    ),
                  )}
                </select>
              </>
            )}
          </div>

          <button
            type="button"
            data-testid="help-button"
            onClick={() => setHelpOpen(true)}
            title={ui.helpDialogTitle}
            aria-label={ui.helpButton}
            className="obs-bar flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs text-[#d4dce7] transition hover:border-white/25 hover:text-white"
          >
            <HelpCircle size={14} />
            <span className="hidden lg:inline">{ui.helpButton}</span>
          </button>

          <button
            type="button"
            onClick={s.requestCameraReset}
            title={ui.resetView}
            aria-label={ui.resetView}
            className="obs-bar rounded-xl p-2 text-[#b8c6d8] transition hover:text-white"
          >
            <Compass size={14} />
          </button>

          <button
            type="button"
            onClick={handleShare}
            title={copied ? ui.copied : ui.share}
            aria-label={ui.share}
            className="obs-bar flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs text-[#d4dce7] transition hover:border-white/25 hover:text-white"
          >
            <Link2 size={14} />
            <span className="hidden xl:inline">
              {copied ? ui.copied : ui.share}
            </span>
          </button>

          <button
            type="button"
            onClick={s.togglePresentationMode}
            title={ui.presentation}
            aria-label={ui.presentation}
            className="obs-bar hidden rounded-xl p-2 text-[#b8c6d8] transition hover:text-white sm:flex"
          >
            <EyeOff size={14} />
          </button>
        </div>
      </header>

      {/* MIDDLE AREA: HIGH-CONTRAST MATTE ACT INSPECTOR */}
      <div className="relative my-2 flex min-h-0 flex-1 items-start justify-between">
        {s.hudCollapsed ? (
          <button
            type="button"
            data-testid="hud-expand-button"
            onClick={s.toggleHudCollapsed}
            className="obs-bar pointer-events-auto rounded-xl px-4 py-2 text-xs font-medium text-[#e6ecf5] hover:border-white/25"
          >
            {act.index} · {act.shortNav[s.locale]} — {ui.showPanel}
          </button>
        ) : (
          <aside
            data-testid="observatory-inspector"
            className="obs-panel obs-scroll pointer-events-auto flex max-h-full w-full max-w-[425px] flex-col gap-3.5 overflow-y-auto rounded-2xl p-5"
          >
            {/* Act Header & Epistemic Badge */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-tabular text-xs font-medium text-[#dfa854]">
                  {act.index} / 10
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${EPISTEMIC_STYLE[act.epistemic]}`}
                >
                  {ui.epistemic[act.epistemic]}
                </span>
              </div>
              <button
                type="button"
                data-testid="hud-collapse-button"
                onClick={s.toggleHudCollapsed}
                title={ui.hidePanel}
                aria-label={ui.hidePanel}
                className="rounded-md p-1.5 text-[#b0becf] hover:bg-white/10 hover:text-white"
              >
                <X size={15} />
              </button>
            </div>

            {/* Mobile fallback for Spoiler Tier & Presentation toggle */}
            <div className="flex items-center gap-1.5 md:hidden">
              <select
                aria-label={ui.spoilerGroupLabel}
                value={s.spoilerTier}
                onChange={(e) => s.setSpoilerTier(e.target.value as SpoilerTier)}
                className="flex-1 rounded-lg border border-white/14 bg-[#0a0d13] px-2.5 py-1.5 text-xs text-[#d4dce7]"
              >
                <option value="cosmos">{ui.spoilerLabels.cosmos}</option>
                <option value="book1">{ui.spoilerLabels.book1}</option>
                <option value="trilogy">{ui.spoilerLabels.trilogy}</option>
                <option value="redemption">{ui.spoilerLabels.redemption}</option>
              </select>
              <button
                type="button"
                onClick={s.togglePresentationMode}
                aria-label={ui.presentation}
                className="rounded-lg border border-white/14 bg-white/8 px-2.5 py-1.5 text-xs text-[#d4dce7]"
              >
                <EyeOff size={14} />
              </button>
            </div>

            <div>
              <h1 className="font-editorial text-[21px] leading-snug font-medium text-[#f4f7fb]">
                {act.title[s.locale]}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#c7d3e3]">
                {storyText}
              </p>
            </div>

            {/* PROGRESSIVE EXPLANATION CONTENT */}
            {s.depth === "L1" && (
              <div className="space-y-3 border-t border-white/12 pt-3">
                <p className="text-sm font-semibold text-[#f1d59c]">
                  {act.l1.hook[s.locale]}
                </p>
                <p className="text-sm leading-relaxed text-[#dde5f0]">
                  {act.l1.copy[s.locale]}
                </p>
                <div className="flex items-start gap-2.5 rounded-xl border-l-2 border-[#72c4dc] bg-white/[0.04] px-3 py-2.5 text-xs leading-relaxed text-[#cce9f4]">
                  <SlidersHorizontal
                    size={15}
                    className="mt-0.5 shrink-0 text-[#72c4dc]"
                  />
                  <span>{act.l1.tryAction[s.locale]}</span>
                </div>
              </div>
            )}

            {s.depth === "L2" && (
              <div className="space-y-2.5 border-t border-white/12 pt-3">
                <p className="text-sm leading-relaxed text-[#dce4ef]">
                  <RichInline text={act.l2.copy[s.locale]} />
                </p>
                <div className="rounded-xl border border-white/10 bg-[#080b10] px-3 py-2">
                  {act.l2.equations.map((eq, i) => (
                    <MathFormula key={i} latex={eq} />
                  ))}
                </div>
              </div>
            )}

            {s.depth === "L3" && (
              <div className="space-y-2.5 border-t border-white/12 pt-3">
                <p className="text-sm leading-relaxed text-[#dce4ef]">
                  <RichInline text={act.l3.copy[s.locale]} />
                </p>
                <div className="rounded-xl border border-[#dfa854]/28 bg-[#080b10] px-3 py-2">
                  {act.l3.equations.map((eq, i) => (
                    <MathFormula key={i} latex={eq} />
                  ))}
                </div>
              </div>
            )}

            {/* ACT-SPECIFIC LIVE INTERACTIVE CONTROLS */}
            <div className="space-y-3 border-t border-white/12 pt-3">
              <div className="text-xs font-semibold tracking-wider uppercase text-[#9eb0c4]">
                {ui.controlsSectionTitle}
              </div>
              {/* ACT 1: RED COAST, REAL 2026 ORBITALS & SOLAR SYSTEM EPOCHS */}
              {s.act === "red-coast" && (
                <>
                  <div>
                    <div className="mb-1 text-xs text-[#b8c6d8]">
                      {ui.solarEraLabel}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          "real-2026",
                          "crisis-deterrence",
                          "bunker-era",
                        ] as const satisfies readonly SolarEra[]
                      ).map((era) => (
                        <button
                          key={era}
                          type="button"
                          data-testid={`era-${era}`}
                          aria-pressed={s.solarEra === era}
                          onClick={() => s.patch({ solarEra: era })}
                          className={`rounded-lg px-1.5 py-1.5 text-xs leading-tight transition ${
                            s.solarEra === era
                              ? "bg-[#e3b469] font-medium text-[#05070c]"
                              : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                          }`}
                        >
                          {ui.solarEras[era].short}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-[#9eb0c4]">
                      {ui.solarEras[s.solarEra].badge}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={s.solarPlaying}
                      onClick={() => s.patch({ solarPlaying: !s.solarPlaying })}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/16"
                    >
                      {s.solarPlaying ? <Pause size={13} /> : <Play size={13} />}
                      {s.solarPlaying ? ui.pause : ui.play}
                    </button>
                    <button
                      type="button"
                      aria-pressed={s.solarPhysicalScale}
                      onClick={() =>
                        s.patch({ solarPhysicalScale: !s.solarPhysicalScale })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                        s.solarPhysicalScale
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {s.solarPhysicalScale
                        ? ui.scalePhysical
                        : ui.scaleOverview}
                    </button>
                    <button
                      type="button"
                      aria-pressed={s.lightPulseActive}
                      onClick={() => {
                        if (s.lightPulseActive) {
                          s.patch({ lightPulseActive: false });
                        } else {
                          s.patch({
                            lightPulseActive: true,
                            lightPulseHours: 0.05,
                          });
                          onPulseSound("radio");
                        }
                      }}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                        s.lightPulseActive
                          ? "border-[#6ec4db]/55 bg-[#6ec4db]/18 text-[#b4ecfc]"
                          : "border-white/12 bg-white/8 text-[#9fb1c9]"
                      }`}
                    >
                      <Zap size={12} />
                      {ui.lightPulse}
                    </button>
                  </div>

                  {/* Explicit Solar body picker + Fly-To */}
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={ui.solarTargetLabel}
                      value={s.selectedSolarBody}
                      onChange={(e) =>
                        s.patch({ selectedSolarBody: e.target.value })
                      }
                      className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-[#e6ecf5]"
                    >
                      {SYSTEM_BODIES.solar.map((body) => (
                        <option key={body.id} value={body.id}>
                          {ui.solarBodyNames[body.id] ?? body.name}
                        </option>
                      ))}
                      {(
                        [
                          "pluto",
                          "moon",
                          "europa",
                          "titan",
                          ...(s.solarEra === "real-2026"
                            ? ([
                                "iss",
                                "tiangong",
                                "arktika-m1",
                                "jwst",
                                "tesla-roadster",
                                "europa-clipper",
                              ] as const)
                            : s.solarEra === "crisis-deterrence"
                              ? (["space-elevator", "staircase-probe"] as const)
                              : ([
                                  "space-elevator",
                                  "bunker-jupiter",
                                  "halo-city",
                                  "pluto-vault",
                                ] as const)),
                          "voyager-1",
                          "voyager-2",
                          "new-horizons",
                        ] as const
                      ).map((extraId) => (
                        <option key={extraId} value={extraId}>
                          {ui.solarBodyNames[extraId] ?? extraId}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={s.requestFlyToSelected}
                      className="flex items-center gap-1 rounded-lg bg-[#e3b469]/15 px-2.5 py-1.5 text-xs text-[#f4d498] hover:bg-[#e3b469]/25"
                    >
                      <Crosshair size={12} />
                      {ui.flyTo}
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>{solarDateLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        {s.depth === "L1"
                          ? `${s.lightPulseHours.toFixed(1)} ${ui.units.h}`
                          : `c·t = ${s.lightPulseHours.toFixed(2)} ${ui.units.lh} (${(s.lightPulseHours * 7.214).toFixed(1)} ${ui.units.au})`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={solarDateLabel}
                      min={0}
                      max={100}
                      step={0.1}
                      value={s.solarYears}
                      onChange={(e) =>
                        s.patch({
                          solarYears: Number(e.target.value),
                          solarPlaying: false,
                        })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  {s.spacecraft.length > 0 && (
                    <div className="space-y-1">
                      <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-xs">
                        {s.spacecraft.map((sc) => {
                          const isSel = s.selectedSolarBody === sc.id;
                          const dtDays = (s.solarYears - 26.952) * 365.25;
                          const lx = sc.positionAu.x + sc.velocityAuDay.x * dtDays;
                          const ly = sc.positionAu.y + sc.velocityAuDay.y * dtDays;
                          const lz = sc.positionAu.z + sc.velocityAuDay.z * dtDays;
                          const liveAu = Math.hypot(lx, ly, lz);
                          const liveHours = liveAu / 7.21436;
                          return (
                            <button
                              key={sc.id}
                              type="button"
                              data-testid={`sc-card-${sc.id}`}
                              onClick={() => {
                                s.patch({ selectedSolarBody: sc.id });
                                s.requestFlyToSelected();
                              }}
                              className={`rounded-lg border p-2 text-left transition ${
                                isSel
                                  ? "border-[#e3b469]/70 bg-[#e3b469]/14"
                                  : "border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]"
                              }`}
                            >
                              <div className="leading-tight font-medium text-[#dfa854]">
                                {sc.name[s.locale]}
                              </div>
                              <div className="text-[#e6ecf5]">
                                {liveAu.toFixed(1)} {ui.units.au}
                              </div>
                              <div className="text-[#b0becf]">
                                {liveHours.toFixed(1)} {ui.units.h}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-[#8fa4bd]">
                        {ui.probeEpochBadge}
                      </p>
                    </div>
                  )}

                  {s.solarEra === "real-2026" && s.orbitals && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#070b14]/85 p-2 text-xs">
                      {(["iss", "tiangong", "arktika-m1"] as const).map((stId, i) => {
                        const lbl =
                          i === 0
                            ? ui.orbitalStripLabels.iss
                            : i === 1
                              ? ui.orbitalStripLabels.tiangong
                              : ui.orbitalStripLabels.arktika;
                        return (
                          <button
                            key={stId}
                            type="button"
                            data-testid={`orbital-btn-${stId}`}
                            onClick={() => {
                              s.patch({ selectedSolarBody: stId });
                              s.requestFlyToSelected();
                            }}
                            className={`rounded-md px-2 py-1 font-medium transition ${
                              s.selectedSolarBody === stId
                                ? "bg-[#6ec4db] text-[#05070c]"
                                : "bg-white/10 text-[#b4e8f8] hover:bg-white/18"
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                      <span className="ml-auto font-mono-tabular text-xs text-[#9eb0c4]">
                        {ui.orbitalStripLabels.glonass} {s.orbitals.glonass.length} ·{" "}
                        {ui.orbitalStripLabels.starlink}{" "}
                        {s.orbitals.starlinkTotalCount.toLocaleString(numLocale)}
                      </span>
                    </div>
                  )}
                </>
              )}

              {/* ACT 2: THREE SUNS 3D CHAOS */}
              {s.act === "three-suns" && simSnapshot && (
                <>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        "chaotic",
                        "alpha-centauri",
                        "figure-eight",
                        "lagrange",
                        "butterfly",
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={s.triplePreset === preset}
                        onClick={() => s.patch({ triplePreset: preset })}
                        className={`rounded-lg px-2 py-1 text-xs transition ${
                          s.triplePreset === preset
                            ? "bg-[#e3b469] font-medium text-[#05070c]"
                            : "bg-white/8 text-[#cdd9ea] hover:bg-white/14"
                        }`}
                      >
                        {ui.presets[preset]}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={s.triplePlaying}
                      onClick={() =>
                        s.patch({ triplePlaying: !s.triplePlaying })
                      }
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/16"
                    >
                      {s.triplePlaying ? <Pause size={13} /> : <Play size={13} />}
                      {s.triplePlaying ? ui.pause : ui.play}
                    </button>
                    <button
                      type="button"
                      onClick={physics.reset}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-[#dce6f4] hover:bg-white/16"
                    >
                      <RotateCcw size={12} />
                      {ui.reset}
                    </button>
                    <button
                      type="button"
                      onClick={physics.kickStar}
                      className="flex items-center gap-1 rounded-lg border border-[#e3b469]/40 bg-[#e3b469]/12 px-2.5 py-1.5 text-xs text-[#f4d498] hover:bg-[#e3b469]/22"
                    >
                      <Zap size={12} />
                      {ui.kickStar}
                    </button>
                  </div>

                  {/* Speed & Twin Perturbation Sliders */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between text-xs text-[#b8c6d8]">
                        <span>{ui.tripleSpeedLabel}</span>
                        <span className="font-mono-tabular text-[#e3b469]">
                          {s.tripleSpeed.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={ui.tripleSpeedLabel}
                        min={0.25}
                        max={2.5}
                        step={0.25}
                        value={s.tripleSpeed}
                        onChange={(e) =>
                          s.patch({ tripleSpeed: Number(e.target.value) })
                        }
                        className="obs-slider mt-1 w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-[#b8c6d8]">
                        <span>
                          {s.depth === "L1"
                            ? ui.perturbationL1Label
                            : ui.perturbationLabel}
                        </span>
                        <span className="font-mono-tabular text-[#6ec4db]">
                          {s.perturbationVx === 0
                            ? ui.perturbationOff
                            : s.perturbationVx.toExponential(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={
                          s.depth === "L1"
                            ? ui.perturbationL1Label
                            : ui.perturbationLabel
                        }
                        min={0}
                        max={4}
                        step={1}
                        value={
                          s.perturbationVx === 0
                            ? 0
                            : s.perturbationVx <= 1e-4
                              ? 1
                              : s.perturbationVx <= 1e-3
                                ? 2
                                : s.perturbationVx <= 1e-2
                                  ? 3
                                  : 4
                        }
                        onChange={(e) => {
                          const map = [0, 1e-4, 1e-3, 1e-2, 5e-2];
                          s.patch({ perturbationVx: map[Number(e.target.value)] });
                        }}
                        className="obs-slider mt-1 w-full"
                      />
                    </div>
                  </div>
                  <p className="text-xs leading-snug text-[#9eb0c4]">
                    {ui.controlHints.perturbation}
                  </p>

                  {/* L2 / L3 Integrator, Overlays & Live Telemetry */}
                  {s.depth !== "L1" && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-[#b8c6d8]">
                          {ui.integratorLabel}
                        </span>
                        <div className="flex gap-1">
                          {(["yoshida4", "rk4"] as const).map((intg) => (
                            <button
                              key={intg}
                              type="button"
                              aria-pressed={s.integrator === intg}
                              onClick={() => s.patch({ integrator: intg })}
                              className={`rounded-md px-2.5 py-1 font-mono text-xs ${
                                s.integrator === intg
                                  ? "bg-[#72c4dc] font-medium text-[#0a0c10]"
                                  : "bg-white/10 text-[#d4dce7]"
                              }`}
                            >
                              {intg === "yoshida4" ? ui.yoshidaSympLabel : "RK4"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-xs leading-snug text-[#9eb0c4]">
                        {ui.controlHints.integrator}
                      </p>

                      <div className="flex gap-3">
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#d4dce7]">
                          <input
                            type="checkbox"
                            checked={s.showPotentialGrid}
                            onChange={(e) =>
                              s.patch({ showPotentialGrid: e.target.checked })
                            }
                          />
                          {ui.potentialGrid}
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#d4dce7]">
                          <input
                            data-testid="velocity-vectors-checkbox"
                            type="checkbox"
                            checked={s.showVectors}
                            onChange={(e) =>
                              s.patch({ showVectors: e.target.checked })
                            }
                          />
                          {ui.velocityVectors}
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-mono-tabular text-xs">
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-xs text-[#b0becf]">
                            {ui.energyDriftLabel}
                          </div>
                          <div className="text-[#72c4dc]">
                            {Math.abs(simSnapshot.energyDrift).toExponential(2)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-xs text-[#b0becf]">
                            {ui.minClearanceLabel}
                          </div>
                          <div
                            className={
                              simSnapshot.diagnostics.minStarClearance > 0
                                ? "text-[#9ee1f5]"
                                : "text-[#ff8552]"
                            }
                          >
                            +{simSnapshot.diagnostics.minStarClearance.toFixed(3)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-xs text-[#b0becf]">
                            {ui.angMomDriftLabel}
                          </div>
                          <div className="text-[#72c4dc]">
                            {Math.abs(simSnapshot.angularDrift).toExponential(2)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/5 p-2">
                          <div className="text-xs text-[#b0becf]">
                            {ui.lyapunovLabel}
                          </div>
                          <div className="text-[#dfa854]">
                            {simSnapshot.lyapunovEst.toFixed(3)}
                          </div>
                        </div>
                        {s.perturbationVx > 0 && (
                          <div className="col-span-2 rounded-lg bg-white/5 p-2">
                            <div className="text-xs text-[#b0becf]">
                              {ui.twinRmsLabel}
                            </div>
                            <div className="text-[#dfa854]">
                              {simSnapshot.twinRms.toFixed(4)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* L3 MIPT Frontier Diagnostics */}
                  {s.depth === "L3" && (
                    <div className="space-y-2 pt-1">
                      <EnergyDriftPlot
                        history={simSnapshot.energyHistory}
                        label={ui.energyDriftLabel}
                      />
                      <PoincarePlot
                        points={simSnapshot.poincarePoints}
                        title={ui.poincareTitle}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={s.ensembleRunning}
                          onClick={physics.runEnsemble}
                          className="flex-1 rounded-lg border border-[#e3b469]/40 bg-[#e3b469]/12 px-2.5 py-1.5 text-xs font-medium text-[#f4d498] hover:bg-[#e3b469]/22 disabled:opacity-50"
                        >
                          {s.ensembleRunning
                            ? ui.runningEnsemble
                            : ui.runEnsemble}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-[#dce6f4] hover:bg-white/18"
                        >
                          <Download size={12} />
                          {ui.exportCsv}
                        </button>
                      </div>
                      {s.ensembleResult && (
                        <StoneLeighChart
                          result={s.ensembleResult}
                          title={ui.stoneLeighTitle}
                          locale={s.locale}
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ACT 3: PLANETARY SURFACE SKY */}
              {s.act === "surface-sky" && simSnapshot && (
                <>
                  <div
                    className={`rounded-xl border p-2.5 ${
                      simSnapshot.sky.era === "frozen"
                        ? "border-[#6ec4db]/40 bg-[#0b1b2b]/80 text-[#a5e1f4]"
                        : simSnapshot.sky.era === "scorching"
                          ? "border-[#e37d52]/50 bg-[#2b120b]/80 text-[#ffc4a6]"
                          : "border-[#7ecba3]/40 bg-[#0d2219]/80 text-[#b7edd0]"
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      {simSnapshot.sky.era === "frozen"
                        ? ui.eraFrozen
                        : simSnapshot.sky.era === "scorching"
                          ? ui.eraScorching
                          : ui.eraStable}
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono-tabular text-xs">
                      <div>
                        <span className="text-xs opacity-80">
                          {ui.tempLabel}:{" "}
                        </span>
                        <strong>
                          {s.depth === "L1"
                            ? `${Math.round(simSnapshot.sky.equilibriumTempK - 273.15)}°C`
                            : `${Math.round(simSnapshot.sky.equilibriumTempK)} K (${Math.round(simSnapshot.sky.equilibriumTempK - 273.15)}°C)`}
                        </strong>
                      </div>
                      <div>
                        <span className="text-xs opacity-80">
                          {ui.fluxLabel}:{" "}
                        </span>
                        <strong>
                          {s.depth === "L1"
                            ? `${simSnapshot.sky.totalFluxSolar.toFixed(2)}× ☀`
                            : `${simSnapshot.sky.totalFluxSolar.toFixed(2)} S⊕`}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={s.triplePlaying}
                      onClick={() =>
                        s.patch({ triplePlaying: !s.triplePlaying })
                      }
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white"
                    >
                      {s.triplePlaying ? <Pause size={13} /> : <Play size={13} />}
                      {s.triplePlaying ? ui.pause : ui.play}
                    </button>
                    <button
                      type="button"
                      onClick={physics.reset}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-[#dce6f4] hover:bg-white/16"
                    >
                      <RotateCcw size={12} />
                      {ui.reset}
                    </button>
                    {(["chaotic", "alpha-centauri", "lagrange"] as const).map(
                      (p) => (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={s.triplePreset === p}
                          onClick={() => s.patch({ triplePreset: p })}
                          className={`rounded-lg px-2 py-1 text-xs ${
                            s.triplePreset === p
                              ? "bg-[#e3b469] font-medium text-[#05070c]"
                              : "bg-white/8 text-[#cdd9ea]"
                          }`}
                        >
                          {ui.presets[p]}
                        </button>
                      ),
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>{ui.tripleSpeedLabel}</span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        {s.tripleSpeed.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={ui.tripleSpeedLabel}
                      min={0.25}
                      max={2.5}
                      step={0.25}
                      value={s.tripleSpeed}
                      onChange={(e) =>
                        s.patch({ tripleSpeed: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-xs">
                    {simSnapshot.sky.stars.map((st, idx) => (
                      <div
                        key={st.id}
                        className="rounded-lg border border-white/10 bg-white/[0.04] p-2"
                      >
                        <div className="font-medium text-[#dfa854]">
                          {ui.sunWord} {String.fromCharCode(65 + idx)}
                        </div>
                        <div className="text-[#e6ecf5]">
                          {ui.altShort} {st.altitudeDeg.toFixed(0)}°
                        </div>
                        <div className="text-[#b0becf]">
                          {st.tempK} K · {st.flux.toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* ACT 04: STRONG FORCE, DROPLET & NUCLEAR PASTA */}
              {s.act === "droplet-qcd" && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={s.dropletView === "exterior"}
                      onClick={() => s.patch({ dropletView: "exterior" })}
                      className={`rounded-lg px-2.5 py-1.5 text-xs ${
                        s.dropletView === "exterior"
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4]"
                      }`}
                    >
                      {ui.dropletExterior}
                    </button>
                    <button
                      type="button"
                      aria-pressed={s.dropletView === "pasta"}
                      onClick={() => s.patch({ dropletView: "pasta" })}
                      className={`rounded-lg px-2.5 py-1.5 text-xs ${
                        s.dropletView === "pasta"
                          ? "bg-[#6ec4db] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4]"
                      }`}
                    >
                      {ui.dropletPasta}
                    </button>
                  </div>

                  {s.dropletView === "exterior" ? (
                    <div className="space-y-2 rounded-xl border border-white/10 bg-[#070b14]/85 p-3">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid="droplet-battle-btn"
                          aria-pressed={s.dropletBattleActive}
                          onClick={() => s.patch({ dropletBattleActive: true })}
                          className={`rounded-lg px-2 py-1.5 text-xs transition ${
                            s.dropletBattleActive
                              ? "bg-[#e3b469] font-medium text-[#05070c]"
                              : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                          }`}
                        >
                          {ui.dropletBattleLabel}
                        </button>
                        <button
                          type="button"
                          data-testid="droplet-inspect-btn"
                          aria-pressed={!s.dropletBattleActive}
                          onClick={() => s.patch({ dropletBattleActive: false })}
                          className={`rounded-lg px-2 py-1.5 text-xs transition ${
                            !s.dropletBattleActive
                              ? "bg-[#6ec4db] font-medium text-[#05070c]"
                              : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                          }`}
                        >
                          {ui.dropletInspectLabel}
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed text-[#dce6f4]">
                        {ui.dropletSpecCard}
                      </p>
                      <button
                        type="button"
                        onClick={() => s.patch({ dropletView: "pasta" })}
                        className="w-full rounded-lg border border-[#6ec4db]/45 bg-[#6ec4db]/12 px-3 py-1.5 text-xs font-medium text-[#9de0f2] transition hover:bg-[#6ec4db]/22"
                      >
                        {ui.dropletInspectPastaCta}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex justify-between text-xs text-[#b8c6d8]">
                          <span>
                            {s.depth === "L1"
                              ? ui.pastaDensityL1Label
                              : ui.pastaDensityLabel}
                          </span>
                          <span className="font-mono-tabular text-[#e3b469]">
                            {s.depth === "L1"
                              ? `${((s.pastaLogDensity - 12.8) / 1.68 * 100).toFixed(0)}%`
                              : `10^${pastaState.logDensityGcm3.toFixed(2)} g/cm³`}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={
                            s.depth === "L1"
                              ? ui.pastaDensityL1Label
                              : ui.pastaDensityLabel
                          }
                          min={12.8}
                          max={14.48}
                          step={0.04}
                          value={s.pastaLogDensity}
                          onChange={(e) =>
                            s.patch({
                              pastaLogDensity: Number(e.target.value),
                              dropletView: "pasta",
                            })
                          }
                          className="obs-slider mt-1 w-full"
                        />
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#070b14]/85 p-2.5">
                        <div className="text-xs font-medium text-[#9de0f2]">
                          {ui.pastaPhases[pastaState.phase]}
                        </div>
                        {s.depth !== "L1" && (
                          <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono-tabular text-xs">
                            <div>
                              <span className="text-[#b8c6d8]">P_Fermi: </span>
                              <span className="text-[#e3b469]">
                                {pastaState.fermiPressurePa.toExponential(1)} Pa
                              </span>
                            </div>
                            <div>
                              <span className="text-[#b8c6d8]">n_B: </span>
                              <span className="text-[#6ec4db]">
                                {pastaState.baryonNumberDensityFm3.toFixed(3)} fm⁻³
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}

              {/* ACT 05: DARK FOREST & GAIA NEIGHBORHOOD */}
              {s.act === "dark-forest" && (
                <>
                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>{ui.radioYearLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        {s.radioYear} · r = {radioRadiusLy} {ui.units.ly}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={ui.radioYearLabel}
                      min={1936}
                      max={2100}
                      step={1}
                      value={s.radioYear}
                      onChange={(e) =>
                        s.patch({ radioYear: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                    <div className="mt-1 font-mono-tabular text-xs text-[#b8c6d8]">
                      {ui.radioReached}: {radioRadiusLy} {ui.units.ly} ·{" "}
                      {reachedLandmarks} {ui.landmarksCrossed}
                    </div>
                  </div>

                  {s.landmarks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex gap-1.5">
                        <select
                          aria-label={ui.solarTargetLabel}
                          value={s.selectedLandmarkId}
                          onChange={(e) =>
                            s.patch({ selectedLandmarkId: e.target.value })
                          }
                          className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-[#e6ecf5]"
                        >
                          {s.landmarks.map((lm) => (
                            <option key={lm.id} value={lm.id}>
                              {lm.name[s.locale]} ({lm.distLy.toFixed(1)}{" "}
                              {ui.units.ly} · {lm.spectral})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={s.requestFlyToSelected}
                          title={ui.flyTo}
                          aria-label={ui.flyTo}
                          className="flex items-center gap-1 rounded-lg bg-[#e3b469]/15 px-2.5 py-1.5 text-xs text-[#f4d498] hover:bg-[#e3b469]/25"
                        >
                          <Crosshair size={12} />
                        </button>
                      </div>
                      {selectedLandmark && s.depth !== "L1" && (
                        <p className="rounded-lg bg-white/5 p-2 text-xs leading-relaxed text-[#cdd9ea]">
                          {selectedLandmark.note[s.locale]}
                        </p>
                      )}
                    </div>
                  )}

                  {s.depth !== "L1" && s.hrStars.length > 0 && (
                    <GaiaHRDiagram
                      stars={s.hrStars}
                      selectedLandmark={selectedLandmark}
                      title={ui.hrDiagramTitle}
                      locale={s.locale}
                    />
                  )}

                  {s.depth !== "L1" && (
                    <div className="rounded-lg border border-white/10 bg-[#070b14]/85 p-2.5">
                      <div className="text-xs text-[#b8c6d8]">
                        {ui.darkForestGameTitle}
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono-tabular text-xs">
                        <div>
                          {ui.rttLabel}{" "}
                          <span className="text-[#e3b469]">
                            {dfGame.roundTripYears.toFixed(1)} {ui.units.yr}
                          </span>
                        </div>
                        <div>
                          {ui.techDoublingsLabel}{" "}
                          <span className="text-[#6ec4db]">
                            {dfGame.techDoublingsDuringReply.toFixed(1)}×
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {s.depth === "L3" && (
                    <NoCommPanel
                      aliceAngleDeg={s.aliceAngleDeg}
                      onChangeAngle={(deg) => s.patch({ aliceAngleDeg: deg })}
                      title={ui.noCommTitle}
                      locale={s.locale}
                    />
                  )}
                </>
              )}

              {/* ACT 06: RELATIVISTIC PHOTOID & TIME DILATION */}
              {s.act === "photoid-time" && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        s.patch({ photoidMassExp: 17, photoidSpeedNines: 9 })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                        !photoidMetrics.canUnbindSun
                          ? "bg-white/16 font-medium text-white"
                          : "bg-white/8 text-[#cdd9ea] hover:bg-white/14"
                      }`}
                    >
                      {s.depth === "L1"
                        ? ui.photoidPresetSafeL1
                        : ui.photoidPresetSafe}
                    </button>
                    <button
                      type="button"
                      data-testid="photoid-unbind-btn"
                      onClick={() =>
                        s.patch({ photoidMassExp: 19, photoidSpeedNines: 13 })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                        photoidMetrics.canUnbindSun
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "border border-[#ff8552]/40 bg-[#ff8552]/14 text-[#ffc4a6] hover:bg-[#ff8552]/24"
                      }`}
                    >
                      {s.depth === "L1"
                        ? ui.photoidPresetUnbindL1
                        : ui.photoidPresetUnbind}
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>
                        {s.depth === "L1"
                          ? ui.photoidMassL1Label
                          : ui.photoidMassLabel}
                      </span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        10^{s.photoidMassExp} {ui.units.kg}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={
                        s.depth === "L1"
                          ? ui.photoidMassL1Label
                          : ui.photoidMassLabel
                      }
                      min={3}
                      max={20}
                      step={1}
                      value={s.photoidMassExp}
                      onChange={(e) =>
                        s.patch({ photoidMassExp: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>
                        {s.depth === "L1"
                          ? ui.photoidSpeedL1Label
                          : ui.photoidSpeedLabel}
                      </span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        {s.depth === "L1"
                          ? `${s.photoidSpeedNines} «9»`
                          : `n = ${s.photoidSpeedNines} · γ = ${photoidMetrics.gamma.toExponential(2)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={
                        s.depth === "L1"
                          ? ui.photoidSpeedL1Label
                          : ui.photoidSpeedLabel
                      }
                      min={1}
                      max={18}
                      step={0.5}
                      value={s.photoidSpeedNines}
                      onChange={(e) =>
                        s.patch({ photoidSpeedNines: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  {s.depth !== "L1" && (
                    <div>
                      <div className="flex justify-between text-xs text-[#b8c6d8]">
                        <span>{ui.dilationRsLabel}</span>
                        <span className="font-mono-tabular text-[#dfa854]">
                          {s.dilationRsRatio.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={ui.dilationRsLabel}
                        min={0}
                        max={0.98}
                        step={0.02}
                        value={s.dilationRsRatio}
                        onChange={(e) =>
                          s.patch({ dilationRsRatio: Number(e.target.value) })
                        }
                        className="obs-slider mt-1 w-full"
                      />
                      <p className="mt-1 text-xs text-[#9eb0c4]">
                        {ui.controlHints.dilationRs}
                      </p>
                    </div>
                  )}

                  <div
                    className={`rounded-xl border p-2.5 text-xs ${
                      photoidMetrics.canUnbindSun
                        ? "border-[#ff8552]/50 bg-[#2b120b]/80 text-[#ffc4a6]"
                        : "border-white/12 bg-[#070b14]/80 text-[#cdd9ea]"
                    }`}
                  >
                    <div className="font-medium">
                      {s.depth === "L1"
                        ? photoidMetrics.canUnbindSun
                          ? ui.photoidUnboundL1
                          : ui.photoidIntactL1
                        : photoidMetrics.canUnbindSun
                          ? ui.photoidUnbound
                          : ui.photoidIntact}
                    </div>
                    {s.depth !== "L1" && (
                      <div className="mt-1 font-mono-tabular text-xs">
                        E_k = {photoidMetrics.kineticEnergyJ.toExponential(2)} J ·{" "}
                        {(photoidMetrics.ratioToSunBinding * 100).toExponential(1)}
                        % U_☉
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-white/10 bg-[#070b14]/85 p-2.5">
                    <div className="text-xs text-[#b8c6d8]">
                      {ui.timeDilationTitle}
                    </div>
                    <div className="mt-1 font-mono-tabular text-xs text-[#6ec4db]">
                      {s.depth === "L1" ? "" : "Δt_ext ≈ "}
                      {dilationMetrics.externalYearsFor12ShipDays >= 1e6
                        ? `${(dilationMetrics.externalYearsFor12ShipDays / 1e6).toFixed(2)} ${ui.units.myr}`
                        : `${dilationMetrics.externalYearsFor12ShipDays.toFixed(1)} ${ui.units.yr}`}
                    </div>
                  </div>
                </>
              )}

              {/* ACT 07: CURVATURE, WARP DRIVE (2024), GW & COSMOLOGY 2026 */}
              {s.act === "geometry-cosmos" && (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      data-testid="geom-mode-curvature"
                      aria-pressed={!s.gwRipples && !s.warpMode}
                      onClick={() =>
                        s.patch({ gwRipples: false, warpMode: false })
                      }
                      className={`rounded-lg px-2 py-1.5 text-xs transition ${
                        !s.gwRipples && !s.warpMode
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {ui.curvatureModeLabel}
                    </button>
                    <button
                      type="button"
                      data-testid="geom-mode-gw"
                      aria-pressed={s.gwRipples && !s.warpMode}
                      onClick={() => {
                        if (!s.gwRipples || s.warpMode) onPulseSound("chirp");
                        s.patch({ gwRipples: true, warpMode: false });
                      }}
                      className={`rounded-lg px-2 py-1.5 text-xs transition ${
                        s.gwRipples && !s.warpMode
                          ? "bg-[#6ec4db] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {s.depth === "L1" ? ui.gwToggleL1 : ui.gwShortLabel}
                    </button>
                    <button
                      type="button"
                      data-testid="geom-mode-warp"
                      aria-pressed={s.warpMode}
                      onClick={() =>
                        s.patch({ warpMode: true, gwRipples: false })
                      }
                      className={`rounded-lg px-2 py-1.5 text-xs transition ${
                        s.warpMode
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {ui.warpShortLabel}
                    </button>
                  </div>

                  {s.warpMode ? (
                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between text-xs text-[#b8c6d8]">
                          <span>{ui.warpBetaLabel}</span>
                          <span className="font-mono-tabular text-[#e3b469]">
                            {s.warpBeta.toFixed(2)} c
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={ui.warpBetaLabel}
                          min={0.2}
                          max={1.8}
                          step={0.05}
                          value={s.warpBeta}
                          onChange={(e) =>
                            s.patch({ warpBeta: Number(e.target.value) })
                          }
                          className="obs-slider mt-1 w-full"
                        />
                      </div>
                      <div
                        className={`rounded-lg border p-2 text-xs ${
                          warpClass.satisfiesClassicalEnergyConditions
                            ? "border-[#6ec4db]/40 bg-[#6ec4db]/10 text-[#b9e6f4]"
                            : "border-[#ff8552]/45 bg-[#2b120b]/80 text-[#ffc4a6]"
                        }`}
                      >
                        {warpClass.satisfiesClassicalEnergyConditions
                          ? ui.warpSubluminalOk
                          : ui.warpFtlWarning}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex justify-between text-xs text-[#b8c6d8]">
                          <span>{ui.curvatureLabel}</span>
                          <span className="font-mono-tabular text-[#dfa854]">
                            K = {s.curvatureK >= 0 ? "+" : ""}
                            {s.curvatureK.toFixed(2)} · {ui.angleSumLabel}{" "}
                            {continuousAngleSumDeg.toFixed(1)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={ui.curvatureLabel}
                          min={-1}
                          max={1}
                          step={0.05}
                          value={s.curvatureK}
                          onChange={(e) =>
                            s.patch({ curvatureK: Number(e.target.value) })
                          }
                          className="obs-slider mt-1 w-full"
                        />
                        <p className="mt-1 text-xs text-[#9eb0c4]">
                          {ui.controlHints.curvatureK}
                        </p>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-[#b8c6d8]">
                          <span>{ui.triangleSizeLabel}</span>
                          <span className="font-mono-tabular text-[#6ec4db]">
                            {(s.triangleScale * 100).toFixed(0)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label={ui.triangleSizeLabel}
                          min={0.25}
                          max={1.0}
                          step={0.05}
                          value={s.triangleScale}
                          onChange={(e) =>
                            s.patch({ triangleScale: Number(e.target.value) })
                          }
                          className="obs-slider mt-1 w-full"
                        />
                      </div>
                    </>
                  )}

                  {s.depth !== "L1" && (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap gap-1">
                        {(
                          ["lcdm", "desi-2026", "closed-recollapse"] as const
                        ).map((cp) => (
                          <button
                            key={cp}
                            type="button"
                            aria-pressed={s.cosmologyPreset === cp}
                            onClick={() => s.setCosmologyPreset(cp)}
                            className={`rounded-md px-2 py-1 text-xs ${
                              s.cosmologyPreset === cp
                                ? "bg-[#e3b469] font-medium text-[#05070c]"
                                : "bg-white/8 text-[#cdd9ea]"
                            }`}
                          >
                            {ui.cosmoPresets[cp]}
                          </button>
                        ))}
                      </div>
                      <CosmologyPlot
                        params={{
                          omegaM: s.omegaM,
                          omegaL: s.omegaL,
                          w0: s.w0,
                          wa: s.wa,
                          h0KmSMpc: COSMOLOGY_PRESETS[s.cosmologyPreset].h0KmSMpc,
                        }}
                        title={ui.cosmologyTitle}
                        fateLabel={ui.fateLabels[cosmoTrack.fate]}
                        locale={s.locale}
                      />
                    </div>
                  )}

                  {s.depth === "L3" && (
                    <GWBenchmarkChart title={ui.gwBenchTitle} locale={s.locale} />
                  )}
                </>
              )}

              {/* ACT 08: 4D SLICE & 2D PROJECTION */}
              {s.act === "dimensions" && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={s.dimMode === "slice4d"}
                      onClick={() => s.patch({ dimMode: "slice4d" })}
                      className={`rounded-lg px-2.5 py-1.5 text-xs ${
                        s.dimMode === "slice4d"
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4]"
                      }`}
                    >
                      {ui.slice4dLabel}
                    </button>
                    <button
                      type="button"
                      aria-pressed={s.dimMode === "flatten2d"}
                      onClick={() =>
                        s.patch({
                          dimMode: "flatten2d",
                          flattenProgress:
                            s.flattenProgress === 0 ? 0.45 : s.flattenProgress,
                        })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs ${
                        s.dimMode === "flatten2d"
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4]"
                      }`}
                    >
                      {ui.flatten2dLabel}
                    </button>
                  </div>

                  {s.dimMode === "slice4d" ? (
                    <div>
                      <div className="flex justify-between text-xs text-[#b8c6d8]">
                        <span>
                          {s.depth === "L1" ? ui.sliceWL1Label : ui.wCoordLabel}
                        </span>
                        <span className="font-mono-tabular text-[#e3b469]">
                          w = {s.sliceW >= 0 ? "+" : ""}
                          {s.sliceW.toFixed(2)} · r ={" "}
                          {hypersphereSliceRadius(1.05, s.sliceW).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={
                          s.depth === "L1" ? ui.sliceWL1Label : ui.wCoordLabel
                        }
                        min={-1.15}
                        max={1.15}
                        step={0.02}
                        value={s.sliceW}
                        onChange={(e) =>
                          s.patch({ sliceW: Number(e.target.value) })
                        }
                        className="obs-slider mt-1 w-full"
                      />
                      <p className="mt-1 text-xs text-[#9eb0c4]">
                        {ui.controlHints.sliceW}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <div className="flex justify-between text-xs text-[#b8c6d8]">
                        <span>
                          {s.depth === "L1" ? ui.flattenL1Label : ui.flattenLabel}
                        </span>
                        <span className="font-mono-tabular text-[#72c4dc]">
                          {(s.flattenProgress * 100).toFixed(0)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={
                          s.depth === "L1" ? ui.flattenL1Label : ui.flattenLabel
                        }
                        min={0}
                        max={1}
                        step={0.01}
                        value={s.flattenProgress}
                        onChange={(e) =>
                          s.patch({ flattenProgress: Number(e.target.value) })
                        }
                        className="obs-slider mt-1 w-full"
                      />
                      <p className="mt-1 text-xs text-[#9eb0c4]">
                        {ui.controlHints.flatten}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => s.patch({ flattenProgress: 0 })}
                          className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-[#dce6f4] hover:bg-white/16"
                        >
                          {ui.flattenSnapZero}
                        </button>
                        <button
                          type="button"
                          onClick={() => s.patch({ flattenProgress: 1 })}
                          className="rounded-lg border border-[#72c4dc]/45 bg-[#72c4dc]/14 px-2.5 py-1.5 text-xs font-medium text-[#b4ecfc] hover:bg-[#72c4dc]/24"
                        >
                          {ui.flattenSnapFull}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ACT 09: POCKET UNIVERSE 647 & COSMIC MASS LEDGER */}
              {s.act === "pocket-universe" && (
                <>
                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>
                        {s.depth === "L1"
                          ? ui.pocketWithdrawnL1Label
                          : ui.pocketWithdrawnLabel}
                      </span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        {s.pocketMassWithdrawnPct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={
                        s.depth === "L1"
                          ? ui.pocketWithdrawnL1Label
                          : ui.pocketWithdrawnLabel
                      }
                      min={0}
                      max={44}
                      step={1}
                      value={s.pocketMassWithdrawnPct}
                      onChange={(e) =>
                        s.patch({ pocketMassWithdrawnPct: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>
                        {s.depth === "L1"
                          ? ui.wormholeThroatL1Label
                          : ui.wormholeThroatLabel}
                      </span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        {s.depth === "L1"
                          ? `${s.wormholeThroat.toFixed(2)}`
                          : `b₀ = ${s.wormholeThroat.toFixed(2)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={
                        s.depth === "L1"
                          ? ui.wormholeThroatL1Label
                          : ui.wormholeThroatLabel
                      }
                      min={0.35}
                      max={0.9}
                      step={0.05}
                      value={s.wormholeThroat}
                      onChange={(e) =>
                        s.patch({ wormholeThroat: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                    <p className="mt-1 text-xs text-[#9eb0c4]">
                      {ui.controlHints.wormhole}
                    </p>
                  </div>

                  <PocketMassChart
                    massWithdrawnPct={s.pocketMassWithdrawnPct}
                    title={ui.pocketChartTitle}
                    statusText={
                      s.depth === "L1"
                        ? pocketLedger.recollapsePreserved
                          ? ui.pocketRecollapseOkL1
                          : ui.pocketHeatDeathL1
                        : pocketLedger.recollapsePreserved
                          ? ui.pocketRecollapseOk
                          : ui.pocketHeatDeath
                    }
                  />
                </>
              )}

              {/* ACT 10: REDEMPTION OF TIME — 10D CALABI-YAU & PENROSE CCC */}
              {s.act === "redemption-time" && (
                <>
                  <ul className="space-y-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs leading-relaxed text-[#d4dce7]">
                    {ui.act10Legend.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>{ui.cccProgressLabel}</span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        {(s.cccProgress * 100).toFixed(0)}% · D≈
                        {cccStage.effectiveDimensions.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={ui.cccProgressLabel}
                      min={0}
                      max={1}
                      step={0.02}
                      value={s.cccProgress}
                      onChange={(e) =>
                        s.patch({ cccProgress: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                    <div className="mt-1 text-xs font-medium text-[#d6ceff]">
                      {ui.cccEras[cccStage.eraKey]}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-[#b8c6d8]">
                      <span>{ui.calabiYauAlphaLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        α = {s.calabiYauAlpha.toFixed(2)} {ui.units.rad}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={ui.calabiYauAlphaLabel}
                      min={0}
                      max={3.14}
                      step={0.05}
                      value={s.calabiYauAlpha}
                      onChange={(e) =>
                        s.patch({ calabiYauAlpha: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                    <p className="mt-1 text-xs text-[#9eb0c4]">
                      {ui.controlHints.calabiYau}
                    </p>
                  </div>

                  {s.depth !== "L1" && (
                    <CCCEntropyPlot
                      progress={s.cccProgress}
                      title={ui.cccEntropyTitle}
                      locale={s.locale}
                    />
                  )}
                </>
              )}
            </div>

            {/* L3 CITATIONS */}
            {s.depth === "L3" && act.l3.citations.length > 0 && (
              <div className="space-y-1.5 border-t border-white/12 pt-3">
                <div className="text-xs font-semibold tracking-wider uppercase text-[#b0becf]">
                  {ui.citationsTitle}
                </div>
                {act.l3.citations.map((c) => (
                  <a
                    key={c.url}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs text-[#9ee1f5] transition hover:bg-white/8 hover:text-white"
                  >
                    <span className="truncate">
                      [{c.year}] {c.label}
                    </span>
                    <ExternalLink size={12} className="shrink-0 opacity-75" />
                  </a>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* BOTTOM ASTRONOMICAL TIMELINE RAIL & SCALE INDICATOR */}
      <footer className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="obs-bar flex items-center gap-1 rounded-xl px-2 py-1">
          <button
            type="button"
            disabled={actIdx === 0}
            onClick={() => s.stepAct(-1)}
            aria-label={ui.prevAct}
            className="rounded-lg p-1.5 text-[#d4dce7] transition hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft size={16} />
          </button>

          <nav
            aria-label={ui.sagaMapTitle}
            className="obs-scroll flex max-w-[70vw] items-center gap-0.5 overflow-x-auto lg:max-w-[54vw]"
          >
            {OBSERVATORY_ACTS.map((item) => {
              const active = item.id === s.act;
              return (
                <button
                  key={item.id}
                  ref={active ? activeNavRef : undefined}
                  type="button"
                  data-testid={`act-${item.id}`}
                  aria-current={active ? "step" : undefined}
                  title={`${item.index} · ${item.title[s.locale]}`}
                  onClick={() => s.setAct(item.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs whitespace-nowrap transition ${
                    active
                      ? "bg-white/16 font-medium text-white"
                      : "text-[#b0becf] hover:text-white"
                  }`}
                >
                  <span
                    className={`font-mono-tabular text-xs ${
                      active ? "text-[#dfa854]" : "opacity-80"
                    }`}
                  >
                    {item.index}
                  </span>
                  {active && (
                    <span className="hidden sm:inline">
                      {item.shortNav[s.locale]}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            disabled={actIdx === OBSERVATORY_ACTS.length - 1}
            onClick={() => s.stepAct(1)}
            aria-label={ui.nextAct}
            className="rounded-lg p-1.5 text-[#d4dce7] transition hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="obs-bar hidden items-center gap-3 rounded-xl px-4 py-2 text-xs text-[#b0becf] lg:flex">
          <span className="font-mono-tabular text-[#e6ebf2]">{scaleReadout}</span>
          <span className="opacity-35">|</span>
          <span>
            {s.act === "surface-sky" ? ui.surfaceDragHint : ui.dragHint}
          </span>
        </div>
      </footer>

      <OnboardingTour />
      <SagaMapOverlay />
      <HelpPopover open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
