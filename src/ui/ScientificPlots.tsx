import { memo, useMemo, type ReactNode } from "react";
import { UI_STRINGS } from "../content/uiStrings";
import { ASTRO } from "../domain/constants";
import { kelvinToHex } from "../domain/blackbody";
import {
  COSMOLOGY_PRESETS,
  GW_BENCHMARKS,
  integrateCosmology,
  verifyNoCommunication,
  type CosmologyParams,
} from "../domain/frontier";
import type {
  PoincarePoint,
  StoneLeighEnsembleResult,
} from "../domain/nbody3d";
import {
  evaluateCCCStage,
  evaluatePocketMassLedger,
} from "../domain/sagaPhysics";
import type { HRStarSample, LandmarkStar, Locale } from "../state/observatoryStore";
import { PlotCard } from "./components/PlotCard";
import { SliderControl } from "./primitives/PlatformPrimitives";

function svgPolyline<T>(
  points: readonly T[],
  project: (pt: T, index: number) => readonly [number, number],
): string {
  if (points.length < 2) return "";
  let d = "";
  for (let i = 0; i < points.length; i++) {
    const [x, y] = project(points[i], i);
    d += `${i === 0 ? "M" : " L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return d;
}

function cosmologyTrackPath(
  pts: readonly { tGyr: number; a: number }[],
  yBottom: number,
  maxA: number,
  ySpan: number,
): string {
  return svgPolyline(pts, (p) => [
    12 + ((p.tGyr + 14) / 69) * 240,
    yBottom - (Math.min(maxA, p.a) / maxA) * ySpan,
  ]);
}

function PlotFrame({
  width = 260,
  height,
  className,
  children,
}: {
  width?: number;
  height: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={className ?? "w-full"}
      style={className ? undefined : { height }}
    >
      {children}
    </svg>
  );
}

function AxisLabel({
  x,
  y,
  fill = "var(--color-ink-muted)",
  size = 8.5,
  anchor,
  children,
}: {
  x: number;
  y: number;
  fill?: string;
  size?: number;
  anchor?: "start" | "middle" | "end" | undefined;
  children: ReactNode;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fill={fill} fontSize={size} className="font-mono-tabular">
      {children}
    </text>
  );
}

interface AxisGridTick {
  key: string | number;
  pos: number;
  label?: ReactNode;
  labelX?: number;
  labelY?: number;
  anchor?: "start" | "middle" | "end";
  size?: number;
}

function AxisGrid({
  orientation,
  span,
  ticks,
  stroke = "var(--color-white)",
  strokeOpacity = 0.1,
  dash = "2 3",
}: {
  orientation: "h" | "v";
  span: readonly [number, number];
  ticks: readonly AxisGridTick[];
  stroke?: string;
  strokeOpacity?: number;
  dash?: string | undefined;
}) {
  return (
    <>
      {ticks.map((t) => (
        <g key={t.key}>
          <line
            x1={orientation === "h" ? span[0] : t.pos}
            y1={orientation === "h" ? t.pos : span[0]}
            x2={orientation === "h" ? span[1] : t.pos}
            y2={orientation === "h" ? t.pos : span[1]}
            stroke={stroke}
            strokeOpacity={strokeOpacity}
            strokeDasharray={dash}
          />
          {t.label !== undefined && (
            <AxisLabel
              x={t.labelX ?? (orientation === "h" ? 3 : t.pos)}
              y={t.labelY ?? (orientation === "h" ? t.pos - 2 : span[1] + 9)}
              anchor={t.anchor}
              size={t.size ?? 8.5}
            >
              {t.label}
            </AxisLabel>
          )}
        </g>
      ))}
    </>
  );
}

const DRIFT_GRID_TICKS: readonly AxisGridTick[] = [-10, -6, -2].map((lvl) => ({
  key: lvl,
  pos: 68 - ((lvl + 12) / 12) * 60 - 4,
  label: (
    <>
      10<tspan dy="-3" fontSize="6">{lvl}</tspan>
    </>
  ),
}));

export const EnergyDriftPlot = memo(function EnergyDriftPlot({
  history,
  label,
}: {
  history: { t: number; logDrift: number }[];
  label: string;
}) {
  const path = useMemo(() => {
    if (history.length < 2) return "";
    const minT = history[0].t;
    const spanT = Math.max(1, history[history.length - 1].t - minT);
    return svgPolyline(history, (pt) => {
      const clamped = Math.max(-12, Math.min(0, pt.logDrift));
      return [((pt.t - minT) / spanT) * 260, 64 - ((clamped + 12) / 12) * 60];
    });
  }, [history]);

  return (
    <PlotCard title={label} meta="log₁₀|ΔE/E₀|" metaTone="cyan">
      <PlotFrame height={68}>
        <AxisGrid orientation="h" span={[0, 260]} ticks={DRIFT_GRID_TICKS} />
        {path && (
          <path d={path} fill="none" stroke="var(--color-cyan)" strokeWidth="1.6" strokeLinejoin="round" />
        )}
      </PlotFrame>
    </PlotCard>
  );
});

export const PoincarePlot = memo(function PoincarePlot({
  points,
  title,
}: {
  points: PoincarePoint[];
  title: string;
}) {
  return (
    <PlotCard title={title} meta={`n = ${points.length}`} metaTone="amber">
      <PlotFrame height={110}>
        <AxisGrid orientation="v" span={[4, 106]} ticks={[{ key: "y", pos: 130 }]} dash={undefined} />
        <AxisGrid orientation="h" span={[6, 254]} ticks={[{ key: "x", pos: 55 }]} dash={undefined} />
        <AxisLabel x={240} y={51}>x₁</AxisLabel>
        <AxisLabel x={134} y={12}>vₓ₁</AxisLabel>
        {points.map((p, i) => {
          const cx = Math.max(8, Math.min(252, 130 + p.x * 38));
          const cy = Math.max(8, Math.min(102, 55 - p.vx * 36));
          const alpha = 0.25 + (0.75 * (i + 1)) / Math.max(1, points.length);
          const isLast = i === points.length - 1;
          return (
            <circle
              key={`${p.time.toFixed(4)}-${p.x.toFixed(3)}`}
              cx={cx}
              cy={cy}
              r={isLast ? 2.8 : 1.7}
              fill={isLast ? "var(--color-amber)" : "var(--color-cyan)"}
              fillOpacity={alpha}
            />
          );
        })}
      </PlotFrame>
    </PlotCard>
  );
});

export const StoneLeighChart = memo(function StoneLeighChart({
  result,
  title,
  locale,
}: {
  result: StoneLeighEnsembleResult;
  title: string;
  locale: Locale;
}) {
  const ui = UI_STRINGS[locale];
  const maxY = Math.max(
    2.2,
    ...result.bins.map((b) => Math.max(b.empiricalDensity, b.thermalDensity)),
  );
  return (
    <PlotCard
      title={title}
      meta={`⟨e⟩=${result.meanEccentricity.toFixed(2)} (2/3≈0.67)`}
      metaTone="amber"
    >
      <PlotFrame height={96}>
        {result.bins.map((b, i) => {
          const bh = (b.empiricalDensity / maxY) * 72;
          return (
            <rect
              key={i}
              x={16 + i * 23.5}
              y={80 - bh}
              width={19}
              height={bh}
              rx="1.5"
              fill="var(--color-cyan)"
              fillOpacity="0.48"
              stroke="var(--color-cyan)"
              strokeOpacity="0.8"
              strokeWidth="0.6"
            />
          );
        })}
        <line
          x1="16"
          y1="80"
          x2="246.5"
          y2={80 - (2 / maxY) * 72}
          stroke="var(--color-amber)"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />
        <AxisLabel x={16} y={92}>e=0</AxisLabel>
        <AxisLabel x={122} y={92}>0.5</AxisLabel>
        <AxisLabel x={234} y={92}>1.0</AxisLabel>
      </PlotFrame>
      <div className="mt-1 flex justify-between font-mono-tabular text-xs text-ink-secondary">
        <span>{ui.escapedLabel} {result.escapedRuns}/{result.totalRuns}</span>
        <span>{ui.medianTescLabel} {result.medianEscapeTime.toFixed(1)}</span>
      </div>
    </PlotCard>
  );
});

let cachedLcdmReference: ReturnType<typeof integrateCosmology> | null = null;
function getLcdmReference() {
  return (cachedLcdmReference ??= integrateCosmology(COSMOLOGY_PRESETS.lcdm));
}

export const CosmologyPlot = memo(function CosmologyPlot({
  params,
  title,
  fateLabel,
  locale,
}: {
  params: CosmologyParams;
  title: string;
  fateLabel: string;
  locale: Locale;
}) {
  const ui = UI_STRINGS[locale];
  const active = useMemo(() => integrateCosmology(params), [params]);
  const lcdm = getLcdmReference();
  const todayX = 12 + (14 / 69) * 240;
  const todayY = 88 - (1 / 5) * 78;
  const okDisp = Math.abs(active.omegaK) < 0.005 ? 0 : active.omegaK;

  return (
    <PlotCard
      title={title}
      meta={<>Ω<sub>k</sub> = {okDisp > 0 ? "+" : ""}{okDisp.toFixed(2)}</>}
      metaTone="amber"
    >
      <PlotFrame height={100}>
        <AxisGrid orientation="v" span={[8, 88]} ticks={[{ key: "today", pos: todayX }]} strokeOpacity={0.16} />
        <path
          d={cosmologyTrackPath(lcdm.points, 88, 5, 78)}
          fill="none"
          stroke="var(--color-ink-muted)"
          strokeOpacity="0.5"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path
          d={cosmologyTrackPath(active.points, 88, 5, 78)}
          fill="none"
          stroke="var(--color-amber)"
          strokeWidth="2"
        />
        <circle cx={todayX} cy={todayY} r="3" fill="var(--color-cyan)" />
        <AxisLabel x={todayX + 6} y={todayY + 13} fill="var(--color-cyan)">{ui.cosmoTodayLabel}</AxisLabel>
        <AxisLabel x={12} y={98} size={8}>−14 {ui.cosmoGyrUnit}</AxisLabel>
        <AxisLabel x={200} y={98} size={8}>+55 {ui.cosmoGyrUnit}</AxisLabel>
      </PlotFrame>
      <div className="mt-1 flex justify-between font-mono-tabular text-xs text-ink-secondary">
        <span>w₀={params.w0.toFixed(2)} · wₐ={params.wa.toFixed(2)}</span>
        <span className="text-amber">{fateLabel}</span>
      </div>
    </PlotCard>
  );
});

export const GWBenchmarkChart = memo(function GWBenchmarkChart({
  title,
  locale,
}: {
  title: string;
  locale: Locale;
}) {
  const ui = UI_STRINGS[locale];
  return (
    <PlotCard title={title}>
      <div className="space-y-1.5">
        {GW_BENCHMARKS.map((b) => {
          const logH = Math.log10(Math.max(1e-70, b.strainH));
          const pct = Math.max(4, Math.min(100, ((logH + 66) / 48) * 100));
          const lbl = ui.gwLabels[b.id as keyof typeof ui.gwLabels] ?? b.id;
          return (
            <div key={b.id} className="space-y-0.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 leading-snug text-ink-primary">{lbl}</span>
                <span className="shrink-0 font-mono-tabular text-cyan">
                  h ≈ 10<sup>{logH.toFixed(1)}</sup>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                <div
                  className={`h-full rounded ${
                    b.detectableBy === "undetectable" ? "bg-ink-muted" : "bg-amber"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </PlotCard>
  );
});

