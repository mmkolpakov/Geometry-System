/**
 * Pure TypeScript industry-standard configuration parsers & validators for Ephemeris Observatory:
 *   1. CCSDS 502.0-B-3 OMM JSON (Orbit Mean-Elements Message — Space-Track / CelesTrak)
 *   2. NORAD 2LE / 3LE (Two-Line Elements with strict modulo-10 checksum & 1957–2056 epoch pivot)
 *   3. REBOUND / AMUSE-compatible N-body JSON & CSV (barycenter recentering + collision/finite guards)
 *   4. IVOA / Gaia DR3 CSV & JSON (parallax->distLy, p <= 0 guard, ICRS 3D projection)
 *   5. Cobaya / DESI / Planck FLRW+CPL Cosmology JSON (w0/wa/Omega_m/Omega_L/H0/Omega_k)
 *   6. EphemerisConfigV1 Envelope & Classroom MissionPackV1 JSON (+ exporter)
 */

import {
  boolean, check, fallback, finite, maxValue, minValue, number, object, optional,
  picklist, pipe, safeParse, string, transform, tuple, union, unknown,
} from "valibot";
import type { OrbitalElement } from "../kepler";
import type { Body3D } from "../nbody3d";
import { sanitizeSceneProfileOverrides, type CustomSceneProfileMap } from "../../data/sceneProfiles";
import { sanitizeStarSystemPreset, type StarSystemPresetV1 } from "../../data/starSystems";
import {
  cleanText, DEFAULT_MAX_IMPORT_BYTES, safeParseJson,
  type ClassroomMission, type ClassroomMissionStep, type ConfigImporter, type CustomCosmologyConfig,
  type CustomNBodySystem, type CustomStarLandmark, type EphemerisConfigV1Envelope, type ImportContext,
  type ImportFormatId, type ImportIssue, type ImportProvenance, type ImportResult,
  type NormalizedObservatoryImport,
} from "./types";

const EARTH_MU_KM3_S2 = 398600.4418;
const EARTH_RADIUS_KM = 6378.137;
const PARSEC_TO_LY = 3.261563777;
const ALLOWED_ACTS = [
  "red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest",
  "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time",
] as const;

const coerceFinite = (v: unknown): number =>
  typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
const numIn = (min: number, max: number, msg?: string) =>
  pipe(unknown(), transform(coerceFinite), finite(msg), minValue(min, msg), maxValue(max, msg));
const optNum = (min: number, max: number, def: number) => optional(fallback(numIn(min, max), def), def);
const maybeNum = (min: number, max: number) => optional(fallback(optional(numIn(min, max)), undefined));
const optText = (maxLen: number) => optional(pipe(unknown(), transform((v) => cleanText(v, maxLen))), "");
const maybeText = (maxLen: number) => optional(pipe(unknown(), transform((v) => cleanText(v, maxLen) || undefined)));
const wrap360 = (deg: number) => ((deg % 360) + 360) % 360;
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const slugify = (raw: string, fb: string): string =>
  raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || fb;
const fail = (message: string, warnings: ImportIssue[] = [], path = "$"): ImportResult =>
  ({ ok: false, warnings, errors: [{ path, message }] });
const makeProvenance = (
  importerId: ImportFormatId,
  sourceFormat: string,
  sourceLabel: string,
  extra: Partial<ImportProvenance> = {},
): ImportProvenance => ({ importerId, sourceFormat, sourceLabel, importedAt: new Date().toISOString(), ...extra });

const ANGULAR_ERR = "Angular Keplerian elements (i, RAAN, argP, M0) must be finite degrees.";
const OrbitalInputSchema = object({
  id: optText(64),
  name: optText(72),
  noradId: maybeNum(1, 999999),
  epoch: optText(48),
  meanMotion: numIn(0.05, 17.5, "MEAN_MOTION must be in (0.05, 17.5] rev/day."),
  eccentricity: numIn(0, 0.98, "ECCENTRICITY must be in [0, 0.98]."),
  inclinationDeg: numIn(0, 180, ANGULAR_ERR),
  raanDeg: numIn(0, 360, ANGULAR_ERR),
  argPericenterDeg: numIn(0, 360, ANGULAR_ERR),
  meanAnomalyDeg: numIn(0, 360, ANGULAR_ERR),
});

const NBodyMetaSchema = object({
  name: optText(96),
  auPerUnit: optNum(0.05, 20, 0.55),
  albedo: optNum(0, 0.95, 0.3),
  softeningSq: optNum(0, 0.05, 1e-5),
});

const NBodyBodySchema = object({
  id: optText(40),
  kind: optional(fallback(picklist(["star", "planet"]), "star"), "star"),
  mass: numIn(0, 50),
  pos: tuple([numIn(-25, 25), numIn(-25, 25), numIn(-25, 25)]),
  vel: tuple([numIn(-15, 15), numIn(-15, 15), numIn(-15, 15)]),
  tempK: maybeNum(100, 50000),
  luminosity: maybeNum(0, 1000),
  visualRadius: maybeNum(0.02, 0.45),
});

