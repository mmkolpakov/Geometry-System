/**
 * Saga Physics Domain Models for Ephemeris Observatory (December 2026):
 *  1. Dense QCD Nuclear Pasta & Relativistic Electron/Neutron Degeneracy EOS (Act 04 — The Droplet)
 *  2. Relativistic Photoid Impactor & SR/GR Local-Shell Time Dilation (Act 06 — Photoid & DX3906)
 *  3. Warp Drive Metric Shaping & Bobrick-Martire-Fuchs (2024) vs Alcubierre (1994) Energy Conditions (Act 07)
 *  4. Morris-Thorne Wormhole Throat & Pocket Universe 647 Cosmic Mass Ledger (Act 09)
 *  5. Calabi-Yau Quintic Projection & Meissner-Penrose (2025) Conformal Cyclic Cosmology (Act 10)
 */

import { integrateCosmology, type CosmologyTrack } from "./frontier";
import { ASTRO, SI } from "./constants";

const HBAR_SI = SI.HBAR;
const M_NEUTRON_KG = SI.M_NEUTRON;
const M_ELECTRON_KG = SI.M_ELECTRON;
const C_SI = SI.C;
const G_SI = SI.G;
const M_SUN_KG = ASTRO.M_SUN_KG;
const R_SUN_M = ASTRO.R_SUN_M;

// Sun's uniform-sphere gravitational binding energy lower bound: U_sun = 3 G M^2 / (5 R) ≈ 2.276e41 J
// (An n=3 solar polytrope is 2.5x higher, ~5.69e41 J; a centrally condensed standard solar model reaches ~6.8e41 J.)
export const SUN_BINDING_ENERGY_J =
  (3 * G_SI * M_SUN_KG * M_SUN_KG) / (5 * R_SUN_M);

export type NuclearPastaPhase =
  | "gnocchi"
  | "spaghetti"
  | "lasagna"
  | "anti-lasagna"
  | "uniform-core";

export interface NuclearPastaState {
  logDensityGcm3: number; // 11.0 .. 14.55
  densityGcm3: number;
  phase: NuclearPastaPhase;
  fermiPressurePa: number;
  baryonNumberDensityFm3: number;
}

/**
 * Exact zero-temperature relativistic ideal Fermi gas pressure (Chandrasekhar 1935):
 *   P(x) = (m^4 c^5 / (24 pi^2 hbar^3)) * [ x (2x^2 - 3) sqrt(1 + x^2) + 3 asinh(x) ]
 * where x = p_F / (m c) = hbar (3 pi^2 n)^(1/3) / (m c).
 */
function relativisticFermiPressurePa(nM3: number, massKg: number): number {
  if (nM3 <= 0) return 0;
  const pF = HBAR_SI * Math.cbrt(3 * Math.PI * Math.PI * nM3);
  const x = pF / (massKg * C_SI);
  const prefactor =
    (Math.pow(massKg, 4) * Math.pow(C_SI, 5)) /
    (24 * Math.PI * Math.PI * Math.pow(HBAR_SI, 3));
  // Use series expansion for small x to prevent catastrophic cancellation in [x(2x^2-3)sqrt(1+x^2)+3asinh(x)]
  if (x < 0.05) {
    const x5 = Math.pow(x, 5);
    return prefactor * ((8 / 5) * x5 - (4 / 7) * x5 * x * x);
  }
  const f = x * (2 * x * x - 3) * Math.sqrt(1 + x * x) + 3 * Math.asinh(x);
  return prefactor * Math.max(0, f);
}

