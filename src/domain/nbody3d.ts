/**
 * Full 3D gravitational N-body physics engine for Ephemeris Observatory.
 *
 * Features:
 *  - Selectable equal-cost integrators (12 force evaluations per step at defaults):
 *      * 'yoshida4' : 4th-order time-reversible symplectic integrator (4 substeps x 3 evals)
 *      * 'rk4'      : Classical 4th-order Runge-Kutta (3 substeps x 4 evals, honest L3 comparison)
 *  - Montgomery Shape Sphere S^2 reduction & energy/angular-momentum/phase-space diagnostics.
 *  - Stone-Leigh (2019) / Kol (2021) / Ginat-Perets (2024) statistical 3-body decay ensemble.
 *  - Re-exports curated 3D presets (`nbody3dPresets.ts`) and surface climate (`nbody3dClimate.ts`)
 *    for full API compatibility.
 */

import { mulberry32 } from "./random";
import { recenterMassiveBarycenter, type Body3D } from "./nbody3dPresets";

export {
  TRIPLE_PRESET_IDS,
  presetSofteningSq,
  presetModelAuPerUnit,
  presetDaysPerSimUnit,
  createTriplePreset,
  type TriplePresetId,
  type Body3D,
} from "./nbody3dPresets";

export {
  TRISOLARIS_UNITS_PER_SEC,
  TRISOLARIS_SPIN_RAD_PER_UNIT,
  TRISOLARIS_BASE_DAY_SEC,
  formatEarthDuration,
  formatEarthRate,
  computeSurfaceSky,
  type SurfaceSkyState,
} from "./nbody3dClimate";

export const INTEGRATOR_IDS = ["yoshida4", "rk4"] as const;
export type IntegratorId = (typeof INTEGRATOR_IDS)[number];

export interface Diagnostics3D {
  energy: number;
  angularMomentum: number;
  angularMomentumVec: [number, number, number];
  charAngularMomentum: number;
  linearMomentum: number;
  minStarSeparation: number;
  minStarClearance: number; // min(r_ij - (R_i + R_j)) > 0 means zero visual/physical overlap
}

export interface PoincarePoint {
  x: number;
  vx: number;
  time: number;
}

export interface StoneLeighEnsembleResult {
  totalRuns: number;
  escapedRuns: number;
  meanEccentricity: number;
  theoreticalMean: number; // 2/3 for thermal f(e) = 2e
  bins: { center: number; empiricalDensity: number; thermalDensity: number }[];
  medianEscapeTime: number;
}

// 4th-order Yoshida symplectic coefficients (exact splitting of H = T(p) + V(q))
const CBRT2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT2);
const W0 = -CBRT2 / (2 - CBRT2);
const YOSHIDA_C = [W1 / 2, (W0 + W1) / 2, (W0 + W1) / 2, W1 / 2] as const;
const YOSHIDA_D = [W1, W0, W1] as const;

// Reusable scratch buffers for zero-allocation integration in worker & ensemble loops
let scratchCap = 0;
let sMasses = new Float64Array(0);
let sPos = new Float64Array(0);
let sVel = new Float64Array(0);
let sAcc = new Float64Array(0);
let sPTmp = new Float64Array(0);
let sK1p = new Float64Array(0);
let sK1v = new Float64Array(0);
let sK2p = new Float64Array(0);
let sK2v = new Float64Array(0);
let sK3p = new Float64Array(0);
let sK3v = new Float64Array(0);
let sK4p = new Float64Array(0);
let sK4v = new Float64Array(0);

function ensureScratch(n: number): void {
  if (n <= scratchCap) return;
  scratchCap = Math.max(8, n);
  sMasses = new Float64Array(scratchCap);
  sPos = new Float64Array(3 * scratchCap);
  sVel = new Float64Array(3 * scratchCap);
  sAcc = new Float64Array(3 * scratchCap);
  sPTmp = new Float64Array(3 * scratchCap);
  sK1p = new Float64Array(3 * scratchCap);
  sK1v = new Float64Array(3 * scratchCap);
  sK2p = new Float64Array(3 * scratchCap);
  sK2v = new Float64Array(3 * scratchCap);
  sK3p = new Float64Array(3 * scratchCap);
  sK3v = new Float64Array(3 * scratchCap);
  sK4p = new Float64Array(3 * scratchCap);
  sK4v = new Float64Array(3 * scratchCap);
}

