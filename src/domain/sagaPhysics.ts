/**
 * Complete 4-Book Saga Physics Domain Models (Kontur v3.0, December 2026):
 *  1. Dense QCD Nuclear Pasta & Neutron Degeneracy Pressure (Act 04 — The Droplet)
 *  2. Relativistic Photoid Impactor & SR/GR Time Dilation (Act 06 — Photoid & DX3906)
 *  3. Warp Drive Metric Shaping & Bobrick-Martire-Fuchs (2024) Energy Conditions (Act 07)
 *  4. Morris-Thorne Wormhole Throat & Pocket Universe 647 Cosmic Mass Ledger (Act 09)
 *  5. Calabi-Yau Quintic Projection & Meissner-Penrose (2025) Conformal Cyclic Cosmology (Act 10)
 */

import { integrateCosmology, type CosmologyTrack } from "./frontier";

const HBAR_SI = 1.054571817e-34; // J*s
const M_NEUTRON_KG = 1.674927498e-27; // kg
const C_SI = 299792458; // m/s
const G_SI = 6.6743e-11; // m^3/(kg*s^2)
const M_SUN_KG = 1.98847e30; // kg
const R_SUN_M = 6.957e8; // m

// Sun's uniform-sphere gravitational binding energy: U_sun = 3 G M^2 / (5 R) ≈ 2.276e41 J
export const SUN_BINDING_ENERGY_J =
  (3 * G_SI * M_SUN_KG * M_SUN_KG) / (5 * R_SUN_M);

export type NuclearPastaPhase =
  | "gnocchi"
  | "spaghetti"
  | "lasagna"
  | "anti-lasagna"
  | "uniform-core";

export interface NuclearPastaState {
  logDensityGcm3: number; // 11.0 .. 14.5
  densityGcm3: number;
  phase: NuclearPastaPhase;
  fermiPressurePa: number;
  baryonNumberDensityFm3: number;
}

/**
 * Evaluate neutron-star inner-crust nuclear pasta phase and Fermi degeneracy pressure
 * across baryon density rho = 10^(logDensityGcm3) g/cm^3.
 * Nuclear saturation density rho_0 ≈ 2.7e14 g/cm^3 (log10 ≈ 14.43, n_0 ≈ 0.16 fm^-3).
 */
export function evaluateNuclearPasta(logDensityGcm3: number): NuclearPastaState {
  const clamped = Math.max(11.0, Math.min(14.55, logDensityGcm3));
  const densityGcm3 = Math.pow(10, clamped);
  const densityKgM3 = densityGcm3 * 1000;
  const nM3 = densityKgM3 / M_NEUTRON_KG;
  const baryonNumberDensityFm3 = nM3 * 1e-45;

  // Non-relativistic degenerate neutron Fermi gas pressure P = ((3*pi^2)^(2/3) * hbar^2 / (5 m_n)) * n^(5/3)
  const fermiPressurePa =
    ((Math.pow(3 * Math.PI * Math.PI, 2 / 3) * HBAR_SI * HBAR_SI) /
      (5 * M_NEUTRON_KG)) *
    Math.pow(nM3, 5 / 3);

  let phase: NuclearPastaPhase;
  if (clamped < 13.45) phase = "gnocchi";
  else if (clamped < 13.85) phase = "spaghetti";
  else if (clamped < 14.12) phase = "lasagna";
  else if (clamped < 14.32) phase = "anti-lasagna";
  else phase = "uniform-core";

  return {
    logDensityGcm3: clamped,
    densityGcm3,
    phase,
    fermiPressurePa,
    baryonNumberDensityFm3,
  };
}

export interface PhotoidMetrics {
  speedNines: number; // beta = 1 - 10^(-speedNines), e.g., 6 -> 0.999999c
  beta: number;
  gamma: number;
  massKg: number;
  kineticEnergyJ: number;
  ratioToSunBinding: number;
  canUnbindSun: boolean;
  shipDaysPerMillionYears: number;
}

/**
 * Numerically stable Lorentz factor & relativistic kinetic energy at ultra-relativistic speeds
 * beta = 1 - delta, where delta = 10^(-speedNines).
 * Exact algebra: 1 - beta^2 = delta * (2 - delta), avoiding catastrophic float cancellation!
 */
