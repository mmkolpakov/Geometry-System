import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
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
import { solarDate } from "../domain/systems";
import type { PhysicsController } from "../hooks/usePhysicsWorker";
import {
  serializeObservatoryQuery,
  useObservatoryStore,
  type DepthLevel,
  type Locale,
  type SpoilerTier,
} from "../state/observatoryStore";
import { MathFormula } from "./MathFormula";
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

/** Render lightweight inline markdown (**bold**, *italic*, `code`) cleanly without raw asterisks. */
function RichInline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, i) => {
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
              className="rounded bg-white/10 px-1 py-0.5 font-mono text-[10.5px] text-[#9de0f2]"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function ObservatoryHUD({
  physics,
  onPulseSound,
}: {
  physics: PhysicsController;
  onPulseSound: () => void;
}) {
  const s = useObservatoryStore();
  const ui = UI_STRINGS[s.locale];
  const act = getActSpec(s.act);
  const [copied, setCopied] = useState(false);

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

  const curvatureTri = useMemo(() => {
    const kind =
      s.curvatureK > 0.35
        ? "sphere"
        : s.curvatureK < -0.35
          ? "hyperbolic"
          : "flat";
    return createTriangle(kind, s.triangleScale);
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
    () => computePhotoidImpact(Math.pow(10, s.photoidMassExp), s.photoidSpeedNines),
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
    const url = `${location.origin}${location.pathname}?${serializeObservatoryQuery(s)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(ui.share, url);
    }
  }

  function handleExportCsv() {
    const rows = [
      "id,kind,mass,x,y,z,vx,vy,vz",
      ...s.sim.bodies.map(
        (b) =>
          `${b.id},${b.kind},${b.mass},${b.pos.join(",")},${b.vel.join(",")}`,
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kontur-${s.triplePreset}-t${s.sim.time.toFixed(2)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Clean Presentation Mode (hotkey H) for MIPT seminars & classroom projectors
  if (s.presentationMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-end p-4">
        <button
          type="button"
          onClick={s.togglePresentationMode}
          className="obs-glass pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs text-[#cdd9ea] transition hover:border-white/25 hover:text-white"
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

  const scaleReadout =
    s.act === "red-coast"
      ? s.solarPhysicalScale
        ? ui.scalePhysical
        : ui.scaleOverview
      : s.act === "dark-forest"
        ? `1 unit = 1 ly · ${s.catalogMeta?.starCount.toLocaleString() ?? "18,657"} stars`
        : s.act === "three-suns"
          ? `G = 1 · ${s.integrator.toUpperCase()} · t = ${s.sim.time.toFixed(2)}`
          : s.act === "surface-sky"
            ? `T_eq = ${Math.round(s.sim.sky.equilibriumTempK)} K · F = ${s.sim.sky.totalFluxSolar.toFixed(2)} S⊕`
            : s.act === "droplet-qcd"
              ? `ρ = 10^${pastaState.logDensityGcm3.toFixed(2)} g/cm³ · P_F = ${pastaState.fermiPressurePa.toExponential(1)} Pa`
              : s.act === "photoid-time"
                ? `γ = ${photoidMetrics.gamma.toExponential(2)} · E_k/U_☉ = ${photoidMetrics.ratioToSunBinding.toExponential(1)}`
                : s.act === "geometry-cosmos"
                  ? s.warpMode
                    ? `Warp v_s = ${s.warpBeta.toFixed(2)} c`
                    : `K = ${s.curvatureK >= 0 ? "+" : ""}${s.curvatureK.toFixed(2)} · Σ∠ = ${curvatureTri.angleSum.toFixed(1)}°`
                  : s.act === "pocket-universe"
                    ? `Ω_m = ${pocketLedger.effectiveOmegaM.toFixed(2)} · b₀ = ${s.wormholeThroat.toFixed(2)}`
                    : s.act === "redemption-time"
                      ? `D_eff ≈ ${cccStage.effectiveDimensions.toFixed(1)} · S ≈ 10^${cccStage.logEntropyS.toFixed(0)}`
                      : s.dimMode === "slice4d"
                        ? `w = ${s.sliceW >= 0 ? "+" : ""}${s.sliceW.toFixed(2)} · r = ${hypersphereSliceRadius(1.05, s.sliceW).toFixed(2)}`
                        : `π: ℝ³ → ℝ² · ${(s.flattenProgress * 100).toFixed(0)}%`;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4">
      {/* TOP INSTRUMENT BAR */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        {/* Brand */}
        <div className="obs-glass flex items-center gap-2.5 rounded-full px-3.5 py-1.5">
          <img src="./favicon.svg" alt="" className="h-5 w-5" />
          <span className="text-xs font-semibold tracking-[0.18em] text-[#f2f6fc]">
            {ui.brand}
          </span>
          <span className="hidden text-[11px] text-[#8a99b0] xl:inline">
            · {ui.subtitle}
          </span>
        </div>

        {/* Depth Lens Switcher (L1 / L2 / L3) */}
        <div
          className="obs-glass flex items-center gap-0.5 rounded-full p-1"
          role="group"
          aria-label="Cognitive Depth Level"
        >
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
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition sm:px-3 ${
                  active
                    ? "bg-[#e3b469] text-[#05070c]"
                    : "text-[#aebdd2] hover:text-white"
                }`}
              >
                <span className="font-mono-tabular mr-1 opacity-75">{lvl}</span>
                {ui.depthLabels[lvl].short}
              </button>
            );
          })}
        </div>

        {/* Right Controls: Spoiler Depth, Language, Utility Icons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Soft Spoiler Tier */}
          <select
            aria-label="Narrative depth"
            data-testid="spoiler-select"
            value={s.spoilerTier}
            onChange={(e) => s.setSpoilerTier(e.target.value as SpoilerTier)}
            className="obs-glass hidden cursor-pointer rounded-full px-3 py-1.5 text-[11px] text-[#cdd9ea] outline-none hover:border-white/25 md:block"
          >
            <option value="cosmos" className="bg-[#090d16]">
              {ui.spoilerLabels.cosmos}
            </option>
            <option value="book1" className="bg-[#090d16]">
              {ui.spoilerLabels.book1}
            </option>
            <option value="trilogy" className="bg-[#090d16]">
              {ui.spoilerLabels.trilogy}
            </option>
            <option value="redemption" className="bg-[#090d16]">
              {ui.spoilerLabels.redemption}
            </option>
          </select>

          {/* Saga Map Overlay Trigger (M) */}
          <button
            type="button"
            data-testid="saga-map-button"
            onClick={s.toggleSagaMap}
            title={ui.sagaMap}
            className="obs-glass flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] text-[#e3b469] transition hover:border-[#e3b469]/45"
          >
            <MapIcon size={13} />
            <span className="hidden xl:inline">{ui.sagaMap}</span>
          </button>

          {/* Language Switcher (RU / EN / 简体中文) */}
          <div
            className="obs-glass flex items-center gap-0.5 rounded-full p-0.5"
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
                className={`rounded-full px-2 py-1 text-[11px] font-medium transition ${
                  s.locale === lang.id
                    ? "bg-white/15 text-white"
                    : "text-[#8a99b0] hover:text-white"
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>

          {/* Utility Buttons */}
          <button
            type="button"
            onClick={s.toggleAudio}
            title={s.audioEnabled ? ui.audioOn : ui.audioOff}
            aria-label={s.audioEnabled ? ui.audioOn : ui.audioOff}
            className={`obs-glass rounded-full p-2 transition ${
              s.audioEnabled
                ? "border-[#6ec4db]/45 text-[#6ec4db]"
                : "text-[#9fb1c9] hover:text-white"
            }`}
          >
            {s.audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>

          <button
            type="button"
            onClick={s.requestCameraReset}
            title={ui.resetView}
            aria-label={ui.resetView}
            className="obs-glass rounded-full p-2 text-[#9fb1c9] transition hover:text-white"
          >
            <Compass size={14} />
          </button>

          <button
            type="button"
            onClick={handleShare}
            title={copied ? ui.copied : ui.share}
            aria-label={ui.share}
            className="obs-glass flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] text-[#cdd9ea] transition hover:border-white/25 hover:text-white"
          >
            <Link2 size={13} />
            <span className="hidden sm:inline">
              {copied ? ui.copied : ui.share}
            </span>
          </button>

          <button
            type="button"
            onClick={s.togglePresentationMode}
            title={ui.presentation}
            aria-label={ui.presentation}
            className="obs-glass hidden rounded-full p-2 text-[#9fb1c9] transition hover:text-white sm:flex"
          >
            <EyeOff size={14} />
          </button>
        </div>
      </header>

      {/* MIDDLE AREA: FLOATING GLASS ACT INSPECTOR (LEFT) + OPEN 3D SPACE */}
      <div className="relative my-2 flex min-h-0 flex-1 items-start justify-between">
        {s.hudCollapsed ? (
          <button
            type="button"
            onClick={s.toggleHudCollapsed}
            className="obs-glass pointer-events-auto rounded-full px-3.5 py-1.5 text-xs text-[#e6ecf5] hover:border-white/25"
          >
            {act.index} · {act.shortNav[s.locale]} — {ui.showPanel}
          </button>
        ) : (
          <aside
            data-testid="observatory-inspector"
            className="obs-glass obs-scroll pointer-events-auto flex max-h-full w-full max-w-[385px] flex-col gap-3 overflow-y-auto rounded-2xl p-4"
          >
            {/* Act Header & Epistemic Badge */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-tabular text-[11px] text-[#e3b469]">
                  {act.index} / 10
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${EPISTEMIC_STYLE[act.epistemic]}`}
                >
                  {ui.epistemic[act.epistemic]}
                </span>
              </div>
              <button
                type="button"
                onClick={s.toggleHudCollapsed}
                title={ui.hidePanel}
                className="text-[11px] text-[#8a99b0] hover:text-white"
              >
                ×
              </button>
            </div>

            <div>
              <h1 className="font-editorial text-xl leading-snug font-medium text-[#f5f8fd]">
                {act.title[s.locale]}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9fb1c9]">
                {storyText}
              </p>
            </div>

            {/* PROGRESSIVE COGNITIVE LAYER CONTENT (L1 / L2 / L3) */}
            {s.depth === "L1" && (
              <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                <p className="text-[13px] font-medium text-[#f2d69d]">
                  {act.l1.hook[s.locale]}
                </p>
                <p className="text-xs leading-relaxed text-[#dce6f4]">
                  {act.l1.copy[s.locale]}
                </p>
                <div className="flex items-start gap-2 rounded-xl border border-[#6ec4db]/20 bg-[#6ec4db]/8 px-2.5 py-2 text-[11.5px] text-[#b9e6f4]">
                  <Sparkles size={14} className="mt-0.5 shrink-0 text-[#6ec4db]" />
                  <span>{act.l1.tryAction[s.locale]}</span>
                </div>
              </div>
            )}

            {s.depth === "L2" && (
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <p className="text-xs leading-relaxed text-[#dce6f4]">
                  <RichInline text={act.l2.copy[s.locale]} />
                </p>
                <div className="rounded-xl border border-white/8 bg-[#050810]/70 px-2.5 py-1.5">
                  {act.l2.equations.map((eq, i) => (
                    <MathFormula key={i} latex={eq} />
                  ))}
                </div>
              </div>
            )}

            {s.depth === "L3" && (
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <p className="text-xs leading-relaxed text-[#dce6f4]">
                  <RichInline text={act.l3.copy[s.locale]} />
                </p>
                <div className="rounded-xl border border-[#e3b469]/20 bg-[#050810]/80 px-2.5 py-1.5">
                  {act.l3.equations.map((eq, i) => (
                    <MathFormula key={i} latex={eq} />
                  ))}
                </div>
              </div>
            )}

            {/* ACT-SPECIFIC LIVE INTERACTIVE CONTROLS */}
            <div className="space-y-2.5 border-t border-white/10 pt-2.5">
              {/* ACT 1: RED COAST & SOLAR SYSTEM */}
              {s.act === "red-coast" && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => s.patch({ solarPlaying: !s.solarPlaying })}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/16"
                    >
                      {s.solarPlaying ? <Pause size={13} /> : <Play size={13} />}
                      {s.solarPlaying ? ui.pause : ui.play}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        s.patch({ solarPhysicalScale: !s.solarPhysicalScale })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                        s.solarPhysicalScale
                          ? "bg-[#e3b469] text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {s.solarPhysicalScale
                        ? ui.scalePhysical
                        : ui.scaleOverview}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        s.patch({ lightPulseActive: true, lightPulseHours: 0.05 });
                        onPulseSound();
                      }}
                      className="flex items-center gap-1 rounded-lg border border-[#6ec4db]/40 bg-[#6ec4db]/12 px-2.5 py-1.5 text-xs text-[#9de0f2] hover:bg-[#6ec4db]/22"
                    >
                      <Zap size={12} />
                      {ui.lightPulse}
                    </button>
                    <button
                      type="button"
                      onClick={s.requestFlyToSelected}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-[#e3b469] hover:bg-white/16"
                    >
                      <Crosshair size={12} />
                      {ui.flyTo}
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{solarDateLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        c·t = {s.lightPulseHours.toFixed(2)} lh (
                        {(s.lightPulseHours * 7.214).toFixed(1)} AU)
                      </span>
                    </div>
                    <input
                      type="range"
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
                    <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-[10px]">
                      {s.spacecraft.map((sc) => (
                        <div
                          key={sc.id}
                          className="rounded-lg border border-white/8 bg-white/4 p-1.5"
                        >
                          <div className="truncate text-[#e3b469]">
                            {sc.name[s.locale]}
                          </div>
                          <div className="text-[#dce6f4]">
                            {sc.distanceAu.toFixed(1)} AU
                          </div>
                          <div className="text-[#8a99b0]">
                            {sc.oneWayLightHours.toFixed(1)} h · {sc.speedKmS} km/s
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* ACT 2: THREE SUNS 3D CHAOS */}
              {s.act === "three-suns" && (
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
                        onClick={() => s.patch({ triplePreset: preset })}
                        className={`rounded-lg px-2 py-1 text-[11px] transition ${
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
                      onClick={() => s.patch({ triplePlaying: !s.triplePlaying })}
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

                  {/* Butterfly Effect Twin Perturbation Slider */}
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.perturbationLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        {s.perturbationVx === 0
                          ? "off"
                          : s.perturbationVx.toExponential(1)}
                      </span>
                    </div>
                    <input
                      type="range"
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

                  {/* L2 / L3 Integrator, Overlays & Live Telemetry */}
                  {s.depth !== "L1" && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9fb1c9]">
                          {ui.integratorLabel}
                        </span>
                        <div className="flex gap-1">
                          {(["yoshida4", "rk4"] as const).map((intg) => (
                            <button
                              key={intg}
                              type="button"
                              onClick={() => s.patch({ integrator: intg })}
                              className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] ${
                                s.integrator === intg
                                  ? "bg-[#6ec4db] text-[#05070c]"
                                  : "bg-white/10 text-[#cdd9ea]"
                              }`}
                            >
                              {intg === "yoshida4" ? "Yoshida-4 (symp)" : "RK4"}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <label className="flex items-center gap-1.5 text-[11px] text-[#cdd9ea]">
                          <input
                            type="checkbox"
                            checked={s.showPotentialGrid}
                            onChange={(e) =>
                              s.patch({ showPotentialGrid: e.target.checked })
                            }
                          />
                          {ui.potentialGrid}
                        </label>
                        <label className="flex items-center gap-1.5 text-[11px] text-[#cdd9ea]">
                          <input
                            type="checkbox"
                            checked={s.showVectors}
                            onChange={(e) =>
                              s.patch({ showVectors: e.target.checked })
                            }
                          />
                          {ui.velocityVectors}
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-[10.5px]">
                        <div className="rounded-lg bg-white/5 p-1.5">
                          <div className="text-[9.5px] text-[#8a99b0]">
                            {ui.energyDriftLabel}
                          </div>
                          <div className="text-[#6ec4db]">
                            {Math.abs(s.sim.energyDrift).toExponential(2)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/5 p-1.5">
                          <div className="text-[9.5px] text-[#8a99b0]">
                            {ui.angMomDriftLabel}
                          </div>
                          <div className="text-[#6ec4db]">
                            {Math.abs(s.sim.angularDrift).toExponential(2)}
                          </div>
                        </div>
                        {s.perturbationVx > 0 && (
                          <>
                            <div className="rounded-lg bg-white/5 p-1.5">
                              <div className="text-[9.5px] text-[#8a99b0]">
                                {ui.twinRmsLabel}
                              </div>
                              <div className="text-[#e3b469]">
                                {s.sim.twinRms.toFixed(4)}
                              </div>
                            </div>
                            <div className="rounded-lg bg-white/5 p-1.5">
                              <div className="text-[9.5px] text-[#8a99b0]">
                                {ui.lyapunovLabel}
                              </div>
                              <div className="text-[#e3b469]">
                                {s.sim.lyapunovEst.toFixed(3)}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* L3 MIPT Frontier Diagnostics */}
                  {s.depth === "L3" && (
                    <div className="space-y-2 pt-1">
                      <EnergyDriftPlot
                        history={s.sim.energyHistory}
                        label={ui.energyDriftLabel}
                      />
                      <PoincarePlot
                        points={s.sim.poincarePoints}
                        title={ui.poincareTitle}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={s.ensembleRunning}
                          onClick={physics.runEnsemble}
                          className="flex-1 rounded-lg border border-[#e3b469]/40 bg-[#e3b469]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#f4d498] hover:bg-[#e3b469]/22 disabled:opacity-50"
                        >
                          {s.ensembleRunning
                            ? ui.runningEnsemble
                            : ui.runEnsemble}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] text-[#dce6f4] hover:bg-white/18"
                        >
                          <Download size={12} />
                          {ui.exportCsv}
                        </button>
                      </div>
                      {s.ensembleResult && (
                        <StoneLeighChart
                          result={s.ensembleResult}
                          title={ui.stoneLeighTitle}
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ACT 3: PLANETARY SURFACE SKY */}
              {s.act === "surface-sky" && (
                <>
                  <div
                    className={`rounded-xl border p-2.5 ${
                      s.sim.sky.era === "frozen"
                        ? "border-[#6ec4db]/40 bg-[#0b1b2b]/80 text-[#a5e1f4]"
                        : s.sim.sky.era === "scorching"
                          ? "border-[#e37d52]/50 bg-[#2b120b]/80 text-[#ffc4a6]"
                          : "border-[#7ecba3]/40 bg-[#0d2219]/80 text-[#b7edd0]"
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      {s.sim.sky.era === "frozen"
                        ? ui.eraFrozen
                        : s.sim.sky.era === "scorching"
                          ? ui.eraScorching
                          : ui.eraStable}
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono-tabular text-[11px]">
                      <div>
                        <span className="text-[10px] opacity-70">
                          {ui.tempLabel}:{" "}
                        </span>
                        <strong>
                          {Math.round(s.sim.sky.equilibriumTempK)} K (
                          {Math.round(s.sim.sky.equilibriumTempK - 273.15)}°C)
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] opacity-70">
                          {ui.fluxLabel}:{" "}
                        </span>
                        <strong>
                          {s.sim.sky.totalFluxSolar.toFixed(2)} S⊕
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => s.patch({ triplePlaying: !s.triplePlaying })}
                      className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white"
                    >
                      {s.triplePlaying ? <Pause size={13} /> : <Play size={13} />}
                      {s.triplePlaying ? ui.pause : ui.play}
                    </button>
                    {(["chaotic", "alpha-centauri", "lagrange"] as const).map(
                      (p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => s.patch({ triplePreset: p })}
                          className={`rounded-lg px-2 py-1 text-[11px] ${
                            s.triplePreset === p
                              ? "bg-[#e3b469] text-[#05070c]"
                              : "bg-white/8 text-[#cdd9ea]"
                          }`}
                        >
                          {ui.presets[p]}
                        </button>
                      ),
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-[10px]">
                    {s.sim.sky.stars.map((st, idx) => (
                      <div
                        key={st.id}
                        className="rounded-lg border border-white/8 bg-white/4 p-1.5"
                      >
                        <div className="text-[#e3b469]">
                          Sun {String.fromCharCode(65 + idx)}
                        </div>
                        <div>alt {st.altitudeDeg.toFixed(0)}°</div>
                        <div className="text-[#8a99b0]">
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

                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.pastaDensityLabel}</span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        10^{pastaState.logDensityGcm3.toFixed(2)} g/cm³
                      </span>
                    </div>
                    <input
                      type="range"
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

                  <div className="rounded-xl border border-white/10 bg-[#070b14]/80 p-2.5">
                    <div className="text-xs font-medium text-[#9de0f2]">
                      {ui.pastaPhases[pastaState.phase]}
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono-tabular text-[10.5px]">
                      <div>
                        <span className="text-[#8a99b0]">P_Fermi: </span>
                        <span className="text-[#e3b469]">
                          {pastaState.fermiPressurePa.toExponential(1)} Pa
                        </span>
                      </div>
                      <div>
                        <span className="text-[#8a99b0]">n_B: </span>
                        <span className="text-[#6ec4db]">
                          {pastaState.baryonNumberDensityFm3.toFixed(3)} fm⁻³
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* ACT 05: DARK FOREST & GAIA NEIGHBORHOOD */}
              {s.act === "dark-forest" && (
                <>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.radioYearLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        {s.radioYear} · r = {radioRadiusLy} ly
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1936}
                      max={2100}
                      step={1}
                      value={s.radioYear}
                      onChange={(e) =>
                        s.patch({ radioYear: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                    <div className="mt-1 font-mono-tabular text-[10.5px] text-[#8a99b0]">
                      {ui.radioReached}: {radioRadiusLy} ly · {reachedLandmarks}{" "}
                      landmarks crossed
                    </div>
                  </div>

                  {s.landmarks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex gap-1.5">
                        <select
                          value={s.selectedLandmarkId}
                          onChange={(e) =>
                            s.patch({ selectedLandmarkId: e.target.value })
                          }
                          className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#070b14] px-2.5 py-1.5 text-xs text-[#e6ecf5]"
                        >
                          {s.landmarks.map((lm) => (
                            <option key={lm.id} value={lm.id}>
                              {lm.name[s.locale]} ({lm.distLy.toFixed(1)} ly ·{" "}
                              {lm.spectral})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={s.requestFlyToSelected}
                          title={ui.flyTo}
                          className="flex items-center gap-1 rounded-lg bg-[#e3b469]/15 px-2.5 py-1.5 text-xs text-[#f4d498] hover:bg-[#e3b469]/25"
                        >
                          <Crosshair size={12} />
                        </button>
                      </div>
                      {selectedLandmark && (
                        <p className="rounded-lg bg-white/5 p-2 text-[11px] leading-relaxed text-[#cdd9ea]">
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
                    />
                  )}

                  {s.depth !== "L1" && (
                    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
                      <div className="text-[11px] text-[#8a99b0]">
                        {ui.darkForestGameTitle}
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono-tabular text-[10.5px]">
                        <div>
                          RTT (2d/c):{" "}
                          <span className="text-[#e3b469]">
                            {dfGame.roundTripYears.toFixed(1)} yr
                          </span>
                        </div>
                        <div>
                          Tech doublings:{" "}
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
                    />
                  )}
                </>
              )}

              {/* ACT 06: RELATIVISTIC PHOTOID & TIME DILATION */}
              {s.act === "photoid-time" && (
                <>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.photoidMassLabel}</span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        10^{s.photoidMassExp} kg
                      </span>
                    </div>
                    <input
                      type="range"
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
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.photoidSpeedLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        n = {s.photoidSpeedNines} · γ ={" "}
                        {photoidMetrics.gamma.toExponential(2)}
                      </span>
                    </div>
                    <input
                      type="range"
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

                  <div
                    className={`rounded-xl border p-2.5 text-xs ${
                      photoidMetrics.canUnbindSun
                        ? "border-[#ff8552]/50 bg-[#2b120b]/80 text-[#ffc4a6]"
                        : "border-white/12 bg-[#070b14]/80 text-[#cdd9ea]"
                    }`}
                  >
                    <div className="font-medium">
                      {photoidMetrics.canUnbindSun
                        ? ui.photoidUnbound
                        : ui.photoidIntact}
                    </div>
                    <div className="mt-1 font-mono-tabular text-[10.5px]">
                      E_k = {photoidMetrics.kineticEnergyJ.toExponential(2)} J ·{" "}
                      {(photoidMetrics.ratioToSunBinding * 100).toExponential(1)}
                      % U_☉
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
                    <div className="text-[11px] text-[#8a99b0]">
                      {ui.timeDilationTitle}
                    </div>
                    <div className="mt-1 font-mono-tabular text-xs text-[#6ec4db]">
                      Δt_ext ≈{" "}
                      {dilationMetrics.externalYearsFor12ShipDays >= 1e6
                        ? `${(dilationMetrics.externalYearsFor12ShipDays / 1e6).toFixed(2)} M yr`
                        : `${dilationMetrics.externalYearsFor12ShipDays.toFixed(1)} yr`}
                    </div>
                  </div>
                </>
              )}

              {/* ACT 07: CURVATURE, WARP DRIVE (2024), GW & COSMOLOGY 2026 */}
              {s.act === "geometry-cosmos" && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        s.patch({ gwRipples: !s.gwRipples, warpMode: false })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                        s.gwRipples && !s.warpMode
                          ? "bg-[#6ec4db] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {ui.gwToggle}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        s.patch({ warpMode: !s.warpMode, gwRipples: false })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs transition ${
                        s.warpMode
                          ? "bg-[#e3b469] font-medium text-[#05070c]"
                          : "bg-white/10 text-[#dce6f4] hover:bg-white/16"
                      }`}
                    >
                      {ui.warpToggle}
                    </button>
                  </div>

                  {s.warpMode ? (
                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                          <span>{ui.warpBetaLabel}</span>
                          <span className="font-mono-tabular text-[#e3b469]">
                            {s.warpBeta.toFixed(2)} c
                          </span>
                        </div>
                        <input
                          type="range"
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
                        className={`rounded-lg border p-2 text-[11px] ${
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
                        <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                          <span>{ui.curvatureLabel}</span>
                          <span className="font-mono-tabular text-[#e3b469]">
                            K = {s.curvatureK >= 0 ? "+" : ""}
                            {s.curvatureK.toFixed(2)} · {ui.angleSumLabel}{" "}
                            {curvatureTri.angleSum.toFixed(1)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={s.curvatureK}
                          onChange={(e) =>
                            s.patch({ curvatureK: Number(e.target.value) })
                          }
                          className="obs-slider mt-1 w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                          <span>{ui.triangleSizeLabel}</span>
                          <span className="font-mono-tabular text-[#6ec4db]">
                            {(s.triangleScale * 100).toFixed(0)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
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
                            onClick={() => s.setCosmologyPreset(cp)}
                            className={`rounded-md px-2 py-1 text-[10.5px] ${
                              s.cosmologyPreset === cp
                                ? "bg-[#e3b469] text-[#05070c]"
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
                      />
                    </div>
                  )}

                  {s.depth === "L3" && (
                    <GWBenchmarkChart title={ui.gwBenchTitle} />
                  )}
                </>
              )}

              {/* ACT 6: 4D SLICE & 2D PROJECTION */}
              {s.act === "dimensions" && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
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
                      onClick={() => s.patch({ dimMode: "flatten2d" })}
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
                      <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                        <span>{ui.wCoordLabel}</span>
                        <span className="font-mono-tabular text-[#e3b469]">
                          w = {s.sliceW >= 0 ? "+" : ""}
                          {s.sliceW.toFixed(2)} · r ={" "}
                          {hypersphereSliceRadius(1.05, s.sliceW).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1.15}
                        max={1.15}
                        step={0.02}
                        value={s.sliceW}
                        onChange={(e) =>
                          s.patch({ sliceW: Number(e.target.value) })
                        }
                        className="obs-slider mt-1 w-full"
                      />
                    </div>
                  ) : (
                    <div>
                      <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                        <span>{ui.flattenLabel}</span>
                        <span className="font-mono-tabular text-[#6ec4db]">
                          {(s.flattenProgress * 100).toFixed(0)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={s.flattenProgress}
                        onChange={(e) =>
                          s.patch({ flattenProgress: Number(e.target.value) })
                        }
                        className="obs-slider mt-1 w-full"
                      />
                    </div>
                  )}
                </>
              )}

              {/* ACT 09: POCKET UNIVERSE 647 & COSMIC MASS LEDGER */}
              {s.act === "pocket-universe" && (
                <>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.pocketWithdrawnLabel}</span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        {s.pocketMassWithdrawnPct}%
                      </span>
                    </div>
                    <input
                      type="range"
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
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.wormholeThroatLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        b₀ = {s.wormholeThroat.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={0.9}
                      step={0.05}
                      value={s.wormholeThroat}
                      onChange={(e) =>
                        s.patch({ wormholeThroat: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  <PocketMassChart
                    massWithdrawnPct={s.pocketMassWithdrawnPct}
                    title={ui.cosmologyTitle}
                    statusText={
                      pocketLedger.recollapsePreserved
                        ? ui.pocketRecollapseOk
                        : ui.pocketHeatDeath
                    }
                  />
                </>
              )}

              {/* ACT 10: REDEMPTION OF TIME — 10D CALABI-YAU & PENROSE CCC */}
              {s.act === "redemption-time" && (
                <>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.cccProgressLabel}</span>
                      <span className="font-mono-tabular text-[#e3b469]">
                        {(s.cccProgress * 100).toFixed(0)}% · D≈
                        {cccStage.effectiveDimensions.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={s.cccProgress}
                      onChange={(e) =>
                        s.patch({ cccProgress: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                    <div className="mt-1 text-[11px] font-medium text-[#d6ceff]">
                      {ui.cccEras[cccStage.eraKey]}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-[#9fb1c9]">
                      <span>{ui.calabiYauAlphaLabel}</span>
                      <span className="font-mono-tabular text-[#6ec4db]">
                        α = {s.calabiYauAlpha.toFixed(2)} rad
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3.14}
                      step={0.05}
                      value={s.calabiYauAlpha}
                      onChange={(e) =>
                        s.patch({ calabiYauAlpha: Number(e.target.value) })
                      }
                      className="obs-slider mt-1 w-full"
                    />
                  </div>

                  {s.depth !== "L1" && (
                    <CCCEntropyPlot
                      progress={s.cccProgress}
                      title={ui.cccEntropyTitle}
                    />
                  )}
                </>
              )}
            </div>

            {/* L3 CITATIONS */}
            {s.depth === "L3" && act.l3.citations.length > 0 && (
              <div className="space-y-1 border-t border-white/10 pt-2">
                <div className="text-[10px] font-medium tracking-wider uppercase text-[#8a99b0]">
                  {ui.citationsTitle}
                </div>
                {act.l3.citations.map((c) => (
                  <a
                    key={c.url}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-[11px] text-[#9de0f2] transition hover:bg-white/6 hover:text-white"
                  >
                    <span className="truncate">
                      [{c.year}] {c.label}
                    </span>
                    <ExternalLink size={11} className="shrink-0 opacity-75" />
                  </a>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* BOTTOM ASTRONOMICAL TIMELINE RAIL & SCALE INDICATOR */}
      <footer className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="obs-glass flex items-center gap-1 rounded-full px-1.5 py-1">
          <button
            type="button"
            disabled={actIdx === 0}
            onClick={() => s.stepAct(-1)}
            aria-label={ui.prevAct}
            className="rounded-full p-1.5 text-[#cdd9ea] transition hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft size={15} />
          </button>

          <nav
            aria-label="Observatory Acts"
            className="obs-scroll flex max-w-[70vw] items-center gap-0.5 overflow-x-auto lg:max-w-[56vw]"
          >
            {OBSERVATORY_ACTS.map((item) => {
              const active = item.id === s.act;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`act-${item.id}`}
                  aria-current={active ? "step" : undefined}
                  title={`${item.index} · ${item.title[s.locale]}`}
                  onClick={() => s.setAct(item.id)}
                  className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] whitespace-nowrap transition ${
                    active
                      ? "bg-white/14 font-medium text-white"
                      : "text-[#8a99b0] hover:text-[#dce6f4]"
                  }`}
                >
                  <span
                    className={`font-mono-tabular text-[10px] ${
                      active ? "text-[#e3b469]" : "opacity-65"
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
            className="rounded-full p-1.5 text-[#cdd9ea] transition hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        {/* Scale Bar & Mouse Hint */}
        <div className="obs-glass hidden items-center gap-3 rounded-full px-3.5 py-1.5 text-[11px] text-[#9fb1c9] lg:flex">
          <span className="font-mono-tabular text-[#dce6f4]">{scaleReadout}</span>
          <span className="opacity-35">|</span>
          <span>{ui.dragHint}</span>
        </div>
      </footer>

      <SagaMapOverlay />
    </div>
  );
}