const GaiaRowSchema = object({
  ra: numIn(-360, 720),
  dec: numIn(-90, 90),
  distExplicit: maybeNum(0.1, 50000),
  parallaxMas: maybeNum(-1000, 10000),
  name: optText(72),
  id: optText(64),
  tempK: optNum(1500, 50000, 5780),
  absMag: optNum(-12, 22, 4.8),
  spectral: optText(24),
  note: optText(220),
});

const CosmologyInputSchema = object({
  name: optText(80),
  omegaM: numIn(0, 2.5),
  omegaL: optional(numIn(-1.5, 2.5)),
  w0: optional(numIn(-2.5, 0.5), -1.0),
  wa: optional(numIn(-3.5, 2.5), 0.0),
  h0: optional(numIn(40, 100), 67.4),
  curvatureK: maybeNum(-1, 1),
});

const ActSchema = picklist(ALLOWED_ACTS);
const MissionMetaSchema = object({
  id: optText(64),
  title: optText(120),
  summary: optText(300),
  audience: optText(64),
  durationMin: optNum(1, 90, 15),
});
const MissionStepSchema = object({
  id: optText(48),
  prompt: pipe(string(), transform((v) => cleanText(v, 240)), check((s) => s.length > 0)),
  hint: maybeText(240),
  query: maybeText(280),
  checkKey: maybeText(48),
  checkMin: maybeNum(-1e9, 1e9),
  checkMax: maybeNum(-1e9, 1e9),
  checkEquals: optional(fallback(optional(union([string(), number(), boolean()])), undefined)),
});

function parseCsvRows(trimmed: string): Record<string, string>[] {
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (lines.length < 2) return [];
  const cols = lines[0].split(",").map((c) => c.trim().toLowerCase());
  return lines.slice(1).map((row) => {
    const vals = row.split(",").map((v) => v.trim());
    return Object.fromEntries(cols.map((c, idx) => [c, vals[idx] ?? ""]));
  });
}

function parseJsonObject(
  rawText: string,
  maxBytes?: number,
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const parsed = safeParseJson(rawText, maxBytes);
  return parsed.ok && isRecord(parsed.value)
    ? { ok: true, value: parsed.value }
    : { ok: false, error: parsed.ok ? "Expected JSON object." : parsed.error };
}

/** Exact semi-major axis in km from mean motion (rev/day): a = (mu / n^2)^(1/3). */
export function semiMajorAxisKmFromMeanMotion(meanMotionRevDay: number): number {
  const nRadS = (meanMotionRevDay * Math.PI * 2) / 86400;
  return Math.cbrt(EARTH_MU_KM3_S2 / (nRadS * nRadS));
}

/** Compute NORAD TLE modulo-10 checksum over characters 0..67. */
export function computeTleChecksum(line: string): number {
  let sum = 0;
  for (let i = 0; i < Math.min(68, line.length); i++) {
    const ch = line[i];
    if (ch >= "0" && ch <= "9") sum += ch.charCodeAt(0) - 48;
    else if (ch === "-") sum += 1;
  }
  return sum % 10;
}

function tleEpochToIso(yyStr: string, dayFracStr: string): string | null {
  const yy = Number.parseInt(yyStr, 10);
  const dayFrac = Number.parseFloat(dayFracStr);
  if (!Number.isFinite(yy) || !Number.isFinite(dayFrac) || dayFrac < 1 || dayFrac > 367) return null;
  const year = yy >= 57 ? 1900 + yy : 2000 + yy;
  return new Date(Date.UTC(year, 0, 1, 0, 0, 0) + (dayFrac - 1) * 86400_000).toISOString();
}

function normalizeOrbitalElement(
  raw: Record<string, unknown>,
  pathPrefix: string,
  errors: ImportIssue[],
  warnings: ImportIssue[],
  idx: number,
): OrbitalElement | null {
  const parsed = safeParse(OrbitalInputSchema, raw);
  if (!parsed.success) {
    const issue = parsed.issues[0];
    const key = String(issue.path?.[0]?.key ?? "");
    const path = key === "meanMotion" || key === "eccentricity" ? `${pathPrefix}.${key}` : pathPrefix;
    errors.push({ path, message: issue.message });
    return null;
  }
  const d = parsed.output;
  const name = d.name || `Custom Sat ${idx + 1}`;
  const aKm = semiMajorAxisKmFromMeanMotion(d.meanMotion);
  const perigeeKm = aKm * (1 - d.eccentricity);
  if (aKm < EARTH_RADIUS_KM + 80) {
    errors.push({ path: `${pathPrefix}.meanMotion`, message: `Decayed orbit: semi-major axis ${aKm.toFixed(0)} km < Earth radius.` });
    return null;
  }
  if (perigeeKm < EARTH_RADIUS_KM + 90) {
    warnings.push({ path: `${pathPrefix}.eccentricity`, message: `${name}: low perigee (${(perigeeKm - EARTH_RADIUS_KM).toFixed(0)} km altitude).` });
  }
  return {
    id: slugify(d.id || name, `custom-sat-${idx + 1}`),
    name,
    noradId: Math.round(d.noradId ?? 90000 + idx),
    epoch: d.epoch || new Date().toISOString(),
    meanMotion: d.meanMotion,
    eccentricity: d.eccentricity,
    inclinationDeg: d.inclinationDeg,
    raanDeg: wrap360(d.raanDeg),
    argPericenterDeg: wrap360(d.argPericenterDeg),
    meanAnomalyDeg: wrap360(d.meanAnomalyDeg),
  };
}

