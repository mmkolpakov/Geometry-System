import {
  Body as AstronomyBody,
  GeoMoon,
  HelioVector,
  JupiterMoons,
  RotateVector,
  Rotation_EQJ_ECL,
  Vector,
} from "astronomy-engine";
import { ASTRO } from "./constants";
import { solveEccentricAnomaly } from "./kepler";

export type SystemId = "solar";

export interface SystemBody {
  id: string;
  name: string;
  kind: "star" | "planet";
  color: string;
  radiusKm?: number;
  semimajorAu?: number;
  periodYears?: number;
}

export type SystemVector = { x: number; y: number; z: number };

export interface PositionedBody extends SystemBody {
  position: SystemVector;
}

export interface SystemSnapshot {
  time: number;
  bodies: PositionedBody[];
  halted: boolean;
  reason?: string;
}

export const SYSTEM_DURATION: Record<SystemId, number> = {
  solar: 450,
};

/** Official IAU / MPC confirmed moon counts as of Dec 2026. */
export const PLANET_MOON_COUNTS_2026: Record<string, number> = {
  mercury: 0,
  venus: 0,
  earth: 1,
  mars: 2,
  jupiter: 101,
  saturn: 285,
  uranus: 29,
  neptune: 16,
  pluto: 5,
};

export function solarDate(years: number): Date {
  if (!Number.isFinite(years))
    throw new RangeError("Solar time (years) must be finite.");
  return new Date(ASTRO.J2000_MS + years * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY);
}

/** JPL fitted J2000 semimajor axes, sidereal periods (Julian years), mean radii (km). */
const planets = [
  ["mercury", "Mercury", "#b8b0a3", 0.38709927, 0.2408467, 2439.4],
  ["venus", "Venus", "#e5b97f", 0.72333566, 0.61519726, 6051.8],
  ["earth", "Earth", "#62a7e8", 1.00000261, 1.0000174, 6371.0084],
  ["mars", "Mars", "#da7956", 1.52371034, 1.8808476, 3389.5],
  ["jupiter", "Jupiter", "#d6b592", 5.202887, 11.862615, 69911],
  ["saturn", "Saturn", "#edce8f", 9.53667594, 29.447498, 58232],
  ["uranus", "Uranus", "#8edadd", 19.18916464, 84.016846, 25362],
  ["neptune", "Neptune", "#587ce8", 30.06992276, 164.79132, 24622],
] as const;

const astronomyBodies = [
  AstronomyBody.Sun,
  AstronomyBody.Mercury,
  AstronomyBody.Venus,
  AstronomyBody.Earth,
  AstronomyBody.Mars,
  AstronomyBody.Jupiter,
  AstronomyBody.Saturn,
  AstronomyBody.Uranus,
  AstronomyBody.Neptune,
];

const equatorialToEcliptic = Rotation_EQJ_ECL();

function solarPosition(index: number, years: number): SystemVector {
  const v = RotateVector(
    equatorialToEcliptic,
    HelioVector(astronomyBodies[index], years * ASTRO.JULIAN_YEAR_DAYS),
  );
  return { x: v.x, y: v.y, z: v.z };
}

/** Exact VSOP87/JPL Pluto heliocentric ecliptic J2000 coordinates in AU. */
export function plutoPositionAu(years: number): SystemVector {
  const v = RotateVector(
    equatorialToEcliptic,
    HelioVector(AstronomyBody.Pluto, years * ASTRO.JULIAN_YEAR_DAYS),
  );
  return { x: v.x, y: v.y, z: v.z };
}

export function plutoTrailAu(): SystemVector[] {
  // Pluto period ~247.94 Julian years
  return Array.from({ length: 241 }, (_, i) =>
    plutoPositionAu((247.94 * i) / 240),
  );
}

/** Exact geocentric ecliptic position of Earth's Moon in AU. */
export function earthMoonPositionAu(years: number): SystemVector {
  const v = RotateVector(
    equatorialToEcliptic,
    GeoMoon(years * ASTRO.JULIAN_YEAR_DAYS),
  );
  return { x: v.x, y: v.y, z: v.z };
}

