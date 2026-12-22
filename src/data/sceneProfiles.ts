/**
 * Declarative per-act scene profile catalog & strict override resolver (Seam #2).
 * Pure zero-Three.js / zero-React module so it is 100% unit-testable and acyclic across toolchains.
 * Precedence: bundled `scene-profiles.v1.json` -> validated `ephemeris.config.v1` `sceneProfiles` override.
 */

import rawProfiles from "./scene-profiles.v1.json";

export type ProfileActId =
  | "red-coast"
  | "three-suns"
  | "surface-sky"
  | "droplet-qcd"
  | "dark-forest"
  | "photoid-time"
  | "geometry-cosmos"
  | "dimensions"
  | "pocket-universe"
  | "redemption-time";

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

export interface SceneProfileEntry {
  readonly camera: SceneCameraPresetData;
  readonly environment: SceneEnvironmentScalars;
  readonly variants?: Readonly<Record<string, SceneEnvironmentScalars>> | undefined;
  readonly budgets: SceneBudget;
}

export interface SceneCameraOverride {
  pos?: [number, number, number] | undefined;
  target?: [number, number, number] | undefined;
  fov?: number | undefined;
}

export interface SceneProfileOverride {
  camera?: SceneCameraOverride | undefined;
  environment?: Partial<SceneEnvironmentScalars> | undefined;
}

export type CustomSceneProfileMap = Partial<Record<ProfileActId, SceneProfileOverride>>;

export interface ProfileIssue {
  path: string;
  message: string;
}