/** 1. NORAD 2LE / 3LE Importer */
export const noradTleImporter: ConfigImporter = {
  id: "norad-tle",
  label: "NORAD TLE / 3LE",
  standard: "NORAD / Space-Track 2LE & 3LE",
  extensions: [".tle", ".3le", ".txt"],
  targetActs: ["red-coast"],
  canImport(rawText: string, filename?: string): boolean {
    if (filename && /\.(tle|3le)$/i.test(filename)) return true;
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.some((l) => l.startsWith("1 ") && l.length >= 68) && lines.some((l) => l.startsWith("2 ") && l.length >= 68);
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    if (rawText.length > (ctx?.maxBytes ?? DEFAULT_MAX_IMPORT_BYTES)) return fail("TLE payload exceeds 512 KB limit.", warnings);
    const rawLines = rawText.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim().length > 0 && !l.trim().startsWith("#"));
    const orbitals: OrbitalElement[] = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (!line.startsWith("1 ")) continue;
      const line2 = rawLines[i + 1];
      if (!line2 || !line2.startsWith("2 ")) {
        errors.push({ path: `line:${i + 1}`, message: "TLE line 1 missing matching line 2." });
        continue;
      }
      i++;
      if (line.length < 69 || line2.length < 69) {
        errors.push({ path: `line:${i}`, message: "TLE lines must be at least 69 characters long." });
        continue;
      }
      const sat1 = line.slice(2, 7).trim();
      const sat2 = line2.slice(2, 7).trim();
      if (sat1 !== sat2) {
        errors.push({ path: `line:${i}`, message: `Satellite catalog number mismatch (${sat1} vs ${sat2}).` });
        continue;
      }
      if (computeTleChecksum(line) !== Number.parseInt(line[68], 10) || computeTleChecksum(line2) !== Number.parseInt(line2[68], 10)) {
        errors.push({ path: `line:${i}`, message: `Invalid NORAD modulo-10 checksum for catalog #${sat1}.` });
        continue;
      }
      const prevLine = i > 1 ? rawLines[i - 2].trim() : "";
      const name = prevLine && !prevLine.startsWith("1 ") && !prevLine.startsWith("2 ")
        ? cleanText(prevLine.replace(/^0\s+/, ""), 64)
        : `NORAD ${sat1}`;
      const epochIso = tleEpochToIso(line.slice(18, 20), line.slice(20, 32));
      if (!epochIso) {
        errors.push({ path: `line:${i}`, message: `Invalid TLE epoch field for ${name}.` });
        continue;
      }
      const norm = normalizeOrbitalElement(
        {
          id: `tle-${sat1}`, name, noradId: Number.parseInt(sat1, 10), epoch: epochIso,
          meanMotion: Number.parseFloat(line2.slice(52, 63)),
          eccentricity: Number.parseFloat(`0.${line2.slice(26, 33).trim()}`),
          inclinationDeg: Number.parseFloat(line2.slice(8, 16)),
          raanDeg: Number.parseFloat(line2.slice(17, 25)),
          argPericenterDeg: Number.parseFloat(line2.slice(34, 42)),
          meanAnomalyDeg: Number.parseFloat(line2.slice(43, 51)),
        },
        `tle[${orbitals.length}]`, errors, warnings, orbitals.length,
      );
      if (norm) orbitals.push(norm);
      if (orbitals.length >= 32) {
        warnings.push({ path: "$", message: "Capped import at 32 satellites for 60 FPS rendering." });
        break;
      }
    }

    if (orbitals.length === 0) {
      if (errors.length === 0) errors.push({ path: "$", message: "No valid NORAD TLE pairs found." });
      return { ok: false, warnings, errors };
    }
    return {
      ok: true, warnings, errors,
      data: {
        name: `NORAD TLE (${orbitals.length})`,
        orbitals,
        provenance: makeProvenance("norad-tle", "NORAD 2LE/3LE", ctx?.filename || orbitals.map((o) => o.name).slice(0, 3).join(", "), {
          epoch: orbitals[0].epoch, frame: "TEME", units: "deg, rev/day",
        }),
      },
    };
  },
};

