/**
 * Pure zero-Three.js / zero-React Star-System Preset Registry (ephemeris.star-system.v1).
 *
 * Treats the Solar System (`solar-j2000.v1.json`) as a first-class declarative preset
 * alongside exoplanet systems (`trappist-1`, `alpha-cen-ab`) and user-imported bundles,
 * eliminating scattered hardcoded planetary/moon/comet/spin constants across domain & engine.
 */

import solarJ2000Raw from "./star-systems/solar-j2000.v1.json" with { type: "json" };
import trappist1Raw from "./star-systems/trappist-1.v1.json" with { type: "json" };
import alphaCenAbRaw from "./star-systems/alpha-cen-ab.v1.json" with { type: "json" };

export type StarSystemPropagator = "vsop87-hybrid" | "kepler";
export type PlanetEphemerisSource = "vsop87" | "kepler";
export type MoonEphemerisSource = "elp2000" | "galilean" | "kepler";

export interface LocalizedStarSystemName {
  ru: string;
  en: string;
  "zh-CN": string;
}

export interface ScaleLawPreset {
  physicalAuScale: number;
  overviewBase: number;
  overviewLogCoeff: number;
  overviewLogScale: number;
  starPhysicalRadius: number;
}

export interface BodyVisualPreset {
  overviewRadius: number;
  physicalRadius: number;
  obliquityDeg: number;
  poleInclinationDeg?: number;
  poleRaanDeg: number;
  poleDirectionOverride?: [number, number, number];
  texFile?: string;
  normalFile?: string;
  isGas?: boolean;
  roughness: number;
  atmo?: {
    radiusMult: number;
    rgb: [number, number, number];
    intensity: number;
  };
}

export interface StarBodyPreset {
  id: string;
  name: string;
  color: string;
  tempK: number;
  massSolar: number;
  luminositySolar: number;
  radiusKm: number;
  visual: BodyVisualPreset;
}

export interface PlanetKeplerAngles {
  omDeg: number;
  wDeg: number;
  m0Deg: number;
}

export interface PlanetBodyPreset {
  id: string;
  name: string;
  category: "major" | "dwarf";
  ephemerisSource: PlanetEphemerisSource;
  color: string;
  semimajorAu: number;
  eccentricity: number;
  inclinationDeg: number;
  periodYears: number;
  radiusKm: number;
  /** Signed rotation rate relative to Earth (+1.0 prograde, negative = retrograde). */
  spinRateEarth: number;
  confirmedMoonCount: number;
  canonicalPhaseRad: number;
  kepler?: PlanetKeplerAngles;
  visual: BodyVisualPreset;
}

export interface MoonKeplerParamsPreset {
  periodDays: number;
  inclinationDeg: number;
  raanDeg: number;
  raanRateDegPerYr?: number;
  meanAnomalyJ2000Deg: number;
}

export interface MoonVisualPreset {
  texFile: string;
  normalFile?: string;
  radius: number;
  physicalRadius: number;
  orbitRadius: number;
  physicalOrbitRadius: number;
  physicalAu: number;
  hazeColor?: [number, number, number];
}

export interface MoonBodyPreset {
  id: string;
  parentId: string;
  ephemerisSource: MoonEphemerisSource;
  kepler?: MoonKeplerParamsPreset;
  visual: MoonVisualPreset;
}

export interface MinorBodyPreset {
  id: string;
  role?: "dwarf" | "asteroid";
  aAu: number;
  e: number;
  iDeg: number;
  omDeg: number;
  wDeg: number;
  m0Deg: number;
  periodDays: number;
}

export interface KirkwoodResonancePreset {
  ratio: string;
  p: number;
  q: number;
  halfWidthAu: number;
}

export interface BeltsPreset {
  mainBeltHostSemiMajorAu: number;
  outerHostSemiMajorAu: number;
  kirkwoodResonances: KirkwoodResonancePreset[];
}

export interface SystemFramePresetEntry {
  bodyId?: string;
  pos: [number, number, number];
  target: [number, number, number];
  physicalOffset: number;
  overviewOffset: number;
}

export type SystemFramePresetId = "inner" | "earth" | "outer" | "full";