/** Exact Jovicentric ecliptic offsets (in AU) of Io, Europa, Ganymede & Callisto in 1:2:4 Laplace resonance. */
export function galileanMoonsAu(years: number): {
  io: SystemVector;
  europa: SystemVector;
  ganymede: SystemVector;
  callisto: SystemVector;
} {
  const jm = JupiterMoons(years * ASTRO.JULIAN_YEAR_DAYS);
  const rotSV = (sv: { x: number; y: number; z: number; t: typeof jm.io.t }): SystemVector => {
    const v = RotateVector(equatorialToEcliptic, new Vector(sv.x, sv.y, sv.z, sv.t));
    return { x: v.x, y: v.y, z: v.z };
  };
  return {
    io: rotSV(jm.io),
    europa: rotSV(jm.europa),
    ganymede: rotSV(jm.ganymede),
    callisto: rotSV(jm.callisto),
  };
}

export interface MoonKeplerSpec {
  id: string;
  parentId: string;
  periodDays: number; // Negative = retrograde
  inclinationDeg: number; // Relative to ecliptic
  raanDeg: number;
  raanRateDegPerYr?: number; // Secular nodal precession (deg/Julian year) relative to Laplace plane
  meanAnomalyJ2000Deg: number;
}

/** Major non-Galilean planetary moons using real J2000 sidereal periods, inclinations & nodal precession. */
export const MAJOR_KEPLER_MOONS: readonly MoonKeplerSpec[] = [
  { id: "phobos", parentId: "mars", periodDays: 0.31891, inclinationDeg: 26.0, raanDeg: 47.0, raanRateDegPerYr: -158.8, meanAnomalyJ2000Deg: 90 },
  { id: "deimos", parentId: "mars", periodDays: 1.26244, inclinationDeg: 27.6, raanDeg: 47.0, raanRateDegPerYr: -6.58, meanAnomalyJ2000Deg: 210 },
  { id: "enceladus", parentId: "saturn", periodDays: 1.37022, inclinationDeg: 26.73, raanDeg: 169.5, meanAnomalyJ2000Deg: 65 },
  { id: "rhea", parentId: "saturn", periodDays: 4.51821, inclinationDeg: 26.9, raanDeg: 169.5, meanAnomalyJ2000Deg: 175 },
  { id: "titan", parentId: "saturn", periodDays: 15.94542, inclinationDeg: 26.7, raanDeg: 169.5, meanAnomalyJ2000Deg: 300 },
  { id: "iapetus", parentId: "saturn", periodDays: 79.3215, inclinationDeg: 17.28, raanDeg: 140.0, raanRateDegPerYr: -0.11, meanAnomalyJ2000Deg: 22 },
  // Uranus has 97.77 deg axial tilt -> regular moons orbit nearly perpendicular to ecliptic
  { id: "titania", parentId: "uranus", periodDays: 8.70623, inclinationDeg: 97.8, raanDeg: 167.0, meanAnomalyJ2000Deg: 50 },
  { id: "oberon", parentId: "uranus", periodDays: 13.46324, inclinationDeg: 97.8, raanDeg: 167.0, meanAnomalyJ2000Deg: 220 },
  // Triton orbits Neptune retrograde at 156.87 deg ecliptic inclination (680-yr nodal precession)
  { id: "triton", parentId: "neptune", periodDays: -5.87685, inclinationDeg: 156.87, raanDeg: 220.0, raanRateDegPerYr: -0.53, meanAnomalyJ2000Deg: 135 },
  // Charon binary partner around Pluto at ~119.6 deg obliquity
  { id: "charon", parentId: "pluto", periodDays: 6.38723, inclinationDeg: 119.6, raanDeg: 223.0, meanAnomalyJ2000Deg: 45 },
];

/** Evaluates a unit direction vector in ecliptic coordinates for a Keplerian moon spec at `years`. */
export function majorMoonUnitDirectionEcl(
  spec: MoonKeplerSpec,
  years: number,
): SystemVector {
  const days = years * ASTRO.JULIAN_YEAR_DAYS;
  const deg2rad = Math.PI / 180;
  const phase =
    spec.meanAnomalyJ2000Deg * deg2rad +
    (2 * Math.PI * days) / spec.periodDays;
  const i = spec.inclinationDeg * deg2rad;
  const om = (spec.raanDeg + (spec.raanRateDegPerYr ?? 0) * years) * deg2rad;
  const xp = Math.cos(phase);
  const yp = Math.sin(phase);
  const cosO = Math.cos(om);
  const sinO = Math.sin(om);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);
  return {
    x: cosO * xp - sinO * cosI * yp,
    y: sinO * xp + cosO * cosI * yp,
    z: sinI * yp,
  };
}