/** 2. CCSDS 502.0-B-3 OMM JSON Importer */
export const ccsdsOmmImporter: ConfigImporter = {
  id: "ccsds-omm-json",
  label: "CCSDS OMM JSON",
  standard: "CCSDS 502.0-B-3 (CelesTrak / Space-Track)",
  extensions: [".omm.json", ".json"],
  targetActs: ["red-coast"],
  canImport(rawText: string): boolean {
    const trimmed = rawText.trim();
    return (trimmed.startsWith("{") || trimmed.startsWith("[")) && /"MEAN_MOTION"\s*:/.test(trimmed) && /"INCLINATION"\s*:/.test(trimmed);
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const parsed = safeParseJson(rawText, ctx?.maxBytes);
    if (!parsed.ok) return fail(parsed.error, warnings);
    const items = Array.isArray(parsed.value) ? parsed.value : [parsed.value];
    const orbitals: OrbitalElement[] = [];

    for (let i = 0; i < Math.min(items.length, 32); i++) {
      const rec = items[i];
      if (!isRecord(rec)) {
        errors.push({ path: `$[${i}]`, message: "OMM record must be a JSON object." });
        continue;
      }
      const norm = normalizeOrbitalElement(
        {
          id: rec.OBJECT_ID ?? rec.NORAD_CAT_ID ?? rec.OBJECT_NAME, name: rec.OBJECT_NAME, noradId: rec.NORAD_CAT_ID,
          epoch: rec.EPOCH, meanMotion: rec.MEAN_MOTION, eccentricity: rec.ECCENTRICITY,
          inclinationDeg: rec.INCLINATION, raanDeg: rec.RA_OF_ASC_NODE,
          argPericenterDeg: rec.ARG_OF_PERICENTER, meanAnomalyDeg: rec.MEAN_ANOMALY,
        },
        `$[${i}]`, errors, warnings, i,
      );
      if (norm) orbitals.push(norm);
    }

    if (orbitals.length === 0) return { ok: false, warnings, errors };
    return {
      ok: true, warnings, errors,
      data: {
        name: `CCSDS OMM (${orbitals.length})`,
        orbitals,
        provenance: makeProvenance("ccsds-omm-json", "CCSDS 502.0-B-3 OMM JSON", ctx?.filename || orbitals[0].name, {
          epoch: orbitals[0].epoch, frame: "TEME", units: "deg, rev/day",
        }),
      },
    };
  },
};

function normalizeNBodyPayload(raw: Record<string, unknown>, errors: ImportIssue[], warnings: ImportIssue[]): CustomNBodySystem | null {
  const rawBodies = raw.bodies ?? raw.particles;
  if (!Array.isArray(rawBodies) || rawBodies.length < 3 || rawBodies.length > 6) {
    errors.push({ path: "tripleSystem.bodies", message: "N-body system requires 3 to 6 bodies (stars + optional planet)." });
    return null;
  }
  const bodies: Body3D[] = [];
  for (let i = 0; i < rawBodies.length; i++) {
    const b = rawBodies[i];
    if (!isRecord(b)) {
      errors.push({ path: `bodies[${i}]`, message: "Body entry must be an object." });
      return null;
    }
    const parsed = safeParse(NBodyBodySchema, {
      id: b.id, kind: b.kind, mass: b.mass ?? b.m,
      pos: Array.isArray(b.pos) ? b.pos : [b.x, b.y, b.z],
      vel: Array.isArray(b.vel) ? b.vel : [b.vx, b.vy, b.vz],
      tempK: b.tempK, luminosity: b.luminosity, visualRadius: b.visualRadius,
    });
    if (!parsed.success || (parsed.output.kind === "star" && parsed.output.mass < 0.01)) {
      errors.push({ path: `bodies[${i}]`, message: "Body mass, pos[3], and vel[3] must be finite and within physical bounds." });
      return null;
    }
    const d = parsed.output;
    const isPlanet = d.kind === "planet";
    bodies.push({
      id: slugify(d.id || `${d.kind}-${i}`, `${d.kind}-${i}`),
      kind: d.kind,
      mass: isPlanet ? 0 : d.mass,
      luminosity: isPlanet ? 0 : (d.luminosity ?? Math.pow(Math.max(0.1, d.mass), 3.5)),
      tempK: d.tempK ?? (isPlanet ? 260 : 5800),
      visualRadius: d.visualRadius ?? (isPlanet ? 0.055 : 0.13),
      pos: [...d.pos],
      vel: [...d.vel],
    });
  }

  const stars = bodies.filter((b) => b.kind === "star");
  if (stars.length < 2) {
    errors.push({ path: "tripleSystem.bodies", message: "At least 2 massive stars are required." });
    return null;
  }
  if (!bodies.some((b) => b.kind === "planet")) {
    const totalM = stars.reduce((acc, s) => acc + s.mass, 0);
    bodies.push({
      id: "planet", kind: "planet", mass: 0, luminosity: 0, tempK: 260, visualRadius: 0.055,
      pos: [5.2, 0.2, 0], vel: [0, -0.04, Math.sqrt(totalM / 5.2) * 0.92],
    });
    warnings.push({ path: "tripleSystem.bodies", message: "Added passive test planet at r = 5.2 for Act 03 surface sky." });
  }

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const d = Math.hypot(bodies[i].pos[0] - bodies[j].pos[0], bodies[i].pos[1] - bodies[j].pos[1], bodies[i].pos[2] - bodies[j].pos[2]);
      if (d <= bodies[i].visualRadius + bodies[j].visualRadius + 0.05) {
        errors.push({ path: `bodies[${i},${j}]`, message: `Initial overlap between ${bodies[i].id} and ${bodies[j].id} (separation ${d.toFixed(3)}).` });
        return null;
      }
    }
  }

  const cm = [0, 0, 0];
  const vm = [0, 0, 0];
  let totalM = 0;
  for (const b of bodies) {
    if (b.mass <= 0) continue;
    totalM += b.mass;
    for (let k = 0; k < 3; k++) {
      cm[k] += b.mass * b.pos[k];
      vm[k] += b.mass * b.vel[k];
    }
  }
  const invM = totalM > 0 ? 1 / totalM : 0;
  const meta = safeParse(NBodyMetaSchema, raw);
  const md = meta.success ? meta.output : { name: "", auPerUnit: 0.55, albedo: 0.3, softeningSq: 1e-5 };
  const name = md.name || "Custom 3-Body System";
  return {
    id: slugify(name, "custom-triple"),
    name,
    auPerUnit: md.auPerUnit,
    albedo: md.albedo,
    softeningSq: md.softeningSq,
    bodies: bodies.map((b) => ({
      ...b,
      pos: [b.pos[0] - cm[0] * invM, b.pos[1] - cm[1] * invM, b.pos[2] - cm[2] * invM],
      vel: [b.vel[0] - vm[0] * invM, b.vel[1] - vm[1] * invM, b.vel[2] - vm[2] * invM],
    })),
  };
}

