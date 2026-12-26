import type { ActId } from "../../content/actTypes";
import { ACT_DEFAULT_TRACK } from "../../content/acts.manifest";
import type { AudioThemeId } from "../../state/observatoryStore";

export type MusicFlavor = Exclude<AudioThemeId, "auto">;
export type AudioTrackId = ActId | "black-domain";

/** Metadata shared by the studio soundtrack selector and diagnostics. */
export interface MotifProfile {
  flavor: MusicFlavor;
  bpm: number;
  stepMs: number;
  meterSteps: number;
  cutoffBase: number;
  organLevel: number;
}

const motif = (
  flavor: MusicFlavor,
  bpm: number,
  stepMs: number,
  meterSteps: number,
  cutoffBase: number,
  organLevel: number,
): MotifProfile => ({
  flavor,
  bpm,
  stepMs,
  meterSteps,
  cutoffBase,
  organLevel,
});

export const THEME_MOTIFS: Record<MusicFlavor, MotifProfile> = {
  interstellar: motif("interstellar", 92, 325, 6, 1420, 0.72),
  "vangelis-cosmos": motif("vangelis-cosmos", 71, 420, 8, 1580, 0.22),
  "kino-pulse": motif("kino-pulse", 124, 242, 8, 1750, 0),
  "solaris-80s": motif("solaris-80s", 82, 365, 8, 1360, 0.38),
  "glass-minimal": motif("glass-minimal", 144, 208, 8, 1840, 0),
  "red-coast-elegy": motif("red-coast-elegy", 66, 455, 8, 1240, 0),
  "droplet-menace": motif("droplet-menace", 128, 234, 6, 1620, 0.18),
  "bunker-requiem": motif("bunker-requiem", 92, 326, 7, 1120, 0.64),
  "arrival-eternity": motif("arrival-eternity", 74, 405, 8, 1460, 0.22),
};

export const SOUNDTRACK_PROFILES = { ...THEME_MOTIFS };

export const ACT_MOTIFS: Record<AudioTrackId, MotifProfile> = {
  ...Object.fromEntries(Object.entries(ACT_DEFAULT_TRACK).map(([id, track]) => [id, THEME_MOTIFS[track]])),
  "black-domain": { ...THEME_MOTIFS["solaris-80s"], stepMs: 470, cutoffBase: 760, organLevel: 0.48 },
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
