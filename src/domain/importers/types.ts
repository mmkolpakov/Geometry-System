/**
 * Pure TypeScript extension-point contracts for Ephemeris Observatory.
 * Zero React, Zustand, or Three.js dependencies so every adapter is 100% unit-testable
 * and safe for browser-only static execution (zero eval / Function / remote fetches).
 */

import type { OrbitalElement } from "../kepler";
import type { Body3D } from "../nbody3d";
import type { CustomSceneProfileMap } from "../../data/sceneProfiles";
import type { StarSystemPresetV1 } from "../../data/starSystems";

export type ImportFormatId =
  | "ephemeris-config-v1"
  | "ccsds-omm-json"
  | "norad-tle"
  | "rebound-nbody"
  | "gaia-ivoa"
  | "cosmology-cpl"
  | "mission-pack-v1";

export interface ImportProvenance {
  importerId: ImportFormatId;
  sourceFormat: string;
  sourceLabel?: string | undefined;
  epoch?: string | undefined;
  frame?: "ICRS" | "J2000" | "TEME" | "EME2000" | "BARYCENTRIC" | undefined;
  units?: string | undefined;
  importedAt: string;
}

export interface CustomNBodySystem {
  id: string;
  name: string;
  auPerUnit: number;
  albedo: number;
  softeningSq: number;
  bodies: Body3D[];
}

export interface CustomStarLandmark {
  id: string;
  name: string;
  ra: number;
  dec: number;
  distLy: number;
  tempK: number;
  spectral: string;
  absMag: number;
  position: [number, number, number];
  note: string;
}

export interface CustomCosmologyConfig {
  name: string;
  h0?: number;
  omegaM: number;
  omegaL: number;
  w0: number;
  wa: number;
  curvatureK?: number;
}

export interface ClassroomMissionStep {
  id: string;
  prompt: string;
  hint?: string | undefined;
  /** Safe relative URL query (e.g. "act=three-suns&preset=chaotic&depth=L2") applied on click */
  query?: string | undefined;
  /** Optional declarative telemetry/state predicate verified live against ObservatoryState */
  checkKey?: string | undefined;
  checkMin?: number | undefined;
  checkMax?: number | undefined;
  checkEquals?: string | number | boolean | undefined;
}

export interface ClassroomMission {
  id: string;
  title: string;
  summary: string;
  audience: string;
  act: string;
  durationMin: number;
  steps: ClassroomMissionStep[];
  custom?: boolean;
}

export interface NormalizedObservatoryImport {
  name?: string | undefined;
  author?: string | undefined;
  orbitals?: OrbitalElement[] | undefined;
  tripleSystem?: CustomNBodySystem | undefined;
  landmarks?: CustomStarLandmark[] | undefined;
  cosmology?: CustomCosmologyConfig | undefined;
  missions?: ClassroomMission[] | undefined;
  sceneProfiles?: CustomSceneProfileMap | undefined;
  starSystem?: StarSystemPresetV1 | undefined;
  provenance: ImportProvenance;
}

export interface ImportIssue {
  path: string;
  message: string;
}

export interface ImportResult<T = NormalizedObservatoryImport> {
  ok: boolean;
  data?: T;
  warnings: ImportIssue[];
  errors: ImportIssue[];
}

export interface ImportContext {
  filename?: string | undefined;
  maxBytes?: number | undefined;
}

export interface ConfigImporter<T = NormalizedObservatoryImport> {
  readonly id: ImportFormatId;
  readonly label: string;
  readonly standard: string;
  readonly extensions: readonly string[];
  readonly targetActs: readonly string[];
  canImport(rawText: string, filename?: string): boolean;
  parse(rawText: string, ctx?: ImportContext): ImportResult<T>;
}

export interface EphemerisConfigV1Envelope {
  schemaVersion: "ephemeris.config.v1";
  name?: string;
  author?: string;
  provenance?: {
    source?: string;
    epoch?: string;
    frame?: "ICRS" | "J2000" | "TEME" | "EME2000" | "BARYCENTRIC";
    units?: string;
  };
  orbitals?: Array<{
    id: string;
    name: string;
    noradId?: number;
    epoch?: string;
    inclinationDeg: number;
    raanDeg: number;
    eccentricity: number;
    argPerigeeDeg: number;
    meanAnomalyDeg: number;
    meanMotionRevDay: number;
  }>;
  tripleSystem?: {
    name: string;
    auPerUnit?: number;
    albedo?: number;
    softeningSq?: number;
    bodies: Array<{
      id: string;
      kind: "star" | "planet";
      mass: number;
      luminosity?: number;
      tempK?: number;
      visualRadius?: number;
      pos: [number, number, number];
      vel: [number, number, number];
    }>;
  };
  landmarks?: Array<{
    id: string;
    name: string;
    ra: number;
    dec: number;
    distLy: number;
    tempK?: number;
    spectral?: string;
    absMag?: number;
    note?: string;
  }>;
  cosmology?: CustomCosmologyConfig;
  missions?: ClassroomMission[];
  sceneProfiles?: CustomSceneProfileMap;
  starSystem?: StarSystemPresetV1;
}

export const DEFAULT_MAX_IMPORT_BYTES = 512 * 1024; // 512 KB hard cap for browser safety

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Strict JSON parser that strips prototype-pollution keys and enforces finite payload size.
 */
export function safeParseJson(rawText: string, maxBytes = DEFAULT_MAX_IMPORT_BYTES): {
  ok: true;
  value: unknown;
} | {
  ok: false;
  error: string;
} {
  if (rawText.length > maxBytes) {
    return { ok: false, error: `Payload exceeds maximum allowed size (${maxBytes} bytes).` };
  }
  try {
    const parsed = JSON.parse(rawText, (key, val) => {
      if (FORBIDDEN_KEYS.has(key)) return undefined;
      return val;
    });
    return { ok: true, value: parsed };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid JSON syntax." };
  }
}

export function cleanText(value: unknown, maxLen: number, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLen);
}

export function finiteInRange(
  value: unknown,
  min: number,
  max: number,
): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}
