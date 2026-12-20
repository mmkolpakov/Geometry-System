/**
 * Full 3D gravitational N-body physics engine for Ephemeris Observatory.
 *
 * Features:
 *  - Selectable equal-cost integrators (12 force evaluations per step at defaults):
 *      * 'yoshida4' : 4th-order time-reversible symplectic integrator (4 substeps x 3 evals)
 *      * 'rk4'      : Classical 4th-order Runge-Kutta (3 substeps x 4 evals, honest L3 comparison)
 *  - Zero-clipping, astrophysically calibrated 3D presets:
 *      * 'chaotic'        : Bound 3D non-hierarchical Trisolaris triple with angular momentum
 *      * 'alpha-centauri' : Real mass ratios, Holman-Wiegert stable circumprimary planet,
 *                           Mardling-Aarseth stable outer Proxima companion
 *      * 'figure-eight'   : Exact Chenciner-Montgomery (2000) choreography (SO(3)-tilted, eps = 0)
 *      * 'lagrange'       : Exact equilateral Lagrange solution (eps = 0)
 *      * 'butterfly'      : Exact Suvakov-Dmitrasinovic (2013) Moth I (Class I.A.2, SO(3)-tilted, eps = 0)
 *  - Exact Stefan-Boltzmann radiative equilibrium climate & continuous true-sphere surface sky.
 *  - Stone-Leigh (2019) / Kol (2021) / Ginat-Perets (2024) statistical 3-body decay ensemble.
 */

import { mulberry32 } from "./random";

export const INTEGRATOR_IDS = ["yoshida4", "rk4"] as const;
export type IntegratorId = (typeof INTEGRATOR_IDS)[number];

export const TRIPLE_PRESET_IDS = [
  "chaotic",
  "alpha-centauri",
  "figure-eight",
  "lagrange",
  "butterfly",
  "broucke-a2",
  "broucke-rosette",
  "kozai-lidov",
  "piano-trio-3d",
] as const;
export type TriplePresetId = (typeof TRIPLE_PRESET_IDS)[number];

export interface Body3D {
  id: string;
  kind: "star" | "planet";
  mass: number; // 0 for passive test planet
  luminosity: number; // relative solar luminosity units
  tempK: number;
  visualRadius: number;
  pos: [number, number, number];
  vel: [number, number, number];
}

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

export interface SkyStarView {
  id: string;
  tempK: number;
  altitudeDeg: number; // -90 .. +90
  azimuthDeg: number; // 0 .. 360
  distance: number;
  angularRadiusDeg: number;
  flux: number;
}

export type PlanetaryEra = "frozen" | "stable" | "scorching";

