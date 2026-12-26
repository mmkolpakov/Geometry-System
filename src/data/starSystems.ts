/**
 * Pure zero-Three.js / zero-React Star-System Preset Registry (ephemeris.star-system.v1).
 *
 * Treats the Solar System (`solar-j2000.v1.json`) as a first-class declarative preset
 * alongside exoplanet systems (`trappist-1`, `alpha-cen-ab`) and user-imported bundles,
 * eliminating scattered hardcoded planetary/moon/comet/spin constants across domain & engine.
 */

import * as v from "valibot";
import solarJ2000Raw from "./star-systems/solar-j2000.v1.json" with { type: "json" };
import trappist1Raw from "./star-systems/trappist-1.v1.json" with { type: "json" };
import alphaCenAbRaw from "./star-systems/alpha-cen-ab.v1.json" with { type: "json" };

// ── Valibot primitives & composable schemas ──

type Issue = { path: string; message: string };
type Vec3 = [number, number, number];

const RecordSchema = v.record(v.string(), v.unknown());
const FiniteNum = v.pipe(v.number(), v.finite());
const SafeIdSchema = v.pipe(v.string(), v.trim(), v.regex(/^[a-z0-9][a-z0-9_-]{0,47}$/i));
const SafeTexSchema = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9][a-z0-9_.-]{0,63}\.(?:webp|jpg|jpeg|png)$/i),
  v.check((s) => !s.includes("..")),
);
const HexColorSchema = v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/));
const Vec3Elem = v.union([
  FiniteNum,
  v.pipe(v.string(), v.trim(), v.nonEmpty(), v.transform(Number), v.finite()),
]);
const Vec3Schema = v.strictTuple([Vec3Elem, Vec3Elem, Vec3Elem]);

const bounded = (min: number, max: number) => v.pipe(FiniteNum, v.minValue(min), v.maxValue(max));
const clamped = (fb: number, min: number, max: number) =>
  v.optional(v.fallback(v.pipe(FiniteNum, v.transform((n) => Math.max(min, Math.min(max, n)))), fb), fb);
const trimLabel = (fb: string, maxLen: number) =>
  v.optional(v.fallback(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.transform((s) => s.slice(0, maxLen))), fb), fb);
const pickFallback = <const T extends readonly [string, ...string[]]>(opts: T, fb: T[number]) =>
  v.optional(v.fallback(v.picklist(opts), fb), fb);

const AtmoSchema = v.object({
  radiusMult: clamped(1.05, 1.005, 1.35),
  rgb: v.pipe(Vec3Schema, v.transform(([r, g, b]): Vec3 => [Math.max(0, Math.min(2, r)), Math.max(0, Math.min(2, g)), Math.max(0, Math.min(2, b))])),
  intensity: clamped(0.85, 0, 3),
});

const ScaleLawSchema = v.object({
  physicalAuScale: clamped(0.42, 0.01, 500),
  overviewBase: clamped(1.55, 0.2, 10),
  overviewLogCoeff: clamped(3.15, 0.2, 20),
  overviewLogScale: clamped(1.35, 0.01, 500),
  starPhysicalRadius: clamped(0.068, 0.005, 0.5),
});

const PlanetKeplerSchema = v.object({
  omDeg: clamped(0, 0, 360),
  wDeg: clamped(0, 0, 360),
  m0Deg: clamped(0, 0, 360),
});

const MoonKeplerCoreSchema = v.object({
  periodDays: v.pipe(bounded(-10000, 10000), v.check((p) => Math.abs(p) >= 0.05)),
  inclinationDeg: clamped(0, 0, 180),
  raanDeg: clamped(0, 0, 360),
  meanAnomalyJ2000Deg: clamped(0, 0, 360),
});

const MoonVisualScalarsSchema = v.object({
  radius: clamped(0.02, 0.002, 0.2),
  physicalRadius: clamped(0.0015, 0.0001, 0.05),
  orbitRadius: clamped(0.4, 0.05, 4.0),
  physicalOrbitRadius: clamped(0.04, 0.002, 1.0),
  physicalAu: clamped(0.002, 0.00001, 0.5),
});

