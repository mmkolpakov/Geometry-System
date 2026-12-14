import { useMemo } from "react";
import type {
  PoincarePoint,
  StoneLeighEnsembleResult,
} from "../domain/nbody3d";
import {
  COSMOLOGY_PRESETS,
  GW_BENCHMARKS,
  integrateCosmology,
  verifyNoCommunication,
  type CosmologyParams,
} from "../domain/frontier";
import { kelvinToHex } from "../domain/blackbody";
import {
  evaluateCCCStage,
  evaluatePocketMassLedger,
} from "../domain/sagaPhysics";
import type { HRStarSample, LandmarkStar } from "../state/observatoryStore";

export function EnergyDriftPlot({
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
        // Map log10(|dE/E|) from -12 (bottom) to 0 (top)
        const clamped = Math.max(-12, Math.min(0, pt.logDrift));
        const y = h - ((clamped + 12) / 12) * (h - 8) - 4;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [history]);

  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-[#6ec4db]">
          log₁₀|ΔE/E₀|
        </span>
      </div>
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
                stroke="#ffffff"
                strokeOpacity="0.08"
                strokeDasharray="2 3"
              />
              <text
                x="3"
                y={y - 2}
                fill="#7a8ba3"
                fontSize="8.5"
                fontFamily="monospace"
              >
                10^{lvl}
              </text>
            </g>
          );
        })}
        {path && (
          <path
            d={path}
            fill="none"
            stroke="#6ec4db"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
}

export function PoincarePlot({
  points,
  title,
}: {
  points: PoincarePoint[];
  title: string;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{title}</span>
        <span className="font-mono tabular-nums text-[#e3b469]">
          n = {points.length}
        </span>
      </div>
      <svg viewBox="0 0 260 110" className="h-[110px] w-full">
        <line x1="130" y1="4" x2="130" y2="106" stroke="#fff" strokeOpacity="0.1" />
        <line x1="6" y1="55" x2="254" y2="55" stroke="#fff" strokeOpacity="0.1" />
        <text x="240" y="51" fill="#7a8ba3" fontSize="8.5" fontFamily="monospace">
          x₁
        </text>
        <text x="134" y="12" fill="#7a8ba3" fontSize="8.5" fontFamily="monospace">
          vₓ₁
        </text>
        {points.map((p, i) => {
          const cx = Math.max(8, Math.min(252, 130 + p.x * 48));
          const cy = Math.max(8, Math.min(102, 55 - p.vx * 36));
          const alpha = 0.25 + (0.75 * (i + 1)) / Math.max(1, points.length);
          return (
            <circle
              key={`${i}-${p.time.toFixed(2)}`}
              cx={cx}
              cy={cy}
              r={i === points.length - 1 ? 2.8 : 1.7}
              fill={i === points.length - 1 ? "#e3b469" : "#6ec4db"}
              fillOpacity={alpha}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function StoneLeighChart({
  result,
  title,
}: {
  result: StoneLeighEnsembleResult;
  title: string;
}) {
  const maxY = Math.max(
    2.2,
    ...result.bins.map((b) => Math.max(b.empiricalDensity, b.thermalDensity)),
  );
  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{title}</span>
        <span className="font-mono tabular-nums text-[#e3b469]">
          ⟨e⟩={result.meanEccentricity.toFixed(2)} (2/3≈0.67)
        </span>
      </div>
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
              fill="#6ec4db"
              fillOpacity="0.48"
              stroke="#6ec4db"
              strokeOpacity="0.8"
              strokeWidth="0.6"
            />
          );
        })}
        {/* Theoretical thermal ergodic line f(e) = 2e */}
        <line
          x1="16"
          y1="80"
          x2="251"
          y2={80 - (2 / maxY) * 72}
          stroke="#e3b469"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />
        <text x="16" y="92" fill="#7a8ba3" fontSize="8.5" fontFamily="monospace">
          e=0
        </text>
        <text x="122" y="92" fill="#7a8ba3" fontSize="8.5" fontFamily="monospace">
          0.5
        </text>
        <text x="234" y="92" fill="#7a8ba3" fontSize="8.5" fontFamily="monospace">
          1.0
        </text>
      </svg>
      <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-[#8a99b0]">
        <span>
          escaped: {result.escapedRuns}/{result.totalRuns}
        </span>
        <span>median t_esc: {result.medianEscapeTime.toFixed(1)}</span>
      </div>
    </div>
  );
}

export function CosmologyPlot({
  params,
  title,
  fateLabel,
}: {
  params: CosmologyParams;
  title: string;
  fateLabel: string;
}) {
  const { active, lcdm } = useMemo(
    () => ({
      active: integrateCosmology(params),
      lcdm: integrateCosmology(COSMOLOGY_PRESETS.lcdm),
    }),
    [params],
  );

  const toPath = (pts: { tGyr: number; a: number }[]) =>
    pts
      .map((p, i) => {
        // t in [-14, +55] Gyr -> x in [12, 252]; a in [0, 5] -> y in [88, 10]
        const x = 12 + ((p.tGyr + 14) / 69) * 240;
        const y = 88 - (Math.min(5, p.a) / 5) * 78;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const todayX = 12 + (14 / 69) * 240;
  const todayY = 88 - (1 / 5) * 78;

  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{title}</span>
        <span className="font-mono tabular-nums text-[#e3b469]">
          Ω_k = {active.omegaK >= 0 ? "+" : ""}
          {active.omegaK.toFixed(2)}
        </span>
      </div>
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
          stroke="#8a99b0"
          strokeOpacity="0.5"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path
          d={toPath(active.points)}
          fill="none"
          stroke="#e3b469"
          strokeWidth="2"
        />
        <circle cx={todayX} cy={todayY} r="3" fill="#6ec4db" />
        <text
          x={todayX + 4}
          y={todayY - 4}
          fill="#6ec4db"
          fontSize="8.5"
          fontFamily="monospace"
        >
          today (a=1)
        </text>
        <text x="12" y="98" fill="#7a8ba3" fontSize="8" fontFamily="monospace">
          −14 Gyr
        </text>
        <text x="218" y="98" fill="#7a8ba3" fontSize="8" fontFamily="monospace">
          +55 Gyr
        </text>
      </svg>
      <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-[#9fb1c9]">
        <span>
          w₀={params.w0.toFixed(2)} · wₐ={params.wa.toFixed(2)}
        </span>
        <span className="text-[#e3b469]">{fateLabel}</span>
      </div>
    </div>
  );
}

export function GWBenchmarkChart({ title }: { title: string }) {
  const labels: Record<string, string> = {
    "starship-gravity": "Starship (10⁶ t, 4.4 ly)",
    "jupiter-orbit": "Jupiter pair (4.4 ly)",
    "lisa-smbh": "LISA SMBH (10⁶ M☉)",
    "lvk-bbh": "LVK BBH (30+30 M☉)",
  };
  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1.5 text-[11px] text-[#8a99b0]">{title}</div>
      <div className="space-y-1.5">
        {GW_BENCHMARKS.map((b) => {
          const logH = Math.log10(Math.max(1e-70, b.strainH));
          // Map [-65, -18] -> 5% .. 100%
          const pct = Math.max(4, Math.min(100, ((logH + 66) / 48) * 100));
          return (
            <div key={b.id} className="space-y-0.5">
              <div className="flex justify-between text-[10.5px]">
                <span className="text-[#cdd9ea]">{labels[b.id] ?? b.id}</span>
                <span className="font-mono tabular-nums text-[#6ec4db]">
                  h ≈ 10^{logH.toFixed(1)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                <div
                  className="h-full rounded"
                  style={{
                    width: `${pct}%`,
                    backgroundColor:
                      b.detectableBy === "undetectable" ? "#6c7a8e" : "#e3b469",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function NoCommPanel({
  aliceAngleDeg,
  onChangeAngle,
  title,
}: {
  aliceAngleDeg: number;
  onChangeAngle: (deg: number) => void;
  title: string;
}) {
  const check = useMemo(
    () => verifyNoCommunication((aliceAngleDeg * Math.PI) / 180, 0),
    [aliceAngleDeg],
  );
  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1.5 text-[11px] text-[#8a99b0]">{title}</div>
      <label className="flex items-center justify-between text-[11px] text-[#cdd9ea]">
        <span>Alice U_A(θ)</span>
        <span className="font-mono tabular-nums text-[#e3b469]">
          {aliceAngleDeg}°
        </span>
      </label>
      <input
        type="range"
        min={0}
        max={180}
        step={1}
        value={aliceAngleDeg}
        onChange={(e) => onChangeAngle(Number(e.target.value))}
        className="obs-slider mt-1 w-full"
      />
      <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[10.5px] tabular-nums">
        <div className="rounded bg-white/5 p-1.5">
          <div className="text-[9.5px] text-[#8a99b0]">Bob P(↑) / P(↓)</div>
          <div className="text-[#6ec4db]">
            {check.bobProbUp.toFixed(4)} / {check.bobProbDown.toFixed(4)}
          </div>
        </div>
        <div className="rounded bg-white/5 p-1.5">
          <div className="text-[9.5px] text-[#8a99b0]">‖ρ_B − ½I‖₁</div>
          <div className="text-[#e3b469]">
            {check.traceDistanceFromMaximallyMixed.toExponential(1)}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Linked 2D Hertzsprung-Russell Diagram (ESA Gaia Sky pattern):
 * Plots real catalog stars from stars.bin on inverted log-Teff vs luminosity scale,
 * highlighting the selected 3D landmark star in real time.
 */
export function GaiaHRDiagram({
  stars,
  selectedLandmark,
  title,
}: {
  stars: HRStarSample[];
  selectedLandmark: LandmarkStar | null;
  title: string;
}) {
  const toXY = (tempK: number, lumScale: number) => {
    // Inverted astronomical T_eff axis: 14000 K (left) -> 2400 K (right)
    const logT = Math.log10(Math.max(2400, Math.min(14000, tempK)));
    const minL = Math.log10(2400);
    const maxL = Math.log10(14000);
    const x = 14 + ((maxL - logT) / (maxL - minL)) * 234;
    // Higher lumScale -> brighter -> higher on chart
    const y = 96 - (Math.max(0.2, Math.min(3.0, lumScale)) / 3.0) * 82;
    return { x, y };
  };

  const lmLum = selectedLandmark
    ? Math.max(0.28, Math.min(2.9, (13.0 - selectedLandmark.absMag) / 4.2))
    : 1.5;
  const lmPt = selectedLandmark ? toXY(selectedLandmark.tempK, lmLum) : null;
  const sunPt = toXY(5778, (13.0 - 4.83) / 4.2);

  return (
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{title}</span>
        <span className="font-mono tabular-nums text-[#6ec4db]">
          {stars.length} sample
        </span>
      </div>
      <svg viewBox="0 0 260 108" className="h-[108px] w-full">
        {/* Spectral class guides O B A F G K M */}
        {[
          { t: 10000, lbl: "A" },
          { t: 6800, lbl: "F" },
          { t: 5778, lbl: "G" },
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
                fill="#7a8ba3"
                fontSize="8"
                fontFamily="monospace"
              >
                {sp.lbl}
              </text>
            </g>
          );
        })}
        {stars.map((st, i) => {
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
        })}
        {/* Sun reference marker */}
        <circle
          cx={sunPt.x}
          cy={sunPt.y}
          r="3.2"
          fill="none"
          stroke="#e3b469"
          strokeWidth="1.2"
        />
        <text
          x={sunPt.x + 5}
          y={sunPt.y + 3}
          fill="#e3b469"
          fontSize="7.5"
          fontFamily="monospace"
        >
          ☉
        </text>
        {/* Selected 3D landmark reticle */}
        {lmPt && selectedLandmark && !selectedLandmark.fictionalMarker && (
          <g>
            <circle
              cx={lmPt.x}
              cy={lmPt.y}
              r="5"
              fill="none"
              stroke="#6ec4db"
              strokeWidth="1.4"
            />
            <circle cx={lmPt.x} cy={lmPt.y} r="2" fill="#ffffff" />
          </g>
        )}
      </svg>
    </div>
  );
}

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
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{title}</span>
        <span className="font-mono tabular-nums text-[#e3b469]">
          Ω_m = {current.effectiveOmegaM.toFixed(2)}
        </span>
      </div>
      <svg viewBox="0 0 260 92" className="h-[92px] w-full">
        <path
          d={toPath(intact.track.points)}
          fill="none"
          stroke="#7a8ba3"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path
          d={toPath(current.track.points)}
          fill="none"
          stroke={current.recollapsePreserved ? "#6ec4db" : "#ff8552"}
          strokeWidth="2"
        />
      </svg>
      <div
        className={`mt-1 text-[10.5px] font-medium ${
          current.recollapsePreserved ? "text-[#9de0f2]" : "text-[#ffb08f]"
        }`}
      >
        {statusText}
      </div>
    </div>
  );
}

export function CCCEntropyPlot({
  progress,
  title,
}: {
  progress: number;
  title: string;
}) {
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
    <div className="rounded-lg border border-white/10 bg-[#070b14]/80 p-2.5">
      <div className="mb-1 flex items-center justify-between text-[11px] text-[#8a99b0]">
        <span>{title}</span>
        <span className="font-mono tabular-nums text-[#e3b469]">
          S ≈ 10^{cur.logEntropyS.toFixed(0)} k_B
        </span>
      </div>
      <svg viewBox="0 0 260 92" className="h-[92px] w-full">
        <path d={path} fill="none" stroke="#6ec4db" strokeWidth="1.8" />
        <circle cx={cx} cy={cy} r="3.6" fill="#e3b469" />
        <text x="12" y="90" fill="#7a8ba3" fontSize="8" fontFamily="monospace">
          Big Bang (10^88)
        </text>
        <text x="172" y="90" fill="#7a8ba3" fontSize="8" fontFamily="monospace">
          Crossover → N+1
        </text>
      </svg>
    </div>
  );
}