export function NoCommPanel({
  aliceAngleDeg,
  onChangeAngle,
  title,
  locale,
}: {
  aliceAngleDeg: number;
  onChangeAngle: (deg: number) => void;
  title: string;
  locale: Locale;
}) {
  const ui = UI_STRINGS[locale];
  const check = useMemo(
    () => verifyNoCommunication((aliceAngleDeg * Math.PI) / 180, 0),
    [aliceAngleDeg],
  );
  return (
    <PlotCard title={title}>
      <SliderControl
        label={ui.noCommAlice}
        valueText={`${aliceAngleDeg}°`}
        min={0}
        max={180}
        step={1}
        value={aliceAngleDeg}
        onChange={onChangeAngle}
      />
      <div className="mt-2 grid grid-cols-2 gap-2 font-mono-tabular text-xs">
        <div className="rounded-lg bg-white/5 p-2">
          <div className="text-xs text-ink-muted">{ui.noCommBob}</div>
          <div className="text-cyan">
            {check.bobProbUp.toFixed(4)} / {check.bobProbDown.toFixed(4)}
          </div>
        </div>
        <div className="rounded-lg bg-white/5 p-2">
          <div className="text-xs text-ink-muted">D(ρ<sub>B</sub>, ½I)</div>
          <div className="text-amber">{check.traceDistanceFromMaximallyMixed.toExponential(1)}</div>
        </div>
      </div>
    </PlotCard>
  );
}