export interface StarSystemPresetV1 {
  schemaVersion: "ephemeris.star-system.v1";
  id: string;
  name: LocalizedStarSystemName;
  epoch: string;
  frame: "ECLIPTIC_J2000" | "ICRS" | "BARYCENTRIC";
  durationYears: number;
  propagator: StarSystemPropagator;
  scaleLaw: ScaleLawPreset;
  stars: StarBodyPreset[];
  planets: PlanetBodyPreset[];
  moons: MoonBodyPreset[];
  minorBodies: MinorBodyPreset[];
  comets: MinorBodyPreset[];
  probes: MinorBodyPreset[];
  belts?: BeltsPreset;
  framePresets: Record<SystemFramePresetId, SystemFramePresetEntry>;
}

export const SOLAR_SYSTEM_PRESET: StarSystemPresetV1 = solarJ2000Raw as unknown as StarSystemPresetV1;
export const TRAPPIST_1_PRESET: StarSystemPresetV1 = trappist1Raw as unknown as StarSystemPresetV1;
export const ALPHA_CEN_AB_PRESET: StarSystemPresetV1 = alphaCenAbRaw as unknown as StarSystemPresetV1;

export const DEFAULT_STAR_SYSTEM_ID = SOLAR_SYSTEM_PRESET.id;

export const BUILTIN_STAR_SYSTEM_PRESETS: Readonly<Record<string, StarSystemPresetV1>> = {
  [SOLAR_SYSTEM_PRESET.id]: SOLAR_SYSTEM_PRESET,
  [TRAPPIST_1_PRESET.id]: TRAPPIST_1_PRESET,
  [ALPHA_CEN_AB_PRESET.id]: ALPHA_CEN_AB_PRESET,
};

export function listStarSystemPresets(): StarSystemPresetV1[] {
  return Object.values(BUILTIN_STAR_SYSTEM_PRESETS);
}

export function hasBuiltinStarSystemPreset(id: string | null | undefined): boolean {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(BUILTIN_STAR_SYSTEM_PRESETS, id);
}

export function getStarSystemPreset(
  id: string | null | undefined,
  custom?: StarSystemPresetV1 | null,
): StarSystemPresetV1 {
  if (custom && (!id || id === custom.id)) return custom;
  if (id && hasBuiltinStarSystemPreset(id)) {
    return BUILTIN_STAR_SYSTEM_PRESETS[id];
  }
  return SOLAR_SYSTEM_PRESET;
}

/** Returns the orbital cadence multiplier used for non-canonical star-system animation. */
export function computePresetOrbitalSpeedScale(preset: StarSystemPresetV1): number {
  if (preset.id === SOLAR_SYSTEM_PRESET.id) return 1;

  let minPeriodDays = Number.POSITIVE_INFINITY;
  for (const planet of preset.planets) {
    const periodDays = planet.periodYears * 365.256;
    if (Number.isFinite(periodDays) && periodDays > 0 && periodDays < minPeriodDays) {
      minPeriodDays = periodDays;
    }
  }
  return Math.max(0.004, Math.min(1, minPeriodDays / 168));
}