const MinorBodyCoreSchema = v.object({
  id: SafeIdSchema,
  aAu: bounded(0.002, 5000),
  e: bounded(0, 0.995),
  iDeg: clamped(0, 0, 180),
  omDeg: clamped(0, 0, 360),
  wDeg: clamped(0, 0, 360),
  m0Deg: clamped(0, 0, 360),
  periodDays: bounded(0.1, 1e8),
});

const KirkwoodSchema = v.object({
  ratio: v.pipe(v.string(), v.transform((s) => s.slice(0, 16))),
  p: v.pipe(bounded(1, 20), v.transform(Math.round)),
  q: v.pipe(bounded(1, 20), v.transform(Math.round)),
  halfWidthAu: bounded(0.001, 2.0),
});

const StarCoreSchema = v.object({
  id: SafeIdSchema,
  tempK: bounded(1200, 60000),
  massSolar: clamped(1.0, 0.05, 100),
  luminositySolar: clamped(1.0, 1e-5, 1e6),
  radiusKm: bounded(5000, 1e9),
});

const PlanetCoreSchema = v.object({
  id: SafeIdSchema,
  category: pickFallback(["major", "dwarf"], "major"),
  ephemerisSource: pickFallback(["vsop87", "kepler"], "kepler"),
  semimajorAu: bounded(0.002, 5000),
  eccentricity: clamped(0.01, 0, 0.95),
  inclinationDeg: clamped(0, 0, 180),
  periodYears: bounded(0.0005, 500000),
  radiusKm: bounded(100, 300000),
  spinRateEarth: clamped(1.0, -50, 50),
  confirmedMoonCount: v.pipe(clamped(0, 0, 500), v.transform(Math.round)),
});

const bodyVisualSchema = (
  ovDef: number, ovMin: number, ovMax: number,
  phDef: number, phMin: number, phMax: number,
  roughDef: number,
) =>
  v.object({
    overviewRadius: clamped(ovDef, ovMin, ovMax),
    physicalRadius: clamped(phDef, phMin, phMax),
    obliquityDeg: clamped(0, 0, 180),
    poleRaanDeg: clamped(180, 0, 360),
    roughness: clamped(roughDef, 0.1, 1),
  });

const STAR_VISUAL_SCHEMA = bodyVisualSchema(0.72, 0.1, 2.5, 0.068, 0.005, 0.5, 1);
const PLANET_VISUAL_SCHEMA = bodyVisualSchema(0.14, 0.03, 0.9, 0.0085, 0.001, 0.15, 0.84);
const PoleInclSchema = bounded(0, 180);
const RaanRateSchema = bounded(-5000, 5000);
const MinorRoleSchema = v.picklist(["dwarf", "asteroid"]);
const MoonSourceSchema = pickFallback(["elp2000", "galilean", "kepler"], "kepler");
const FrameTypeSchema = pickFallback(["ECLIPTIC_J2000", "ICRS", "BARYCENTRIC"], "ECLIPTIC_J2000");
const PropagatorSchema = pickFallback(["vsop87-hybrid", "kepler"], "kepler");

// ── Public & derived types ──

type ScaleLawPreset = v.InferOutput<typeof ScaleLawSchema>;
type MinorBodyPreset = v.InferOutput<typeof MinorBodyCoreSchema> & { role?: "dwarf" | "asteroid" };
type KirkwoodResonancePreset = v.InferOutput<typeof KirkwoodSchema>;
type SystemFramePresetId = "inner" | "earth" | "outer" | "full";

export interface BodyVisualPreset {
  overviewRadius: number;
  physicalRadius: number;
  obliquityDeg: number;
  poleInclinationDeg?: number;
  poleRaanDeg: number;
  poleDirectionOverride?: Vec3;
  texFile?: string;
  normalFile?: string;
  isGas?: boolean;
  roughness: number;
  atmo?: v.InferOutput<typeof AtmoSchema>;
}

type StarBodyPreset = v.InferOutput<typeof StarCoreSchema> & {
  name: string;
  color: string;
  visual: BodyVisualPreset;
};

export interface PlanetBodyPreset extends v.InferOutput<typeof PlanetCoreSchema> {
  name: string;
  color: string;
  canonicalPhaseRad: number;
  kepler?: v.InferOutput<typeof PlanetKeplerSchema>;
  visual: BodyVisualPreset;
}