export function cloneBodies(bodies: readonly Body3D[]): Body3D[] {
  return bodies.map((b) => ({
    ...b,
    pos: [b.pos[0], b.pos[1], b.pos[2]],
    vel: [b.vel[0], b.vel[1], b.vel[2]],
  }));
}

function computeAccelerations(
  pos: Float64Array,
  masses: Float64Array,
  acc: Float64Array,
  n: number,
  softeningSq: number,
): void {
  acc.fill(0, 0, 3 * n);
  for (let i = 0; i < n; i++) {
    const ix = 3 * i;
    const xi = pos[ix];
    const yi = pos[ix + 1];
    const zi = pos[ix + 2];
    const mi = masses[i];
    for (let j = i + 1; j < n; j++) {
      const jx = 3 * j;
      const dx = pos[jx] - xi;
      const dy = pos[jx + 1] - yi;
      const dz = pos[jx + 2] - zi;
      const r2 = dx * dx + dy * dy + dz * dz + softeningSq;
      const safeR2 = r2 > 1e-12 ? r2 : 1e-12;
      const invR3 = 1 / (safeR2 * Math.sqrt(safeR2));
      const mj = masses[j];
      if (mj > 0) {
        const s = mj * invR3;
        acc[ix] += dx * s;
        acc[ix + 1] += dy * s;
        acc[ix + 2] += dz * s;
      }
      if (mi > 0) {
        const s = mi * invR3;
        acc[jx] -= dx * s;
        acc[jx + 1] -= dy * s;
        acc[jx + 2] -= dz * s;
      }
    }
  }
}

/**
 * Pure fixed-step integrator (zero asymmetric adaptive steps -> exact Yoshida-4 time-reversibility
 * and symplecticity; equal force-evaluation cost when comparing yoshida4(4) vs rk4(3)).
 */
export function stepBodies3D(
  bodies: Body3D[],
  dt: number,
  integrator: IntegratorId = "yoshida4",
  substeps = 4,
  softeningSq = 1e-5,
): void {
  if (!Number.isFinite(dt) || dt === 0) return;
  const n = bodies.length;
  if (n === 0) return;
  const steps = Math.max(1, Math.floor(substeps));
  ensureScratch(n);

  for (let i = 0; i < n; i++) {
    sMasses[i] = bodies[i].mass;
    sPos[3 * i] = bodies[i].pos[0];
    sPos[3 * i + 1] = bodies[i].pos[1];
    sPos[3 * i + 2] = bodies[i].pos[2];
    sVel[3 * i] = bodies[i].vel[0];
    sVel[3 * i + 1] = bodies[i].vel[1];
    sVel[3 * i + 2] = bodies[i].vel[2];
  }

  const h = dt / steps;
  const n3 = 3 * n;

  if (integrator === "yoshida4") {
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < 3; k++) {
        const ch = YOSHIDA_C[k] * h;
        for (let i = 0; i < n3; i++) sPos[i] += ch * sVel[i];
        computeAccelerations(sPos, sMasses, sAcc, n, softeningSq);
        const dh = YOSHIDA_D[k] * h;
        for (let i = 0; i < n3; i++) sVel[i] += dh * sAcc[i];
      }
      const chLast = YOSHIDA_C[3] * h;
      for (let i = 0; i < n3; i++) sPos[i] += chLast * sVel[i];
    }
  } else {
    // Classical non-symplectic RK4 (equal force-evaluation comparison at substeps = 3 vs yoshida4 substeps = 4)
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < n3; i++) sK1p[i] = sVel[i];
      computeAccelerations(sPos, sMasses, sK1v, n, softeningSq);

      for (let i = 0; i < n3; i++) {
        sPTmp[i] = sPos[i] + 0.5 * h * sK1p[i];
        sK2p[i] = sVel[i] + 0.5 * h * sK1v[i];
      }
      computeAccelerations(sPTmp, sMasses, sK2v, n, softeningSq);

      for (let i = 0; i < n3; i++) {
        sPTmp[i] = sPos[i] + 0.5 * h * sK2p[i];
        sK3p[i] = sVel[i] + 0.5 * h * sK2v[i];
      }
      computeAccelerations(sPTmp, sMasses, sK3v, n, softeningSq);

      for (let i = 0; i < n3; i++) {
        sPTmp[i] = sPos[i] + h * sK3p[i];
        sK4p[i] = sVel[i] + h * sK3v[i];
      }
      computeAccelerations(sPTmp, sMasses, sK4v, n, softeningSq);

      const h6 = h / 6;
      for (let i = 0; i < n3; i++) {
        sPos[i] += h6 * (sK1p[i] + 2 * sK2p[i] + 2 * sK3p[i] + sK4p[i]);
        sVel[i] += h6 * (sK1v[i] + 2 * sK2v[i] + 2 * sK3v[i] + sK4v[i]);
      }
    }
  }

  for (let i = 0; i < n; i++) {
    bodies[i].pos[0] = sPos[3 * i];
    bodies[i].pos[1] = sPos[3 * i + 1];
    bodies[i].pos[2] = sPos[3 * i + 2];
    bodies[i].vel[0] = sVel[3 * i];
    bodies[i].vel[1] = sVel[3 * i + 1];
    bodies[i].vel[2] = sVel[3 * i + 2];
  }
}

