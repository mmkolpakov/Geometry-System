import type { ActId, AudioThemeId } from "../../state/observatoryStore";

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

const motif = (flavor: MusicFlavor, bpm: number, stepMs: number, meterSteps: number, cutoffBase: number, organLevel: number): MotifProfile => ({ flavor, bpm, stepMs, meterSteps, cutoffBase, organLevel });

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

export const ACT_MOTIFS: Record<AudioTrackId, MotifProfile> = {
  "red-coast": { ...THEME_MOTIFS["kino-pulse"], organLevel: 0.1 },
  "three-suns": { ...THEME_MOTIFS["glass-minimal"], stepMs: 220 },
  "surface-sky": { ...THEME_MOTIFS["red-coast-elegy"], stepMs: 365, cutoffBase: 1180, organLevel: 0.56 },
  "droplet-qcd": { ...THEME_MOTIFS["droplet-menace"] },
  "black-domain": { ...THEME_MOTIFS["solaris-80s"], stepMs: 470, cutoffBase: 760, organLevel: 0.48 },
  "dark-forest": { ...THEME_MOTIFS["bunker-requiem"], stepMs: 350 },
  "photoid-time": { ...THEME_MOTIFS.interstellar, organLevel: 0.76 },
  "geometry-cosmos": { ...THEME_MOTIFS["vangelis-cosmos"] },
  dimensions: { ...THEME_MOTIFS["glass-minimal"], stepMs: 228 },
  "pocket-universe": { ...THEME_MOTIFS["solaris-80s"], stepMs: 390, organLevel: 0 },
  "redemption-time": { ...THEME_MOTIFS["arrival-eternity"] },
};
