/**
 * Trisolaris surface sky geometry, Stefan-Boltzmann radiative equilibrium climate,
 * and Earth-duration pace formatting for 3D N-body systems.
 */

import { UI_STRINGS } from "../content/uiStrings";
import { ASTRO } from "./constants";
import type { Body3D } from "./nbody3dPresets";

interface SkyStarView {
  id: string;
  tempK: number;
  altitudeDeg: number; // -90 .. +90
  azimuthDeg: number; // 0 .. 360
  distance: number;
  angularRadiusDeg: number;
  flux: number;
}

type PlanetaryEra = "frozen" | "stable" | "scorching";

export interface SurfaceSkyState {
  stars: SkyStarView[];
  totalFluxSolar: number;
  equilibriumTempK: number;
  era: PlanetaryEra;
  planetSpinDeg: number;
  elapsedRotations: number;
}

// Exact Stefan-Boltzmann blackbody temperature at 1 AU (A = 0): (1361 / (4 * sigma))^0.25 = 278.33 K -> 254.58 K at A = 0.3
const T_BB_1AU_K = Math.pow(1361 / (4 * 5.670374419e-8), 0.25);

// Single-source-of-truth Trisolaris simulation pace (~2.44x calmer than original 0.022 / 0.38)
const TRISOLARIS_STEP_DT = 0.009;
const TRISOLARIS_STEP_INTERVAL_MS = 24;
export const TRISOLARIS_UNITS_PER_SEC =
  TRISOLARIS_STEP_DT / (TRISOLARIS_STEP_INTERVAL_MS / 1000);
export const TRISOLARIS_SPIN_RAD_PER_UNIT = 0.22;
export const TRISOLARIS_BASE_DAY_SEC =
  (Math.PI * 2) / (TRISOLARIS_UNITS_PER_SEC * TRISOLARIS_SPIN_RAD_PER_UNIT);

export function formatEarthDuration(days: number, locale: "ru" | "en" | "zh-CN"): string {
  const safeDays = Math.max(0, Number.isFinite(days) ? days : 0);
  if (safeDays >= 365.25) {
    const yrs = safeDays / 365.25;
    const text = yrs >= 10 ? yrs.toFixed(1) : yrs.toFixed(2);
    return `${text} ${UI_STRINGS[locale].archAudit.yearSuffix}`;
  }
  const text = safeDays >= 10 ? Math.round(safeDays).toString() : safeDays.toFixed(1);
  return `${text} ${UI_STRINGS[locale].archAudit.daySuffix}`;
}

export function formatEarthRate(daysPerSec: number, locale: "ru" | "en" | "zh-CN"): string {
  const safe = Math.max(0, Number.isFinite(daysPerSec) ? daysPerSec : 0);
  const perSec = UI_STRINGS[locale].archAudit.perSecond;
  if (safe >= 365.25) {
    const yrs = safe / 365.25;
    const text = yrs >= 10 ? yrs.toFixed(1) : yrs.toFixed(2);
    return `${perSec} ${text}${locale === "zh-CN" ? UI_STRINGS[locale].archAudit.yearSuffix : ` ${UI_STRINGS[locale].archAudit.yearSuffix}`}`;
  }
  const text = safe >= 10 ? Math.round(safe).toString() : safe.toFixed(1);
  return `${perSec} ${text}${locale === "zh-CN" ? UI_STRINGS[locale].archAudit.daySuffix : ` ${UI_STRINGS[locale].archAudit.daySuffix}`}`;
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
    // Physical stellar radius from Stefan-Boltzmann L = R^2 (T/5772)^4 in solar radii (IAU 2015 Res. B3; 1 R_sun = 0.00465047 AU)
    const starRadiusAu =
      0.00465047 *
      Math.sqrt(Math.max(1e-5, s.luminosity)) *
      Math.pow(ASTRO.SOLAR_TEFF_K / Math.max(2200, s.tempK), 2);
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
