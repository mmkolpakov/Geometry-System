import {
  Body as AstronomyBody,
  GeoMoon,
  HelioVector,
  JupiterMoons,
  RotateVector,
  Rotation_EQJ_ECL,
  Vector,
} from "astronomy-engine";
import { ASTRO, SOLAR_ERA_DEFAULT_YEARS, SOLAR_ERA_RANGES } from "./constants";
import { solveEccentricAnomaly } from "./kepler";
import {
  getPlanetMoonCounts,
  SOLAR_SYSTEM_PRESET,
  type PlanetBodyPreset,
  type StarSystemPresetV1,
} from "../data/starSystems";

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

interface PositionedBody extends SystemBody {
  position: SystemVector;
}

export interface SystemSnapshot {
  time: number;
  bodies: PositionedBody[];
  halted: boolean;
  reason?: string;
}

export const SYSTEM_DURATION: Record<SystemId, number> = {
  solar: SOLAR_SYSTEM_PRESET.durationYears,
};

/** Official IAU / MPC confirmed moon counts derived from solar-j2000.v1.json (Dec 2026). */
export const PLANET_MOON_COUNTS_2026: Record<string, number> = getPlanetMoonCounts(SOLAR_SYSTEM_PRESET);

export function solarDate(years: number): Date {
  if (!Number.isFinite(years))
    throw new RangeError("Solar time (years) must be finite.");
  return new Date(ASTRO.J2000_MS + years * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY);
}

/** Some Julian anniversaries of J2000 fall on December 31 of the preceding UTC year. */
export function solarYearsForCalendarYear(year: number): number {
  if (year === 2026) return SOLAR_ERA_DEFAULT_YEARS["real-2026"];
  const years = year - 2000;
  return solarDate(years).getUTCFullYear() < year ? years + 1 / ASTRO.JULIAN_YEAR_DAYS : years;
}

const VSOP87_BODY_MAP: Readonly<Record<string, AstronomyBody>> = {
  sun: AstronomyBody.Sun,
  mercury: AstronomyBody.Mercury,
  venus: AstronomyBody.Venus,
  earth: AstronomyBody.Earth,
  mars: AstronomyBody.Mars,
  jupiter: AstronomyBody.Jupiter,
  saturn: AstronomyBody.Saturn,
  uranus: AstronomyBody.Uranus,
  neptune: AstronomyBody.Neptune,
  pluto: AstronomyBody.Pluto,
};

const equatorialToEcliptic = Rotation_EQJ_ECL();

function vsop87PositionAu(bodyId: string, years: number): SystemVector | null {
  const astroBody = VSOP87_BODY_MAP[bodyId];
  if (astroBody === undefined) return null;
  const v = RotateVector(
    equatorialToEcliptic,
    HelioVector(astroBody, years * ASTRO.JULIAN_YEAR_DAYS),
  );
  return { x: v.x, y: v.y, z: v.z };
}

function keplerPlanetPositionAu(planet: PlanetBodyPreset, years: number): SystemVector {
  return heliocentricKeplerPositionAu(
    {
      id: planet.id,
      aAu: planet.semimajorAu,
      e: planet.eccentricity,
      iDeg: planet.inclinationDeg,
      omDeg: planet.kepler?.omDeg ?? 0,
      wDeg: planet.kepler?.wDeg ?? 0,
      m0Deg: planet.kepler?.m0Deg ?? (planet.canonicalPhaseRad * 180) / Math.PI,
      periodDays: planet.periodYears * ASTRO.JULIAN_YEAR_DAYS,
    },
    years,
  );
}

function resolvePlanetPositionAu(
  planet: PlanetBodyPreset,
  preset: StarSystemPresetV1,
  years: number,
): SystemVector {
  if (preset.propagator === "vsop87-hybrid" && planet.ephemerisSource === "vsop87") {
    const exact = vsop87PositionAu(planet.id, years);
    if (exact) return exact;
  }
  return keplerPlanetPositionAu(planet, years);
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

/** Major non-Galilean planetary moons derived from solar-j2000.v1.json (real J2000 sidereal periods & nodal precession). */
export const MAJOR_KEPLER_MOONS: readonly MoonKeplerSpec[] = SOLAR_SYSTEM_PRESET.moons
  .filter((m) => m.ephemerisSource === "kepler" && m.kepler !== undefined)
  .map((m) => ({
    id: m.id,
    parentId: m.parentId,
    periodDays: m.kepler!.periodDays,
    inclinationDeg: m.kepler!.inclinationDeg,
    raanDeg: m.kepler!.raanDeg,
    ...(m.kepler!.raanRateDegPerYr !== undefined
      ? { raanRateDegPerYr: m.kepler!.raanRateDegPerYr }
      : {}),
    meanAnomalyJ2000Deg: m.kepler!.meanAnomalyJ2000Deg,
  }));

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
  out: SystemVector = { x: 0, y: 0, z: 0 },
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
  out.x = (cO * cW - sO * sW * cI) * xp + (-cO * sW - sO * cW * cI) * yp;
  out.y = (sO * cW + cO * sW * cI) * xp + (-sO * sW + cO * cW * cI) * yp;
  out.z = sW * sI * xp + cW * sI * yp;
  return out;
}