export interface MoonBodyPreset {
  id: string;
  parentId: string;
  ephemerisSource: v.InferOutput<typeof MoonSourceSchema>;
  kepler?: v.InferOutput<typeof MoonKeplerCoreSchema> & { raanRateDegPerYr?: number };
  visual: v.InferOutput<typeof MoonVisualScalarsSchema> & {
    texFile: string;
    normalFile?: string;
    hazeColor?: Vec3;
  };
}

interface BeltsPreset {
  mainBeltHostSemiMajorAu: number;
  outerHostSemiMajorAu: number;
  kirkwoodResonances: KirkwoodResonancePreset[];
}

interface SystemFramePresetEntry {
  bodyId?: string;
  pos: Vec3;
  target: Vec3;
  physicalOffset: number;
  overviewOffset: number;
}

export interface StarSystemPresetV1 {
  schemaVersion: "ephemeris.star-system.v1";
  id: string;
  name: { ru: string; en: string; "zh-CN": string };
  epoch: string;
  frame: v.InferOutput<typeof FrameTypeSchema>;
  durationYears: number;
  propagator: v.InferOutput<typeof PropagatorSchema>;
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
  return id && hasBuiltinStarSystemPreset(id) ? BUILTIN_STAR_SYSTEM_PRESETS[id] : SOLAR_SYSTEM_PRESET;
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
  const minorTuple = (b: MinorBodyPreset) => [b.id, b.aAu, b.e, b.iDeg, b.omDeg, b.wDeg, b.m0Deg, b.periodDays];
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
      p.id, p.category, p.ephemerisSource, p.semimajorAu, p.eccentricity, p.inclinationDeg,
      p.periodYears, p.radiusKm, p.spinRateEarth, p.kepler ?? null, p.visual,
    ]),
    moons: preset.moons.map((m) => [m.id, m.parentId, m.ephemerisSource, m.kepler ?? null, m.visual]),
    minorBodies: preset.minorBodies.map(minorTuple),
    comets: preset.comets.map(minorTuple),
    probes: preset.probes.map(minorTuple),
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

function mapPlanets(preset: StarSystemPresetV1, fn: (p: PlanetBodyPreset) => number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of preset.planets) out[p.id] = fn(p);
  return out;
}

/** Derived spin-rate table from any star-system preset (unsigned for 3D axial tilt, signed for 2D flat projection). */
export const getPlanetSpinRates = (preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET, signed = false) =>
  mapPlanets(preset, (p) => (signed ? p.spinRateEarth : Math.abs(p.spinRateEarth)));
export const getPlanetInclinationsDeg = (preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET) =>
  mapPlanets(preset, (p) => p.inclinationDeg);
export const getPlanetCanonicalPhases = (preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET) =>
  mapPlanets(preset, (p) => p.canonicalPhaseRad);
export const getPlanetMoonCounts = (preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET) =>
  mapPlanets(preset, (p) => p.confirmedMoonCount);

// ── Sanitizers for imported `ephemeris.star-system.v1` bundles ──

const asRecord = (val: unknown): Record<string, unknown> | null => {
  const res = v.safeParse(RecordSchema, val);
  return res.success ? res.output : null;
};

function sanitizeTexFile(val: unknown, path: string, warnings: Issue[]): string | undefined {
  if (val === undefined || val === null || val === "") return undefined;
  const res = v.safeParse(SafeTexSchema, val);
  if (!res.success) {
    warnings.push({ path, message: `Ignored unsafe texture filename "${String(val)}".` });
    return undefined;
  }
  return res.output;
}

function sanitizeBodyVisual(
  raw: unknown,
  pathPrefix: string,
  scalarSchema: typeof STAR_VISUAL_SCHEMA,
  warnings: Issue[],
): BodyVisualPreset {
  const vis = asRecord(raw) ?? {};
  const scalars = v.parse(scalarSchema, vis);
  const poleIncl = v.safeParse(PoleInclSchema, vis.poleInclinationDeg);
  const poleDir = v.safeParse(Vec3Schema, vis.poleDirectionOverride);
  const texFile = sanitizeTexFile(vis.texFile, `${pathPrefix}.texFile`, warnings);
  const normalFile = sanitizeTexFile(vis.normalFile, `${pathPrefix}.normalFile`, warnings);
  const atmo = v.safeParse(AtmoSchema, vis.atmo);
  return {
    overviewRadius: scalars.overviewRadius,
    physicalRadius: scalars.physicalRadius,
    obliquityDeg: scalars.obliquityDeg,
    ...(poleIncl.success ? { poleInclinationDeg: poleIncl.output } : {}),
    poleRaanDeg: scalars.poleRaanDeg,
    ...(poleDir.success ? { poleDirectionOverride: poleDir.output } : {}),
    ...(texFile ? { texFile } : {}),
    ...(normalFile ? { normalFile } : {}),
    ...(vis.isGas === true ? { isGas: true } : {}),
    roughness: scalars.roughness,
    ...(atmo.success ? { atmo: atmo.output } : {}),
  };
}

