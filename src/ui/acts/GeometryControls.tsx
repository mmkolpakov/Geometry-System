import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computeGeodesicCircle,
  computeParallelPencil,
  createTriangle,
} from "../../domain/geometry";
import { COSMOLOGY_PRESETS, integrateCosmology } from "../../domain/frontier";
import { classifyWarpDrive } from "../../domain/sagaPhysics";
import {
  COSMOLOGY_PRESET_IDS,
  GEOMETRY_PROBE_IDS,
  useObservatoryStore,
  type CosmologyPresetId,
  type DepthLevel,
  type GeometryProbeId,
} from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";
import { CosmologyPlot, GWBenchmarkChart } from "../ScientificPlots";

type GeomMode = "curvature" | "gw" | "warp";

export function getGeometryProbeScaleLabel(
  probe: GeometryProbeId,
  locale: "ru" | "en" | "zh-CN",
  triangleSizeLabel: string,
): string {
  if (probe === "triangle") return triangleSizeLabel;
  if (probe === "circle") {
    return locale === "ru"
      ? "Радиус окружности R"
      : locale === "zh-CN"
        ? "测地圆半径 R"
        : "Circle radius R";
  }
  return locale === "ru"
    ? "Удаление прямой d"
    : locale === "zh-CN"
      ? "测地线间距 d"
      : "Geodesic distance d";
}

