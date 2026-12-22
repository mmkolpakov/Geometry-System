/**
 * Pure TypeScript industry-standard configuration parsers & validators for Ephemeris Observatory:
 *   1. CCSDS 502.0-B-3 OMM JSON (Orbit Mean-Elements Message — Space-Track / CelesTrak)
 *   2. NORAD 2LE / 3LE (Two-Line Elements with strict modulo-10 checksum & 1957–2056 epoch pivot)
 *   3. REBOUND / AMUSE-compatible N-body JSON & CSV (barycenter recentering + collision/finite guards)
 *   4. IVOA / Gaia DR3 CSV & JSON (parallax->distLy, p <= 0 guard, ICRS 3D projection)
 *   5. Cobaya / DESI / Planck FLRW+CPL Cosmology JSON (w0/wa/Omega_m/Omega_L/H0/Omega_k)
 *   6. EphemerisConfigV1 Envelope & Classroom MissionPackV1 JSON (+ exporter)
 */

import type { OrbitalElement } from "../kepler";
import type { Body3D } from "../nbody3d";
import {
  sanitizeSceneProfileOverrides,
  type CustomSceneProfileMap,
} from "../../data/sceneProfiles";
import {
  sanitizeStarSystemPreset,
  type StarSystemPresetV1,
} from "../../data/starSystems";
import {
  cleanText,
  DEFAULT_MAX_IMPORT_BYTES,
  finiteInRange,
  safeParseJson,
  type ClassroomMission,
  type ClassroomMissionStep,
  type ConfigImporter,
  type CustomCosmologyConfig,
  type CustomNBodySystem,
  type CustomStarLandmark,
  type EphemerisConfigV1Envelope,
  type ImportContext,
  type ImportIssue,
  type ImportResult,
  type NormalizedObservatoryImport,
} from "./types";

const EARTH_MU_KM3_S2 = 398600.4418;
const EARTH_RADIUS_KM = 6378.137;
const PARSEC_TO_LY = 3.261563777;
const ALLOWED_ACTS = new Set([
  "red-coast",
  "three-suns",
  "surface-sky",
  "droplet-qcd",
  "dark-forest",
  "photoid-time",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
]);

function slugify(raw: string, fallback: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || fallback;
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
  if (!Number.isFinite(yy) || !Number.isFinite(dayFrac) || dayFrac < 1 || dayFrac > 367) {
    return null;
  }
  const year = yy >= 57 ? 1900 + yy : 2000 + yy;
  const jan1Ms = Date.UTC(year, 0, 1, 0, 0, 0);
  const epochMs = jan1Ms + (dayFrac - 1) * 86400_000;
  return new Date(epochMs).toISOString();
}