/**
 * Evaluate neutron-star crust nuclear pasta phase and **ideal** relativistic Fermi degeneracy
 * pressure baseline (P_e + P_n, prior to strong-force nuclear symmetry-energy E_sym(n)
 * corrections) across baryon density rho = 10^(logDensityGcm3) g/cm^3.
 * Below neutron drip (rho_drip ≈ 4.3e11 g/cm^3, log10 ≈ 11.63), pressure is dominated by
 * ultra-relativistic degenerate electrons (Y_e ≈ 0.42); above drip, dripped free neutrons
 * progressively dominate up to the crust-core transition n_t ≈ 0.08 fm^-3 (log10 ≈ 14.12).
 * Note: "anti-lasagna" is the internal key for inverted nuclear pasta morphologies
 * (perforated slabs / waffle / Swiss-cheese holes) preceding uniform nuclear matter.
 */
export function evaluateNuclearPasta(logDensityGcm3: number): NuclearPastaState {
  const clamped = Math.max(11.0, Math.min(14.55, logDensityGcm3));
  const densityGcm3 = Math.pow(10, clamped);
  const densityKgM3 = densityGcm3 * 1000;
  const nM3 = densityKgM3 / M_NEUTRON_KG;
  const baryonNumberDensityFm3 = nM3 * 1e-45;

  // Smooth neutron-drip transition for free neutron fraction X_n and electron fraction Y_e
  const dripTransition = Math.max(0, Math.min(1, (clamped - 11.63) / 1.4));
  const ye = 0.42 * (1 - dripTransition) + 0.05 * dripTransition;
  const xn = dripTransition * (1 - ye);

  const pElectron = relativisticFermiPressurePa(nM3 * ye, M_ELECTRON_KG);
  const pNeutron = relativisticFermiPressurePa(nM3 * xn, M_NEUTRON_KG);
  const fermiPressurePa = pElectron + pNeutron;

  // Sub-saturation nuclear pasta window (Caplan & Horowitz 2017; n_t ≈ 0.08 fm^-3 -> log10 ≈ 14.12)
  let phase: NuclearPastaPhase;
  if (clamped < 13.68) phase = "gnocchi";
  else if (clamped < 13.86) phase = "spaghetti";
  else if (clamped < 14.0) phase = "lasagna";
  else if (clamped < 14.12) phase = "anti-lasagna";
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
  energyExceedsBindingLowerBound: boolean;
}

export interface PhotoidPresetSpec {
  readonly massExp: number;
  readonly speedNines: number;
}

/**
 * Canonical star-unbinding photoid preset:
 * m = 10^18 kg (~31 km iron-nickel mass), beta = 1 - 10^(-14) =>
 * gamma ~= 7.071e6, E_k ~= 6.355e41 J ~= 2.79 * U_sun (uniform-sphere lower bound).
 */
export const PHOTOID_CANONICAL_STRIKE: PhotoidPresetSpec = {
  massExp: 18,
  speedNines: 14,
};

/**
 * Explicit sub-critical educational preset (E_k / U_sun ~= 0.028 < 1.0):
 * same 10^18 kg mass at 10 nines — star survives impact cleanly.
 */
export const PHOTOID_SUBCRITICAL_PRESET: PhotoidPresetSpec = {
  massExp: 18,
  speedNines: 10,
};

/**
 * Numerically stable Lorentz factor & relativistic kinetic energy at ultra-relativistic speeds
 * beta = 1 - delta, where delta = 10^(-speedNines).
 * Exact algebra: 1 - beta^2 = delta * (2 - delta), avoiding catastrophic float cancellation.
 *
 * Scientific boundary: U_sun = 3 G M_sun^2 / (5 R_sun) is a uniform-sphere energetic lower bound;
 * real hydrodynamic disruption also depends on energy coupling efficiency eta < 1.
 */
