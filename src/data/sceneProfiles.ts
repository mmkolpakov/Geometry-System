/**
 * Declarative per-act scene profile catalog & strict override resolver (Seam #2).
 * Pure zero-Three.js / zero-React module so it is 100% unit-testable and acyclic across toolchains.
 * Precedence: bundled `scene-profiles.v1.json` -> validated `ephemeris.config.v1` `sceneProfiles` override.
 */

import * as v from "valibot";
import { ACT_IDS } from "../content/acts.manifest";
import type { ActId } from "../content/actTypes";
import { getLookProfile } from "./lookProfiles";
import rawProfiles from "./scene-profiles.v1.json" with { type: "json" };

export type ProfileActId = ActId;

export interface SceneCameraPresetData {
  pos: [number, number, number];
  target: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  enablePan?: boolean;
  zoomMode?: "distance" | "fov";
  minFov?: number;
  maxFov?: number;
  rotateSpeed?: number;
}

export interface SceneEnvironmentScalars {
  selfLit?: boolean;
  ambientIntensity?: number;
  keyIntensity?: number;
  environmentIntensity?: number;
  environmentPreset?: "cosmic" | "pastoral";
  showAmbientStars?: boolean;
  showMilkyWay?: boolean;
  bloomStrength?: number;
  bloomThreshold?: number;
  toneMappingExposure?: number;
  shadowMapEnabled?: boolean;
}

export interface SceneBudget {
  readonly drawCallsMax: number;
  readonly trianglesMax: number;
  readonly texturesMax: number;
  readonly frameTimeP95MsMax: number;
}

interface SceneProfileEntry {
  readonly camera: SceneCameraPresetData;
  readonly environment: SceneEnvironmentScalars;
  readonly variants?: Readonly<Record<string, SceneEnvironmentScalars>> | undefined;
  readonly budgets: SceneBudget;
}

interface SceneCameraOverride {
  pos?: [number, number, number] | undefined;
  target?: [number, number, number] | undefined;
  fov?: number | undefined;
}

interface SceneProfileOverride {
  camera?: SceneCameraOverride | undefined;
  environment?: Partial<SceneEnvironmentScalars> | undefined;
}

export type CustomSceneProfileMap = Partial<Record<ProfileActId, SceneProfileOverride>>;

export interface ProfileIssue {
  path: string;
  message: string;
}

interface RawSceneProfilesDoc {
  readonly schemaVersion: string;
  readonly acts: Readonly<Record<ProfileActId, SceneProfileEntry>>;
}

export const SCENE_PROFILES_V1: RawSceneProfilesDoc = Object.freeze(
  rawProfiles as unknown as RawSceneProfilesDoc,
);

const VALID_ACT_IDS = new Set<string>(ACT_IDS);
const RecordSchema = v.record(v.string(), v.unknown());
const CoercedFiniteSchema = v.pipe(
  v.union([
    v.pipe(v.number(), v.finite()),
    v.pipe(v.string(), v.trim(), v.nonEmpty(), v.transform(Number), v.finite()),
  ]),
  v.minValue(-1e9),
  v.maxValue(1e9),
);
const Vec3ComponentSchema = v.pipe(CoercedFiniteSchema, v.minValue(-5000), v.maxValue(5000));
const Vec3Schema = v.strictTuple([Vec3ComponentSchema, Vec3ComponentSchema, Vec3ComponentSchema]);
const EnvPresetSchema = v.picklist(["cosmic", "pastoral"]);

const ENV_SCALAR_RANGES = [
  ["bloomStrength", 0, 1.5],
  ["bloomThreshold", 0.2, 4.0],
  ["toneMappingExposure", 0.25, 2.5],
  ["ambientIntensity", 0, 3.0],
  ["keyIntensity", 0, 5.0],
  ["environmentIntensity", 0, 3.0],
] as const;

const ENV_BOOL_KEYS = [
  "selfLit",
  "showAmbientStars",
  "showMilkyWay",
  "shadowMapEnabled",
] as const;

/** Returns a fresh CameraPreset copy for the given act, optionally layered with imported overrides. */
export function getActCameraPreset(
  actId: ProfileActId,
  overrides?: CustomSceneProfileMap | null,
): SceneCameraPresetData {
  const base = SCENE_PROFILES_V1.acts[actId].camera;
  const ov = overrides?.[actId]?.camera;
  return {
    ...base,
    pos: [...(ov?.pos ?? base.pos)] as [number, number, number],
    target: [...(ov?.target ?? base.target)] as [number, number, number],
    ...(ov?.fov !== undefined ? { fov: ov.fov } : {}),
  };
}

/** Returns baseline environment scalars for the given act (and optional named variant). */
export function getActEnvironmentBase(
  actId: ProfileActId,
  variant?: string,
): SceneEnvironmentScalars & { fog: null } {
  const entry = SCENE_PROFILES_V1.acts[actId];
  const src =
    variant && entry.variants?.[variant] ? entry.variants[variant] : entry.environment;
  const look = getLookProfile(actId);
  return {
    ...src,
    bloomStrength: src.bloomStrength ?? look.lighting.bloomStrength,
    bloomThreshold: src.bloomThreshold ?? look.lighting.bloomThreshold,
    toneMappingExposure: src.toneMappingExposure ?? look.lighting.exposure,
    environmentPreset: src.environmentPreset ?? look.background.environmentPreset,
    fog: null,
  };
}