export function computePhotoidImpact(
  massKg: number,
  speedNines: number,
): PhotoidMetrics {
  const nines = Math.max(0.5, Math.min(28, speedNines));
  const delta = Math.pow(10, -nines);
  const beta = Math.max(0, Math.min(1, 1 - delta));
  const oneMinusBetaSq = delta * (2 - delta);
  const gamma = 1 / Math.sqrt(Math.max(1e-300, oneMinusBetaSq));
  const kineticEnergyJ = (gamma - 1) * Math.max(1e-6, massKg) * C_SI * C_SI;
  const ratioToSunBinding = kineticEnergyJ / SUN_BINDING_ENERGY_J;
  const shipDaysPerMillionYears = (1e6 * 365.25) / gamma;

  return {
    speedNines: nines,
    beta,
    gamma,
    massKg,
    kineticEnergyJ,
    ratioToSunBinding,
    canUnbindSun: ratioToSunBinding >= 1.0,
    shipDaysPerMillionYears,
  };
}

export interface TimeDilationResult {
  beta: number;
  rsOverR: number; // Schwarzschild compactness r_s / r (0 in flat space, -> 1 at horizon)
  properTimeRate: number; // d_tau / d_t
  externalYearsPerShipDay: number;
  externalYearsFor12ShipDays: number;
}

/**
 * Combined SR + GR clock dilation factor d_tau / d_t = sqrt(1 - beta^2 - r_s/r).
 * Illustrates how 12 shipboard days near a reduced-c / high-gamma death-line map to millions of external years.
 */
export function computeTimeDilation(
  speedNines: number,
  rsOverR = 0,
): TimeDilationResult {
  const delta = Math.pow(10, -Math.max(0.1, Math.min(16, speedNines)));
  const beta = 1 - delta;
  const grav = Math.max(0, Math.min(0.999999999, rsOverR));
  const rad = Math.max(1e-18, delta * (2 - delta) * (1 - grav));
  const properTimeRate = Math.sqrt(rad);
  const externalYearsPerShipDay = 1 / (365.25 * properTimeRate);
  return {
    beta,
    rsOverR: grav,
    properTimeRate,
    externalYearsPerShipDay,
    externalYearsFor12ShipDays: externalYearsPerShipDay * 12,
  };
}

/**
 * Alcubierre (1994) top-hat warp shaping function f(r_s) and York expansion scalar theta(x, z).
 * Contraction ahead of the bubble (theta < 0), expansion behind (theta > 0).
 */
export function warpExpansionField(
  x: number,
  z: number,
  bubbleRadius = 1.15,
  wallSigma = 3.2,
  velocityBeta = 0.85,
): number {
  const r = Math.hypot(x, z);
  if (r < 1e-4) return 0;
  const t1 = Math.tanh(wallSigma * (r + bubbleRadius));
  const t2 = Math.tanh(wallSigma * (r - bubbleRadius));
  const denom = 2 * Math.tanh(wallSigma * bubbleRadius);
  const sech1Sq = 1 - t1 * t1;
  const sech2Sq = 1 - t2 * t2;
  const dfdr = (wallSigma * (sech1Sq - sech2Sq)) / denom;
  return velocityBeta * (x / r) * dfdr;
}

export interface WarpModelSummary {
  mode: "bobrick-2024" | "alcubierre-ftl";
  beta: number;
  satisfiesClassicalEnergyConditions: boolean;
  requiresExoticNegativeEnergy: boolean;
  noteKey: string;
}

export function classifyWarpDrive(beta: number): WarpModelSummary {
  if (beta < 1.0) {
    return {
      mode: "bobrick-2024",
      beta,
      satisfiesClassicalEnergyConditions: true,
      requiresExoticNegativeEnergy: false,
      noteKey: "subluminal-positive-energy",
    };
  }
  return {
    mode: "alcubierre-ftl",
    beta,
    satisfiesClassicalEnergyConditions: false,
    requiresExoticNegativeEnergy: true,
    noteKey: "superluminal-nec-violation",
  };
}

/**
 * Morris-Thorne traversable wormhole embedding height z(r) = 2 * sqrt(b0 * (r - b0)) for r >= b0.
 */
export function morrisThorneEmbeddingZ(r: number, throatRadius = 0.55): number {
  if (r <= throatRadius) return 0;
  return 2 * Math.sqrt(throatRadius * (r - throatRadius));
}

export interface PocketMassLedgerResult {
  massWithdrawnPct: number; // 0 .. 40% hidden in pocket universes
  effectiveOmegaM: number;
  effectiveOmegaK: number;
  track: CosmologyTrack;
  recollapsePreserved: boolean;
}

/**
 * Couple pocket-universe mass withdrawal (Mini-Universe 647) directly to a borderline
 * closed parent universe (baseline Omega_m0 = 1.48, Omega_DE = 0.16, w0 = -0.45, wa = -0.7).
 * Withdrawing too much mass drops Omega_m below the turnaround threshold -> Eternal Heat Death!
 */