/** 3. REBOUND / AMUSE-compatible N-body JSON & CSV Importer */
export const reboundNBodyImporter: ConfigImporter = {
  id: "rebound-nbody",
  label: "REBOUND / AMUSE N-Body",
  standard: "REBOUND / AMUSE State Vector (JSON / CSV)",
  extensions: [".nbody.json", ".json", ".csv"],
  targetActs: ["three-suns", "surface-sky"],
  canImport(rawText: string): boolean {
    const trimmed = rawText.trim();
    if (trimmed.startsWith("{")) {
      return (/"bodies"\s*:/.test(trimmed) || /"particles"\s*:/.test(trimmed)) && !/"schemaVersion"\s*:\s*"ephemeris\.config\.v1"/.test(trimmed);
    }
    const header = trimmed.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith("#"))?.toLowerCase() ?? "";
    return header.includes("mass") && header.includes("vx") && header.includes("vz");
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const trimmed = rawText.trim();
    let payload: Record<string, unknown>;

    if (trimmed.startsWith("{")) {
      const parsed = parseJsonObject(trimmed, ctx?.maxBytes);
      if (!parsed.ok) return fail(parsed.error, warnings);
      payload = parsed.value;
    } else {
      const rows = parseCsvRows(trimmed);
      if (rows.length < 3) return fail("N-body CSV needs header + at least 3 rows.", warnings);
      payload = {
        name: cleanText(ctx?.filename?.replace(/\.csv$/i, ""), 80) || "CSV N-Body",
        bodies: rows.map((obj) => ({
          id: obj.id || obj.name, kind: obj.kind === "planet" ? "planet" : "star",
          mass: obj.mass ?? obj.m, luminosity: obj.luminosity || undefined,
          tempK: obj.tempk || obj.teff || undefined,
          pos: [obj.x, obj.y, obj.z], vel: [obj.vx, obj.vy, obj.vz],
        })),
      };
    }

    const sys = normalizeNBodyPayload(payload, errors, warnings);
    if (!sys) return { ok: false, warnings, errors };
    return {
      ok: true, warnings, errors,
      data: {
        name: sys.name,
        tripleSystem: sys,
        provenance: makeProvenance("rebound-nbody", trimmed.startsWith("{") ? "REBOUND N-Body JSON" : "REBOUND N-Body CSV", ctx?.filename || sys.name, {
          frame: "BARYCENTRIC", units: "G=M_sun=1 (auto-recentered)",
        }),
      },
    };
  },
};

function raDecDistToScenePos(raDeg: number, decDeg: number, distLy: number): [number, number, number] {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const cosD = Math.cos(dec);
  return [+(distLy * cosD * Math.cos(ra)).toFixed(4), +(distLy * Math.sin(dec)).toFixed(4), +(-distLy * cosD * Math.sin(ra)).toFixed(4)];
}