export function computePhotoidImpact(
  massKg: number,
  speedNines: number,
): PhotoidMetrics {
  const safeNines = Number.isFinite(speedNines)
    ? speedNines
    : PHOTOID_CANONICAL_STRIKE.speedNines;
  const nines = Math.max(0.5, Math.min(28, safeNines));
  const safeMass = Math.max(1e-6, Number.isFinite(massKg) ? massKg : 1);
  const delta = Math.pow(10, -nines);
  const beta = Math.max(0, Math.min(1, 1 - delta));
  const oneMinusBetaSq = delta * (2 - delta);
  const gamma = 1 / Math.sqrt(Math.max(1e-300, oneMinusBetaSq));
  const kineticEnergyJ = (gamma - 1) * safeMass * C_SI * C_SI;
  const ratioToSunBinding = kineticEnergyJ / SUN_BINDING_ENERGY_J;

  return {
    speedNines: nines,
    beta,
    gamma,
    massKg: safeMass,
    kineticEnergyJ,
    ratioToSunBinding,
    energyExceedsBindingLowerBound: ratioToSunBinding >= 1.0,
  };
}

/**
 * Authoritative exponent-to-kilogram bridge so UI, scenes, audio, and diagnostics
 * never pass a log10 exponent directly where massKg is expected.
 */
export function computePhotoidImpactFromExponent(
  massExp: number,
  speedNines: number,
): PhotoidMetrics {
  const safeExp = Number.isFinite(massExp)
    ? Math.max(-6, Math.min(40, massExp))
    : PHOTOID_CANONICAL_STRIKE.massExp;
  return computePhotoidImpact(Math.pow(10, safeExp), speedNines);
}

export interface TimeDilationResult {
  beta: number;
  rsOverR: number; // Schwarzschild compactness r_s / r (0 in flat space, -> 1 at horizon)
  properTimeRate: number; // d_tau / d_t
  externalYearsPerShipDay: number;
  externalYearsFor12ShipDays: number;
}

/**
 * Exact combined SR + Schwarzschild GR clock dilation factor for local shell velocity beta_loc:
 *   d_tau / d_t = sqrt((1 - r_s / r) * (1 - beta_loc^2))
 *               = sqrt((1 - r_s / r) * delta * (2 - delta)),  delta = 1 - beta_loc.
 * Exact for arbitrary motion directions in Schwarzschild spacetime.
 */
export function computeTimeDilation(
  speedNines: number,
  rsOverR = 0,
): TimeDilationResult {
  const nines = Math.max(0.1, Math.min(28, speedNines));
  const delta = Math.pow(10, -nines);
  const beta = 1 - delta;
  const grav = Math.max(0, Math.min(0.999999999, rsOverR));
  const rad = Math.max(1e-300, delta * (2 - delta) * (1 - grav));
  const properTimeRate = Math.sqrt(rad);
  const externalYearsPerShipDay = 1 / (ASTRO.JULIAN_YEAR_DAYS * properTimeRate);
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
 * Note: Alcubierre's shift profile itself violates WEC/NEC for all |beta| > 0;
 * subluminal classical-energy-condition warp shells (Bobrick-Martire 2021; Fuchs et al. 2024)
 * require a distinct positive-ADM-mass spherical shell geometry at constant |beta| < 1.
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
}

/**
 * Classify the *kinematic* warp speed regime:
 *   - |beta| < 1 identifies the subluminal regime in which positive-energy shell metrics
 *     are known to exist (Bobrick–Martire 2021; Fuchs et al. 2024, arXiv:2405.02709).
 *   - |beta| >= 1 enters the superluminal regime requiring exotic negative energy (NEC violation).
 * Note: `warpExpansionField` above renders the illustrative Alcubierre York scalar theta,
 * which itself violates WEC/NEC for all beta != 0; this helper does NOT evaluate T_{mu nu}
 * of the Alcubierre shift profile.
 */
export function classifyWarpDrive(beta: number): WarpModelSummary {
  const absBeta = Math.abs(beta);
  if (absBeta < 1.0) {
    return {
      mode: "bobrick-2024",
      beta,
      satisfiesClassicalEnergyConditions: true,
      requiresExoticNegativeEnergy: false,
    };
  }
  return {
    mode: "alcubierre-ftl",
    beta,
    satisfiesClassicalEnergyConditions: false,
    requiresExoticNegativeEnergy: true,
  };
}