export function diagnostics3D(
  bodies: readonly Body3D[],
  softeningSq = 1e-5,
): Diagnostics3D {
  let energy = 0;
  let px = 0,
    py = 0,
    pz = 0;
  let lx = 0,
    ly = 0,
    lz = 0;
  let charL = 0;
  let minSep = Infinity;
  let minClearance = Infinity;

  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    if (a.mass <= 0) continue;
    const v2 = a.vel[0] ** 2 + a.vel[1] ** 2 + a.vel[2] ** 2;
    const rMag = Math.hypot(a.pos[0], a.pos[1], a.pos[2]);
    const vMag = Math.sqrt(v2);
    charL += a.mass * rMag * vMag;
    energy += 0.5 * a.mass * v2;
    px += a.mass * a.vel[0];
    py += a.mass * a.vel[1];
    pz += a.mass * a.vel[2];
    lx += a.mass * (a.pos[1] * a.vel[2] - a.pos[2] * a.vel[1]);
    ly += a.mass * (a.pos[2] * a.vel[0] - a.pos[0] * a.vel[2]);
    lz += a.mass * (a.pos[0] * a.vel[1] - a.pos[1] * a.vel[0]);

    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (b.mass <= 0) continue;
      const dx = b.pos[0] - a.pos[0];
      const dy = b.pos[1] - a.pos[1];
      const dz = b.pos[2] - a.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz + softeningSq);
      minSep = Math.min(minSep, dist);
      minClearance = Math.min(minClearance, dist - (a.visualRadius + b.visualRadius));
      energy -= (a.mass * b.mass) / Math.max(1e-9, r);
    }
  }

  return {
    energy,
    angularMomentum: Math.hypot(lx, ly, lz),
    angularMomentumVec: [lx, ly, lz],
    charAngularMomentum: Math.max(1e-6, charL),
    linearMomentum: Math.hypot(px, py, pz),
    minStarSeparation: minSep,
    minStarClearance: minClearance,
  };
}

export function rmsSeparation3D(
  a: readonly Body3D[],
  b: readonly Body3D[],
): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i].mass <= 0) continue;
    const dx = a[i].pos[0] - b[i].pos[0];
    const dy = a[i].pos[1] - b[i].pos[1];
    const dz = a[i].pos[2] - b[i].pos[2];
    sum += dx * dx + dy * dy + dz * dz;
    count++;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/**
 * Full 6N dimensionless phase-space distance sqrt(sum(|dq_i|^2 + |dv_i|^2)) across massive bodies,
 * used by Benettin tangent-vector renormalization for a dimensionally valid Lyapunov exponent.
 */
export function phaseSpaceDistance3D(
  a: readonly Body3D[],
  b: readonly Body3D[],
): number {
  let sum = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i].mass <= 0) continue;
    const dx = a[i].pos[0] - b[i].pos[0];
    const dy = a[i].pos[1] - b[i].pos[1];
    const dz = a[i].pos[2] - b[i].pos[2];
    const dvx = a[i].vel[0] - b[i].vel[0];
    const dvy = a[i].vel[1] - b[i].vel[1];
    const dvz = a[i].vel[2] - b[i].vel[2];
    sum += dx * dx + dy * dy + dz * dz + dvx * dvx + dvy * dvy + dvz * dvz;
  }
  return Math.sqrt(sum);
}

