import cueSheet from "../../data/cueSheet.v1.json" with { type: "json" };
import type { ActId } from "../../content/actTypes";
import { ACT_DEFAULT_TRACK } from "../../content/acts.manifest";
import type { AudioThemeId } from "../../state/observatoryStore";

export type MusicFlavor = Exclude<AudioThemeId, "auto">;
export type AudioTrackId = ActId | "black-domain";

export interface MotifProfile {
  flavor: MusicFlavor;
  bpm: number;
  stepMs: number;
  meterSteps: number;
  cutoffBase: number;
  organLevel: number;
}

interface CueSheetDocument {
  schemaVersion: "cueSheet.v1";
  themes: Record<MusicFlavor, Omit<MotifProfile, "flavor">>;
  acts: Record<ActId, MusicFlavor>;
  mastering: {
    targetLufs: number;
    voiceTargetLufs: number;
    truePeakCeilingDb: number;
  };
  quantization: {
    subdivisionBeats: number;
    maxWaitSec: number;
  };
  physics: Record<string, {
    input: [number, number];
    cutoffHz: [number, number];
    layerGain: [number, number];
  }>;
}

export const CUE_SHEET_V1 = cueSheet as unknown as CueSheetDocument;

export const THEME_MOTIFS: Record<MusicFlavor, MotifProfile> = Object.fromEntries(
  Object.entries(CUE_SHEET_V1.themes).map(([flavor, profile]) => [
    flavor,
    { flavor, ...profile },
  ]),
) as Record<MusicFlavor, MotifProfile>;

export const SOUNDTRACK_PROFILES = { ...THEME_MOTIFS };

export const ACT_MOTIFS: Record<AudioTrackId, MotifProfile> = {
  ...Object.fromEntries(
    Object.entries(ACT_DEFAULT_TRACK).map(([id, track]) => [id, THEME_MOTIFS[track]]),
  ),
  "black-domain": { ...THEME_MOTIFS["solaris-80s"], flavor: "solaris-80s", stepMs: 470, cutoffBase: 760, organLevel: 0.48 },
} as Record<AudioTrackId, MotifProfile>;

Object.assign(ACT_MOTIFS, {
  "red-coast": { ...ACT_MOTIFS["red-coast"], organLevel: 0.1 },
  "three-suns": { ...ACT_MOTIFS["three-suns"], stepMs: 220 },
  "surface-sky": { ...ACT_MOTIFS["surface-sky"], stepMs: 365, cutoffBase: 1180, organLevel: 0.56 },
  "dark-forest": { ...ACT_MOTIFS["dark-forest"], stepMs: 350 },
  "photoid-time": { ...ACT_MOTIFS["photoid-time"], organLevel: 0.76 },
  dimensions: { ...ACT_MOTIFS.dimensions, stepMs: 228 },
  "pocket-universe": { ...ACT_MOTIFS["pocket-universe"], stepMs: 390, organLevel: 0 },
});

export function quantizeCueTransitionSec(
  trackElapsedSec: number,
  bpm: number,
  subdivisionBeats = CUE_SHEET_V1.quantization.subdivisionBeats,
  maxWaitSec = CUE_SHEET_V1.quantization.maxWaitSec,
): number {
  if (!Number.isFinite(trackElapsedSec) || !Number.isFinite(bpm) || bpm <= 0) return 0;
  const beatSec = 60 / bpm;
  const gridSec = beatSec * Math.max(Number.EPSILON, subdivisionBeats);
  const elapsed = Math.max(0, trackElapsedSec);
  const ratio = elapsed / gridSec;
  const rounded = Math.round(ratio);
  const gridIndex = Math.abs(ratio - rounded) < 1e-9 ? rounded : Math.ceil(ratio);
  const delay = gridIndex * gridSec - elapsed;
  return Math.max(0, Math.min(Math.max(0, maxWaitSec), delay));
}