export function GeometryControls({ depth }: { depth: DepthLevel }) {
  const {
    locale,
    curvatureK,
    geometryProbe,
    triangleScale,
    measuredHolonomyDeg,
    gwRipples,
    warpMode,
    warpBeta,
    cosmologyPreset,
    w0,
    wa,
    omegaM,
    omegaL,
    patch,
    setCosmologyPreset,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      curvatureK: s.curvatureK,
      geometryProbe: s.geometryProbe,
      triangleScale: s.triangleScale,
      measuredHolonomyDeg: s.measuredHolonomyDeg,
      gwRipples: s.gwRipples,
      warpMode: s.warpMode,
      warpBeta: s.warpBeta,
      cosmologyPreset: s.cosmologyPreset,
      w0: s.w0,
      wa: s.wa,
      omegaM: s.omegaM,
      omegaL: s.omegaL,
      patch: s.patch,
      setCosmologyPreset: s.setCosmologyPreset,
    })),
  );

  const ui = UI_STRINGS[locale];
  const mode: GeomMode = warpMode ? "warp" : gwRipples ? "gw" : "curvature";

  const angleSumDeg = useMemo(() => {
    if (mode !== "curvature") return 180;
    if (measuredHolonomyDeg !== null && Number.isFinite(measuredHolonomyDeg)) {
      return 180 + measuredHolonomyDeg;
    }
    const tri = createTriangle(curvatureK >= 0 ? "sphere" : "hyperbolic", triangleScale);
    return 180 + Math.abs(curvatureK) * (tri.angleSum - 180);
  }, [mode, curvatureK, triangleScale, measuredHolonomyDeg]);

  const circleMetrics = useMemo(
    () => computeGeodesicCircle(curvatureK, 1.05 * triangleScale),
    [curvatureK, triangleScale],
  );
  const parallelMetrics = useMemo(
    () => computeParallelPencil(curvatureK, 0.72 * triangleScale, 9),
    [curvatureK, triangleScale],
  );
  const regimeKey =
    Math.abs(curvatureK) < 0.02
      ? "flat"
      : curvatureK > 0
        ? "sphere"
        : "hyperbolic";

  const warp = classifyWarpDrive(warpBeta);
  const cosmoParams = useMemo(
    () => ({
      omegaM,
      omegaL,
      w0,
      wa,
      h0KmSMpc: COSMOLOGY_PRESETS[cosmologyPreset].h0KmSMpc,
    }),
    [omegaM, omegaL, w0, wa, cosmologyPreset],
  );
  const cosmoTrack = useMemo(
    () => integrateCosmology(cosmoParams),
    [cosmoParams],
  );

  return (
    <div className="space-y-3">
      {/* Explicit 3-mode switch: Curvature K <-> GW <-> Warp (2024) */}
      <SegmentedControl
        colsClass="grid-cols-3"
        value={mode}
        onChange={(next) => {
          if (next === "curvature") patch({ warpMode: false, gwRipples: false });
          else if (next === "gw") patch({ warpMode: false, gwRipples: true });
          else patch({ warpMode: true, gwRipples: false });
        }}
        options={[
          {
            id: "curvature",
            label: ui.curvatureModeLabel,
            testId: "geom-mode-curvature",
          },
          {
            id: "gw",
            label: depth === "L1" ? ui.gwToggleL1 : ui.gwShortLabel,
            testId: "geom-mode-gw",
          },
          {
            id: "warp",
            label: ui.warpShortLabel,
            testId: "geom-mode-warp",
          },
        ]}
      />

      {mode === "curvature" && (
        <div className="space-y-2.5">
          <SegmentedControl
            colsClass="grid-cols-3"
            tone="cyan"
            value={geometryProbe}
            onChange={(next) => patch({ geometryProbe: next as GeometryProbeId })}
            options={GEOMETRY_PROBE_IDS.map((id) => ({
              id,
              label: ui.geometryProbeLabels[id],
              testId: `geom-probe-${id}`,
            }))}
          />
          <SliderControl
            label={ui.curvatureLabel}
            valueText={curvatureK.toFixed(2)}
            min={-1}
            max={1}
            step={0.05}
            value={curvatureK}
            zeroSnapTolerance={0.06}
            marks={[
              { value: -1, label: "−1" },
              { value: 0, label: "0" },
              { value: 1, label: "+1" },
            ]}
            ariaValueText={`${ui.curvatureRegimeLabels[regimeKey]}, K = ${curvatureK.toFixed(2)}`}
            hint={depth === "L1" ? undefined : ui.controlHints.curvatureK}
            onChange={(v) => patch({ curvatureK: v })}
          />
          <SliderControl
            label={getGeometryProbeScaleLabel(geometryProbe, locale, ui.triangleSizeLabel)}
            valueText={`${Math.round(triangleScale * 100)}%`}
            tone="cyan"
            min={0.25}
            max={1.0}
            step={0.05}
            value={triangleScale}
            onChange={(v) => patch({ triangleScale: v })}
          />
          <div
            data-testid="geom-probe-readout"
            className="obs-card space-y-1 rounded-xl px-3 py-2 font-mono-tabular text-xs"
          >
            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span>{ui.curvatureRegimeLabels[regimeKey]}</span>
              <span>
                {geometryProbe === "triangle"
                  ? "K=0: 180.0°"
                  : geometryProbe === "circle"
                    ? "K=0: 2.00 π"
                    : depth === "L1"
                      ? "K=0: 1 ∥"
                      : `${ui.lobachevskyAngleLabel} = ${parallelMetrics.angleOfParallelismDeg.toFixed(1)}°`}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-secondary">
                {geometryProbe === "triangle"
                  ? ui.angleSumLabel
                  : geometryProbe === "circle"
                    ? ui.circleRatioLabel
                    : ui.parallelsCountLabel}
              </span>
              <span className="text-amber">
                {geometryProbe === "triangle"
                  ? `${angleSumDeg.toFixed(1)}°`
                  : geometryProbe === "circle"
                    ? `${circleMetrics.ratioLOverPiR.toFixed(2)} π (${circleMetrics.ratioLOverR.toFixed(2)})`
                    : parallelMetrics.kind === "sphere"
                      ? "0"
                      : parallelMetrics.kind === "flat"
                        ? "1"
                        : `∞ (${parallelMetrics.parallelCount}/9)`}
              </span>
            </div>
          </div>
        </div>
      )}

      {mode === "gw" && depth === "L1" && (
        <div
          data-testid="geom-gw-summary"
          className="obs-card space-y-1 rounded-xl px-3 py-2 text-xs text-ink-secondary"
        >
          <div className="flex items-center justify-between font-mono-tabular text-[11px] text-amber">
            <span>{ui.gwShortLabel}</span>
            <span>LIGO O4 · LISA 2035</span>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-secondary">
            {locale === "ru"
              ? "Двойная система чёрных дыр излучает квадрупольную рябь пространства-времени (h₊ / hₓ), унося орбитальную энергию."
              : locale === "zh-CN"
                ? "双黑洞绕转辐射四极时空涟漪（h₊ / hₓ），持续带走轨道能量并令两体旋进并合。"
                : "An inspiraling binary black hole radiates quadrupole spacetime ripples (h₊ / hₓ), carrying away orbital energy."}
          </p>
        </div>
      )}

      {mode === "warp" && (
        <div className="space-y-2.5">
          <SliderControl
            label={ui.warpBetaLabel}
            valueText={`${warpBeta.toFixed(2)} c`}
            tone="cyan"
            min={0.1}
            max={1.4}
            step={0.05}
            value={warpBeta}
            onChange={(v) => patch({ warpBeta: v })}
          />
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              warp.satisfiesClassicalEnergyConditions
                ? "border-ok/45 bg-ok/12 text-ok"
                : "border-danger/50 bg-danger/12 text-danger"
            }`}
          >
            {warp.satisfiesClassicalEnergyConditions
              ? ui.warpSubluminalOk
              : ui.warpFtlWarning}
          </div>
          {depth !== "L1" && (
            <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-xs">
              <div className="obs-card rounded-xl px-2.5 py-1.5">
                <div className="text-[11px] text-ink-muted">{ui.warpAdmMassLabel}</div>
                <div className={warp.requiresExoticNegativeEnergy ? "text-danger" : "text-ok"}>
                  {warp.requiresExoticNegativeEnergy
                    ? ui.warpExoticRequired
                    : ui.warpPositiveMatter}
                </div>
              </div>
              <div className="obs-card rounded-xl px-2.5 py-1.5">
                <div className="text-[11px] text-ink-muted">{ui.warpEnergyCondLabel}</div>
                <div className={warp.satisfiesClassicalEnergyConditions ? "text-ok" : "text-danger"}>
                  {warp.satisfiesClassicalEnergyConditions
                    ? ui.warpWecSatisfied
                    : ui.warpWecViolated}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {depth !== "L1" && (
        <>
          {mode !== "gw" && (
            <>
              <SegmentedControl
                colsClass="grid-cols-1 xl:grid-cols-3"
                tone="cyan"
                value={cosmologyPreset}
                onChange={(id) => setCosmologyPreset(id as CosmologyPresetId)}
                options={COSMOLOGY_PRESET_IDS.map((id) => ({
                  id,
                  label: ui.cosmoPresets[id],
                }))}
              />
              <CosmologyPlot
                params={cosmoParams}
                title={ui.cosmologyTitle}
                fateLabel={ui.fateLabels[cosmoTrack.fate]}
                locale={locale}
              />
            </>
          )}
          {mode === "gw" && (
            <GWBenchmarkChart title={ui.gwBenchTitle} locale={locale} />
          )}
        </>
      )}
    </div>
  );
}