const HR_MIN_LOG_T = Math.log10(2400);
const HR_MAX_LOG_T = Math.log10(14000);
const hrToXY = (tempK: number, lumScale: number) => ({
  x: 14 + ((HR_MAX_LOG_T - Math.log10(Math.max(2400, Math.min(14000, tempK)))) / (HR_MAX_LOG_T - HR_MIN_LOG_T)) * 234,
  y: 96 - (Math.max(0.2, Math.min(3.0, lumScale)) / 3.0) * 82,
});
const HR_SPECTRAL_TICKS: readonly AxisGridTick[] = [
  { t: 10000, lbl: "A" },
  { t: 6800, lbl: "F" },
  { t: ASTRO.SOLAR_TEFF_K, lbl: "G" },
  { t: 4500, lbl: "K" },
  { t: 3100, lbl: "M" },
].map((sp) => ({
  key: sp.lbl,
  pos: hrToXY(sp.t, 1).x,
  label: sp.lbl,
  labelY: 105,
  anchor: "middle",
  size: 8,
}));

export const GaiaHRDiagram = memo(function GaiaHRDiagram({
  stars,
  selectedLandmark,
  title,
  locale,
}: {
  stars: HRStarSample[];
  selectedLandmark: LandmarkStar | null;
  title: string;
  locale: Locale;
}) {
  const ui = UI_STRINGS[locale];
  const starCircles = useMemo(
    () =>
      stars.map((st, i) => {
        const { x, y } = hrToXY(st.tempK, st.lumScale);
        return <circle key={i} cx={x} cy={y} r="1.15" fill={kelvinToHex(st.tempK)} fillOpacity="0.6" />;
      }),
    [stars],
  );

  const lmPt = selectedLandmark
    ? hrToXY(selectedLandmark.tempK, Math.max(0.28, Math.min(2.9, (13.0 - selectedLandmark.absMag) / 4.2)))
    : null;
  const sunPt = hrToXY(ASTRO.SOLAR_TEFF_K, (13.0 - 4.83) / 4.2);

  return (
    <PlotCard title={title} meta={`${stars.length} ${ui.hrSampleLabel}`} metaTone="cyan">
      <PlotFrame height={108}>
        <AxisGrid orientation="v" span={[8, 96]} ticks={HR_SPECTRAL_TICKS} strokeOpacity={0.07} />
        <AxisLabel x={3} y={16} size={7}>
          M<tspan dy="1.5" fontSize="5.5">G</tspan><tspan dy="-1.5">↑</tspan>
        </AxisLabel>
        <AxisLabel x={3} y={92} size={7}>{ui.archAudit.scientificFaint}</AxisLabel>
        {starCircles}
        <circle cx={sunPt.x} cy={sunPt.y} r="3.2" fill="none" stroke="var(--color-amber)" strokeWidth="1.2" />
        <AxisLabel x={sunPt.x + 5} y={sunPt.y + 3} fill="var(--color-amber)" size={8}>☉</AxisLabel>
        {lmPt && selectedLandmark && !selectedLandmark.fictionalMarker && (
          <g>
            <circle cx={lmPt.x} cy={lmPt.y} r="5" fill="none" stroke="var(--color-cyan)" strokeWidth="1.4" />
            <circle cx={lmPt.x} cy={lmPt.y} r="2" fill="var(--color-white)" />
          </g>
        )}
      </PlotFrame>
    </PlotCard>
  );
});