export function evaluatePocketMassLedger(
  massWithdrawnPct: number,
): PocketMassLedgerResult {
  const pct = Math.max(0, Math.min(45, massWithdrawnPct));
  const baseOmegaM = 1.68;
  const effectiveOmegaM = baseOmegaM * (1 - pct / 100);
  const omegaL = 0.14;
  const track = integrateCosmology({
    omegaM: effectiveOmegaM,
    omegaL,
    w0: -0.45,
    wa: -0.75,
    h0KmSMpc: 67.4,
  });
  return {
    massWithdrawnPct: pct,
    effectiveOmegaM,
    effectiveOmegaK: track.omegaK,
    track,
    recollapsePreserved: track.fate === "recollapsing",
  };
}

/**
 * Parametric 3D projection of a Fermat Quintic Calabi-Yau 2D patch (z1^n + z2^n = 1, n=5)
 * used in string theory compactification of 10D -> 4D spacetime.
 * Returns [x, y, z] for parameters u in [-1, 1], v in [0, pi/2], branch pair (k1, k2) in 0..n-1.
 */
export function calabiYauQuinticPoint(
  u: number,
  v: number,
  k1: number,
  k2: number,
  alpha = 0.45,
  n = 5,
): [number, number, number] {
  // Complex cosh(u + i v) and sinh(u + i v)
  const cu = Math.cosh(u);
  const su = Math.sinh(u);
  const cv = Math.cos(v);
  const sv = Math.sin(v);

  // z1_base = cos(v - i u) = cos(v)cosh(u) + i sin(v)sinh(u)
  const re1 = cv * cu;
  const im1 = sv * su;
  const r1 = Math.pow(Math.hypot(re1, im1), 2 / n);
  const th1 = (2 / n) * Math.atan2(im1, re1) + (2 * Math.PI * k1) / n;
  const z1Re = r1 * Math.cos(th1);
  const z1Im = r1 * Math.sin(th1);

  // z2_base = sin(v - i u) = sin(v)cosh(u) - i cos(v)sinh(u)
  const re2 = sv * cu;
  const im2 = -cv * su;
  const r2 = Math.pow(Math.hypot(re2, im2), 2 / n);
  const th2 = (2 / n) * Math.atan2(im2, re2) + (2 * Math.PI * k2) / n;
  const z2Re = r2 * Math.cos(th2);
  const z2Im = r2 * Math.sin(th2);

  // Project C^2 = R^4 -> R^3 via mixing angle alpha
  const x = z1Re;
  const y = z2Re;
  const z = z1Im * Math.cos(alpha) + z2Im * Math.sin(alpha);
  return [x, y, z];
}

export interface CCCStageMetrics {
  progress: number; // 0 (10D early/Big Bang) .. 0.5 (3D present) .. 1.0 (Conformal Crossover -> Aeon N+1)
  effectiveDimensions: number;
  logEntropyS: number; // dimensionless entropy growth (10^88 -> 10^122 -> reset at crossover)
  conformalFactorLog10: number;
  eraKey: "high-dim" | "matter-3d" | "dark-energy-far-future" | "conformal-crossover";
}

/**
 * Conformal Cyclic Cosmology (Penrose / Meissner & Penrose 2025, arXiv:2503.24263)
 * & Baoshu 10D->3D->Aeon N+1 narrative mapping.
 */
export function evaluateCCCStage(progress01: number): CCCStageMetrics {
  const p = Math.max(0, Math.min(1, progress01));
  // Smooth dimensional narrative curve: 10D at p=0 -> 3D across p=0.25..0.75 -> conformal massless boundary at p=1
  const effectiveDimensions =
    p < 0.25
      ? 10 - (p / 0.25) * 7
      : p <= 0.85
        ? 3
        : 3 - ((p - 0.85) / 0.15) * 1.0;

  // Real cosmic entropy: ~10^88 early radiation, ~10^104 SMBHs today, ~10^122 Gibbons-Hawking horizon,
  // reset via Weyl curvature hypothesis / Hawking evaporation at conformal boundary
  const logEntropyS =
    p < 0.92
      ? 88 + 34 * Math.pow(p / 0.92, 1.4)
      : 122 - ((p - 0.92) / 0.08) * 34;

  const conformalFactorLog10 = p < 0.88 ? -6 * p : -5.28 - 18 * ((p - 0.88) / 0.12);

  const eraKey: CCCStageMetrics["eraKey"] =
    p < 0.25
      ? "high-dim"
      : p < 0.65
        ? "matter-3d"
        : p < 0.9
          ? "dark-energy-far-future"
          : "conformal-crossover";

  return {
    progress: p,
    effectiveDimensions,
    logEntropyS,
    conformalFactorLog10,
    eraKey,
  };
}