/**
 * Computes rotationally invariant (SO(3)) unoriented Montgomery Shape Sphere coordinates
 * (u1, u2, u3) on the northern hemisphere of unit S^2 from mass-weighted Jacobi vectors:
 *   - u1 = (|rho1|^2 - |rho2|^2) / I
 *   - u2 = 2 * (rho1 . rho2) / I
 *   - u3 = 2 * |rho1 x rho2| / I  in [0, 1] (0 on collinear syzygy equator; +1 at equilateral Lagrange pole)
 */
export function computeMontgomeryShapePoint(
  bodies: readonly Body3D[],
): [number, number, number] {
  const s0 = bodies[0];
  const s1 = bodies[1];
  const s2 = bodies[2];
  if (!s0 || !s1 || !s2) return [0, 0, 1];
  const m0 = Math.max(1e-6, s0.mass);
  const m1 = Math.max(1e-6, s1.mass);
  const m2 = Math.max(1e-6, s2.mass);
  const m01 = m0 + m1;
  const mTot = m01 + m2;
  const w1 = Math.sqrt((m0 * m1) / m01);
  const w2 = Math.sqrt((m01 * m2) / mTot);

  const cm01x = (m0 * s0.pos[0] + m1 * s1.pos[0]) / m01;
  const cm01y = (m0 * s0.pos[1] + m1 * s1.pos[1]) / m01;
  const cm01z = (m0 * s0.pos[2] + m1 * s1.pos[2]) / m01;

  const r1x = w1 * (s1.pos[0] - s0.pos[0]);
  const r1y = w1 * (s1.pos[1] - s0.pos[1]);
  const r1z = w1 * (s1.pos[2] - s0.pos[2]);

  const r2x = w2 * (s2.pos[0] - cm01x);
  const r2y = w2 * (s2.pos[1] - cm01y);
  const r2z = w2 * (s2.pos[2] - cm01z);

  const n1Sq = r1x * r1x + r1y * r1y + r1z * r1z;
  const n2Sq = r2x * r2x + r2y * r2y + r2z * r2z;
  const I = n1Sq + n2Sq;
  if (I < 1e-12) return [0, 0, 1];

  const cx = r1y * r2z - r1z * r2y;
  const cy = r1z * r2x - r1x * r2z;
  const cz = r1x * r2y - r1y * r2x;
  const crossMag = Math.hypot(cx, cy, cz);
  const u1 = (n1Sq - n2Sq) / I;
  const u2 = (2 * (r1x * r2x + r1y * r2y + r1z * r2z)) / I;
  const u3 = (2 * crossMag) / I;
  return [u1, u2, u3];
}

/**
 * Illustrative box-sampled 3D chaotic three-body decay Monte-Carlo experiment
 * (not a fixed-(E, L) microcanonical sampler), compared visually against the
 * Stone & Leigh (2019) / Ginat & Perets (2024) thermal reference curve f(e) = 2e.
 */
