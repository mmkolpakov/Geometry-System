import { memo, useMemo } from "react";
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
import { SliderControl } from "./components/SliderControl";

export const EnergyDriftPlot = memo(function EnergyDriftPlot({
  history,
  label,
}: {
  history: { t: number; logDrift: number }[];
  label: string;
}) {
  const path = useMemo(() => {
    if (history.length < 2) return "";
    const w = 260;
    const h = 68;
    const minT = history[0].t;
    const maxT = Math.max(minT + 1, history[history.length - 1].t);
    return history
      .map((pt, i) => {
        const x = ((pt.t - minT) / (maxT - minT)) * w;
        const clamped = Math.max(-12, Math.min(0, pt.logDrift));
        const y = h - ((clamped + 12) / 12) * (h - 8) - 4;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [history]);

  return (
    <PlotCard title={label} meta="log₁₀|ΔE/E₀|" metaTone="cyan">
      <svg viewBox="0 0 260 68" className="h-[68px] w-full">
        {[-10, -6, -2].map((lvl) => {
          const y = 68 - ((lvl + 12) / 12) * 60 - 4;
          return (
            <g key={lvl}>
              <line
                x1="0"
                y1={y}
                x2="260"
                y2={y}
                stroke="currentColor"
                className="text-white/10"
                strokeDasharray="2 3"
              />
              <text
                x="3"
                y={y - 2}
                fill="var(--color-ink-muted)"
                fontSize="8.5"
                className="font-mono-tabular"
              >
                10<tspan dy="-3" fontSize="6">{lvl}</tspan>
              </text>
            </g>
          );
        })}
        {path && (
          <path
            d={path}
            fill="none"
            stroke="var(--color-cyan)"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        )}
      </svg>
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
      <svg viewBox="0 0 260 110" className="h-[110px] w-full">
        <line x1="130" y1="4" x2="130" y2="106" stroke="#fff" strokeOpacity="0.1" />
        <line x1="6" y1="55" x2="254" y2="55" stroke="#fff" strokeOpacity="0.1" />
        <text x="240" y="51" fill="var(--color-ink-muted)" fontSize="8.5" className="font-mono-tabular">
          x₁
        </text>
        <text x="134" y="12" fill="var(--color-ink-muted)" fontSize="8.5" className="font-mono-tabular">
          vₓ₁
        </text>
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
      </svg>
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
      <svg viewBox="0 0 260 96" className="h-[96px] w-full">
        {result.bins.map((b, i) => {
          const bw = 22;
          const x = 16 + i * 23.5;
          const bh = (b.empiricalDensity / maxY) * 72;
          return (
            <rect
              key={i}
              x={x}
              y={80 - bh}
              width={bw - 3}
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
        <text x="16" y="92" fill="var(--color-ink-muted)" fontSize="8.5" className="font-mono-tabular">
          e=0
        </text>
        <text x="122" y="92" fill="var(--color-ink-muted)" fontSize="8.5" className="font-mono-tabular">
          0.5
        </text>
        <text x="234" y="92" fill="var(--color-ink-muted)" fontSize="8.5" className="font-mono-tabular">
          1.0
        </text>
      </svg>
      <div className="mt-1 flex justify-between font-mono-tabular text-xs text-ink-secondary">
        <span>
          {ui.escapedLabel} {result.escapedRuns}/{result.totalRuns}
        </span>
        <span>
          {ui.medianTescLabel} {result.medianEscapeTime.toFixed(1)}
        </span>
      </div>
    </PlotCard>
  );
});

let cachedLcdmReference: ReturnType<typeof integrateCosmology> | null = null;
function getLcdmReference() {
  if (!cachedLcdmReference) {
    cachedLcdmReference = integrateCosmology(COSMOLOGY_PRESETS.lcdm);
  }
  return cachedLcdmReference;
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

  const toPath = (pts: { tGyr: number; a: number }[]) =>
    pts
      .map((p, i) => {
        const x = 12 + ((p.tGyr + 14) / 69) * 240;
        const y = 88 - (Math.min(5, p.a) / 5) * 78;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const todayX = 12 + (14 / 69) * 240;
  const todayY = 88 - (1 / 5) * 78;

  const okDisp = Math.abs(active.omegaK) < 0.005 ? 0 : active.omegaK;

  return (
    <PlotCard
      title={title}
      meta={
        <>
          Ω<sub>k</sub> = {okDisp > 0 ? "+" : ""}
          {okDisp.toFixed(2)}
        </>
      }
      metaTone="amber"
    >
      <svg viewBox="0 0 260 100" className="h-[100px] w-full">
        <line
          x1={todayX}
          y1="8"
          x2={todayX}
          y2="88"
          stroke="#ffffff"
          strokeOpacity="0.16"
          strokeDasharray="2 3"
        />
        <path
          d={toPath(lcdm.points)}
          fill="none"
          stroke="var(--color-ink-muted)"
          strokeOpacity="0.5"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path
          d={toPath(active.points)}
          fill="none"
          stroke="var(--color-amber)"
          strokeWidth="2"
        />
        <circle cx={todayX} cy={todayY} r="3" fill="var(--color-cyan)" />
        <text
          x={todayX + 6}
          y={todayY + 13}
          fill="var(--color-cyan)"
          fontSize="8.5"
          className="font-mono-tabular"
        >
          {ui.cosmoTodayLabel}
        </text>
        <text x="12" y="98" fill="var(--color-ink-muted)" fontSize="8" className="font-mono-tabular">
          −14 {ui.cosmoGyrUnit}
        </text>
        <text x="200" y="98" fill="var(--color-ink-muted)" fontSize="8" className="font-mono-tabular">
          +55 {ui.cosmoGyrUnit}
        </text>
      </svg>
      <div className="mt-1 flex justify-between font-mono-tabular text-xs text-ink-secondary">
        <span>
          w₀={params.w0.toFixed(2)} · wₐ={params.wa.toFixed(2)}
        </span>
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
          <div className="text-xs text-ink-muted">
            D(ρ<sub>B</sub>, ½I)
          </div>
          <div className="text-amber">
            {check.traceDistanceFromMaximallyMixed.toExponential(1)}
          </div>
        </div>
      </div>
    </PlotCard>
  );
}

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
  const toXY = (tempK: number, lumScale: number) => {
    const logT = Math.log10(Math.max(2400, Math.min(14000, tempK)));
    const minL = Math.log10(2400);
    const maxL = Math.log10(14000);
    const x = 14 + ((maxL - logT) / (maxL - minL)) * 234;
    const y = 96 - (Math.max(0.2, Math.min(3.0, lumScale)) / 3.0) * 82;
    return { x, y };
  };

  const starCircles = useMemo(
    () =>
      stars.map((st, i) => {
        const { x, y } = toXY(st.tempK, st.lumScale);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="1.15"
            fill={kelvinToHex(st.tempK)}
            fillOpacity="0.6"
          />
        );
      }),
    [stars],
  );

  const lmLum = selectedLandmark
    ? Math.max(0.28, Math.min(2.9, (13.0 - selectedLandmark.absMag) / 4.2))
    : 1.5;
  const lmPt = selectedLandmark ? toXY(selectedLandmark.tempK, lmLum) : null;
  const sunPt = toXY(ASTRO.SOLAR_TEFF_K, (13.0 - 4.83) / 4.2);

  return (
    <PlotCard
      title={title}
      meta={`${stars.length} ${ui.hrSampleLabel}`}
      metaTone="cyan"
    >
      <svg viewBox="0 0 260 108" className="h-[108px] w-full">
        {[
          { t: 10000, lbl: "A" },
          { t: 6800, lbl: "F" },
          { t: ASTRO.SOLAR_TEFF_K, lbl: "G" },
          { t: 4500, lbl: "K" },
          { t: 3100, lbl: "M" },
        ].map((sp) => {
          const { x } = toXY(sp.t, 1);
          return (
            <g key={sp.lbl}>
              <line
                x1={x}
                y1="8"
                x2={x}
                y2="96"
                stroke="#ffffff"
                strokeOpacity="0.07"
                strokeDasharray="2 3"
              />
              <text
                x={x}
                y="105"
                textAnchor="middle"
                fill="var(--color-ink-muted)"
                fontSize="8"
                className="font-mono-tabular"
              >
                {sp.lbl}
              </text>
            </g>
          );
        })}
        <text
          x="3"
          y="16"
          fill="var(--color-ink-muted)"
          fontSize="7"
          className="font-mono-tabular"
        >
          M<tspan dy="1.5" fontSize="5.5">G</tspan><tspan dy="-1.5">↑</tspan>
        </text>
        <text
          x="3"
          y="92"
          fill="var(--color-ink-muted)"
          fontSize="7"
          className="font-mono-tabular"
        >
          {locale === "ru" ? "тускл." : locale === "zh-CN" ? "暗弱" : "faint"}
        </text>
        {starCircles}
        <circle
          cx={sunPt.x}
          cy={sunPt.y}
          r="3.2"
          fill="none"
          stroke="var(--color-amber)"
          strokeWidth="1.2"
        />
        <text
          x={sunPt.x + 5}
          y={sunPt.y + 3}
          fill="var(--color-amber)"
          fontSize="8"
          className="font-mono-tabular"
        >
          ☉
        </text>
        {lmPt && selectedLandmark && !selectedLandmark.fictionalMarker && (
          <g>
            <circle
              cx={lmPt.x}
              cy={lmPt.y}
              r="5"
              fill="none"
              stroke="var(--color-cyan)"
              strokeWidth="1.4"
            />
            <circle cx={lmPt.x} cy={lmPt.y} r="2" fill="#ffffff" />
          </g>
        )}
      </svg>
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

  const toPath = (pts: { tGyr: number; a: number }[]) =>
    pts
      .map((p, i) => {
        const x = 12 + ((p.tGyr + 14) / 69) * 240;
        const y = 84 - (Math.min(4.2, p.a) / 4.2) * 74;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <PlotCard
      title={title}
      meta={
        <>
          Ω<sub>m</sub> = {current.effectiveOmegaM.toFixed(2)}
        </>
      }
      metaTone="amber"
    >
      <svg viewBox="0 0 260 92" className="h-[92px] w-full">
        <path
          d={toPath(intact.track.points)}
          fill="none"
          stroke="var(--color-ink-muted)"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path
          d={toPath(current.track.points)}
          fill="none"
          stroke={current.recollapsePreserved ? "var(--color-cyan)" : "var(--color-danger)"}
          strokeWidth="2"
        />
      </svg>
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
  const path = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const p = i / 50;
      const st = evaluateCCCStage(p);
      const x = 12 + p * 238;
      const y = 80 - ((st.logEntropyS - 84) / 42) * 70;
      pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(" ");
  }, []);

  const cur = evaluateCCCStage(progress);
  const cx = 12 + progress * 238;
  const cy = 80 - ((cur.logEntropyS - 84) / 42) * 70;

  return (
    <PlotCard
      title={title}
      meta={
        <>
          S ≈ 10<sup>{cur.logEntropyS.toFixed(0)}</sup> k<sub>B</sub>
        </>
      }
      metaTone="amber"
    >
      <svg viewBox="0 0 260 92" className="h-[92px] w-full">
        <path d={path} fill="none" stroke="var(--color-cyan)" strokeWidth="1.8" />
        <circle cx={cx} cy={cy} r="3.6" fill="var(--color-amber)" />
        <text x="12" y="90" fill="var(--color-ink-muted)" fontSize="8" className="font-mono-tabular">
          {ui.cccBigBangLabel}
        </text>
        <text x="166" y="90" fill="var(--color-ink-muted)" fontSize="8" className="font-mono-tabular">
          {ui.cccCrossoverLabel}
        </text>
      </svg>
    </PlotCard>
  );
}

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
  const path = useMemo(() => {
    if (trace.length < 2) return "";
    const cx = 64;
    const cy = 48;
    const r = 38;
    const tilt = 0.36;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    return trace
      .map(([sx, sy, sz], i) => {
        // u3 (sz) is the polar axis (Lagrange equilateral = +1); (sx, sy) spans the collinear equator
        const py = sz * ct + sy * st;
        const x = cx + sx * r;
        const y = cy - py * r;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [trace]);

  const head = trace.length > 0 ? trace[trace.length - 1] : [0, 0, 1];
  const tilt = 0.36;
  const hx = 64 + head[0] * 38;
  const hy = 48 - (head[2] * Math.cos(tilt) + head[1] * Math.sin(tilt)) * 38;

  return (
    <PlotCard title={title} meta="S²" metaTone="cyan">
      <div data-testid="shape-sphere-plot" className="flex items-center gap-3">
        <svg viewBox="0 0 128 96" className="h-[92px] w-32 shrink-0">
          <circle
            cx="64"
            cy="48"
            r="38"
            fill="rgba(16, 26, 44, 0.45)"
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
            <path
              d={path}
              fill="none"
              stroke="var(--color-cyan)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          )}
          <circle cx={hx} cy={hy} r="3" fill="var(--color-amber-bright)" />
        </svg>
        {hint && <p className="text-[11px] leading-snug text-ink-secondary">{hint}</p>}
      </div>
    </PlotCard>
  );
});