function normalizeOrbitalElement(
  raw: {
    id?: unknown;
    name?: unknown;
    noradId?: unknown;
    epoch?: unknown;
    meanMotion?: unknown;
    eccentricity?: unknown;
    inclinationDeg?: unknown;
    raanDeg?: unknown;
    argPericenterDeg?: unknown;
    meanAnomalyDeg?: unknown;
  },
  pathPrefix: string,
  errors: ImportIssue[],
  warnings: ImportIssue[],
  idx: number,
): OrbitalElement | null {
  const name = cleanText(raw.name, 72) || `Custom Sat ${idx + 1}`;
  const id = slugify(cleanText(raw.id, 64) || name, `custom-sat-${idx + 1}`);
  const noradRaw = finiteInRange(raw.noradId ?? 90000 + idx, 1, 999999);
  const meanMotion = finiteInRange(raw.meanMotion, 0.05, 17.5);
  const eccentricity = finiteInRange(raw.eccentricity, 0, 0.98);
  const inclinationDeg = finiteInRange(raw.inclinationDeg, 0, 180);
  const raanDeg = finiteInRange(raw.raanDeg, 0, 360);
  const argPericenterDeg = finiteInRange(raw.argPericenterDeg, 0, 360);
  const meanAnomalyDeg = finiteInRange(raw.meanAnomalyDeg, 0, 360);

  if (meanMotion === null) {
    errors.push({ path: `${pathPrefix}.meanMotion`, message: "MEAN_MOTION must be in (0.05, 17.5] rev/day." });
    return null;
  }
  if (eccentricity === null) {
    errors.push({ path: `${pathPrefix}.eccentricity`, message: "ECCENTRICITY must be in [0, 0.98]." });
    return null;
  }
  if (inclinationDeg === null || raanDeg === null || argPericenterDeg === null || meanAnomalyDeg === null) {
    errors.push({ path: pathPrefix, message: "Angular Keplerian elements (i, RAAN, argP, M0) must be finite degrees." });
    return null;
  }
  const aKm = semiMajorAxisKmFromMeanMotion(meanMotion);
  const perigeeKm = aKm * (1 - eccentricity);
  if (aKm < EARTH_RADIUS_KM + 80) {
    errors.push({ path: `${pathPrefix}.meanMotion`, message: `Decayed orbit: semi-major axis ${aKm.toFixed(0)} km < Earth radius.` });
    return null;
  }
  if (perigeeKm < EARTH_RADIUS_KM + 90) {
    warnings.push({
      path: `${pathPrefix}.eccentricity`,
      message: `${name}: low perigee (${(perigeeKm - EARTH_RADIUS_KM).toFixed(0)} km altitude).`,
    });
  }

  return {
    id,
    name,
    noradId: Math.round(noradRaw ?? 90000 + idx),
    epoch: cleanText(raw.epoch, 48) || new Date().toISOString(),
    meanMotion,
    eccentricity,
    inclinationDeg,
    raanDeg: ((raanDeg % 360) + 360) % 360,
    argPericenterDeg: ((argPericenterDeg % 360) + 360) % 360,
    meanAnomalyDeg: ((meanAnomalyDeg % 360) + 360) % 360,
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
    if (rawText.length > (ctx?.maxBytes ?? DEFAULT_MAX_IMPORT_BYTES)) {
      return { ok: false, warnings, errors: [{ path: "$", message: "TLE payload exceeds 512 KB limit." }] };
    }
    const rawLines = rawText
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0 && !l.trim().startsWith("#"));
    const orbitals: OrbitalElement[] = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (!line.startsWith("1 ")) continue;
      const line2 = rawLines[i + 1];
      if (!line2 || !line2.startsWith("2 ")) {
        errors.push({ path: `line:${i + 1}`, message: "TLE line 1 missing matching line 2." });
        continue;
      }
      if (line.length < 69 || line2.length < 69) {
        errors.push({ path: `line:${i + 1}`, message: "TLE lines must be at least 69 characters long." });
        i++;
        continue;
      }
      const sat1 = line.slice(2, 7).trim();
      const sat2 = line2.slice(2, 7).trim();
      if (sat1 !== sat2) {
        errors.push({ path: `line:${i + 1}`, message: `Satellite catalog number mismatch (${sat1} vs ${sat2}).` });
        i++;
        continue;
      }
      const c1 = Number.parseInt(line[68], 10);
      const c2 = Number.parseInt(line2[68], 10);
      if (computeTleChecksum(line) !== c1 || computeTleChecksum(line2) !== c2) {
        errors.push({ path: `line:${i + 1}`, message: `Invalid NORAD modulo-10 checksum for catalog #${sat1}.` });
        i++;
        continue;
      }

      const prevLine = i > 0 ? rawLines[i - 1].trim() : "";
      const hasName = prevLine.length > 0 && !prevLine.startsWith("1 ") && !prevLine.startsWith("2 ");
      const name = hasName ? cleanText(prevLine.replace(/^0\s+/, ""), 64) : `NORAD ${sat1}`;
      const epochIso = tleEpochToIso(line.slice(18, 20), line.slice(20, 32));
      if (!epochIso) {
        errors.push({ path: `line:${i + 1}`, message: `Invalid TLE epoch field for ${name}.` });
        i++;
        continue;
      }
      const incl = Number.parseFloat(line2.slice(8, 16));
      const raan = Number.parseFloat(line2.slice(17, 25));
      const ecc = Number.parseFloat(`0.${line2.slice(26, 33).trim()}`);
      const argP = Number.parseFloat(line2.slice(34, 42));
      const m0 = Number.parseFloat(line2.slice(43, 51));
      const meanMotion = Number.parseFloat(line2.slice(52, 63));

      const norm = normalizeOrbitalElement(
        {
          id: `tle-${sat1}`,
          name,
          noradId: Number.parseInt(sat1, 10),
          epoch: epochIso,
          meanMotion,
          eccentricity: ecc,
          inclinationDeg: incl,
          raanDeg: raan,
          argPericenterDeg: argP,
          meanAnomalyDeg: m0,
        },
        `tle[${orbitals.length}]`,
        errors,
        warnings,
        orbitals.length,
      );
      if (norm) orbitals.push(norm);
      i++;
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
      ok: true,
      warnings,
      errors,
      data: {
        name: `NORAD TLE (${orbitals.length})`,
        orbitals,
        provenance: {
          importerId: "norad-tle",
          sourceFormat: "NORAD 2LE/3LE",
          sourceLabel: ctx?.filename || orbitals.map((o) => o.name).slice(0, 3).join(", "),
          epoch: orbitals[0].epoch,
          frame: "TEME",
          units: "deg, rev/day",
          importedAt: new Date().toISOString(),
        },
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
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;
    return /"MEAN_MOTION"\s*:/.test(trimmed) && /"INCLINATION"\s*:/.test(trimmed);
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const parsed = safeParseJson(rawText, ctx?.maxBytes);
    if (!parsed.ok) return { ok: false, warnings, errors: [{ path: "$", message: parsed.error }] };
    const items = Array.isArray(parsed.value) ? parsed.value : [parsed.value];
    const orbitals: OrbitalElement[] = [];

    for (let i = 0; i < Math.min(items.length, 32); i++) {
      const rec = items[i] as Record<string, unknown> | null;
      if (!rec || typeof rec !== "object") {
        errors.push({ path: `$[${i}]`, message: "OMM record must be a JSON object." });
        continue;
      }
      const norm = normalizeOrbitalElement(
        {
          id: rec.OBJECT_ID ?? rec.NORAD_CAT_ID ?? rec.OBJECT_NAME,
          name: rec.OBJECT_NAME,
          noradId: rec.NORAD_CAT_ID,
          epoch: rec.EPOCH,
          meanMotion: rec.MEAN_MOTION,
          eccentricity: rec.ECCENTRICITY,
          inclinationDeg: rec.INCLINATION,
          raanDeg: rec.RA_OF_ASC_NODE,
          argPericenterDeg: rec.ARG_OF_PERICENTER,
          meanAnomalyDeg: rec.MEAN_ANOMALY,
        },
        `$[${i}]`,
        errors,
        warnings,
        i,
      );
      if (norm) orbitals.push(norm);
    }

    if (orbitals.length === 0) return { ok: false, warnings, errors };
    return {
      ok: true,
      warnings,
      errors,
      data: {
        name: `CCSDS OMM (${orbitals.length})`,
        orbitals,
        provenance: {
          importerId: "ccsds-omm-json",
          sourceFormat: "CCSDS 502.0-B-3 OMM JSON",
          sourceLabel: ctx?.filename || orbitals[0].name,
          epoch: orbitals[0].epoch,
          frame: "TEME",
          units: "deg, rev/day",
          importedAt: new Date().toISOString(),
        },
      },
    };
  },
};

