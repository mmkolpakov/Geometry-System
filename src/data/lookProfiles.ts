import rawLookProfiles from "./lookProfiles.v1.json" with { type: "json" };
import type { ActId } from "../state/observatoryStore";

export interface LookProfile {
  lighting: {
    exposure: number;
    bloomStrength: number;
    bloomThreshold: number;
    keyToAmbientRatio: number;
  };
  background: {
    deepSpaceLumaFloor: number;
    environmentPreset: "cosmic" | "pastoral";
  };
  shots: readonly { id: string }[];
}
export interface LookProfilesDocument {
  schemaVersion: "lookProfiles.v1";
  acts: Readonly<Record<ActId, LookProfile>>;
}

export const LOOK_PROFILES_V1 = rawLookProfiles as LookProfilesDocument;
export const LOOK_PROFILES = LOOK_PROFILES_V1.acts;

export function getLookProfile(act: ActId): LookProfile {
  return LOOK_PROFILES_V1.acts[act];
}

export function evaluateTemporalFrameStability(
  samples: readonly { timeSec: number; meanLuma: number; exposure: number }[],
): {
  stable: boolean;
  flickerSpikes: number;
  maxLumaStep: number;
  maxExposureStep: number;
} {
  let flickerSpikes = 0;
  let maxLumaStep = 0;
  let maxExposureStep = 0;
  for (let index = 1; index < samples.length; index++) {
    const previous = samples[index - 1];
    const current = samples[index];
    const lumaStep = Math.abs(current.meanLuma - previous.meanLuma);
    const exposureStep = Math.abs(current.exposure - previous.exposure);
    if (Number.isFinite(lumaStep)) maxLumaStep = Math.max(maxLumaStep, lumaStep);
    if (Number.isFinite(exposureStep)) maxExposureStep = Math.max(maxExposureStep, exposureStep);
    const elapsed = current.timeSec - previous.timeSec;
    const abrupt = lumaStep >= 0.19 || exposureStep >= 0.19;
    const rapid = Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 0.1;
    if (abrupt && (rapid || elapsed >= 0.1 || elapsed < 0)) flickerSpikes++;
  }
  return { stable: flickerSpikes === 0, flickerSpikes, maxLumaStep, maxExposureStep };
}
