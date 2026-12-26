/**
 * Authoritative SI, astronomical, and observatory constants for Ephemeris (Dec 2026).
 * Single source of truth shared across physics, ephemeris, geometry, and HUD layers.
 */

export const SI = {
  G: 6.6743e-11, // m^3 / (kg * s^2)
  C: 299_792_458, // m / s
  HBAR: 1.054571817e-34, // J * s
  M_NEUTRON: 1.674927498e-27, // kg
  M_ELECTRON: 9.1093837015e-31, // kg
} as const;

export const ASTRO = {
  AU_KM: 149_597_870.7,
  AU_M: 149_597_870_700,
  LY_M: 9.4607304725808e15,
  M_SUN_KG: 1.98847e30,
  R_SUN_M: 6.957e8,
  M_JUP_KG: 1.89813e27,
  /** IAU 2015 Resolution B3 nominal solar effective temperature */
  SOLAR_TEFF_K: 5772,
  JULIAN_YEAR_DAYS: 365.25,
  MS_PER_DAY: 86_400_000,
  /** c * 3600 s / AU_m = 299792458 * 3600 / 149597870700 */
  AU_PER_LIGHT_HOUR: 7.2143597,
  /** Alpha Centauri AB distance (Kervella et al. 2016 / Akeson et al. 2021 VLTI/ALMA parallax 750.81 mas) */
  ALPHA_CEN_DISTANCE_LY: 4.344,
  GAIA_CATALOG_COUNT: 18_657,
  J2000_ISO: "2000-01-01T12:00:00Z",
  J2000_MS: Date.parse("2000-01-01T12:00:00Z"),
  /** Exact Julian years from J2000.0 to 2026-12-14T00:00Z (JD 2461388.5): 9843.5 / 365.25 ≈ 26.950034 */
  SOLAR_DEFAULT_YEARS: 9843.5 / 365.25,
  /** Canonical Crisis Era Year 205 (2208 CE — Doomsday Battle near Jupiter) */
  SOLAR_CRISIS_YEARS: 208.5,
  /** Canonical Bunker Era Year 35 (2368 CE — gas-giant shadow space cities before 2D Foil) */
  SOLAR_BUNKER_YEARS: 368.5,
} as const;

export const SOLAR_ERA_DEFAULT_YEARS = {
  "real-2026": ASTRO.SOLAR_DEFAULT_YEARS,
  "crisis-deterrence": ASTRO.SOLAR_CRISIS_YEARS,
  "bunker-era": ASTRO.SOLAR_BUNKER_YEARS,
} as const;

export const SOLAR_ERA_RANGES = {
  "real-2026": [-43, 70],
  "crisis-deterrence": [70, 270],
  "bunker-era": [270, 450],
} as const;

/** Maps J2000-relative solarYears to the canonical Solar System era. */
export function solarEraForYears(
  years: number,
): keyof typeof SOLAR_ERA_DEFAULT_YEARS {
  if (years < 70) return "real-2026";
  if (years < 270) return "crisis-deterrence";
  return "bunker-era";
}

export const DEGREES_PER_RADIAN = 180 / Math.PI;