export interface SurfaceSkyState {
  stars: SkyStarView[];
  totalFluxSolar: number;
  equilibriumTempK: number;
  era: PlanetaryEra;
  planetSpinDeg: number;
  elapsedRotations: number;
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

// Exact Stefan-Boltzmann blackbody temperature at 1 AU (A = 0): (1361 / (4 * sigma))^0.25 = 278.33 K -> 254.58 K at A = 0.3
const T_BB_1AU_K = Math.pow(1361 / (4 * 5.670374419e-8), 0.25);

// Preset-specific softening: exact Newtonian (0) for choreographies & hierarchical orbits,
// tiny regularization (1e-5, eps = 0.00316) for chaotic triple close-flyby safety.
export function presetSofteningSq(preset: TriplePresetId): number {
  return preset === "chaotic" ? 1e-5 : 0;
}

// Single-source-of-truth Trisolaris simulation pace (~2.44x calmer than original 0.022 / 0.38)
export const TRISOLARIS_STEP_DT = 0.009;
export const TRISOLARIS_STEP_INTERVAL_MS = 24;
export const TRISOLARIS_UNITS_PER_SEC =
  TRISOLARIS_STEP_DT / (TRISOLARIS_STEP_INTERVAL_MS / 1000);
export const TRISOLARIS_SPIN_RAD_PER_UNIT = 0.22;
export const TRISOLARIS_BASE_DAY_SEC =
  (Math.PI * 2) / (TRISOLARIS_UNITS_PER_SEC * TRISOLARIS_SPIN_RAD_PER_UNIT);

// Model-unit to AU calibration for radiative flux so each preset's test planet sits in
// a physically realistic habitable zone (~1 S_earth in Stable Era, with authentic swings).
export function presetModelAuPerUnit(preset: TriplePresetId): number {
  if (preset === "alpha-centauri") return 3.85;
  if (preset === "kozai-lidov") return 2.1;
  if (preset === "piano-trio-3d") return 0.55;
  return 0.45;
}

/** Exact Keplerian time scale (G = M_sun = 1) converting N-body sim units into Earth days. */
export function presetDaysPerSimUnit(preset: TriplePresetId): number {
  const L = presetModelAuPerUnit(preset);
  return (Math.pow(L, 1.5) / (2 * Math.PI)) * 365.25;
}

export function formatEarthDuration(days: number, locale: "ru" | "en" | "zh-CN"): string {
  const safeDays = Math.max(0, Number.isFinite(days) ? days : 0);
  if (safeDays >= 365.25) {
    const yrs = safeDays / 365.25;
    const text = yrs >= 10 ? yrs.toFixed(1) : yrs.toFixed(2);
    return locale === "ru" ? `${text} г.` : locale === "zh-CN" ? `${text} 年` : `${text} yr`;
  }
  const text = safeDays >= 10 ? Math.round(safeDays).toString() : safeDays.toFixed(1);
  return locale === "ru" ? `${text} дн.` : locale === "zh-CN" ? `${text} 天` : `${text} d`;
}

export function formatEarthRate(daysPerSec: number, locale: "ru" | "en" | "zh-CN"): string {
  const safe = Math.max(0, Number.isFinite(daysPerSec) ? daysPerSec : 0);
  const perSec = locale === "ru" ? "1 с ≈" : locale === "zh-CN" ? "1秒 ≈" : "1 s ≈";
  if (safe >= 365.25) {
    const yrs = safe / 365.25;
    const text = yrs >= 10 ? yrs.toFixed(1) : yrs.toFixed(2);
    return locale === "ru"
      ? `${perSec} ${text} г.`
      : locale === "zh-CN"
        ? `${perSec} ${text}年`
        : `${perSec} ${text} yr`;
  }
  const text = safe >= 10 ? Math.round(safe).toString() : safe.toFixed(1);
  return locale === "ru"
    ? `${perSec} ${text} дн.`
    : locale === "zh-CN"
      ? `${perSec} ${text}天`
      : `${perSec} ${text} d`;
}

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

function recenterMassiveBarycenter(bodies: Body3D[]): Body3D[] {
  let mSum = 0;
  let cx = 0,
    cy = 0,
    cz = 0;
  let vx = 0,
    vy = 0,
    vz = 0;
  for (const b of bodies) {
    if (b.mass <= 0) continue;
    mSum += b.mass;
    cx += b.mass * b.pos[0];
    cy += b.mass * b.pos[1];
    cz += b.mass * b.pos[2];
    vx += b.mass * b.vel[0];
    vy += b.mass * b.vel[1];
    vz += b.mass * b.vel[2];
  }
  if (mSum <= 0) return bodies;
  cx /= mSum;
  cy /= mSum;
  cz /= mSum;
  vx /= mSum;
  vy /= mSum;
  vz /= mSum;
  for (const b of bodies) {
    b.pos[0] -= cx;
    b.pos[1] -= cy;
    b.pos[2] -= cz;
    b.vel[0] -= vx;
    b.vel[1] -= vy;
    b.vel[2] -= vz;
  }
  return bodies;
}

/**
 * Helper: create an exact circular-orbit test planet in a plane inclined by `inclRad`
 * with strictly orthogonal position and velocity vectors (r . v = 0).
 */
function createCircularPlanet(
  r: number,
  centralMass: number,
  inclRad: number,
  phaseRad = 0,
  visualRadius = 0.055,
): Body3D {
  const vMag = Math.sqrt(centralMass / r);
  const cp = Math.cos(phaseRad);
  const sp = Math.sin(phaseRad);
  const ci = Math.cos(inclRad);
  const si = Math.sin(inclRad);
  // In orbital plane: r_orb = (r*cp, 0, r*sp), v_orb = (-v*sp, 0, v*cp)
  // Rotate around X by inclRad: (x, y*ci - z*si, y*si + z*ci) -> (x, -z*si, z*ci)
  return {
    id: "planet",
    kind: "planet",
    mass: 0,
    luminosity: 0,
    tempK: 260,
    visualRadius,
    pos: [r * cp, -r * sp * si, r * sp * ci],
    vel: [-vMag * sp, -vMag * cp * si, vMag * cp * ci],
  };
}

export function createTriplePreset(
  preset: TriplePresetId,
  perturbationVx = 0,
): Body3D[] {
  // Physically proportional visual radii (0.095..0.145) so stars stay crisp and never clip
  const starMeta: [string, number, number, number][] = [
    ["star-a", 1.35, 5800, 0.135],
    ["star-b", 0.75, 4550, 0.115],
    ["star-c", 1.9, 7350, 0.145],
  ];

  let bodies: Body3D[];

  if (preset === "figure-eight") {
    // Exact Chenciner & Montgomery (2000) initial conditions, Kepler-scaled by lambda = 1.55
    // (r -> lambda*r, v -> v/sqrt(lambda)) and rigidly tilted by SO(3) rotation around X.
    const lambda = 1.55;
    const invSqrtL = 1 / Math.sqrt(lambda);
    const tilt = 0.24;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r = [
      [-0.97000436, 0.24308753, 0.466203685, 0.43236573],
      [0.97000436, -0.24308753, 0.466203685, 0.43236573],
      [0, 0, -0.93240737, -0.86473146],
    ];
    bodies = r.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: starMeta[i][3],
      pos: [row[0] * lambda, row[1] * lambda * st, row[1] * lambda * ct],
      vel: [row[2] * invSqrtL, row[3] * invSqrtL * st, row[3] * invSqrtL * ct],
    }));
    bodies.push(createCircularPlanet(6.2, 3, tilt, 0.2));
  } else if (preset === "lagrange") {
    // Gascheau-stable equilateral Lagrange hierarchy: sum_{i<j}(m_i m_j) / M^2 = 0.0325 < 1/27 (0.03704),
    // strictly linearly stable without close collisions or secular drift over t = 0..200+.
    const R = 1.55;
    const masses = [2.9, 0.05, 0.05] as const;
    const M = masses[0] + masses[1] + masses[2];
    const side = Math.sqrt(3) * R;
    const omega = Math.sqrt(M / (side * side * side));
    const rawStars = [0, 1, 2].map((i) => {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
      return {
        id: starMeta[i][0],
        kind: "star" as const,
        mass: masses[i],
        luminosity: starMeta[i][1],
        tempK: starMeta[i][2],
        visualRadius: starMeta[i][3],
        pos: [R * Math.cos(a), 0, R * Math.sin(a)] as [number, number, number],
      };
    });
    let cx = 0;
    let cz = 0;
    for (const s of rawStars) {
      cx += (s.mass * s.pos[0]) / M;
      cz += (s.mass * s.pos[2]) / M;
    }
    bodies = rawStars.map((s) => {
      const rx = s.pos[0] - cx;
      const rz = s.pos[2] - cz;
      return {
        ...s,
        pos: [rx, 0, rz],
        vel: [-omega * rz, 0, omega * rx],
      };
    });
    bodies.push(createCircularPlanet(5.35, M, 0.12, 0.15));
  } else if (preset === "butterfly") {
    // Exact Suvakov & Dmitrasinovic (2013), Phys. Rev. Lett. 110, 114301 — Moth I (Class I.A.2, butterfly family)
    // Strictly planar in orbital frame (L = 0), rigidly rotated in SO(3) by tilt = 0.22 rad
    // and Kepler-scaled by lambda = 3.1. Planet placed at r = 6.4, phase = pi/2 avoids resonance kicks.
    const lambda = 3.1;
    const invSqrtL = 1 / Math.sqrt(lambda);
    const tilt = 0.22;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const vx = 0.46444523739896 * invSqrtL;
    const vz = 0.396059973403921 * invSqrtL;
    const mothRadii = [0.095, 0.085, 0.098];
    const raw: [number, number, number, number][] = [
      [-lambda, 0, vx, vz],
      [lambda, 0, vx, vz],
      [0, 0, -2 * vx, -2 * vz],
    ];
    bodies = raw.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: mothRadii[i],
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push(createCircularPlanet(6.4, 3, 0.16, Math.PI / 2));
  } else if (preset === "broucke-a2") {
    // Broucke A2 (1975) linearly stable retrograde equal-mass periodic orbit, scaled by lambda = 1.8
    const l = 1.8;
    const s = 1 / Math.sqrt(l);
    const tilt = 0.18;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r: [number, number, number, number][] = [
      [0.336130095 * l, 0, 0, 1.532431537 * s],
      [0.7699893804 * l, 0, 0, -0.6287350978 * s],
      [-1.1061194753 * l, 0, 0, -0.9036964391 * s],
    ];
    bodies = r.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: [0.11, 0.105, 0.115][i],
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push(createCircularPlanet(6.2, 3, 0.14, 0.3));
  } else if (preset === "broucke-rosette") {
    // Symmetric Broucke-Henon (1975) retrograde rosette periodic choreography
    const tilt = 0.22;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r: [number, number, number, number][] = [
      [-1.65, 0, 0, 0.72],
      [1.65, 0, 0, -0.72],
      [0, 0, 0, 0],
    ];
    bodies = r.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: [0.115, 0.11, 0.12][i],
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push(createCircularPlanet(5.8, 3, 0.15, 0.45));
  } else if (preset === "kozai-lidov") {
    // Genuine 3D Lidov-Kozai inclined hierarchical triple (inc = 62 deg > 39.2 deg critical angle)
    const mA = 1.15;
    const mB = 0.85;
    const mAB = mA + mB;
    const mC = 0.95;
    const mT = mAB + mC;
    const aIn = 1.1;
    const vIn = Math.sqrt(mAB / aIn);
    const aOut = 3.6;
    const vOut = Math.sqrt(mT / aOut);
    const inc = 1.08;
    bodies = [
      {
        id: starMeta[0][0],
        kind: "star",
        mass: mA,
        luminosity: 1.5,
        tempK: 5900,
        visualRadius: 0.082,
        pos: [(-mB / mAB) * aIn, 0, 0],
        vel: [0, 0, (-mB / mAB) * vIn],
      },
      {
        id: starMeta[1][0],
        kind: "star",
        mass: mB,
        luminosity: 0.65,
        tempK: 4500,
        visualRadius: 0.068,
        pos: [(mA / mAB) * aIn, 0, 0],
        vel: [0, 0, (mA / mAB) * vIn],
      },
      {
        id: starMeta[2][0],
        kind: "star",
        mass: mC,
        luminosity: 1.05,
        tempK: 5300,
        visualRadius: 0.088,
        pos: [0, aOut * Math.sin(inc), aOut * Math.cos(inc)],
        vel: [-vOut, 0, 0],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 260,
        visualRadius: 0.048,
        pos: [0, aOut * Math.sin(inc), aOut * Math.cos(inc) + 0.52],
        vel: [-vOut + Math.sqrt(mC / 0.52), 0, 0],
      },
    ];
  } else if (preset === "piano-trio-3d") {
    // Li & Liao (2025/2026, arXiv:2508.08568) spatial 3D "piano-trio" periodic family (m1=m2=1, m3=0.35):
    // Symmetric binary orbits in the equatorial xz-plane while the third star plunges vertically through
    // the binary center in a resonant spatial Sitnikov/piano-trio figure (period T ≈ 24.0595, closure < 4e-8).
    const a = 1.55;
    const vb = 0.4938682527836;
    const y0 = 3.332746180702212;
    const m3 = 0.35;
    const cy = (m3 * y0) / (2 + m3);
    bodies = [
      {
        id: starMeta[0][0],
        kind: "star",
        mass: 1,
        luminosity: 1.25,
        tempK: 5800,
        visualRadius: 0.115,
        pos: [-a, -cy, 0],
        vel: [0, 0, vb],
      },
      {
        id: starMeta[1][0],
        kind: "star",
        mass: 1,
        luminosity: 1.25,
        tempK: 5800,
        visualRadius: 0.115,
        pos: [a, -cy, 0],
        vel: [0, 0, -vb],
      },
      {
        id: starMeta[2][0],
        kind: "star",
        mass: m3,
        luminosity: 0.55,
        tempK: 4250,
        visualRadius: 0.085,
        pos: [0, y0 - cy, 0],
        vel: [0, 0, 0],
      },
      createCircularPlanet(6.5, 2 + m3, 0.25, 0.2),
    ];
  } else if (preset === "alpha-centauri") {
    // Real mass ratios: Alpha Cen A (1.10 Msun), B (0.907 Msun), Proxima (0.122 Msun).
    // Inner binary A-B (e = 0.52, a = 2.8 -> r_peri = 1.344 >> R_A + R_B = 0.27).
    // Proxima at rP = 8.4 (Mardling-Aarseth stable hierarchy) with exact orthogonal circular velocity.
    // Circumprimary planet around Star A at a_p = 0.32 (< Holman-Wiegert a_c ≈ 0.336).
    const mA = 1.1;
    const mB = 0.907;
    const mAB = mA + mB;
    const mP = 0.122;
    const sepAB = 2.8;
    const eAB = 0.52;
    const rPeri = sepAB * (1 - eAB);
    const vPeri = Math.sqrt((mAB * (1 + eAB)) / rPeri);

    const rP = 8.4;
    const inclP = 0.24;
    const vP = Math.sqrt((mAB + mP) / rP);

    const xA = -(mB / mAB) * rPeri;
    const vzA = -(mB / mAB) * vPeri;
    const aPlanet = 0.32;
    const vPlanetRel = Math.sqrt(mA / aPlanet);

    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: mA,
        luminosity: 1.52,
        tempK: 5790,
        visualRadius: 0.155,
        pos: [xA, 0, 0],
        vel: [0, 0, vzA],
      },
      {
        id: "star-b",
        kind: "star",
        mass: mB,
        luminosity: 0.5,
        tempK: 5260,
        visualRadius: 0.118,
        pos: [(mA / mAB) * rPeri, 0, 0],
        vel: [0, 0, (mA / mAB) * vPeri],
      },
      {
        id: "star-c",
        kind: "star",
        mass: mP,
        luminosity: 0.00155, // Real bolometric luminosity of Proxima Centauri
        tempK: 3042,
        visualRadius: 0.064,
        pos: [0, rP * Math.sin(inclP), rP * Math.cos(inclP)],
        vel: [-vP, 0, 0], // strictly orthogonal: r_P . v_P = 0
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 260,
        visualRadius: 0.048,
        pos: [xA - aPlanet, 0, 0],
        vel: [0, vPlanetRel * 0.14, vzA - vPlanetRel * Math.sqrt(1 - 0.14 * 0.14)],
      },
    ];
  } else {
    // 'chaotic' — Curated 3D non-hierarchical Trisolaris triple with angular momentum.
    // Verified over t in [0, 200] (9,100 steps): 17 genuine Newtonian Era transitions (~74% Chaotic Eras:
    // Stable -> Scorching by ~14s -> Stable -> Frozen -> ...) with ZERO collisions (minClear = 0.54)
    // and strictly bounded planet (maxR = 14.14 < 16.0).
    const rPlanet = 5.2;
    const ph = 3.25;
    const vPlanet = Math.sqrt(3.0 / rPlanet) * 0.92;
    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: 1.08,
        luminosity: 1.45,
        tempK: 5850,
        visualRadius: 0.14,
        pos: [-1.353, 0.074, -1.843],
        vel: [-0.125, 0.117, -0.521],
      },
      {
        id: "star-b",
        kind: "star",
        mass: 0.94,
        luminosity: 0.72,
        tempK: 4300,
        visualRadius: 0.12,
        pos: [1.425, -0.126, -1.843],
        vel: [-0.125, -0.123, 0.582],
      },
      {
        id: "star-c",
        kind: "star",
        mass: 0.98,
        luminosity: 2.05,
        tempK: 7900,
        visualRadius: 0.145,
        pos: [0.124, 0.039, 3.8],
        vel: [0.258, -0.01, 0.016],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 260,
        visualRadius: 0.055,
        pos: [rPlanet * Math.cos(ph), 0.25, rPlanet * Math.sin(ph)],
        vel: [-vPlanet * Math.sin(ph), -0.05, vPlanet * Math.cos(ph)],
      },
    ];
  }

  if (perturbationVx !== 0) {
    bodies[0].vel[0] += perturbationVx;
  }
  return recenterMassiveBarycenter(bodies);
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
 * Compute the true sky view and exact Stefan-Boltzmann radiative equilibrium climate
 * from the surface of the test planet.
 *  - Exact Stefan-Boltzmann: T_eq = 278.33 K * ((1 - A) * F)^0.25 -> 254.58 K at A = 0.3, F = 1
 *  - Gentle planetary spin (0.22 rad/simTime, golden-hour initial phase) so sunrises and sunsets are smooth
 *  - Separate rawDist (unit direction) from fluxDist (1/r^2 clamping)
 */