/** Applies validated runtime overrides on top of a scene's resolved environment config. */
export function applyEnvironmentOverride<T extends SceneEnvironmentScalars>(
  actId: ProfileActId,
  base: T,
  overrides?: CustomSceneProfileMap | null,
): { env: T; source: "bundled" | "imported" } {
  const ov = overrides?.[actId]?.environment;
  return ov
    ? { env: { ...base, ...ov }, source: "imported" }
    : { env: base, source: "bundled" };
}

/** Returns conservative per-act render & frame-time budgets for audit/observability gates. */
export function getActBudget(actId: ProfileActId): SceneBudget {
  return SCENE_PROFILES_V1.acts[actId].budgets;
}

function clampOrWarn(
  raw: unknown,
  min: number,
  max: number,
  path: string,
  warnings: ProfileIssue[],
): number | undefined {
  if (raw === undefined) return undefined;
  const parsed = v.safeParse(CoercedFiniteSchema, raw);
  if (!parsed.success) {
    warnings.push({ path, message: `Ignored non-finite value at ${path}.` });
    return undefined;
  }
  const n = parsed.output;
  if (n < min || n > max) {
    const clamped = Math.max(min, Math.min(max, n));
    warnings.push({
      path,
      message: `Clamped ${path} from ${n} to [${min}, ${max}] -> ${clamped}.`,
    });
    return clamped;
  }
  return n;
}

function parseVec3(
  raw: unknown,
  path: string,
  errors: ProfileIssue[],
): [number, number, number] | undefined {
  if (raw === undefined) return undefined;
  const parsed = v.safeParse(Vec3Schema, raw);
  if (!parsed.success) {
    errors.push({ path, message: `${path} must be a 3-number [x, y, z] vector in [-5000, 5000].` });
    return undefined;
  }
  return parsed.output;
}

/**
 * Validates and clamps an imported `sceneProfiles` override map from `ephemeris.config.v1`.
 * Unknown act keys are warned and skipped; out-of-range scalars are clamped safely.
 */
export function sanitizeSceneProfileOverrides(
  raw: unknown,
  errors: ProfileIssue[],
  warnings: ProfileIssue[],
): CustomSceneProfileMap | undefined {
  const root = v.safeParse(RecordSchema, raw);
  if (!root.success) {
    errors.push({ path: "sceneProfiles", message: "sceneProfiles must be a JSON object keyed by act ID." });
    return undefined;
  }
  const out: CustomSceneProfileMap = {};
  let accepted = 0;

  for (const [actKey, val] of Object.entries(root.output)) {
    if (!VALID_ACT_IDS.has(actKey)) {
      warnings.push({ path: `sceneProfiles.${actKey}`, message: `Unknown act "${actKey}" ignored.` });
      continue;
    }
    const rec = v.safeParse(RecordSchema, val);
    if (!rec.success) {
      errors.push({ path: `sceneProfiles.${actKey}`, message: "Act profile override must be an object." });
      continue;
    }
    const entry: SceneProfileOverride = {};

    const camRaw = v.safeParse(RecordSchema, rec.output.camera);
    if (camRaw.success) {
      const cam: SceneCameraOverride = {};
      const pos = parseVec3(camRaw.output.pos, `sceneProfiles.${actKey}.camera.pos`, errors);
      const target = parseVec3(camRaw.output.target, `sceneProfiles.${actKey}.camera.target`, errors);
      const fov = clampOrWarn(camRaw.output.fov, 12, 110, `sceneProfiles.${actKey}.camera.fov`, warnings);
      if (pos) cam.pos = pos;
      if (target) cam.target = target;
      if (fov !== undefined) cam.fov = fov;
      if (Object.keys(cam).length > 0) entry.camera = cam;
    }

    const envRaw = v.safeParse(RecordSchema, rec.output.environment);
    if (envRaw.success) {
      const env: Partial<SceneEnvironmentScalars> = {};
      for (const [key, min, max] of ENV_SCALAR_RANGES) {
        const clamped = clampOrWarn(envRaw.output[key], min, max, `sceneProfiles.${actKey}.environment.${key}`, warnings);
        if (clamped !== undefined) env[key] = clamped;
      }
      for (const key of ENV_BOOL_KEYS) {
        if (v.is(v.boolean(), envRaw.output[key])) env[key] = envRaw.output[key];
      }
      if (v.is(EnvPresetSchema, envRaw.output.environmentPreset)) {
        env.environmentPreset = envRaw.output.environmentPreset;
      }
      if (Object.keys(env).length > 0) entry.environment = env;
    }

    if (entry.camera || entry.environment) {
      out[actKey as ProfileActId] = entry;
      accepted++;
    }
  }
  return accepted > 0 ? out : undefined;
}