/** 4. IVOA / Gaia DR3 CSV & JSON Importer */
export const gaiaIvoaImporter: ConfigImporter = {
  id: "gaia-ivoa",
  label: "IVOA / Gaia DR3 CSV",
  standard: "IVOA / ESA Gaia DR3 Catalog (CSV / JSON)",
  extensions: [".csv", ".json"],
  targetActs: ["dark-forest"],
  canImport(rawText: string): boolean {
    const trimmed = rawText.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      return /"ra"\s*:/.test(trimmed) && /"dec"\s*:/.test(trimmed) && (/"parallax/i.test(trimmed) || /"distLy"|"dist_ly"/.test(trimmed));
    }
    const header = trimmed.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith("#"))?.toLowerCase() ?? "";
    return header.includes("ra") && header.includes("dec") && (header.includes("parallax") || header.includes("dist"));
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const trimmed = rawText.trim();
    const isJson = trimmed.startsWith("[") || trimmed.startsWith("{");
    let rows: Record<string, unknown>[];

    if (isJson) {
      const parsed = safeParseJson(trimmed, ctx?.maxBytes);
      if (!parsed.ok) return fail(parsed.error, warnings);
      const val = parsed.value;
      rows = Array.isArray(val) ? val : isRecord(val) && Array.isArray(val.stars) ? val.stars : isRecord(val) ? [val] : [];
    } else {
      rows = parseCsvRows(trimmed);
      if (rows.length === 0) return fail("Gaia CSV requires a header row and at least 1 star.", warnings);
    }

    const landmarks: CustomStarLandmark[] = [];
    const seenIds = new Set<string>();
    for (let i = 0; i < Math.min(rows.length, 64); i++) {
      const r = rows[i];
      if (!isRecord(r)) continue;
      const parsed = safeParse(GaiaRowSchema, {
        ra: r.ra, dec: r.dec,
        distExplicit: r.distly ?? r.dist_ly ?? r.distLy,
        parallaxMas: r.parallax ?? r.parallax_mas,
        name: r.name ?? r.designation ?? r.source_id ?? r.id,
        id: r.id ?? r.source_id,
        tempK: r.tempk ?? r.tempK ?? r.teff_gspphot ?? r.teff,
        absMag: r.absmag ?? r.absMag ?? r.phot_g_mean_mag,
        spectral: r.spectral ?? r.sptype,
        note: r.note,
      });
      if (!parsed.success) {
        errors.push({ path: `stars[${i}]`, message: "Invalid RA or Dec coordinates." });
        continue;
      }
      const d = parsed.output;
      let distLy = d.distExplicit ?? (d.parallaxMas !== undefined && d.parallaxMas > 0 ? (1000 / d.parallaxMas) * PARSEC_TO_LY : null);
      if (distLy === null) {
        errors.push({ path: `stars[${i}].parallax`, message: "Parallax must be > 0 mas unless explicit positive distLy is provided." });
        continue;
      }
      if (distLy > 50000) {
        warnings.push({ path: `stars[${i}]`, message: `Clamped star distance ${distLy.toFixed(0)} ly to 50,000 ly.` });
        distLy = 50000;
      }
      const ra = wrap360(d.ra);
      const name = d.name || `Gaia Star ${i + 1}`;
      let id = slugify(d.id || name, `gaia-${i + 1}`);
      if (seenIds.has(id)) id = `${id}-${i + 1}`;
      seenIds.add(id);

      landmarks.push({
        id, name, ra, dec: d.dec, distLy: +distLy.toFixed(3), tempK: Math.round(d.tempK),
        spectral: d.spectral || (d.tempK > 7500 ? "A2V" : d.tempK > 5200 ? "G2V" : d.tempK > 3900 ? "K2V" : "M2V"),
        absMag: +d.absMag.toFixed(2),
        position: raDecDistToScenePos(ra, d.dec, distLy),
        note: d.note || `Imported Gaia/ICRS star (${distLy.toFixed(2)} ly, ${Math.round(d.tempK)} K).`,
      });
    }

    if (landmarks.length === 0) return { ok: false, warnings, errors };
    return {
      ok: true, warnings, errors,
      data: {
        name: `Gaia Catalog (${landmarks.length})`,
        landmarks,
        provenance: makeProvenance("gaia-ivoa", isJson ? "Gaia/IVOA JSON" : "Gaia/IVOA CSV", ctx?.filename || `${landmarks.length} stars`, {
          frame: "ICRS", units: "deg, mas/ly, K",
        }),
      },
    };
  },
};