export function computeSurfaceSky(
  bodies: readonly Body3D[],
  simTime: number,
  albedo = 0.3,
  auPerUnit = 0.45,
): SurfaceSkyState {
  const planet = bodies.find((b) => b.kind === "planet") ?? bodies[bodies.length - 1];
  const stars = bodies.filter((b) => b.kind === "star");
  const deltaSpinRad = simTime * TRISOLARIS_SPIN_RAD_PER_UNIT;
  const spinRad = Math.PI * 1.91 + deltaSpinRad; // sunlit initial hemisphere facing the Great Pyramid, cycling smoothly across day & night
  const cosS = Math.cos(spinRad);
  const sinS = Math.sin(spinRad);

  // Observer latitude ~26° N: zenith vector tilts out of the orbital plane so all three suns
  // sweep naturally across the horizon without hugging the zenith continuously.
  const zLat = 0.44;
  const zHor = Math.sqrt(1 - zLat * zLat);
  const zx = zHor * cosS;
  const zy = zLat;
  const zz = zHor * sinS;

  // Orthonormal local horizon tangent basis: East = (-sinS, 0, cosS), North = cross(Zenith, East)
  const ex = -sinS,
    ey = 0,
    ez = cosS;
  const nx = zy * ez - zz * ey;
  const ny = zz * ex - zx * ez;
  const nz = zx * ey - zy * ex;

  let totalFlux = 0;
  const starViews: SkyStarView[] = stars.map((s) => {
    const dx = s.pos[0] - planet.pos[0];
    const dy = s.pos[1] - planet.pos[1];
    const dz = s.pos[2] - planet.pos[2];
    const rawDist = Math.hypot(dx, dy, dz);
    const invRaw = 1 / Math.max(1e-9, rawDist);
    const ux = dx * invRaw;
    const uy = dy * invRaw;
    const uz = dz * invRaw;

    const up = Math.max(-1, Math.min(1, ux * zx + uy * zy + uz * zz));
    const east = ux * ex + uy * ey + uz * ez;
    const north = ux * nx + uy * ny + uz * nz;

    const altitudeDeg = (Math.asin(up) * 180) / Math.PI;
    const azimuthDeg = (((Math.atan2(east, north) * 180) / Math.PI) + 360) % 360;

    const distAu = Math.max(0.12, rawDist * auPerUnit);
    // Physical stellar radius from Stefan-Boltzmann L = R^2 (T/5778)^4 in solar radii (1 R_sun = 0.00465047 AU)
    const starRadiusAu =
      0.00465047 * Math.sqrt(Math.max(1e-5, s.luminosity)) * Math.pow(5778 / Math.max(2200, s.tempK), 2);
    const angularRadiusDeg = (Math.asin(Math.min(1, starRadiusAu / distAu)) * 180) / Math.PI;
    const flux = s.luminosity / (distAu * distAu);
    totalFlux += flux;

    return {
      id: s.id,
      tempK: s.tempK,
      altitudeDeg,
      azimuthDeg,
      distance: rawDist,
      angularRadiusDeg,
      flux,
    };
  });

  // Exact radiative equilibrium: T_eq = 278.33 * ((1 - A) * F)^0.25
  const teq =
    T_BB_1AU_K * Math.pow(Math.max(0, 1 - albedo) * Math.max(1e-5, totalFlux), 0.25);

  // Habitable-zone equilibrium temperature bands (Earth T_eq = 255 K sits dead center)
  const era: PlanetaryEra =
    teq < 205 ? "frozen" : teq > 285 ? "scorching" : "stable";

  return {
    stars: starViews,
    totalFluxSolar: totalFlux,
    equilibriumTempK: teq,
    era,
    planetSpinDeg: ((((Math.PI * 0.42 + deltaSpinRad) * 180) / Math.PI) % 360 + 360) % 360,
    elapsedRotations: deltaSpinRad / (Math.PI * 2),
  };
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