/** Deterministic 32-bit FNV-1a provenance hash covering full preset dynamics, visuals, belts, and camera frames. */
export function computeStarSystemHash(preset: StarSystemPresetV1): string {
  const payload = JSON.stringify({
    id: preset.id,
    name: preset.name,
    epoch: preset.epoch,
    frame: preset.frame,
    durationYears: preset.durationYears,
    propagator: preset.propagator,
    scaleLaw: preset.scaleLaw,
    stars: preset.stars.map((s) => [s.id, s.radiusKm, s.tempK, s.massSolar, s.visual]),
    planets: preset.planets.map((p) => [
      p.id,
      p.category,
      p.ephemerisSource,
      p.semimajorAu,
      p.eccentricity,
      p.inclinationDeg,
      p.periodYears,
      p.radiusKm,
      p.spinRateEarth,
      p.kepler ?? null,
      p.visual,
    ]),
    moons: preset.moons.map((m) => [m.id, m.parentId, m.ephemerisSource, m.kepler ?? null, m.visual]),
    minorBodies: preset.minorBodies.map((b) => [b.id, b.aAu, b.e, b.iDeg, b.omDeg, b.wDeg, b.m0Deg, b.periodDays]),
    comets: preset.comets.map((c) => [c.id, c.aAu, c.e, c.iDeg, c.omDeg, c.wDeg, c.m0Deg, c.periodDays]),
    probes: preset.probes.map((p) => [p.id, p.aAu, p.e, p.iDeg, p.omDeg, p.wDeg, p.m0Deg, p.periodDays]),
    belts: preset.belts ?? null,
    framePresets: preset.framePresets,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export const SOLAR_SYSTEM_PRESET_HASH = computeStarSystemHash(SOLAR_SYSTEM_PRESET);

/** Derived spin-rate table from any star-system preset (unsigned for 3D axial tilt, signed for 2D flat projection). */
export function getPlanetSpinRates(
  preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET,
  signed = false,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of preset.planets) {
    out[p.id] = signed ? p.spinRateEarth : Math.abs(p.spinRateEarth);
  }
  return out;
}

export function getPlanetInclinationsDeg(
  preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of preset.planets) {
    out[p.id] = p.inclinationDeg;
  }
  return out;
}

export function getPlanetCanonicalPhases(
  preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of preset.planets) {
    out[p.id] = p.canonicalPhaseRad;
  }
  return out;
}

export function getPlanetMoonCounts(
  preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of preset.planets) {
    out[p.id] = p.confirmedMoonCount;
  }
  return out;
}

