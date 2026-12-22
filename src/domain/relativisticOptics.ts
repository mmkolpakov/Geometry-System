/**
 * Relativistic light optics, Black Domain refractive-horizon geometry,
 * and Hapke (1986/2012) shadow-hiding regolith opposition surge.
 *
 * Pure zero-Three.js domain math shared between unit verification and
 * shader calibration (Act 01 Hapke regolith; Act 07 relativistic aberration & Black Domain).
 */

export const SPEED_OF_LIGHT_KM_S = 299_792.458;
export const EARTH_THIRD_COSMIC_VELOCITY_KM_S = 16.7;
export const MAX_OPTICAL_BETA = 0.96;

export type Vec3Tuple = readonly [number, number, number];

export interface BlackDomainOpticsMetrics {
  localLightSpeedKmS: number;
  refractiveIndexN: number;
  criticalAngleRad: number;
  criticalAngleDeg: number;
  /** Fraction of the outgoing hemisphere (2*pi sr): Omega_cone / (2*pi) = 1 - cos(theta_c). */
  hemisphereEscapeFraction: number;
  /** Fraction of the full 4*pi sphere: Omega_cone / (4*pi) = (1 - cos(theta_c)) / 2. */
  fullSphereEscapeFraction: number;
}

/**
 * Exact special-relativistic Lorentz null 4-vector aberration of an incoming
 * starlight direction `dir` (unit vector from observer to star in the rest frame)
 * for an observer moving at velocity `beta * velDir` (0 <= beta < 1).
 *
 * Forward stars bunch toward `velDir` (headlight effect), preserving ||d'|| = 1
 * without trigonometric singularities.
 */
export function aberrateDirection(
  dir: Vec3Tuple,
  velDir: Vec3Tuple,
  betaRaw: number,
): [number, number, number] {
  const beta = Math.max(-MAX_OPTICAL_BETA, Math.min(MAX_OPTICAL_BETA, betaRaw));
  const dLen = Math.hypot(dir[0], dir[1], dir[2]);
  const vLen = Math.hypot(velDir[0], velDir[1], velDir[2]);
  if (dLen < 1e-12 || vLen < 1e-12) return [1, 0, 0];
  const dx = dir[0] / dLen;
  const dy = dir[1] / dLen;
  const dz = dir[2] / dLen;
  if (Math.abs(beta) < 1e-9) return [dx, dy, dz];

  const vx = velDir[0] / vLen;
  const vy = velDir[1] / vLen;
  const vz = velDir[2] / vLen;

  const cosTheta = dx * vx + dy * vy + dz * vz;
  const invGamma = Math.sqrt(Math.max(1e-12, 1 - beta * beta));
  const denom = Math.max(1e-9, 1 + beta * cosTheta);

  const parScale = cosTheta + beta;
  const perpX = dx - cosTheta * vx;
  const perpY = dy - cosTheta * vy;
  const perpZ = dz - cosTheta * vz;

  const ox = (parScale * vx + invGamma * perpX) / denom;
  const oy = (parScale * vy + invGamma * perpY) / denom;
  const oz = (parScale * vz + invGamma * perpZ) / denom;
  const oLen = Math.hypot(ox, oy, oz) || 1;
  return [ox / oLen, oy / oLen, oz / oLen];
}

/**
 * Exact relativistic Doppler factor D = nu' / nu = gamma * (1 + beta * cosThetaRest)
 * for a star at rest-frame angle theta from `velDir`, honoring signed `beta`
 * (positive: boost along +velDir; negative: inverse boost along -velDir).
 * Ahead (cosTheta = +1, beta > 0): D = sqrt((1 + beta)/(1 - beta)) > 1 (blueshift).
 * Astern (cosTheta = -1, beta > 0): D = sqrt((1 - beta)/(1 + beta)) < 1 (redshift).
 */
export function relativisticDopplerFactor(cosThetaRest: number, betaRaw: number): number {
  const beta = Math.max(-MAX_OPTICAL_BETA, Math.min(MAX_OPTICAL_BETA, betaRaw));
  if (Math.abs(beta) < 1e-9) return 1;
  const c = Math.max(-1, Math.min(1, cosThetaRest));
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  return gamma * (1 + beta * c);
}

/**
 * Maps Act 07 warp slider `warpBeta` (which extends into FTL beta >= 1)
 * onto a smooth, bounded optical aberration speed beta_opt in [0, 0.92]
 * so the starfield headlight effect remains physically crisp without a gamma singularity.
 */
export function warpOpticalBeta(warpMode: boolean, warpBeta: number): number {
  if (!warpMode) return 0;
  const raw = Math.abs(warpBeta);
  if (!Number.isFinite(raw) || raw < 0.005) return 0;
  return Math.min(0.92, raw * 0.88);
}

/**
 * Book III Black Domain optical shell metrics for a reduced vacuum light speed `c_local`.
 * At c_local = 16.7 km/s (Earth-surface third cosmic velocity), effective refractive
 * contrast n = c / c_local ≈ 17,952 traps virtually all oblique light via Total Internal Reflection.
 */
export function blackDomainOptics(
  localLightSpeedKmS: number = EARTH_THIRD_COSMIC_VELOCITY_KM_S,
): BlackDomainOpticsMetrics {
  const cLoc = Math.max(0.1, Math.min(SPEED_OF_LIGHT_KM_S, localLightSpeedKmS));
  const n = SPEED_OF_LIGHT_KM_S / cLoc;
  const sinThetaC = Math.min(1, 1 / n);
  const criticalAngleRad = Math.asin(sinThetaC);
  const hemisphereEscapeFraction = 1 - Math.cos(criticalAngleRad);
  return {
    localLightSpeedKmS: cLoc,
    refractiveIndexN: n,
    criticalAngleRad,
    criticalAngleDeg: (criticalAngleRad * 180) / Math.PI,
    hemisphereEscapeFraction,
    fullSphereEscapeFraction: hemisphereEscapeFraction * 0.5,
  };
}

/**
 * Hapke (1986, 2012) Shadow-Hiding Opposition Effect (SHOE):
 *   B_SH(alpha) = B0 / (1 + tan(alpha / 2) / h)
 * Peaks cleanly at zero phase angle (cosPhase = 1 -> alpha = 0 -> B0) and decays
 * steeply over 5–15 deg for porous airless regolith (Moon, Mercury, Pluto, asteroids).
 */
export function hapkeOppositionSurge(
  cosPhase: number,
  b0 = 0.62,
  h = 0.085,
): number {
  const alpha = Math.acos(Math.max(-1, Math.min(1, cosPhase)));
  const halfA = Math.min(alpha * 0.5, 1.54);
  return b0 / (1 + Math.tan(halfA) / Math.max(0.01, h));
}