function normalizeNBodyPayload(
  raw: Record<string, unknown>,
  errors: ImportIssue[],
  warnings: ImportIssue[],
): CustomNBodySystem | null {
  const rawBodies = raw.bodies ?? raw.particles;
  if (!Array.isArray(rawBodies) || rawBodies.length < 3 || rawBodies.length > 6) {
    errors.push({ path: "tripleSystem.bodies", message: "N-body system requires 3 to 6 bodies (stars + optional planet)." });
    return null;
  }
  const bodies: Body3D[] = [];
  for (let i = 0; i < rawBodies.length; i++) {
    const b = rawBodies[i] as Record<string, unknown>;
    if (!b || typeof b !== "object") {
      errors.push({ path: `bodies[${i}]`, message: "Body entry must be an object." });
      return null;
    }
    const kind = b.kind === "planet" ? "planet" : "star";
    const mass = finiteInRange(b.mass ?? b.m, kind === "planet" ? 0 : 0.01, 50);
    const pos = Array.isArray(b.pos) ? b.pos : [b.x, b.y, b.z];
    const vel = Array.isArray(b.vel) ? b.vel : [b.vx, b.vy, b.vz];
    const px = finiteInRange(pos[0], -25, 25);
    const py = finiteInRange(pos[1], -25, 25);
    const pz = finiteInRange(pos[2], -25, 25);
    const vx = finiteInRange(vel[0], -15, 15);
    const vy = finiteInRange(vel[1], -15, 15);
    const vz = finiteInRange(vel[2], -15, 15);
    if (mass === null || px === null || py === null || pz === null || vx === null || vy === null || vz === null) {
      errors.push({ path: `bodies[${i}]`, message: "Body mass, pos[3], and vel[3] must be finite and within physical bounds." });
      return null;
    }
    const tempK = finiteInRange(b.tempK ?? (kind === "planet" ? 260 : 5800), 100, 50000) ?? 5800;
    const luminosity = finiteInRange(b.luminosity ?? (kind === "planet" ? 0 : Math.pow(Math.max(0.1, mass), 3.5)), 0, 1000) ?? 1;
    const visualRadius = finiteInRange(b.visualRadius ?? (kind === "planet" ? 0.055 : 0.13), 0.02, 0.45) ?? 0.13;
    bodies.push({
      id: slugify(cleanText(b.id, 40) || `${kind}-${i}`, `${kind}-${i}`),
      kind,
      mass: kind === "planet" ? 0 : mass,
      luminosity: kind === "planet" ? 0 : luminosity,
      tempK,
      visualRadius,
      pos: [px, py, pz],
      vel: [vx, vy, vz],
    });
  }

  const stars = bodies.filter((b) => b.kind === "star");
  if (stars.length < 2) {
    errors.push({ path: "tripleSystem.bodies", message: "At least 2 massive stars are required." });
    return null;
  }
  // Ensure a passive test planet exists for Act 03 Surface Sky
  if (!bodies.some((b) => b.kind === "planet")) {
    const totalM = stars.reduce((acc, s) => acc + s.mass, 0);
    const rP = 5.2;
    const vP = Math.sqrt(totalM / rP) * 0.92;
    bodies.push({
      id: "planet",
      kind: "planet",
      mass: 0,
      luminosity: 0,
      tempK: 260,
      visualRadius: 0.055,
      pos: [rP, 0.2, 0],
      vel: [0, -0.04, vP],
    });
    warnings.push({ path: "tripleSystem.bodies", message: "Added passive test planet at r = 5.2 for Act 03 surface sky." });
  }

  // Pairwise initial overlap guard
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const d = Math.hypot(
        bodies[i].pos[0] - bodies[j].pos[0],
        bodies[i].pos[1] - bodies[j].pos[1],
        bodies[i].pos[2] - bodies[j].pos[2],
      );
      if (d <= bodies[i].visualRadius + bodies[j].visualRadius + 0.05) {
        errors.push({
          path: `bodies[${i},${j}]`,
          message: `Initial overlap between ${bodies[i].id} and ${bodies[j].id} (separation ${d.toFixed(3)}).`,
        });
        return null;
      }
    }
  }

  // Recenter massive stars to exact barycenter (zero net linear momentum & center of mass at origin)
  let totalM = 0;
  let cx = 0, cy = 0, cz = 0;
  let vx = 0, vy = 0, vz = 0;
  for (const b of bodies) {
    if (b.mass <= 0) continue;
    totalM += b.mass;
    cx += b.mass * b.pos[0];
    cy += b.mass * b.pos[1];
    cz += b.mass * b.pos[2];
    vx += b.mass * b.vel[0];
    vy += b.mass * b.vel[1];
    vz += b.mass * b.vel[2];
  }
  const invM = totalM > 0 ? 1 / totalM : 0;
  const recentered: Body3D[] = bodies.map((b) => ({
    ...b,
    pos: [b.pos[0] - cx * invM, b.pos[1] - cy * invM, b.pos[2] - cz * invM],
    vel: [b.vel[0] - vx * invM, b.vel[1] - vy * invM, b.vel[2] - vz * invM],
  }));
  const name = cleanText(raw.name, 96) || "Custom 3-Body System";
  return {
    id: slugify(name, "custom-triple"),
    name,
    auPerUnit: finiteInRange(raw.auPerUnit ?? 0.55, 0.05, 20) ?? 0.55,
    albedo: finiteInRange(raw.albedo ?? 0.3, 0, 0.95) ?? 0.3,
    softeningSq: finiteInRange(raw.softeningSq ?? 1e-5, 0, 0.05) ?? 1e-5,
    bodies: recentered,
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
      const parsed = safeParseJson(trimmed, ctx?.maxBytes);
      if (!parsed.ok || !parsed.value || typeof parsed.value !== "object") {
        return { ok: false, warnings, errors: [{ path: "$", message: parsed.ok ? "Expected JSON object." : parsed.error }] };
      }
      payload = parsed.value as Record<string, unknown>;
    } else {
      // Parse CSV with header: id,kind,mass,luminosity,tempK,x,y,z,vx,vy,vz
      const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
      if (lines.length < 4) {
        return { ok: false, warnings, errors: [{ path: "$", message: "N-body CSV needs header + at least 3 rows." }] };
      }
      const cols = lines[0].split(",").map((c) => c.trim().toLowerCase());
      const bodies = lines.slice(1).map((row) => {
        const vals = row.split(",").map((v) => v.trim());
        const obj: Record<string, string> = {};
        cols.forEach((c, idx) => {
          obj[c] = vals[idx] ?? "";
        });
        return {
          id: obj.id || obj.name,
          kind: obj.kind === "planet" ? "planet" : "star",
          mass: Number(obj.mass ?? obj.m),
          luminosity: obj.luminosity ? Number(obj.luminosity) : undefined,
          tempK: obj.tempk || obj.teff ? Number(obj.tempk ?? obj.teff) : undefined,
          pos: [Number(obj.x), Number(obj.y), Number(obj.z)],
          vel: [Number(obj.vx), Number(obj.vy), Number(obj.vz)],
        };
      });
      payload = { name: cleanText(ctx?.filename?.replace(/\.csv$/i, ""), 80) || "CSV N-Body", bodies };
    }

    const sys = normalizeNBodyPayload(payload, errors, warnings);
    if (!sys) return { ok: false, warnings, errors };
    return {
      ok: true,
      warnings,
      errors,
      data: {
        name: sys.name,
        tripleSystem: sys,
        provenance: {
          importerId: "rebound-nbody",
          sourceFormat: trimmed.startsWith("{") ? "REBOUND N-Body JSON" : "REBOUND N-Body CSV",
          sourceLabel: ctx?.filename || sys.name,
          frame: "BARYCENTRIC",
          units: "G=M_sun=1 (auto-recentered)",
          importedAt: new Date().toISOString(),
        },
      },
    };
  },
};