/**
 * Morris-Thorne traversable wormhole embedding height z(r) = 2 * sqrt(b0 * (r - b0)) for r >= b0.
 */
export function morrisThorneEmbeddingZ(r: number, throatRadius = 0.55): number {
  if (r <= throatRadius) return 0;
  return 2 * Math.sqrt(throatRadius * (r - throatRadius));
}

export const OBSERVABLE_UNIVERSE_MATTER_MASS_KG = 1.5e53;
export const POCKET_ECOSPHERE_MASS_KG = 5.0;
export const BILLION_POCKET_ECOSPHERE_MASS_KG = POCKET_ECOSPHERE_MASS_KG * 1e9;
export const BILLION_POCKET_ECOSPHERE_DELTA_OMEGA =
  BILLION_POCKET_ECOSPHERE_MASS_KG / OBSERVABLE_UNIVERSE_MATTER_MASS_KG;

export interface FiveKgDeficitMetrics {
  ecosphereMassKg: number;
  observableUniverseMassKg: number;
  deltaOmegaFraction: number;
}

/**
 * Computes the dimensionless cosmic mass-density deficit introduced by retaining
 * Cheng Xin's 5-kg sealed ecological sphere inside Mini-Universe No. 647 relative to
 * the ~1.5e53 kg total matter mass inside the observable horizon.
 */
export function evaluateFiveKgDeficit(
  ecosphereMassKg: number = POCKET_ECOSPHERE_MASS_KG,
): FiveKgDeficitMetrics {
  const m = Math.max(0, Number.isFinite(ecosphereMassKg) ? ecosphereMassKg : POCKET_ECOSPHERE_MASS_KG);
  return {
    ecosphereMassKg: m,
    observableUniverseMassKg: OBSERVABLE_UNIVERSE_MATTER_MASS_KG,
    deltaOmegaFraction: m / OBSERVABLE_UNIVERSE_MATTER_MASS_KG,
  };
}

const SUPERSCRIPT_DIGITS: Readonly<Record<string, string>> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "-": "⁻", "+": "",
};

/** Formats a dimensionless ΔΩ fraction (e.g. 3.333e-53) as "3.33×10⁻⁵³" directly from numeric state. */
export function formatDeltaOmegaScientific(deltaOmega: number, digits = 2): string {
  if (!Number.isFinite(deltaOmega) || deltaOmega <= 0) return "0";
  const [mantissa, rawExp] = deltaOmega.toExponential(digits).split("e");
  const expNum = Number.parseInt(rawExp ?? "0", 10);
  const expSup = String(expNum)
    .split("")
    .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
    .join("");
  return `${mantissa}×10${expSup}`;
}

const DEFAULT_FIVE_KG_DEFICIT = evaluateFiveKgDeficit(POCKET_ECOSPHERE_MASS_KG);

export interface PocketMassLedgerResult {
  massWithdrawnPct: number; // 0 .. 45% hidden in pocket universes
  effectiveOmegaM: number;
  effectiveOmegaK: number;
  ecosphereMassKg: number;
  ecosphereDeltaOmega: number;
  track: CosmologyTrack;
  recollapsePreserved: boolean;
}

/**
 * Couple pocket-universe mass withdrawal (Mini-Universe 647) directly to a borderline
 * closed parent universe (baseline Omega_m0 = 1.28, Omega_DE = 0).
 * Withdrawing > ~21.9% mass drops Omega_tot below Omega_crit = 1 -> Eternal coasting expansion!
 */