export function runStoneLeighEnsemble(
  runs = 160,
  seed = 20261214,
): StoneLeighEnsembleResult {
  const rand = mulberry32(seed);
  const eccentricities: number[] = [];
  const escapeTimes: number[] = [];
  const ensSofteningSq = 5e-4;
  let validRuns = 0;

  for (let r = 0; r < runs; r++) {
    const bodies: Body3D[] = [0, 1, 2].map((i) => ({
      id: `s${i}`,
      kind: "star",
      mass: 1,
      luminosity: 1,
      tempK: 5800,
      visualRadius: 0.12,
      pos: [
        (rand() - 0.5) * 1.35,
        (rand() - 0.5) * 1.35,
        (rand() - 0.5) * 1.35,
      ],
      vel: [
        (rand() - 0.5) * 0.45,
        (rand() - 0.5) * 0.45,
        (rand() - 0.5) * 0.45,
      ],
    }));
    recenterMassiveBarycenter(bodies);

    const initDiag = diagnostics3D(bodies, ensSofteningSq);
    if (initDiag.energy >= -0.5) continue;
    validRuns++;

    let t = 0;
    const maxT = 95;
    const dt = 0.025;
    let escaped = false;

    while (t < maxT) {
      stepBodies3D(bodies, dt, "yoshida4", 4, ensSofteningSq);
      t += dt;

      for (let k = 0; k < 3; k++) {
        const esc = bodies[k];
        const b1 = bodies[(k + 1) % 3];
        const b2 = bodies[(k + 2) % 3];
        const cmx = 0.5 * (b1.pos[0] + b2.pos[0]);
        const cmy = 0.5 * (b1.pos[1] + b2.pos[1]);
        const cmz = 0.5 * (b1.pos[2] + b2.pos[2]);
        const rx = esc.pos[0] - cmx;
        const ry = esc.pos[1] - cmy;
        const rz = esc.pos[2] - cmz;
        const rDist = Math.hypot(rx, ry, rz);
        if (rDist < 5.0) continue;

        const cmvx = 0.5 * (b1.vel[0] + b2.vel[0]);
        const cmvy = 0.5 * (b1.vel[1] + b2.vel[1]);
        const cmvz = 0.5 * (b1.vel[2] + b2.vel[2]);
        const rvx = esc.vel[0] - cmvx;
        const rvy = esc.vel[1] - cmvy;
        const rvz = esc.vel[2] - cmvz;
        if (rx * rvx + ry * rvy + rz * rvz <= 0) continue;

        const eEsc =
          0.5 * (rvx * rvx + rvy * rvy + rvz * rvz) -
          3 / Math.sqrt(rDist * rDist + ensSofteningSq);
        if (eEsc <= 0) continue;

        // Surviving binary binding energy using consistent softening
        const bx = b2.pos[0] - b1.pos[0];
        const by = b2.pos[1] - b1.pos[1];
        const bz = b2.pos[2] - b1.pos[2];
        const bvx = b2.vel[0] - b1.vel[0];
        const bvy = b2.vel[1] - b1.vel[1];
        const bvz = b2.vel[2] - b1.vel[2];
        const rBinSoft = Math.sqrt(bx * bx + by * by + bz * bz + ensSofteningSq);
        const muBin = 2;
        const eBin = 0.5 * (bvx * bvx + bvy * bvy + bvz * bvz) - muBin / rBinSoft;
        if (eBin >= 0) continue;

        const aBin = -muBin / (2 * eBin);
        if (rDist < Math.max(5.0, 5 * aBin)) continue;

        const hx = by * bvz - bz * bvy;
        const hy = bz * bvx - bx * bvz;
        const hz = bx * bvy - by * bvx;
        const h2 = hx * hx + hy * hy + hz * hz;
        const e2 = 1 + (2 * eBin * h2) / (muBin * muBin);
        if (e2 >= 0 && e2 < 1) {
          eccentricities.push(Math.sqrt(e2));
          escapeTimes.push(t);
          escaped = true;
          break;
        }
      }
      if (escaped) break;
    }
  }

  const binCount = 10;
  const counts = new Array<number>(binCount).fill(0);
  for (const e of eccentricities) {
    const idx = Math.min(binCount - 1, Math.floor(e * binCount));
    counts[idx]++;
  }
  const nEsc = eccentricities.length;
  const bins = counts.map((c, idx) => {
    const center = (idx + 0.5) / binCount;
    return {
      center,
      empiricalDensity: nEsc > 0 ? (c / nEsc) * binCount : 0,
      thermalDensity: 2 * center,
    };
  });

  const meanEcc =
    nEsc > 0 ? eccentricities.reduce((s, v) => s + v, 0) / nEsc : 0;
  escapeTimes.sort((a, b) => a - b);
  const mid = Math.floor(escapeTimes.length / 2);
  const medianEscapeTime =
    escapeTimes.length === 0
      ? 0
      : escapeTimes.length % 2 === 1
        ? escapeTimes[mid]
        : 0.5 * (escapeTimes[mid - 1] + escapeTimes[mid]);

  return {
    totalRuns: validRuns,
    escapedRuns: nEsc,
    meanEccentricity: meanEcc,
    theoreticalMean: 2 / 3,
    bins,
    medianEscapeTime,
  };
}