function raDecDistToScenePos(raDeg: number, decDeg: number, distLy: number): [number, number, number] {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const cosD = Math.cos(dec);
  // Matches Act 05 Dark Forest / ICRS right-handed projection
  return [
    +(distLy * cosD * Math.cos(ra)).toFixed(4),
    +(distLy * Math.sin(dec)).toFixed(4),
    +(-distLy * cosD * Math.sin(ra)).toFixed(4),
  ];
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
    let rows: Record<string, unknown>[] = [];

    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const parsed = safeParseJson(trimmed, ctx?.maxBytes);
      if (!parsed.ok) return { ok: false, warnings, errors: [{ path: "$", message: parsed.error }] };
      const val = parsed.value as Record<string, unknown> | unknown[];
      rows = Array.isArray(val) ? (val as Record<string, unknown>[]) : Array.isArray(val?.stars) ? (val.stars as Record<string, unknown>[]) : [val];
    } else {
      const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
      if (lines.length < 2) {
        return { ok: false, warnings, errors: [{ path: "$", message: "Gaia CSV requires a header row and at least 1 star." }] };
      }
      const cols = lines[0].split(",").map((c) => c.trim().toLowerCase());
      rows = lines.slice(1).map((line) => {
        const vals = line.split(",").map((v) => v.trim());
        const obj: Record<string, string> = {};
        cols.forEach((c, idx) => {
          obj[c] = vals[idx] ?? "";
        });
        return obj;
      });
    }

    const landmarks: CustomStarLandmark[] = [];
    const seenIds = new Set<string>();
    for (let i = 0; i < Math.min(rows.length, 64); i++) {
      const r = rows[i];
      const raRaw = finiteInRange(r.ra, -360, 720);
      const dec = finiteInRange(r.dec, -90, 90);
      if (raRaw === null || dec === null) {
        errors.push({ path: `stars[${i}]`, message: "Invalid RA or Dec coordinates." });
        continue;
      }
      const ra = ((raRaw % 360) + 360) % 360;
      const distExplicit = finiteInRange(r.distly ?? r.dist_ly ?? r.distLy, 0.1, 50000);
      const parallaxMas = finiteInRange(r.parallax ?? r.parallax_mas, -1000, 10000);
      let distLy: number | null = distExplicit;
      if (distLy === null) {
        if (parallaxMas !== null && parallaxMas > 0) {
          distLy = (1000 / parallaxMas) * PARSEC_TO_LY;
        } else {
          errors.push({
            path: `stars[${i}].parallax`,
            message: "Parallax must be > 0 mas unless explicit positive distLy is provided.",
          });
          continue;
        }
      }
      if (distLy > 50000) {
        warnings.push({ path: `stars[${i}]`, message: `Clamped star distance ${distLy.toFixed(0)} ly to 50,000 ly.` });
        distLy = 50000;
      }

      const name = cleanText(r.name ?? r.designation ?? r.source_id ?? r.id, 72) || `Gaia Star ${i + 1}`;
      let id = slugify(cleanText(r.id ?? r.source_id, 64) || name, `gaia-${i + 1}`);
      if (seenIds.has(id)) id = `${id}-${i + 1}`;
      seenIds.add(id);

      const tempK = finiteInRange(r.tempk ?? r.tempK ?? r.teff_gspphot ?? r.teff, 1500, 50000) ?? 5780;
      const absMag = finiteInRange(r.absmag ?? r.absMag ?? r.phot_g_mean_mag, -12, 22) ?? 4.8;
      const spectral = cleanText(r.spectral ?? r.sptype, 24) || (tempK > 7500 ? "A2V" : tempK > 5200 ? "G2V" : tempK > 3900 ? "K2V" : "M2V");
      const note = cleanText(r.note, 220) || `Imported Gaia/ICRS star (${distLy.toFixed(2)} ly, ${Math.round(tempK)} K).`;

      landmarks.push({
        id,
        name,
        ra,
        dec,
        distLy: +distLy.toFixed(3),
        tempK: Math.round(tempK),
        spectral,
        absMag: +absMag.toFixed(2),
        position: raDecDistToScenePos(ra, dec, distLy),
        note,
      });
    }

    if (landmarks.length === 0) return { ok: false, warnings, errors };
    return {
      ok: true,
      warnings,
      errors,
      data: {
        name: `Gaia Catalog (${landmarks.length})`,
        landmarks,
        provenance: {
          importerId: "gaia-ivoa",
          sourceFormat: trimmed.startsWith("[") || trimmed.startsWith("{") ? "Gaia/IVOA JSON" : "Gaia/IVOA CSV",
          sourceLabel: ctx?.filename || `${landmarks.length} stars`,
          frame: "ICRS",
          units: "deg, mas/ly, K",
          importedAt: new Date().toISOString(),
        },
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
    if (!trimmed.startsWith("{")) return false;
    return (/"omegaM"|"Omega_m"|"omega_m"/.test(trimmed) && /"w0"/.test(trimmed)) && !/"schemaVersion"\s*:\s*"ephemeris\.config\.v1"/.test(trimmed);
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const parsed = safeParseJson(rawText, ctx?.maxBytes);
    if (!parsed.ok || !parsed.value || typeof parsed.value !== "object") {
      return { ok: false, warnings, errors: [{ path: "$", message: parsed.ok ? "Expected JSON object." : parsed.error }] };
    }
    const r = parsed.value as Record<string, unknown>;
    const omegaM = finiteInRange(r.omegaM ?? r.Omega_m ?? r.omega_m, 0, 2.5);
    const omegaL = finiteInRange(r.omegaL ?? r.Omega_L ?? r.omega_l ?? (omegaM !== null ? 1 - omegaM : null), -1.5, 2.5);
    const w0 = finiteInRange(r.w0 ?? -1.0, -2.5, 0.5);
    const wa = finiteInRange(r.wa ?? 0.0, -3.5, 2.5);
    const h0 = r.h0 !== undefined || r.H0 !== undefined ? finiteInRange(r.h0 ?? r.H0, 40, 100) : 67.4;

    if (omegaM === null || omegaL === null || w0 === null || wa === null || h0 === null) {
      errors.push({ path: "$", message: "Cosmology requires valid finite Omega_m (>=0), Omega_L, w0, wa, and H0 (>0)." });
      return { ok: false, warnings, errors };
    }
    const omegaK = 1 - omegaM - omegaL;
    const derivedK = Math.max(-1, Math.min(1, -omegaK * 2.5));
    const curvatureK = finiteInRange(r.curvatureK ?? derivedK, -1, 1) ?? derivedK;
    const cosmology: CustomCosmologyConfig = {
      name: cleanText(r.name, 80) || "Custom FLRW/CPL Model",
      h0,
      omegaM: +omegaM.toFixed(4),
      omegaL: +omegaL.toFixed(4),
      w0: +w0.toFixed(3),
      wa: +wa.toFixed(3),
      curvatureK: +curvatureK.toFixed(3),
    };
    return {
      ok: true,
      warnings,
      errors,
      data: {
        name: cosmology.name,
        cosmology,
        provenance: {
          importerId: "cosmology-cpl",
          sourceFormat: "FLRW / CPL Parameter JSON",
          sourceLabel: ctx?.filename || cosmology.name,
          units: "H0 km/s/Mpc, CPL w(a)=w0+wa(1-a)",
          importedAt: new Date().toISOString(),
        },
      },
    };
  },
};