export function PocketMassChart({
  massWithdrawnPct,
  title,
  statusText,
}: {
  massWithdrawnPct: number;
  title: string;
  statusText: string;
}) {
  const { intact, current } = useMemo(
    () => ({
      intact: evaluatePocketMassLedger(0),
      current: evaluatePocketMassLedger(massWithdrawnPct),
    }),
    [massWithdrawnPct],
  );

  return (
    <PlotCard
      title={title}
      meta={<>Ω<sub>m</sub> = {current.effectiveOmegaM.toFixed(2)}</>}
      metaTone="amber"
    >
      <PlotFrame height={92}>
        <path
          d={cosmologyTrackPath(intact.track.points, 84, 4.2, 74)}
          fill="none"
          stroke="var(--color-ink-muted)"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path
          d={cosmologyTrackPath(current.track.points, 84, 4.2, 74)}
          fill="none"
          stroke={current.recollapsePreserved ? "var(--color-cyan)" : "var(--color-danger)"}
          strokeWidth="2"
        />
      </PlotFrame>
      <div
        className={`mt-1 text-xs font-medium ${
          current.recollapsePreserved ? "text-cyan-bright" : "text-danger"
        }`}
      >
        {statusText}
      </div>
    </PlotCard>
  );
}

const CCC_SAMPLES = Array.from({ length: 51 }, (_, i) => i / 50);