function sanitizeMinorBodyList(
  raw: unknown,
  label: string,
  seenIds: Set<string>,
  warnings: Issue[],
): MinorBodyPreset[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 24) {
    warnings.push({ path: `starSystem.${label}`, message: `Capped ${label} at 24 entries (received ${raw.length}).` });
  }
  const out: MinorBodyPreset[] = [];
  for (let i = 0; i < Math.min(raw.length, 24); i++) {
    const parsed = v.safeParse(MinorBodyCoreSchema, raw[i]);
    if (!parsed.success) {
      warnings.push({ path: `starSystem.${label}[${i}]`, message: `Skipped invalid ${label} entry.` });
      continue;
    }
    const { id, ...rest } = parsed.output;
    if (seenIds.has(id)) {
      warnings.push({ path: `starSystem.${label}[${i}].id`, message: `Skipped duplicate body id "${id}".` });
      continue;
    }
    seenIds.add(id);
    const rawRole = (raw[i] as Record<string, unknown>).role;
    out.push({ id, ...(v.is(MinorRoleSchema, rawRole) ? { role: rawRole } : {}), ...rest });
  }
  return out;
}

function sanitizeFrameEntry(raw: unknown, fb: SystemFramePresetEntry): SystemFramePresetEntry {
  const f = asRecord(raw);
  const bodyId = f ? v.safeParse(SafeIdSchema, f.bodyId) : null;
  const pos = f ? v.safeParse(Vec3Schema, f.pos) : null;
  const target = f ? v.safeParse(Vec3Schema, f.target) : null;
  return {
    ...(f ? (bodyId?.success ? { bodyId: bodyId.output } : {}) : fb.bodyId ? { bodyId: fb.bodyId } : {}),
    pos: pos?.success ? pos.output : ([...fb.pos] as Vec3),
    target: target?.success ? target.output : ([...fb.target] as Vec3),
    physicalOffset: f ? v.parse(clamped(fb.physicalOffset, 0.005, 500), f.physicalOffset) : fb.physicalOffset,
    overviewOffset: f ? v.parse(clamped(fb.overviewOffset, 0.1, 500), f.overviewOffset) : fb.overviewOffset,
  };
}