export function evaluatePocketMassLedger(
  massWithdrawnPct: number,
): PocketMassLedgerResult {
  const pct = Math.max(0, Math.min(45, massWithdrawnPct));
  const baseOmegaM = 1.28;
  const effectiveOmegaM = baseOmegaM * (1 - pct / 100);
  const omegaL = 0;
  const eco = DEFAULT_FIVE_KG_DEFICIT;
  const track = integrateCosmology({
    omegaM: effectiveOmegaM,
    omegaL,
    w0: -1.0,
    wa: 0.0,
    h0KmSMpc: 67.4,
  });
  return {
    massWithdrawnPct: pct,
    effectiveOmegaM,
    effectiveOmegaK: track.omegaK,
    ecosphereMassKg: eco.ecosphereMassKg,
    ecosphereDeltaOmega: eco.deltaOmegaFraction,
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
  const pt4 = calabiYauQuinticPoint4D(u, v, k1, k2, alpha, 0, n);
  return [pt4[0], pt4[1], pt4[2]];
}

/**
 * 4D holomorphic embedding of a Fermat Quintic Calabi-Yau 2D patch (z1^n + z2^n = 1, n=5)
 * across all n^2 = 25 branches (k1, k2 in 0..n-1), returning [x, y, z, wHidden] so the
 * hidden 4th coordinate drives analytical surface coloring without losing topological continuity.
 */
export function calabiYauQuinticPoint4D(
  u: number,
  v: number,
  k1: number,
  k2: number,
  alpha = 0.45,
  beta = 0.0,
  n = 5,
  out?: [number, number, number, number],
): [number, number, number, number] {
  const cu = Math.cosh(u);
  const su = Math.sinh(u);
  const cv = Math.cos(v);
  const sv = Math.sin(v);

  const re1 = cv * cu;
  const im1 = sv * su;
  const r1 = Math.pow(Math.hypot(re1, im1), 2 / n);
  const th1 = (2 / n) * Math.atan2(im1, re1) + (2 * Math.PI * k1) / n;
  const z1Re = r1 * Math.cos(th1);
  const z1Im = r1 * Math.sin(th1);

  const re2 = sv * cu;
  const im2 = -cv * su;
  const r2 = Math.pow(Math.hypot(re2, im2), 2 / n);
  const th2 = (2 / n) * Math.atan2(im2, re2) + (2 * Math.PI * k2) / n;
  const z2Re = r2 * Math.cos(th2);
  const z2Im = r2 * Math.sin(th2);

  const x = z1Re;
  const y = z2Re;
  const z = z1Im * Math.cos(alpha) + z2Im * Math.sin(alpha);
  const wHidden =
    z1Im * Math.cos(beta) -
    z2Im * Math.sin(alpha) * 0.65 +
    (z1Re - z2Re) * 0.25 * Math.sin(alpha + beta);
  if (out) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    out[3] = wHidden;
    return out;
  }
  return [x, y, z, wHidden];
}

export interface CCCStageMetrics {
  progress: number; // 0 (10D early/Big Bang) .. 0.5 (3D present) .. 1.0 (Conformal Crossover -> Aeon N+1)
  effectiveDimensions: number;
  logEntropyS: number; // dimensionless entropy growth (10^88 -> 10^122 -> reset at crossover)
  eraKey: "high-dim" | "matter-3d" | "dark-energy-far-future" | "conformal-crossover";
}

/**
 * Conformal Cyclic Cosmology (Penrose / Meissner & Penrose 2025, arXiv:2503.24263)
 * & Baoshu 10D->3D->Aeon N+1 narrative mapping.
 * Note: In 4D CCC, the future conformal boundary I^+ is a 3D spacelike hypersurface,
 * so effective spatial dimension stays 3 at the crossover (not 2D).
 */
export function evaluateCCCStage(progress01: number): CCCStageMetrics {
  const p = Math.max(0, Math.min(1, progress01));
  const effectiveDimensions = p < 0.25 ? 10 - (p / 0.25) * 7 : 3;

  // Thermodynamic entropy increases monotonically across the aeon (10^88 -> 10^122 k_B) and resets discontinuously
  // only at the Penrose conformal crossover boundary (p >= 0.96) when black-hole evaporation removes Weyl degrees of freedom.
  const logEntropyS =
    p < 0.96
      ? 88 + 34 * Math.pow(p / 0.96, 1.4)
      : 88;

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
    eraKey,
  };
}