/** 5. Cobaya / DESI / Planck Cosmology CPL JSON Importer */
export const cosmologyCplImporter: ConfigImporter = {
  id: "cosmology-cpl",
  label: "FLRW / CPL Cosmology JSON",
  standard: "Cobaya / DESI / Planck Parameter JSON",
  extensions: [".cosmo.json", ".json"],
  targetActs: ["geometry-cosmos"],
  canImport(rawText: string): boolean {
    const trimmed = rawText.trim();
    return trimmed.startsWith("{") && /"omegaM"|"Omega_m"|"omega_m"/.test(trimmed) && /"w0"/.test(trimmed) && !/"schemaVersion"\s*:\s*"ephemeris\.config\.v1"/.test(trimmed);
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const obj = parseJsonObject(rawText, ctx?.maxBytes);
    if (!obj.ok) return fail(obj.error);
    const r = obj.value;
    const parsed = safeParse(CosmologyInputSchema, {
      name: r.name, omegaM: r.omegaM ?? r.Omega_m ?? r.omega_m,
      omegaL: r.omegaL ?? r.Omega_L ?? r.omega_l, w0: r.w0, wa: r.wa,
      h0: r.h0 ?? r.H0, curvatureK: r.curvatureK,
    });
    if (!parsed.success) return fail("Cosmology requires valid finite Omega_m (>=0), Omega_L, w0, wa, and H0 (>0).");
    const d = parsed.output;
    const omegaL = d.omegaL ?? 1 - d.omegaM;
    const derivedK = Math.max(-1, Math.min(1, -(1 - d.omegaM - omegaL) * 2.5));
    const cosmology: CustomCosmologyConfig = {
      name: d.name || "Custom FLRW/CPL Model",
      h0: d.h0, omegaM: +d.omegaM.toFixed(4), omegaL: +omegaL.toFixed(4),
      w0: +d.w0.toFixed(3), wa: +d.wa.toFixed(3), curvatureK: +(d.curvatureK ?? derivedK).toFixed(3),
    };
    return {
      ok: true, warnings: [], errors: [],
      data: {
        name: cosmology.name,
        cosmology,
        provenance: makeProvenance("cosmology-cpl", "FLRW / CPL Parameter JSON", ctx?.filename || cosmology.name, {
          units: "H0 km/s/Mpc, CPL w(a)=w0+wa(1-a)",
        }),
      },
    };
  },
};

function normalizeMissions(rawList: unknown, errors: ImportIssue[]): ClassroomMission[] {
  if (!Array.isArray(rawList)) return [];
  const out: ClassroomMission[] = [];
  for (let i = 0; i < Math.min(rawList.length, 20); i++) {
    const m = rawList[i];
    if (!isRecord(m)) continue;
    const actText = cleanText(m.act, 32);
    const actRes = safeParse(ActSchema, actText);
    if (!actRes.success) {
      errors.push({ path: `missions[${i}].act`, message: `Unknown act "${actText}".` });
      continue;
    }
    const steps: ClassroomMissionStep[] = [];
    for (let j = 0; j < Math.min(Array.isArray(m.steps) ? m.steps.length : 0, 10); j++) {
      const sRes = safeParse(MissionStepSchema, (m.steps as unknown[])[j]);
      if (!sRes.success) continue;
      if (sRes.output.query && /^https?:|^javascript:/i.test(sRes.output.query)) {
        errors.push({ path: `missions[${i}].steps[${j}].query`, message: "External URLs are not allowed in mission queries." });
        continue;
      }
      steps.push({ ...sRes.output, id: slugify(sRes.output.id || `step-${j + 1}`, `step-${j + 1}`) });
    }
    if (steps.length === 0) continue;
    const meta = safeParse(MissionMetaSchema, m);
    const md = meta.success ? meta.output : { id: "", title: "", summary: "", audience: "", durationMin: 15 };
    out.push({
      id: slugify(md.id || `custom-mission-${i + 1}`, `custom-mission-${i + 1}`),
      title: md.title || `Custom Lab ${i + 1}`,
      summary: md.summary, audience: md.audience || "Custom Lab",
      act: actRes.output, durationMin: Math.round(md.durationMin), steps, custom: true,
    });
  }
  return out;
}