function synthesizeFramePresets(
  planets: PlanetBodyPreset[],
  scaleLaw: ScaleLawPreset,
): Record<SystemFramePresetId, SystemFramePresetEntry> {
  const focus = planets[Math.min(2, planets.length - 1)] ?? planets[0];
  const maxAu = planets.reduce((m, p) => Math.max(m, p.semimajorAu), 0.1);
  const outerR = Math.max(4, scaleLaw.overviewBase + scaleLaw.overviewLogCoeff * Math.log1p(maxAu * scaleLaw.overviewLogScale));
  const physOuter = Math.max(0.5, maxAu * scaleLaw.physicalAuScale * 1.4);
  return {
    inner: { pos: [0, outerR * 0.25, outerR * 0.48], target: [0, 0, 0], physicalOffset: physOuter * 0.25, overviewOffset: outerR * 0.52 },
    earth: {
      ...(focus ? { bodyId: focus.id } : {}),
      pos: [0, 1.4, 2.2],
      target: [0, 0, 0],
      physicalOffset: Math.max(0.02, (focus?.visual.physicalRadius ?? 0.008) * 5.5),
      overviewOffset: Math.max(0.5, (focus?.visual.overviewRadius ?? 0.12) * 5.0),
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
  errors: Issue[],
  warnings: Issue[],
): StarSystemPresetV1 | null {
  const obj = asRecord(raw);
  if (!obj) {
    errors.push({ path: "starSystem", message: "starSystem must be a JSON object." });
    return null;
  }
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== "ephemeris.star-system.v1") {
    errors.push({ path: "starSystem.schemaVersion", message: 'Expected schemaVersion "ephemeris.star-system.v1".' });
    return null;
  }
  const idRes = v.safeParse(SafeIdSchema, obj.id);
  if (!idRes.success) {
    errors.push({ path: "starSystem.id", message: "Star system id must match /^[a-z0-9][a-z0-9_-]{0,47}$/i." });
    return null;
  }
  const rawId = idRes.output;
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
    const s = asRecord(rawStars[i]) ?? {};
    const parsed = v.safeParse(StarCoreSchema, s);
    if (!parsed.success) {
      const badId = !v.is(SafeIdSchema, s.id);
      errors.push({ path: badId ? `starSystem.stars[${i}].id` : `starSystem.stars[${i}]`, message: badId ? "Invalid star id." : "Star requires finite radiusKm and tempK." });
      return null;
    }
    const core = parsed.output;
    if (seenIds.has(core.id)) {
      errors.push({ path: `starSystem.stars[${i}].id`, message: `Duplicate body id "${core.id}".` });
      return null;
    }
    seenIds.add(core.id);
    parentIds.add(core.id);
    stars.push({
      ...core,
      name: v.parse(trimLabel(core.id, 64), s.name),
      color: v.is(HexColorSchema, s.color) ? s.color : "#ffd36d",
      visual: sanitizeBodyVisual(s.visual, `starSystem.stars[${i}].visual`, STAR_VISUAL_SCHEMA, warnings),
    });
  }

  const planets: PlanetBodyPreset[] = [];
  for (let i = 0; i < rawPlanets.length; i++) {
    const p = asRecord(rawPlanets[i]) ?? {};
    const parsed = v.safeParse(PlanetCoreSchema, p);
    if (!parsed.success) {
      const badId = !v.is(SafeIdSchema, p.id);
      errors.push({ path: badId ? `starSystem.planets[${i}].id` : `starSystem.planets[${i}]`, message: badId ? "Invalid planet id." : "Planet requires finite positive semimajorAu, periodYears, and radiusKm." });
      return null;
    }
    const core = parsed.output;
    if (seenIds.has(core.id)) {
      errors.push({ path: `starSystem.planets[${i}].id`, message: `Duplicate body id "${core.id}".` });
      return null;
    }
    seenIds.add(core.id);
    parentIds.add(core.id);
    const kepRec = asRecord(p.kepler);
    planets.push({
      ...core,
      name: v.parse(trimLabel(core.id, 64), p.name),
      color: v.is(HexColorSchema, p.color) ? p.color : "#8eb6dc",
      canonicalPhaseRad: v.parse(clamped(i * 1.1, 0, Math.PI * 2), p.canonicalPhaseRad),
      ...(kepRec ? { kepler: v.parse(PlanetKeplerSchema, kepRec) } : {}),
      visual: sanitizeBodyVisual(p.visual, `starSystem.planets[${i}].visual`, PLANET_VISUAL_SCHEMA, warnings),
    });
  }

  const moons: MoonBodyPreset[] = [];
  if (Array.isArray(obj.moons)) {
    if (obj.moons.length > 32) {
      warnings.push({ path: "starSystem.moons", message: `Capped moons at 32 entries (received ${obj.moons.length}).` });
    }
    for (let i = 0; i < Math.min(obj.moons.length, 32); i++) {
      const m = asRecord(obj.moons[i]);
      const mid = v.safeParse(SafeIdSchema, m?.id);
      const pid = v.safeParse(SafeIdSchema, m?.parentId);
      const mVis = asRecord(m?.visual);
      const mTex = mVis ? sanitizeTexFile(mVis.texFile, `starSystem.moons[${i}].visual.texFile`, warnings) : undefined;
      if (!m || !mid.success || !pid.success || !mVis || !mTex) {
        warnings.push({ path: `starSystem.moons[${i}]`, message: "Skipped invalid moon entry." });
        continue;
      }
      if (!parentIds.has(pid.output)) {
        errors.push({ path: `starSystem.moons[${i}].parentId`, message: `Unknown moon parentId "${pid.output}".` });
        return null;
      }
      if (seenIds.has(mid.output)) {
        errors.push({ path: `starSystem.moons[${i}].id`, message: `Duplicate body id "${mid.output}".` });
        return null;
      }
      seenIds.add(mid.output);
      const mNorm = sanitizeTexFile(mVis.normalFile, `starSystem.moons[${i}].visual.normalFile`, warnings);
      const haze = v.safeParse(Vec3Schema, mVis.hazeColor);
      const mKepRec = asRecord(m.kepler);
      const mKepCore = mKepRec ? v.safeParse(MoonKeplerCoreSchema, mKepRec) : null;
      const raanRate = mKepRec ? v.safeParse(RaanRateSchema, mKepRec.raanRateDegPerYr) : null;
      const mKep = mKepCore?.success
        ? {
            periodDays: mKepCore.output.periodDays,
            inclinationDeg: mKepCore.output.inclinationDeg,
            raanDeg: mKepCore.output.raanDeg,
            ...(raanRate?.success ? { raanRateDegPerYr: raanRate.output } : {}),
            meanAnomalyJ2000Deg: mKepCore.output.meanAnomalyJ2000Deg,
          }
        : undefined;
      moons.push({
        id: mid.output,
        parentId: pid.output,
        ephemerisSource: v.parse(MoonSourceSchema, m.ephemerisSource),
        ...(mKep ? { kepler: mKep } : {}),
        visual: {
          texFile: mTex,
          ...(mNorm ? { normalFile: mNorm } : {}),
          ...v.parse(MoonVisualScalarsSchema, mVis),
          ...(haze.success ? { hazeColor: haze.output } : {}),
        },
      });
    }
  }

  const minorBodies = sanitizeMinorBodyList(obj.minorBodies, "minorBodies", seenIds, warnings);
  const comets = sanitizeMinorBodyList(obj.comets, "comets", seenIds, warnings);
  const probes = sanitizeMinorBodyList(obj.probes, "probes", seenIds, warnings);

  let belts: BeltsPreset | undefined;
  const bObj = asRecord(obj.belts);
  if (bObj) {
    const mainA = v.safeParse(bounded(0.05, 500), bObj.mainBeltHostSemiMajorAu);
    const outerA = v.safeParse(bounded(0.05, 5000), bObj.outerHostSemiMajorAu);
    if (mainA.success && outerA.success) {
      const rawRes = Array.isArray(bObj.kirkwoodResonances) ? bObj.kirkwoodResonances : [];
      const kirkwoodResonances = rawRes
        .slice(0, 12)
        .map((r) => v.safeParse(KirkwoodSchema, r))
        .filter((r): r is { success: true; output: KirkwoodResonancePreset; typed: true; issues: undefined } => r.success)
        .map((r) => r.output);
      belts = { mainBeltHostSemiMajorAu: mainA.output, outerHostSemiMajorAu: outerA.output, kirkwoodResonances };
    }
  }

  const fbName = v.parse(trimLabel(rawId, 80), obj.name);
  const nameObj = asRecord(obj.name) ?? {};
  const scaleLaw = v.parse(ScaleLawSchema, asRecord(obj.scaleLaw) ?? {});
  const synth = synthesizeFramePresets(planets, scaleLaw);
  const rawFrames = asRecord(obj.framePresets) ?? {};

  return {
    schemaVersion: "ephemeris.star-system.v1",
    id: rawId,
    name: {
      ru: v.parse(trimLabel(fbName, 80), nameObj.ru),
      en: v.parse(trimLabel(fbName, 80), nameObj.en),
      "zh-CN": v.parse(trimLabel(fbName, 80), nameObj["zh-CN"]),
    },
    epoch: v.parse(trimLabel("J2000.0", 64), obj.epoch),
    frame: v.parse(FrameTypeSchema, obj.frame),
    durationYears: v.parse(clamped(250, 1, 10000), obj.durationYears),
    propagator: v.parse(PropagatorSchema, obj.propagator),
    scaleLaw,
    stars,
    planets,
    moons,
    minorBodies,
    comets,
    probes,
    ...(belts ? { belts } : {}),
    framePresets: {
      inner: sanitizeFrameEntry(rawFrames.inner, synth.inner),
      earth: sanitizeFrameEntry(rawFrames.earth, synth.earth),
      outer: sanitizeFrameEntry(rawFrames.outer, synth.outer),
      full: sanitizeFrameEntry(rawFrames.full, synth.full),
    },
  };
}