export function CCCEntropyPlot({
  progress,
  title,
  locale,
}: {
  progress: number;
  title: string;
  locale: Locale;
}) {
  const ui = UI_STRINGS[locale];
  const path = useMemo(
    () =>
      svgPolyline(CCC_SAMPLES, (p) => [
        12 + p * 238,
        80 - ((evaluateCCCStage(p).logEntropyS - 84) / 42) * 70,
      ]),
    [],
  );
  const cur = evaluateCCCStage(progress);
  const cx = 12 + progress * 238;
  const cy = 80 - ((cur.logEntropyS - 84) / 42) * 70;

  return (
    <PlotCard
      title={title}
      meta={<>S ≈ 10<sup>{cur.logEntropyS.toFixed(0)}</sup> k<sub>B</sub></>}
      metaTone="amber"
    >
      <PlotFrame height={92}>
        <path d={path} fill="none" stroke="var(--color-cyan)" strokeWidth="1.8" />
        <circle cx={cx} cy={cy} r="3.6" fill="var(--color-amber)" />
        <AxisLabel x={12} y={90} size={8}>{ui.cccBigBangLabel}</AxisLabel>
        <AxisLabel x={166} y={90} size={8}>{ui.cccCrossoverLabel}</AxisLabel>
      </PlotFrame>
    </PlotCard>
  );
}

const SHAPE_TILT_COS = Math.cos(0.36);
const SHAPE_TILT_SIN = Math.sin(0.36);
const projectShapePoint = ([sx, sy, sz]: readonly [number, number, number]): readonly [number, number] => [
  64 + sx * 38,
  48 - (sz * SHAPE_TILT_COS + sy * SHAPE_TILT_SIN) * 38,
];

/** Orthographic projection of Montgomery's Shape Sphere S^2 for 3-body configuration ratios. */
export const ShapeSpherePlot = memo(function ShapeSpherePlot({
  trace,
  title,
  hint,
}: {
  trace: readonly [number, number, number][];
  title: string;
  hint?: string;
}) {
  const path = useMemo(() => svgPolyline(trace, projectShapePoint), [trace]);
  const [hx, hy] = projectShapePoint(trace.length > 0 ? trace[trace.length - 1] : [0, 0, 1]);

  return (
    <PlotCard title={title} meta="S²" metaTone="cyan">
      <div data-testid="shape-sphere-plot" className="flex items-center gap-3">
        <PlotFrame width={128} height={96} className="h-[92px] w-32 shrink-0">
          <circle
            cx="64"
            cy="48"
            r="38"
            fill="var(--color-elevated)" fillOpacity="0.45"
            stroke="var(--color-cyan)"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          <ellipse
            cx="64"
            cy="48"
            rx="38"
            ry="13.5"
            fill="none"
            stroke="var(--color-amber)"
            strokeOpacity="0.32"
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          {[60, 180, 300].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={deg}
                cx={64 + Math.cos(rad) * 38}
                cy={48 - Math.sin(rad) * 13.5}
                r="2.2"
                fill="var(--color-amber)"
                opacity="0.7"
              />
            );
          })}
          {path && (
            <path d={path} fill="none" stroke="var(--color-cyan)" strokeWidth="1.5" strokeLinecap="round" />
          )}
          <circle cx={hx} cy={hy} r="3" fill="var(--color-amber-bright)" />
        </PlotFrame>
        {hint && <p className="text-micro leading-snug text-ink-secondary">{hint}</p>}
      </div>
    </PlotCard>
  );
});