export interface MinorBodyKeplerSpec {
  id: string;
  aAu: number;
  e: number;
  iDeg: number;
  omDeg: number;
  wDeg: number;
  m0Deg: number;
  periodDays: number;
}

/** Propagates any bound heliocentric ellipse (dwarf planet, asteroid, comet, solar probe) from J2000 elements. */
export function heliocentricKeplerPositionAu(
  spec: MinorBodyKeplerSpec,
  years: number,
): SystemVector {
  const days = years * ASTRO.JULIAN_YEAR_DAYS;
  const deg = Math.PI / 180;
  const i = spec.iDeg * deg;
  const om = spec.omDeg * deg;
  const w = spec.wDeg * deg;
  const m = spec.m0Deg * deg + (2 * Math.PI * days) / spec.periodDays;
  const E = solveEccentricAnomaly(m, spec.e);
  const xp = spec.aAu * (Math.cos(E) - spec.e);
  const yp = spec.aAu * Math.sqrt(Math.max(1e-6, 1 - spec.e * spec.e)) * Math.sin(E);
  const cO = Math.cos(om), sO = Math.sin(om);
  const cW = Math.cos(w), sW = Math.sin(w);
  const cI = Math.cos(i), sI = Math.sin(i);
  return {
    x: (cO * cW - sO * sW * cI) * xp + (-cO * sW - sO * cW * cI) * yp,
    y: (sO * cW + cO * sW * cI) * xp + (-sO * sW + cO * cW * cI) * yp,
    z: sW * sI * xp + cW * sI * yp,
  };
}

const CERES_SPEC: MinorBodyKeplerSpec = {
  id: "ceres",
  aAu: 2.7675,
  e: 0.0758,
  iDeg: 10.593,
  omDeg: 80.329,
  wDeg: 73.597,
  m0Deg: 95.989,
  periodDays: 1681.63,
};

export const MINOR_BODY_SPECS: readonly MinorBodyKeplerSpec[] = [
  { id: "vesta", aAu: 2.3618, e: 0.0887, iDeg: 7.142, omDeg: 103.85, wDeg: 151.2, m0Deg: 205.5, periodDays: 1325.75 },
  { id: "pallas", aAu: 2.773, e: 0.2305, iDeg: 34.837, omDeg: 173.08, wDeg: 310.05, m0Deg: 40.6, periodDays: 1686.4 },
];

export const COMET_SPECS: readonly MinorBodyKeplerSpec[] = [
  // 1P/Halley (q = 0.586 AU, Q = 35.08 AU, i = 162.26 deg retrograde; last perihelion 1986-02-09 -> next July 2061)
  { id: "halley", aAu: 17.834, e: 0.9671, iDeg: 162.26, omDeg: 58.42, wDeg: 111.33, m0Deg: 66.4, periodDays: 27510 },
  // 67P/Churyumov-Gerasimenko (q = 1.243 AU, Q = 5.68 AU, Jupiter-family; perihelion 2021-11-02)
  { id: "churyumov", aAu: 3.463, e: 0.641, iDeg: 7.04, omDeg: 50.15, wDeg: 12.78, m0Deg: 219.5, periodDays: 2353 },
  // 2P/Encke (q = 0.336 AU, Q = 4.09 AU, P = 3.30 yr; perihelion Feb 2027 — blazing in inner Solar System Dec 2026!)
  { id: "encke", aAu: 2.215, e: 0.8483, iDeg: 11.78, omDeg: 334.57, wDeg: 186.54, m0Deg: 281.6, periodDays: 1204.5 },
  // C/2023 A3 (Tsuchinshan-ATLAS high-eccentricity inner-system visitor; perihelion Sept 2024, outbound beyond Jupiter Dec 2026)
  { id: "tsuchinshan", aAu: 14.5, e: 0.973, iDeg: 139.1, omDeg: 21.56, wDeg: 308.49, m0Deg: 198.8, periodDays: 20180 },
];