const CERES_SPEC: MinorBodyKeplerSpec = (() => {
  const found = SOLAR_SYSTEM_PRESET.minorBodies.find((b) => b.id === "ceres");
  if (!found) throw new Error("solar-j2000.v1.json missing required ceres minorBody entry");
  return found;
})();

export const MINOR_BODY_SPECS: readonly MinorBodyKeplerSpec[] =
  SOLAR_SYSTEM_PRESET.minorBodies.filter((b) => b.id !== "ceres");

export const COMET_SPECS: readonly MinorBodyKeplerSpec[] = SOLAR_SYSTEM_PRESET.comets;

export const PARKER_PROBE_SPEC: MinorBodyKeplerSpec = (() => {
  const found = SOLAR_SYSTEM_PRESET.probes.find((p) => p.id === "parker");
  if (!found) throw new Error("solar-j2000.v1.json missing required parker probe entry");
  return found;
})();

const JUPITER_SEMI_MAJOR_AU = SOLAR_SYSTEM_PRESET.belts?.mainBeltHostSemiMajorAu ?? 5.204;
const NEPTUNE_SEMI_MAJOR_AU = SOLAR_SYSTEM_PRESET.belts?.outerHostSemiMajorAu ?? 30.07;

export interface KirkwoodGapSpec {
  ratio: string;
  p: number;
  q: number;
  centerAu: number;
  halfWidthAu: number;
}

/** Major mean-motion resonances a(p:q) = a_J * (q / p)^(2/3) derived from solar-j2000.v1.json. */
export const JUPITER_KIRKWOOD_GAPS_AU: readonly KirkwoodGapSpec[] = (
  SOLAR_SYSTEM_PRESET.belts?.kirkwoodResonances ?? []
).map((r) => ({
  ratio: r.ratio,
  p: r.p,
  q: r.q,
  centerAu: JUPITER_SEMI_MAJOR_AU * Math.pow(r.q / r.p, 2 / 3),
  halfWidthAu: r.halfWidthAu,
}));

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

/** Build the normalized star + major-planet body list from any StarSystemPresetV1. */
function buildPresetSystemBodies(preset: StarSystemPresetV1): SystemBody[] {
  const starBodies: SystemBody[] = preset.stars.map((s) => ({
    id: s.id,
    name: s.name,
    kind: "star" as const,
    color: s.color,
    radiusKm: s.radiusKm,
  }));
  const planetBodies: SystemBody[] = preset.planets
    .filter((p) => p.category === "major")
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: "planet" as const,
      color: p.color,
      semimajorAu: p.semimajorAu,
      periodYears: p.periodYears,
      radiusKm: p.radiusKm,
    }));
  return [...starBodies, ...planetBodies];
}

export const SYSTEM_BODIES: Record<SystemId, readonly SystemBody[]> = {
  solar: buildPresetSystemBodies(SOLAR_SYSTEM_PRESET),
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
  out?: PropagatedProbeState,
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
  return writeProbe(x, y, z, out);
}

function writeProbe(x: number, y: number, z: number, out?: PropagatedProbeState): PropagatedProbeState {
  out ??= { positionAu: { x, y, z }, distanceAu: 0, lightHours: 0 };
  out.positionAu.x = x;
  out.positionAu.y = y;
  out.positionAu.z = z;
  out.distanceAu = Math.hypot(x, y, z);
  out.lightHours = out.distanceAu / ASTRO.AU_PER_LIGHT_HOUR;
  return out;
}

const MU_SUN_AU3_DAY2 = 2.959122082855911e-4;

/**
 * Propagates bound heliocentric spacecraft (Tesla Roadster, Europa Clipper cruise) along their exact
 * osculating 2-body Keplerian ellipse around the Sun from a Horizons (r, v) epoch state vector.
 */