const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const SAFE_TEX_RE = /^[a-z0-9][a-z0-9_.-]{0,63}\.(?:webp|jpg|jpeg|png)$/i;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function finiteInRange(val: unknown, min: number, max: number): number | null {
  if (typeof val !== "number" || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

function clampFinite(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeTexFile(
  val: unknown,
  path: string,
  warnings: { path: string; message: string }[],
): string | undefined {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val !== "string" || !SAFE_TEX_RE.test(val) || val.includes("..")) {
    warnings.push({ path, message: `Ignored unsafe texture filename "${String(val)}".` });
    return undefined;
  }
  return val;
}

function sanitizeVec3Tuple(val: unknown): [number, number, number] | undefined {
  if (!Array.isArray(val) || val.length !== 3) return undefined;
  const x = Number(val[0]);
  const y = Number(val[1]);
  const z = Number(val[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return undefined;
  return [x, y, z];
}

function sanitizeAtmo(val: unknown): BodyVisualPreset["atmo"] | undefined {
  if (!val || typeof val !== "object" || Array.isArray(val)) return undefined;
  const a = val as Record<string, unknown>;
  const rgb = sanitizeVec3Tuple(a.rgb);
  if (!rgb) return undefined;
  return {
    radiusMult: clampFinite(a.radiusMult, 1.05, 1.005, 1.35),
    rgb: [
      clampFinite(rgb[0], 0.5, 0, 2),
      clampFinite(rgb[1], 0.7, 0, 2),
      clampFinite(rgb[2], 1.0, 0, 2),
    ],
    intensity: clampFinite(a.intensity, 0.85, 0, 3),
  };
}

function sanitizeMinorBodyList(
  raw: unknown,
  label: string,
  seenIds: Set<string>,
  warnings: { path: string; message: string }[],
): MinorBodyPreset[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 24) {
    warnings.push({ path: `starSystem.${label}`, message: `Capped ${label} at 24 entries (received ${raw.length}).` });
  }
  const out: MinorBodyPreset[] = [];
  for (let i = 0; i < Math.min(raw.length, 24); i++) {
    const b = raw[i] as Record<string, unknown>;
    const bid = typeof b?.id === "string" ? b.id.trim() : "";
    const aAu = finiteInRange(b?.aAu, 0.002, 5000);
    const e = finiteInRange(b?.e, 0, 0.995);
    const periodDays = finiteInRange(b?.periodDays, 0.1, 1e8);
    if (!SAFE_ID_RE.test(bid) || aAu === null || e === null || periodDays === null) {
      warnings.push({ path: `starSystem.${label}[${i}]`, message: `Skipped invalid ${label} entry.` });
      continue;
    }
    if (seenIds.has(bid)) {
      warnings.push({ path: `starSystem.${label}[${i}].id`, message: `Skipped duplicate body id "${bid}".` });
      continue;
    }
    seenIds.add(bid);
    out.push({
      id: bid,
      ...(b.role === "dwarf" || b.role === "asteroid" ? { role: b.role } : {}),
      aAu,
      e,
      iDeg: clampFinite(b.iDeg, 0, 0, 180),
      omDeg: clampFinite(b.omDeg, 0, 0, 360),
      wDeg: clampFinite(b.wDeg, 0, 0, 360),
      m0Deg: clampFinite(b.m0Deg, 0, 0, 360),
      periodDays,
    });
  }
  return out;
}

function sanitizeFrameEntry(
  raw: unknown,
  fallback: SystemFramePresetEntry,
): SystemFramePresetEntry {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ...(fallback.bodyId ? { bodyId: fallback.bodyId } : {}),
      pos: [...fallback.pos] as [number, number, number],
      target: [...fallback.target] as [number, number, number],
      physicalOffset: fallback.physicalOffset,
      overviewOffset: fallback.overviewOffset,
    };
  }
  const f = raw as Record<string, unknown>;
  const pos = sanitizeVec3Tuple(f.pos) ?? ([...fallback.pos] as [number, number, number]);
  const target = sanitizeVec3Tuple(f.target) ?? ([...fallback.target] as [number, number, number]);
  const bodyId = typeof f.bodyId === "string" && SAFE_ID_RE.test(f.bodyId.trim())
    ? f.bodyId.trim()
    : undefined;
  return {
    ...(bodyId ? { bodyId } : {}),
    pos,
    target,
    physicalOffset: clampFinite(f.physicalOffset, fallback.physicalOffset, 0.005, 500),
    overviewOffset: clampFinite(f.overviewOffset, fallback.overviewOffset, 0.1, 500),
  };
}

function synthesizeFramePresets(
  planets: PlanetBodyPreset[],
  scaleLaw: ScaleLawPreset,
): Record<SystemFramePresetId, SystemFramePresetEntry> {
  const focusPlanet = planets[Math.min(2, planets.length - 1)] ?? planets[0];
  const maxAu = planets.reduce((m, p) => Math.max(m, p.semimajorAu), 0.1);
  const outerR = Math.max(4, scaleLaw.overviewBase + scaleLaw.overviewLogCoeff * Math.log1p(maxAu * scaleLaw.overviewLogScale));
  const physOuter = Math.max(0.5, maxAu * scaleLaw.physicalAuScale * 1.4);
  return {
    inner: { pos: [0, outerR * 0.25, outerR * 0.48], target: [0, 0, 0], physicalOffset: physOuter * 0.25, overviewOffset: outerR * 0.52 },
    earth: {
      ...(focusPlanet ? { bodyId: focusPlanet.id } : {}),
      pos: [0, 1.4, 2.2],
      target: [0, 0, 0],
      physicalOffset: Math.max(0.02, (focusPlanet?.visual.physicalRadius ?? 0.008) * 5.5),
      overviewOffset: Math.max(0.5, (focusPlanet?.visual.overviewRadius ?? 0.12) * 5.0),
    },
    outer: { pos: [0, outerR * 0.55, outerR * 1.05], target: [0, 0, 0], physicalOffset: physOuter * 0.7, overviewOffset: outerR * 1.15 },
    full: { pos: [0, outerR * 0.85, outerR * 1.65], target: [0, 0, 0], physicalOffset: physOuter * 1.2, overviewOffset: outerR * 1.75 },
  };
}

/**
 * Strict lossless validator & sanitizer for user-imported `ephemeris.star-system.v1` bundles.
 * Preserves stars, planets, moons, minorBodies, comets, probes, belts, visuals, and framePresets
 * while rejecting path-traversal textures, invalid IDs, empty stars/planets, or non-finite scalars.
 */
export function sanitizeStarSystemPreset(
  raw: unknown,
  errors: { path: string; message: string }[],
  warnings: { path: string; message: string }[],
): StarSystemPresetV1 | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push({ path: "starSystem", message: "starSystem must be a JSON object." });
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== "ephemeris.star-system.v1") {
    errors.push({ path: "starSystem.schemaVersion", message: 'Expected schemaVersion "ephemeris.star-system.v1".' });
    return null;
  }
  const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
  if (!SAFE_ID_RE.test(rawId)) {
    errors.push({ path: "starSystem.id", message: "Star system id must match /^[a-z0-9][a-z0-9_-]{0,47}$/i." });
    return null;
  }
  const rawStars = Array.isArray(obj.stars) ? obj.stars : [];
  if (rawStars.length < 1 || rawStars.length > 4) {
    errors.push({ path: "starSystem.stars", message: "Star system must declare between 1 and 4 stars." });
    return null;
  }
  const rawPlanets = Array.isArray(obj.planets) ? obj.planets : [];
  if (rawPlanets.length < 1 || rawPlanets.length > 24) {
    errors.push({ path: "starSystem.planets", message: "Star system must declare between 1 and 24 planets." });
    return null;
  }

  const seenIds = new Set<string>();
  const parentIds = new Set<string>();

  const stars: StarBodyPreset[] = [];
  for (let i = 0; i < rawStars.length; i++) {
    const s = rawStars[i] as Record<string, unknown>;
    const sid = typeof s?.id === "string" ? s.id.trim() : "";
    if (!SAFE_ID_RE.test(sid)) {
      errors.push({ path: `starSystem.stars[${i}].id`, message: "Invalid star id." });
      return null;
    }
    if (seenIds.has(sid)) {
      errors.push({ path: `starSystem.stars[${i}].id`, message: `Duplicate body id "${sid}".` });
      return null;
    }
    seenIds.add(sid);
    parentIds.add(sid);
    const radiusKm = finiteInRange(s.radiusKm, 5000, 1e9);
    const tempK = finiteInRange(s.tempK, 1200, 60000);
    if (radiusKm === null || tempK === null) {
      errors.push({ path: `starSystem.stars[${i}]`, message: "Star requires finite radiusKm and tempK." });
      return null;
    }
    const vis = (s.visual && typeof s.visual === "object" ? s.visual : {}) as Record<string, unknown>;
    const texFile = sanitizeTexFile(vis.texFile, `starSystem.stars[${i}].visual.texFile`, warnings);
    const normalFile = sanitizeTexFile(vis.normalFile, `starSystem.stars[${i}].visual.normalFile`, warnings);
    const poleDir = sanitizeVec3Tuple(vis.poleDirectionOverride);
    const poleIncl = finiteInRange(vis.poleInclinationDeg, 0, 180);
    const atmo = sanitizeAtmo(vis.atmo);
    stars.push({
      id: sid,
      name: typeof s.name === "string" && s.name.trim() ? s.name.trim().slice(0, 64) : sid,
      color: typeof s.color === "string" && HEX_COLOR_RE.test(s.color) ? s.color : "#ffd36d",
      tempK,
      massSolar: clampFinite(s.massSolar, 1.0, 0.05, 100),
      luminositySolar: clampFinite(s.luminositySolar, 1.0, 1e-5, 1e6),
      radiusKm,
      visual: {
        overviewRadius: clampFinite(vis.overviewRadius, 0.72, 0.1, 2.5),
        physicalRadius: clampFinite(vis.physicalRadius, 0.068, 0.005, 0.5),
        obliquityDeg: clampFinite(vis.obliquityDeg, 0, 0, 180),
        ...(poleIncl !== null ? { poleInclinationDeg: poleIncl } : {}),
        poleRaanDeg: clampFinite(vis.poleRaanDeg, 180, 0, 360),
        ...(poleDir ? { poleDirectionOverride: poleDir } : {}),
        ...(texFile ? { texFile } : {}),
        ...(normalFile ? { normalFile } : {}),
        ...(vis.isGas === true ? { isGas: true } : {}),
        roughness: clampFinite(vis.roughness, 1, 0.1, 1),
        ...(atmo ? { atmo } : {}),
      },
    });
  }

  const planets: PlanetBodyPreset[] = [];
  for (let i = 0; i < rawPlanets.length; i++) {
    const p = rawPlanets[i] as Record<string, unknown>;
    const pid = typeof p?.id === "string" ? p.id.trim() : "";
    if (!SAFE_ID_RE.test(pid)) {
      errors.push({ path: `starSystem.planets[${i}].id`, message: "Invalid planet id." });
      return null;
    }
    if (seenIds.has(pid)) {
      errors.push({ path: `starSystem.planets[${i}].id`, message: `Duplicate body id "${pid}".` });
      return null;
    }
    seenIds.add(pid);
    parentIds.add(pid);
    const a = finiteInRange(p.semimajorAu, 0.002, 5000);
    const per = finiteInRange(p.periodYears, 0.0005, 500000);
    const rad = finiteInRange(p.radiusKm, 100, 300000);
    if (a === null || per === null || rad === null) {
      errors.push({ path: `starSystem.planets[${i}]`, message: "Planet requires finite positive semimajorAu, periodYears, and radiusKm." });
      return null;
    }
    const vis = (p.visual && typeof p.visual === "object" ? p.visual : {}) as Record<string, unknown>;
    const kep = p.kepler && typeof p.kepler === "object" ? (p.kepler as Record<string, unknown>) : undefined;
    const texFile = sanitizeTexFile(vis.texFile, `starSystem.planets[${i}].visual.texFile`, warnings);
    const normalFile = sanitizeTexFile(vis.normalFile, `starSystem.planets[${i}].visual.normalFile`, warnings);
    const poleDir = sanitizeVec3Tuple(vis.poleDirectionOverride);
    const poleIncl = finiteInRange(vis.poleInclinationDeg, 0, 180);
    const atmo = sanitizeAtmo(vis.atmo);
    planets.push({
      id: pid,
      name: typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 64) : pid,
      category: p.category === "dwarf" ? "dwarf" : "major",
      ephemerisSource: p.ephemerisSource === "vsop87" ? "vsop87" : "kepler",
      color: typeof p.color === "string" && HEX_COLOR_RE.test(p.color) ? p.color : "#8eb6dc",
      semimajorAu: a,
      eccentricity: clampFinite(p.eccentricity, 0.01, 0, 0.95),
      inclinationDeg: clampFinite(p.inclinationDeg, 0, 0, 180),
      periodYears: per,
      radiusKm: rad,
      spinRateEarth: clampFinite(p.spinRateEarth, 1.0, -50, 50),
      confirmedMoonCount: Math.round(clampFinite(p.confirmedMoonCount, 0, 0, 500)),
      canonicalPhaseRad: clampFinite(p.canonicalPhaseRad, i * 1.1, 0, Math.PI * 2),
      ...(kep
        ? {
            kepler: {
              omDeg: clampFinite(kep.omDeg, 0, 0, 360),
              wDeg: clampFinite(kep.wDeg, 0, 0, 360),
              m0Deg: clampFinite(kep.m0Deg, 0, 0, 360),
            },
          }
        : {}),
      visual: {
        overviewRadius: clampFinite(vis.overviewRadius, 0.14, 0.03, 0.9),
        physicalRadius: clampFinite(vis.physicalRadius, 0.0085, 0.001, 0.15),
        obliquityDeg: clampFinite(vis.obliquityDeg, 0, 0, 180),
        ...(poleIncl !== null ? { poleInclinationDeg: poleIncl } : {}),
        poleRaanDeg: clampFinite(vis.poleRaanDeg, 180, 0, 360),
        ...(poleDir ? { poleDirectionOverride: poleDir } : {}),
        ...(texFile ? { texFile } : {}),
        ...(normalFile ? { normalFile } : {}),
        ...(vis.isGas === true ? { isGas: true } : {}),
        roughness: clampFinite(vis.roughness, 0.84, 0.1, 1),
        ...(atmo ? { atmo } : {}),
      },
    });
  }

  const moons: MoonBodyPreset[] = [];
  if (Array.isArray(obj.moons)) {
    if (obj.moons.length > 32) {
      warnings.push({ path: "starSystem.moons", message: `Capped moons at 32 entries (received ${obj.moons.length}).` });
    }
    for (let i = 0; i < Math.min(obj.moons.length, 32); i++) {
      const m = obj.moons[i] as Record<string, unknown>;
      const mid = typeof m?.id === "string" ? m.id.trim() : "";
      const parentId = typeof m?.parentId === "string" ? m.parentId.trim() : "";
      const mVis = (m?.visual && typeof m.visual === "object" ? m.visual : null) as Record<string, unknown> | null;
      const mTex = mVis ? sanitizeTexFile(mVis.texFile, `starSystem.moons[${i}].visual.texFile`, warnings) : undefined;
      if (!SAFE_ID_RE.test(mid) || !SAFE_ID_RE.test(parentId) || !mVis || !mTex) {
        warnings.push({ path: `starSystem.moons[${i}]`, message: "Skipped invalid moon entry." });
        continue;
      }
      if (!parentIds.has(parentId)) {
        errors.push({ path: `starSystem.moons[${i}].parentId`, message: `Unknown moon parentId "${parentId}".` });
        return null;
      }
      if (seenIds.has(mid)) {
        errors.push({ path: `starSystem.moons[${i}].id`, message: `Duplicate body id "${mid}".` });
        return null;
      }
      seenIds.add(mid);
      const mNorm = sanitizeTexFile(mVis.normalFile, `starSystem.moons[${i}].visual.normalFile`, warnings);
      const haze = sanitizeVec3Tuple(mVis.hazeColor);
      const mKepRaw = m.kepler && typeof m.kepler === "object" ? (m.kepler as Record<string, unknown>) : undefined;
      const mPeriod = mKepRaw ? finiteInRange(mKepRaw.periodDays, -10000, 10000) : null;
      const mKep: MoonKeplerParamsPreset | undefined =
        mKepRaw && mPeriod !== null && Math.abs(mPeriod) >= 0.05
          ? {
              periodDays: mPeriod,
              inclinationDeg: clampFinite(mKepRaw.inclinationDeg, 0, 0, 180),
              raanDeg: clampFinite(mKepRaw.raanDeg, 0, 0, 360),
              ...(finiteInRange(mKepRaw.raanRateDegPerYr, -5000, 5000) !== null
                ? { raanRateDegPerYr: Number(mKepRaw.raanRateDegPerYr) }
                : {}),
              meanAnomalyJ2000Deg: clampFinite(mKepRaw.meanAnomalyJ2000Deg, 0, 0, 360),
            }
          : undefined;
      moons.push({
        id: mid,
        parentId,
        ephemerisSource:
          m.ephemerisSource === "elp2000" || m.ephemerisSource === "galilean"
            ? m.ephemerisSource
            : "kepler",
        ...(mKep ? { kepler: mKep } : {}),
        visual: {
          texFile: mTex,
          ...(mNorm ? { normalFile: mNorm } : {}),
          radius: clampFinite(mVis.radius, 0.02, 0.002, 0.2),
          physicalRadius: clampFinite(mVis.physicalRadius, 0.0015, 0.0001, 0.05),
          orbitRadius: clampFinite(mVis.orbitRadius, 0.4, 0.05, 4.0),
          physicalOrbitRadius: clampFinite(mVis.physicalOrbitRadius, 0.04, 0.002, 1.0),
          physicalAu: clampFinite(mVis.physicalAu, 0.002, 0.00001, 0.5),
          ...(haze ? { hazeColor: haze } : {}),
        },
      });
    }
  }

  const minorBodies = sanitizeMinorBodyList(obj.minorBodies, "minorBodies", seenIds, warnings);
  const comets = sanitizeMinorBodyList(obj.comets, "comets", seenIds, warnings);
  const probes = sanitizeMinorBodyList(obj.probes, "probes", seenIds, warnings);

  let belts: BeltsPreset | undefined;
  if (obj.belts && typeof obj.belts === "object" && !Array.isArray(obj.belts)) {
    const bObj = obj.belts as Record<string, unknown>;
    const mainA = finiteInRange(bObj.mainBeltHostSemiMajorAu, 0.05, 500);
    const outerA = finiteInRange(bObj.outerHostSemiMajorAu, 0.05, 5000);
    const rawRes = Array.isArray(bObj.kirkwoodResonances) ? bObj.kirkwoodResonances : [];
    const kirkwoodResonances: KirkwoodResonancePreset[] = [];
    for (const r of rawRes.slice(0, 12)) {
      const rec = r as Record<string, unknown>;
      const pVal = finiteInRange(rec?.p, 1, 20);
      const qVal = finiteInRange(rec?.q, 1, 20);
      const hw = finiteInRange(rec?.halfWidthAu, 0.001, 2.0);
      if (typeof rec?.ratio === "string" && pVal !== null && qVal !== null && hw !== null) {
        kirkwoodResonances.push({ ratio: rec.ratio.slice(0, 16), p: Math.round(pVal), q: Math.round(qVal), halfWidthAu: hw });
      }
    }
    if (mainA !== null && outerA !== null) {
      belts = {
        mainBeltHostSemiMajorAu: mainA,
        outerHostSemiMajorAu: outerA,
        kirkwoodResonances,
      };
    }
  }

  const rawName = obj.name;
  const fallbackName = typeof rawName === "string" && rawName.trim() ? rawName.trim().slice(0, 80) : rawId;
  const nameObj =
    rawName && typeof rawName === "object" && !Array.isArray(rawName)
      ? (rawName as Record<string, unknown>)
      : {};
  const name: LocalizedStarSystemName = {
    ru: typeof nameObj.ru === "string" && nameObj.ru.trim() ? nameObj.ru.trim().slice(0, 80) : fallbackName,
    en: typeof nameObj.en === "string" && nameObj.en.trim() ? nameObj.en.trim().slice(0, 80) : fallbackName,
    "zh-CN":
      typeof nameObj["zh-CN"] === "string" && nameObj["zh-CN"].trim()
        ? nameObj["zh-CN"].trim().slice(0, 80)
        : fallbackName,
  };

  const rawScale = (obj.scaleLaw && typeof obj.scaleLaw === "object" ? obj.scaleLaw : {}) as Record<string, unknown>;
  const scaleLaw: ScaleLawPreset = {
    physicalAuScale: clampFinite(rawScale.physicalAuScale, 0.42, 0.01, 500),
    overviewBase: clampFinite(rawScale.overviewBase, 1.55, 0.2, 10),
    overviewLogCoeff: clampFinite(rawScale.overviewLogCoeff, 3.15, 0.2, 20),
    overviewLogScale: clampFinite(rawScale.overviewLogScale, 1.35, 0.01, 500),
    starPhysicalRadius: clampFinite(rawScale.starPhysicalRadius, 0.068, 0.005, 0.5),
  };

  const synthFrames = synthesizeFramePresets(planets, scaleLaw);
  const rawFrames = (obj.framePresets && typeof obj.framePresets === "object" && !Array.isArray(obj.framePresets)
    ? obj.framePresets
    : {}) as Record<string, unknown>;
  const framePresets: Record<SystemFramePresetId, SystemFramePresetEntry> = {
    inner: sanitizeFrameEntry(rawFrames.inner, synthFrames.inner),
    earth: sanitizeFrameEntry(rawFrames.earth, synthFrames.earth),
    outer: sanitizeFrameEntry(rawFrames.outer, synthFrames.outer),
    full: sanitizeFrameEntry(rawFrames.full, synthFrames.full),
  };

  return {
    schemaVersion: "ephemeris.star-system.v1",
    id: rawId,
    name,
    epoch: typeof obj.epoch === "string" && obj.epoch.trim() ? obj.epoch.trim().slice(0, 64) : "J2000.0",
    frame:
      obj.frame === "ICRS" || obj.frame === "BARYCENTRIC"
        ? obj.frame
        : "ECLIPTIC_J2000",
    durationYears: clampFinite(obj.durationYears, 250, 1, 10000),
    propagator: obj.propagator === "vsop87-hybrid" ? "vsop87-hybrid" : "kepler",
    scaleLaw,
    stars,
    planets,
    moons,
    minorBodies,
    comets,
    probes,
    ...(belts ? { belts } : {}),
    framePresets,
  };
}