export const PARKER_PROBE_SPEC: MinorBodyKeplerSpec = {
  id: "parker",
  aAu: 0.388,
  e: 0.881,
  iDeg: 3.39,
  omDeg: 118.2,
  wDeg: 165.0,
  m0Deg: 54.0,
  periodDays: 88.2,
};

export const JUPITER_SEMI_MAJOR_AU = 5.204;
export const NEPTUNE_SEMI_MAJOR_AU = 30.07;

export interface KirkwoodGapSpec {
  ratio: string;
  p: number;
  q: number;
  centerAu: number;
  halfWidthAu: number;
}

/** Major mean-motion resonances a(p:q) = a_J * (q / p)^(2/3) cleared by Jupiter perturbations. */
export const JUPITER_KIRKWOOD_GAPS_AU: readonly KirkwoodGapSpec[] = [
  { ratio: "4:1", p: 4, q: 1, centerAu: JUPITER_SEMI_MAJOR_AU * Math.pow(1 / 4, 2 / 3), halfWidthAu: 0.044 },
  { ratio: "3:1", p: 3, q: 1, centerAu: JUPITER_SEMI_MAJOR_AU * Math.pow(1 / 3, 2 / 3), halfWidthAu: 0.046 },
  { ratio: "5:2", p: 5, q: 2, centerAu: JUPITER_SEMI_MAJOR_AU * Math.pow(2 / 5, 2 / 3), halfWidthAu: 0.036 },
  { ratio: "7:3", p: 7, q: 3, centerAu: JUPITER_SEMI_MAJOR_AU * Math.pow(3 / 7, 2 / 3), halfWidthAu: 0.026 },
  { ratio: "2:1", p: 2, q: 1, centerAu: JUPITER_SEMI_MAJOR_AU * Math.pow(1 / 2, 2 / 3), halfWidthAu: 0.052 },
];

/** Hilda 3:2 interior resonance (three corotating aphelion vertices at Jupiter lambda +/- 120 deg). */
export const HILDA_SEMI_MAJOR_AU = JUPITER_SEMI_MAJOR_AU * Math.pow(2 / 3, 2 / 3);

/** Plutino 3:2 interior Neptune resonance (~39.4 AU). */
export const PLUTINO_SEMI_MAJOR_AU = NEPTUNE_SEMI_MAJOR_AU * Math.pow(3 / 2, 2 / 3);

const MAIN_BELT_ANNULAR_BANDS: readonly [number, number][] = [
  [JUPITER_KIRKWOOD_GAPS_AU[0].centerAu + JUPITER_KIRKWOOD_GAPS_AU[0].halfWidthAu, JUPITER_KIRKWOOD_GAPS_AU[1].centerAu - JUPITER_KIRKWOOD_GAPS_AU[1].halfWidthAu],
  [JUPITER_KIRKWOOD_GAPS_AU[1].centerAu + JUPITER_KIRKWOOD_GAPS_AU[1].halfWidthAu, JUPITER_KIRKWOOD_GAPS_AU[2].centerAu - JUPITER_KIRKWOOD_GAPS_AU[2].halfWidthAu],
  [JUPITER_KIRKWOOD_GAPS_AU[2].centerAu + JUPITER_KIRKWOOD_GAPS_AU[2].halfWidthAu, JUPITER_KIRKWOOD_GAPS_AU[3].centerAu - JUPITER_KIRKWOOD_GAPS_AU[3].halfWidthAu],
  [JUPITER_KIRKWOOD_GAPS_AU[3].centerAu + JUPITER_KIRKWOOD_GAPS_AU[3].halfWidthAu, JUPITER_KIRKWOOD_GAPS_AU[4].centerAu - JUPITER_KIRKWOOD_GAPS_AU[4].halfWidthAu],
];

const BAND_AREA_WEIGHTS = MAIN_BELT_ANNULAR_BANDS.map(([a0, a1]) => a1 * a1 - a0 * a0);
const TOTAL_BELT_AREA = BAND_AREA_WEIGHTS.reduce((s, w) => s + w, 0);