const VALID_ACT_IDS = new Set<string>([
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

interface RawSceneProfilesDoc {
  readonly schemaVersion: string;
  readonly acts: Readonly<Record<ProfileActId, SceneProfileEntry>>;
}

export const SCENE_PROFILES_V1: RawSceneProfilesDoc = Object.freeze(
  rawProfiles as unknown as RawSceneProfilesDoc,
);

/** Returns a fresh CameraPreset copy for the given act, optionally layered with imported overrides. */
export function getActCameraPreset(
  actId: ProfileActId,
  overrides?: CustomSceneProfileMap | null,
): SceneCameraPresetData {
  const base = SCENE_PROFILES_V1.acts[actId].camera;
  const ov = overrides?.[actId]?.camera;
  if (!ov) {
    return {
      ...base,
      pos: [base.pos[0], base.pos[1], base.pos[2]],
      target: [base.target[0], base.target[1], base.target[2]],
    };
  }
  const next: SceneCameraPresetData = {
    ...base,
    pos: ov.pos ? [ov.pos[0], ov.pos[1], ov.pos[2]] : [base.pos[0], base.pos[1], base.pos[2]],
    target: ov.target
      ? [ov.target[0], ov.target[1], ov.target[2]]
      : [base.target[0], base.target[1], base.target[2]],
  };
  if (ov.fov !== undefined) next.fov = ov.fov;
  return next;
}

/** Returns baseline environment scalars for the given act (and optional named variant). */
export function getActEnvironmentBase(
  actId: ProfileActId,
  variant?: string,
): SceneEnvironmentScalars & { fog: null } {
  const entry = SCENE_PROFILES_V1.acts[actId];
  const src =
    variant && entry.variants?.[variant] ? entry.variants[variant] : entry.environment;
  return {
    ...src,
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
  if (!ov) return { env: base, source: "bundled" };
  return {
    env: {
      ...base,
      ...ov,
    },
    source: "imported",
  };
}

/** Returns conservative per-act render & frame-time budgets for audit/observability gates. */
export function getActBudget(actId: ProfileActId): SceneBudget {
  return SCENE_PROFILES_V1.acts[actId].budgets;
}

function parseFinite(value: unknown, min: number, max: number): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function clampOrWarn(
  raw: unknown,
  min: number,
  max: number,
  path: string,
  warnings: ProfileIssue[],
): number | undefined {
  if (raw === undefined) return undefined;
  const n = parseFinite(raw, -1e9, 1e9);
  if (n === null) {
    warnings.push({ path, message: `Ignored non-finite value at ${path}.` });
    return undefined;
  }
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
  if (!Array.isArray(raw) || raw.length !== 3) {
    errors.push({ path, message: `${path} must be a 3-number [x, y, z] vector.` });
    return undefined;
  }
  const x = parseFinite(raw[0], -5000, 5000);
  const y = parseFinite(raw[1], -5000, 5000);
  const z = parseFinite(raw[2], -5000, 5000);
  if (x === null || y === null || z === null) {
    errors.push({ path, message: `${path} components must be finite numbers in [-5000, 5000].` });
    return undefined;
  }
  return [x, y, z];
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
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push({ path: "sceneProfiles", message: "sceneProfiles must be a JSON object keyed by act ID." });
    return undefined;
  }
  const out: CustomSceneProfileMap = {};
  let accepted = 0;
  for (const [actKey, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_ACT_IDS.has(actKey)) {
      warnings.push({ path: `sceneProfiles.${actKey}`, message: `Unknown act "${actKey}" ignored.` });
      continue;
    }
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      errors.push({ path: `sceneProfiles.${actKey}`, message: "Act profile override must be an object." });
      continue;
    }
    const rec = val as Record<string, unknown>;
    const entry: SceneProfileOverride = {};

    if (rec.camera && typeof rec.camera === "object" && !Array.isArray(rec.camera)) {
      const cRaw = rec.camera as Record<string, unknown>;
      const cam: SceneCameraOverride = {};
      const pos = parseVec3(cRaw.pos, `sceneProfiles.${actKey}.camera.pos`, errors);
      const target = parseVec3(cRaw.target, `sceneProfiles.${actKey}.camera.target`, errors);
      const fov = clampOrWarn(cRaw.fov, 12, 110, `sceneProfiles.${actKey}.camera.fov`, warnings);
      if (pos) cam.pos = pos;
      if (target) cam.target = target;
      if (fov !== undefined) cam.fov = fov;
      if (Object.keys(cam).length > 0) entry.camera = cam;
    }

    if (rec.environment && typeof rec.environment === "object" && !Array.isArray(rec.environment)) {
      const eRaw = rec.environment as Record<string, unknown>;
      const env: Partial<SceneEnvironmentScalars> = {};
      const bloomStrength = clampOrWarn(eRaw.bloomStrength, 0, 1.5, `sceneProfiles.${actKey}.environment.bloomStrength`, warnings);
      const bloomThreshold = clampOrWarn(eRaw.bloomThreshold, 0.2, 4.0, `sceneProfiles.${actKey}.environment.bloomThreshold`, warnings);
      const toneMappingExposure = clampOrWarn(eRaw.toneMappingExposure, 0.25, 2.5, `sceneProfiles.${actKey}.environment.toneMappingExposure`, warnings);
      const ambientIntensity = clampOrWarn(eRaw.ambientIntensity, 0, 3.0, `sceneProfiles.${actKey}.environment.ambientIntensity`, warnings);
      const keyIntensity = clampOrWarn(eRaw.keyIntensity, 0, 5.0, `sceneProfiles.${actKey}.environment.keyIntensity`, warnings);
      const environmentIntensity = clampOrWarn(eRaw.environmentIntensity, 0, 3.0, `sceneProfiles.${actKey}.environment.environmentIntensity`, warnings);
      if (bloomStrength !== undefined) env.bloomStrength = bloomStrength;
      if (bloomThreshold !== undefined) env.bloomThreshold = bloomThreshold;
      if (toneMappingExposure !== undefined) env.toneMappingExposure = toneMappingExposure;
      if (ambientIntensity !== undefined) env.ambientIntensity = ambientIntensity;
      if (keyIntensity !== undefined) env.keyIntensity = keyIntensity;
      if (environmentIntensity !== undefined) env.environmentIntensity = environmentIntensity;
      if (typeof eRaw.selfLit === "boolean") env.selfLit = eRaw.selfLit;
      if (typeof eRaw.showAmbientStars === "boolean") env.showAmbientStars = eRaw.showAmbientStars;
      if (typeof eRaw.showMilkyWay === "boolean") env.showMilkyWay = eRaw.showMilkyWay;
      if (typeof eRaw.shadowMapEnabled === "boolean") env.shadowMapEnabled = eRaw.shadowMapEnabled;
      if (eRaw.environmentPreset === "cosmic" || eRaw.environmentPreset === "pastoral") {
        env.environmentPreset = eRaw.environmentPreset;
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