/** 6. EphemerisConfigV1 Envelope & MissionPackV1 Importer */
export const ephemerisBundleImporter: ConfigImporter = {
  id: "ephemeris-config-v1",
  label: "Ephemeris Config v1 / Mission Pack",
  standard: "JSON Schema Draft 2020-12 (ephemeris.config.v1)",
  extensions: [".ephemeris.json", ".mission.json", ".json"],
  targetActs: [...ALLOWED_ACTS],
  canImport(rawText: string): boolean {
    const trimmed = rawText.trim();
    return trimmed.startsWith("{") && (/"schemaVersion"\s*:\s*"ephemeris\.(?:config|star-system)\.v1"/.test(trimmed) || /"missions"\s*:/.test(trimmed));
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const obj = parseJsonObject(rawText, ctx?.maxBytes);
    if (!obj.ok) return fail(obj.error, warnings);
    const env = obj.value;
    const out: NormalizedObservatoryImport = {
      name: cleanText(env.name, 120) || "Ephemeris Bundle",
      author: cleanText(env.author, 120) || undefined,
      provenance: makeProvenance("ephemeris-config-v1", "EphemerisConfigV1 (JSON Schema 2020-12)", ctx?.filename || cleanText(env.name, 80) || "Bundle", {
        epoch: cleanText(isRecord(env.provenance) ? env.provenance.epoch : undefined, 48) || undefined,
      }),
    };

    if (Array.isArray(env.orbitals)) {
      const orbs = env.orbitals
        .slice(0, 32)
        .map((rec, i) => isRecord(rec) ? normalizeOrbitalElement(
          { ...rec, meanMotion: rec.meanMotionRevDay ?? rec.meanMotion, argPericenterDeg: rec.argPerigeeDeg ?? rec.argPericenterDeg },
          `orbitals[${i}]`, errors, warnings, i,
        ) : null)
        .filter((x): x is OrbitalElement => x !== null);
      if (orbs.length > 0) out.orbitals = orbs;
    }
    if (isRecord(env.tripleSystem)) {
      const sys = normalizeNBodyPayload(env.tripleSystem, errors, warnings);
      if (sys) out.tripleSystem = sys;
    }
    if (Array.isArray(env.landmarks)) {
      const res = gaiaIvoaImporter.parse(JSON.stringify(env.landmarks), ctx);
      warnings.push(...res.warnings); errors.push(...res.errors);
      if (res.data?.landmarks?.length) out.landmarks = res.data.landmarks;
    }
    if (isRecord(env.cosmology)) {
      const res = cosmologyCplImporter.parse(JSON.stringify(env.cosmology), ctx);
      warnings.push(...res.warnings); errors.push(...res.errors);
      if (res.data?.cosmology) out.cosmology = res.data.cosmology;
    }
    if (Array.isArray(env.missions)) {
      const missions = normalizeMissions(env.missions, errors);
      if (missions.length > 0) out.missions = missions;
    }
    if (env.sceneProfiles !== undefined) {
      const profiles = sanitizeSceneProfileOverrides(env.sceneProfiles, errors, warnings);
      if (profiles) out.sceneProfiles = profiles;
    }
    if (env.schemaVersion === "ephemeris.star-system.v1") {
      const sys = sanitizeStarSystemPreset(env, errors, warnings);
      if (sys) { out.starSystem = sys; out.name = sys.name.en; }
    } else if (env.starSystem !== undefined) {
      const sys = sanitizeStarSystemPreset(env.starSystem, errors, warnings);
      if (sys) out.starSystem = sys;
    }

    const hasAny = Boolean(
      out.orbitals?.length || out.tripleSystem || out.landmarks?.length || out.cosmology ||
      out.missions?.length || (out.sceneProfiles && Object.keys(out.sceneProfiles).length > 0) || out.starSystem,
    );
    if (!hasAny) {
      if (errors.length === 0) errors.push({ path: "$", message: "Bundle did not contain any valid orbitals, tripleSystem, landmarks, cosmology, missions, sceneProfiles, or starSystem." });
      return { ok: false, warnings, errors };
    }
    return { ok: true, warnings, errors, data: out };
  },
};

/** Export current active observatory configuration as a clean EphemerisConfigV1 JSON document. */
export function exportObservatoryConfigV1(snapshot: {
  name?: string | undefined;
  orbitals?: OrbitalElement[] | undefined;
  tripleSystem?: CustomNBodySystem | null | undefined;
  landmarks?: CustomStarLandmark[] | undefined;
  cosmology?: CustomCosmologyConfig | undefined;
  missions?: ClassroomMission[] | undefined;
  sceneProfiles?: CustomSceneProfileMap | undefined;
  starSystem?: StarSystemPresetV1 | null | undefined;
}): string {
  const doc: EphemerisConfigV1Envelope = {
    schemaVersion: "ephemeris.config.v1",
    name: snapshot.name || "Ephemeris Observatory Snapshot",
    provenance: { source: "Ephemeris Observatory Export", epoch: new Date().toISOString(), frame: "ICRS", units: "AU, deg, K, G=M_sun=1" },
    ...(snapshot.orbitals?.length
      ? { orbitals: snapshot.orbitals.map(({ argPericenterDeg, meanMotion, ...rest }) => ({ ...rest, argPerigeeDeg: argPericenterDeg, meanMotionRevDay: meanMotion })) }
      : {}),
    ...(snapshot.tripleSystem
      ? {
          tripleSystem: {
            name: snapshot.tripleSystem.name, auPerUnit: snapshot.tripleSystem.auPerUnit,
            albedo: snapshot.tripleSystem.albedo, softeningSq: snapshot.tripleSystem.softeningSq,
            bodies: snapshot.tripleSystem.bodies.map((b) => ({ ...b, pos: [...b.pos] as [number, number, number], vel: [...b.vel] as [number, number, number] })),
          },
        }
      : {}),
    ...(snapshot.landmarks?.length ? { landmarks: snapshot.landmarks.map(({ position: _pos, ...rest }) => rest) } : {}),
    ...(snapshot.cosmology ? { cosmology: snapshot.cosmology } : {}),
    ...(snapshot.missions?.length ? { missions: snapshot.missions } : {}),
    ...(snapshot.sceneProfiles && Object.keys(snapshot.sceneProfiles).length > 0 ? { sceneProfiles: snapshot.sceneProfiles } : {}),
    ...(snapshot.starSystem ? { starSystem: snapshot.starSystem } : {}),
  };
  return JSON.stringify(doc, null, 2);
}