export function isInsideKirkwoodGap(aAu: number): boolean {
  for (const gap of JUPITER_KIRKWOOD_GAPS_AU) {
    if (Math.abs(aAu - gap.centerAu) < gap.halfWidthAu - 1e-9) return true;
  }
  return false;
}

/** Area-weighted semi-major axis sampling between the 4:1..2:1 Kirkwood gaps (strictly gap-free). */
export function sampleMainBeltSemiMajorAu(uArea: number): number {
  const u = Math.max(0, Math.min(0.9999999, uArea));
  let targetArea = u * TOTAL_BELT_AREA;
  for (let i = 0; i < MAIN_BELT_ANNULAR_BANDS.length; i++) {
    const w = BAND_AREA_WEIGHTS[i];
    if (targetArea <= w || i === MAIN_BELT_ANNULAR_BANDS.length - 1) {
      const [a0, a1] = MAIN_BELT_ANNULAR_BANDS[i];
      const frac = Math.max(0, Math.min(1, targetArea / Math.max(1e-9, w)));
      return Math.sqrt(a0 * a0 + frac * (a1 * a1 - a0 * a0));
    }
    targetArea -= w;
  }
  return 2.65;
}

/** 1 Ceres heliocentric ecliptic position in AU (J2000 mean Keplerian orbit in the main belt). */
export function ceresPositionAu(years: number): SystemVector {
  return heliocentricKeplerPositionAu(CERES_SPEC, years);
}

export const SYSTEM_BODIES: Record<SystemId, readonly SystemBody[]> = {
  solar: [
    {
      id: "sun",
      name: "Sun",
      kind: "star",
      color: "#ffd36d",
      radiusKm: 695700,
    },
    ...planets.map(([id, name, color, semimajorAu, periodYears, radiusKm]) => ({
      id,
      name,
      color,
      semimajorAu,
      periodYears,
      radiusKm,
      kind: "planet" as const,
    })),
  ],
};

export interface EphemerisProbeInput {
  epoch: string;
  positionAu: SystemVector;
  velocityAuDay: SystemVector;
}

export interface PropagatedProbeState {
  positionAu: SystemVector;
  distanceAu: number;
  lightHours: number;
}

/** Shared linear velocity propagation around JPL Horizons epoch for hyperbolic escape probes (Voyager 1/2, New Horizons). */
export function propagateDeepSpaceProbe(
  probe: EphemerisProbeInput,
  solarYears: number,
): PropagatedProbeState {
  const epochMs = Date.parse(probe.epoch);
  const currentMs =
    ASTRO.J2000_MS + solarYears * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY;
  const dtDays =
    (currentMs - (Number.isFinite(epochMs) ? epochMs : ASTRO.J2000_MS)) /
    ASTRO.MS_PER_DAY;
  const x = probe.positionAu.x + probe.velocityAuDay.x * dtDays;
  const y = probe.positionAu.y + probe.velocityAuDay.y * dtDays;
  const z = probe.positionAu.z + probe.velocityAuDay.z * dtDays;
  const distanceAu = Math.hypot(x, y, z);
  return {
    positionAu: { x, y, z },
    distanceAu,
    lightHours: distanceAu / ASTRO.AU_PER_LIGHT_HOUR,
  };
}

const MU_SUN_AU3_DAY2 = 2.959122082855911e-4;

/**
 * Propagates bound heliocentric spacecraft (Tesla Roadster, Europa Clipper cruise) along their exact
 * osculating 2-body Keplerian ellipse around the Sun from a Horizons (r, v) epoch state vector.
 */