export function propagateOsculatingHeliocentric(
  probe: EphemerisProbeInput,
  solarYears: number,
  out?: PropagatedProbeState,
): PropagatedProbeState {
  const r0 = probe.positionAu;
  const v0 = probe.velocityAuDay;
  const rMag = Math.hypot(r0.x, r0.y, r0.z);
  const vSq = v0.x * v0.x + v0.y * v0.y + v0.z * v0.z;
  const invA = 2 / Math.max(1e-6, rMag) - vSq / MU_SUN_AU3_DAY2;

  // Fallback to linear if unbound / hyperbolic
  if (invA <= 1e-4) {
    return propagateDeepSpaceProbe(probe, solarYears, out);
  }

  const a = 1 / invA;
  const hx = r0.y * v0.z - r0.z * v0.y;
  const hy = r0.z * v0.x - r0.x * v0.z;
  const hz = r0.x * v0.y - r0.y * v0.x;
  const hMag = Math.hypot(hx, hy, hz);
  if (hMag < 1e-8) return propagateDeepSpaceProbe(probe, solarYears, out);

  const rdota = r0.x * v0.x + r0.y * v0.y + r0.z * v0.z;
  const radial = vSq / MU_SUN_AU3_DAY2 - 1 / rMag;
  const tangent = rdota / MU_SUN_AU3_DAY2;
  const ex = radial * r0.x - tangent * v0.x;
  const ey = radial * r0.y - tangent * v0.y;
  const ez = radial * r0.z - tangent * v0.z;
  const e = Math.hypot(ex, ey, ez);
  // Fall back to linear propagation for invalid or nearly parabolic/hyperbolic states
  if (!Number.isFinite(e) || e >= 0.995) {
    return propagateDeepSpaceProbe(probe, solarYears, out);
  }

  // Perifocal basis P (toward perihelion, or r0 for near-circular orbits), W (angular momentum), Q = W x P
  const isCircular = e <= 1e-11;
  const px = isCircular ? r0.x / rMag : ex / e;
  const py = isCircular ? r0.y / rMag : ey / e;
  const pz = isCircular ? r0.z / rMag : ez / e;
  const qx = (hy * pz - hz * py) / hMag;
  const qy = (hz * px - hx * pz) / hMag;
  const qz = (hx * py - hy * px) / hMag;

  const n = Math.sqrt(MU_SUN_AU3_DAY2 / (a * a * a));
  const epochMs = Date.parse(probe.epoch);
  const currentMs =
    ASTRO.J2000_MS + solarYears * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY;
  const dtDays =
    (currentMs - (Number.isFinite(epochMs) ? epochMs : ASTRO.J2000_MS)) /
    ASTRO.MS_PER_DAY;

  let xp: number;
  let yp: number;
  if (isCircular) {
    const M = n * dtDays;
    xp = rMag * Math.cos(M);
    yp = rMag * Math.sin(M);
  } else {
    // Project r0 directly into the (P, Q) perifocal frame so E0 cancels any O(1e-16/e) P-basis noise
    const sqrt1mE2 = Math.sqrt(1 - e * e);
    const xp0 = r0.x * px + r0.y * py + r0.z * pz;
    const yp0 = r0.x * qx + r0.y * qy + r0.z * qz;
    const E0 = Math.atan2(yp0 / (a * sqrt1mE2), xp0 / a + e);
    const M0 = E0 - e * Math.sin(E0);
    const E = solveEccentricAnomaly(M0 + n * dtDays, e);
    xp = a * (Math.cos(E) - e);
    yp = a * sqrt1mE2 * Math.sin(E);
  }

  const x = xp * px + yp * qx;
  const y = xp * py + yp * qy;
  const z = xp * pz + yp * qz;
  return writeProbe(x, y, z, out);
}

/** Universal star-system snapshot evaluator working identically for solar-j2000, TRAPPIST-1, Alpha Cen, or user presets. */
export function evaluateStarSystemSnapshot(
  preset: StarSystemPresetV1,
  timeYears: number,
): SystemSnapshot {
  if (!Number.isFinite(timeYears))
    throw new RangeError("System time (years) must be finite.");
  const start = preset === SOLAR_SYSTEM_PRESET ? SOLAR_ERA_RANGES["real-2026"][0] : 0;
  const bounded = Math.max(start, Math.min(preset.durationYears, timeYears));
  const starBodies: PositionedBody[] = preset.stars.map((s) => ({
    id: s.id,
    name: s.name,
    kind: "star" as const,
    color: s.color,
    radiusKm: s.radiusKm,
    position:
      preset.propagator === "vsop87-hybrid"
        ? (vsop87PositionAu(s.id, bounded) ?? { x: 0, y: 0, z: 0 })
        : { x: 0, y: 0, z: 0 },
  }));
  const planetBodies: PositionedBody[] = preset.planets
    .filter((p) => p.category === "major")
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: "planet" as const,
      color: p.color,
      semimajorAu: p.semimajorAu,
      periodYears: p.periodYears,
      radiusKm: p.radiusKm,
      position: resolvePlanetPositionAu(p, preset, bounded),
    }));
  return {
    time: bounded,
    halted: false,
    bodies: [...starBodies, ...planetBodies],
  };
}

/** Universal closed orbital trail generator for any StarSystemPresetV1. */
export function evaluateStarSystemTrails(
  preset: StarSystemPresetV1,
  steps = 360,
): { id: string; points: SystemVector[] }[] {
  return preset.planets
    .filter((p) => p.category === "major")
    .map((p) => ({
      id: p.id,
      points: Array.from({ length: steps + 1 }, (_, i) =>
        resolvePlanetPositionAu(p, preset, (p.periodYears * i) / steps),
      ),
    }));
}

/** Raw physical coordinates: AU/Julian years for solar ephemeris (backed by solar-j2000.v1.json). */
export function systemSnapshot(_id: SystemId, time: number): SystemSnapshot {
  return evaluateStarSystemSnapshot(SOLAR_SYSTEM_PRESET, time);
}

/** Whole paths for scene orientation; display compression belongs only in the renderer. */
export function systemTrails(
  _id: SystemId,
): { id: string; points: SystemVector[] }[] {
  return evaluateStarSystemTrails(SOLAR_SYSTEM_PRESET, 360);
}