function normalizeMissions(
  rawList: unknown,
  errors: ImportIssue[],
): ClassroomMission[] {
  if (!Array.isArray(rawList)) return [];
  const out: ClassroomMission[] = [];
  for (let i = 0; i < Math.min(rawList.length, 20); i++) {
    const m = rawList[i] as Record<string, unknown>;
    if (!m || typeof m !== "object") continue;
    const act = cleanText(m.act, 32);
    if (!ALLOWED_ACTS.has(act)) {
      errors.push({ path: `missions[${i}].act`, message: `Unknown act "${act}".` });
      continue;
    }
    const rawSteps = Array.isArray(m.steps) ? m.steps : [];
    const steps: ClassroomMissionStep[] = [];
    for (let j = 0; j < Math.min(rawSteps.length, 10); j++) {
      const s = rawSteps[j] as Record<string, unknown>;
      if (!s || typeof s !== "object") continue;
      const prompt = cleanText(s.prompt, 240);
      if (!prompt) continue;
      const query = cleanText(s.query, 280);
      if (query && /^https?:|^javascript:/i.test(query)) {
        errors.push({ path: `missions[${i}].steps[${j}].query`, message: "External URLs are not allowed in mission queries." });
        continue;
      }
      steps.push({
        id: slugify(cleanText(s.id, 48) || `step-${j + 1}`, `step-${j + 1}`),
        prompt,
        hint: cleanText(s.hint, 240) || undefined,
        query: query || undefined,
        checkKey: cleanText(s.checkKey, 48) || undefined,
        checkMin: s.checkMin !== undefined ? finiteInRange(s.checkMin, -1e9, 1e9) ?? undefined : undefined,
        checkMax: s.checkMax !== undefined ? finiteInRange(s.checkMax, -1e9, 1e9) ?? undefined : undefined,
        checkEquals:
          typeof s.checkEquals === "string" || typeof s.checkEquals === "number" || typeof s.checkEquals === "boolean"
            ? s.checkEquals
            : undefined,
      });
    }
    if (steps.length === 0) continue;
    out.push({
      id: slugify(cleanText(m.id, 64) || `custom-mission-${i + 1}`, `custom-mission-${i + 1}`),
      title: cleanText(m.title, 120) || `Custom Lab ${i + 1}`,
      summary: cleanText(m.summary, 300),
      audience: cleanText(m.audience, 64) || "Custom Lab",
      act,
      durationMin: Math.round(finiteInRange(m.durationMin ?? 15, 1, 90) ?? 15),
      steps,
      custom: true,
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
  targetActs: Array.from(ALLOWED_ACTS),
  canImport(rawText: string): boolean {
    const trimmed = rawText.trim();
    return (
      trimmed.startsWith("{") &&
      (/"schemaVersion"\s*:\s*"ephemeris\.(?:config|star-system)\.v1"/.test(trimmed) ||
        /"missions"\s*:/.test(trimmed))
    );
  },
  parse(rawText: string, ctx?: ImportContext): ImportResult {
    const errors: ImportIssue[] = [];
    const warnings: ImportIssue[] = [];
    const parsed = safeParseJson(rawText, ctx?.maxBytes);
    if (!parsed.ok || !parsed.value || typeof parsed.value !== "object") {
      return { ok: false, warnings, errors: [{ path: "$", message: parsed.ok ? "Expected JSON object." : parsed.error }] };
    }
    const env = parsed.value as Record<string, unknown>;
    const out: NormalizedObservatoryImport = {
      name: cleanText(env.name, 120) || "Ephemeris Bundle",
      author: cleanText(env.author, 120) || undefined,
      provenance: {
        importerId: "ephemeris-config-v1",
        sourceFormat: "EphemerisConfigV1 (JSON Schema 2020-12)",
        sourceLabel: ctx?.filename || cleanText(env.name, 80) || "Bundle",
        epoch: cleanText((env.provenance as Record<string, unknown> | undefined)?.epoch, 48) || undefined,
        importedAt: new Date().toISOString(),
      },
    };

    if (Array.isArray(env.orbitals)) {
      const orbs: OrbitalElement[] = [];
      for (let i = 0; i < Math.min(env.orbitals.length, 32); i++) {
        const rec = env.orbitals[i] as Record<string, unknown>;
        const norm = normalizeOrbitalElement(
          {
            id: rec.id,
            name: rec.name,
            noradId: rec.noradId,
            epoch: rec.epoch,
            meanMotion: rec.meanMotionRevDay ?? rec.meanMotion,
            eccentricity: rec.eccentricity,
            inclinationDeg: rec.inclinationDeg,
            raanDeg: rec.raanDeg,
            argPericenterDeg: rec.argPerigeeDeg ?? rec.argPericenterDeg,
            meanAnomalyDeg: rec.meanAnomalyDeg,
          },
          `orbitals[${i}]`,
          errors,
          warnings,
          i,
        );
        if (norm) orbs.push(norm);
      }
      if (orbs.length > 0) out.orbitals = orbs;
    }

    if (env.tripleSystem && typeof env.tripleSystem === "object") {
      const sys = normalizeNBodyPayload(env.tripleSystem as Record<string, unknown>, errors, warnings);
      if (sys) out.tripleSystem = sys;
    }

    if (Array.isArray(env.landmarks)) {
      const starRes = gaiaIvoaImporter.parse(JSON.stringify(env.landmarks), ctx);
      warnings.push(...starRes.warnings);
      errors.push(...starRes.errors);
      if (starRes.data?.landmarks?.length) out.landmarks = starRes.data.landmarks;
    }

    if (env.cosmology && typeof env.cosmology === "object") {
      const cRes = cosmologyCplImporter.parse(JSON.stringify(env.cosmology), ctx);
      warnings.push(...cRes.warnings);
      errors.push(...cRes.errors);
      if (cRes.data?.cosmology) out.cosmology = cRes.data.cosmology;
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
      if (sys) {
        out.starSystem = sys;
        out.name = sys.name.en;
      }
    } else if (env.starSystem !== undefined) {
      const sys = sanitizeStarSystemPreset(env.starSystem, errors, warnings);
      if (sys) out.starSystem = sys;
    }

    const hasAny =
      Boolean(out.orbitals?.length) ||
      Boolean(out.tripleSystem) ||
      Boolean(out.landmarks?.length) ||
      Boolean(out.cosmology) ||
      Boolean(out.missions?.length) ||
      Boolean(out.sceneProfiles && Object.keys(out.sceneProfiles).length > 0) ||
      Boolean(out.starSystem);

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
    provenance: {
      source: "Ephemeris Observatory Export",
      epoch: new Date().toISOString(),
      frame: "ICRS",
      units: "AU, deg, K, G=M_sun=1",
    },
  };
  if (snapshot.orbitals?.length) {
    doc.orbitals = snapshot.orbitals.map((o) => ({
      id: o.id,
      name: o.name,
      noradId: o.noradId,
      epoch: o.epoch,
      inclinationDeg: o.inclinationDeg,
      raanDeg: o.raanDeg,
      eccentricity: o.eccentricity,
      argPerigeeDeg: o.argPericenterDeg,
      meanAnomalyDeg: o.meanAnomalyDeg,
      meanMotionRevDay: o.meanMotion,
    }));
  }
  if (snapshot.tripleSystem) {
    doc.tripleSystem = {
      name: snapshot.tripleSystem.name,
      auPerUnit: snapshot.tripleSystem.auPerUnit,
      albedo: snapshot.tripleSystem.albedo,
      softeningSq: snapshot.tripleSystem.softeningSq,
      bodies: snapshot.tripleSystem.bodies.map((b) => ({
        id: b.id,
        kind: b.kind,
        mass: b.mass,
        luminosity: b.luminosity,
        tempK: b.tempK,
        visualRadius: b.visualRadius,
        pos: [...b.pos] as [number, number, number],
        vel: [...b.vel] as [number, number, number],
      })),
    };
  }
  if (snapshot.landmarks?.length) {
    doc.landmarks = snapshot.landmarks.map((s) => ({
      id: s.id,
      name: s.name,
      ra: s.ra,
      dec: s.dec,
      distLy: s.distLy,
      tempK: s.tempK,
      spectral: s.spectral,
      absMag: s.absMag,
      note: s.note,
    }));
  }
  if (snapshot.cosmology) {
    doc.cosmology = snapshot.cosmology;
  }
  if (snapshot.missions?.length) {
    doc.missions = snapshot.missions;
  }
  if (snapshot.sceneProfiles && Object.keys(snapshot.sceneProfiles).length > 0) {
    doc.sceneProfiles = snapshot.sceneProfiles;
  }
  if (snapshot.starSystem) {
    doc.starSystem = snapshot.starSystem;
  }
  return JSON.stringify(doc, null, 2);
}