export function propagateOsculatingHeliocentric(
  probe: EphemerisProbeInput,
  solarYears: number,
): PropagatedProbeState {
  const r0 = probe.positionAu;
  const v0 = probe.velocityAuDay;
  const rMag = Math.hypot(r0.x, r0.y, r0.z);
  const vSq = v0.x * v0.x + v0.y * v0.y + v0.z * v0.z;
  const invA = 2 / Math.max(1e-6, rMag) - vSq / MU_SUN_AU3_DAY2;

  // Fallback to linear if unbound / hyperbolic
  if (invA <= 1e-4) {
    return propagateDeepSpaceProbe(probe, solarYears);
  }

  const a = 1 / invA;
  const hVec = {
    x: r0.y * v0.z - r0.z * v0.y,
    y: r0.z * v0.x - r0.x * v0.z,
    z: r0.x * v0.y - r0.y * v0.x,
  };
  const hMag = Math.hypot(hVec.x, hVec.y, hVec.z);
  if (hMag < 1e-8) return propagateDeepSpaceProbe(probe, solarYears);

  const rdota = r0.x * v0.x + r0.y * v0.y + r0.z * v0.z;
  const eVec = {
    x: (vSq / MU_SUN_AU3_DAY2 - 1 / rMag) * r0.x - (rdota / MU_SUN_AU3_DAY2) * v0.x,
    y: (vSq / MU_SUN_AU3_DAY2 - 1 / rMag) * r0.y - (rdota / MU_SUN_AU3_DAY2) * v0.y,
    z: (vSq / MU_SUN_AU3_DAY2 - 1 / rMag) * r0.z - (rdota / MU_SUN_AU3_DAY2) * v0.z,
  };
  const e = Math.hypot(eVec.x, eVec.y, eVec.z);
  // Fall back to linear propagation for invalid or nearly parabolic/hyperbolic states
  if (!Number.isFinite(e) || e >= 0.995) {
    return propagateDeepSpaceProbe(probe, solarYears);
  }

  // Perifocal basis P (toward perihelion), W (angular momentum), Q = W x P
  const wHat = { x: hVec.x / hMag, y: hVec.y / hMag, z: hVec.z / hMag };
  const pHat =
    e > 1e-6
      ? { x: eVec.x / e, y: eVec.y / e, z: eVec.z / e }
      : { x: r0.x / rMag, y: r0.y / rMag, z: r0.z / rMag };
  const qHat = {
    x: wHat.y * pHat.z - wHat.z * pHat.y,
    y: wHat.z * pHat.x - wHat.x * pHat.z,
    z: wHat.x * pHat.y - wHat.y * pHat.x,
  };

  // Initial eccentric anomaly E0 & mean anomaly M0 at probe.epoch
  const cosE0 = (1 - rMag / a) / Math.max(1e-6, e);
  const sinE0 = rdota / Math.max(1e-6, e * Math.sqrt(MU_SUN_AU3_DAY2 * a));
  const E0 = Math.atan2(sinE0, cosE0);
  const M0 = E0 - e * Math.sin(E0);

  const n = Math.sqrt(MU_SUN_AU3_DAY2 / (a * a * a));
  const epochMs = Date.parse(probe.epoch);
  const currentMs =
    ASTRO.J2000_MS + solarYears * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY;
  const dtDays =
    (currentMs - (Number.isFinite(epochMs) ? epochMs : ASTRO.J2000_MS)) /
    ASTRO.MS_PER_DAY;

  const E = solveEccentricAnomaly(M0 + n * dtDays, e);
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);

  const x = xp * pHat.x + yp * qHat.x;
  const y = xp * pHat.y + yp * qHat.y;
  const z = xp * pHat.z + yp * qHat.z;
  const distanceAu = Math.hypot(x, y, z);
  return {
    positionAu: { x, y, z },
    distanceAu,
    lightHours: distanceAu / ASTRO.AU_PER_LIGHT_HOUR,
  };
}

/** Raw physical coordinates: AU/Julian years for solar ephemeris. */
export function systemSnapshot(id: SystemId, time: number): SystemSnapshot {
  if (!Number.isFinite(time))
    throw new RangeError("Solar time (years) must be finite.");
  const bounded = Math.max(0, Math.min(SYSTEM_DURATION[id], time));
  return {
    time: bounded,
    halted: false,
    bodies: SYSTEM_BODIES.solar.map((body, i) => ({
      ...body,
      position: solarPosition(i, bounded),
    })),
  };
}

/** Whole paths for scene orientation; display compression belongs only in the renderer. */
export function systemTrails(
  _id: SystemId,
): { id: string; points: SystemVector[] }[] {
  return SYSTEM_BODIES.solar.slice(1).map((body, index) => ({
    id: body.id,
    points: Array.from({ length: 361 }, (_, i) =>
      solarPosition(index + 1, (body.periodYears! * i) / 360),
    ),
  }));
}
