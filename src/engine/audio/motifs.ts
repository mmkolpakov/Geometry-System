import type { ActId, AudioThemeId } from "../../state/observatoryStore";

export type MusicFlavor = Exclude<AudioThemeId, "auto">;
export type AudioTrackId = ActId | "black-domain";

export interface MotifProfile {
  flavor: MusicFlavor;
  stepMs: number;
  meterSteps: number;
  cutoffBase: number;
  organLevel: number;
  brassLevel: number;
  stringsLevel: number;
  cs80Level: number;
  pianoLevel: number;
  bellArpLevel: number;
  leadLevel: number;
  guitarLevel: number;
  bassPulseLevel: number;
  drumLevel: number;
  drumStyle: "postpunk" | "tight" | "none";
  choirLevel: number;
  hornLevel: number;
  celloLevel: number;
  bars: readonly number[];
  thirdRatios: readonly number[];
  pattern: readonly (readonly number[])[];
}

export const THEME_MOTIFS: Record<MusicFlavor, MotifProfile> = {
  // Hans Zimmer Interstellar pendulum organ: D4-A4-D5-E5 in 6/8 (stepMs 320 -> ~94 BPM)
  interstellar: {
    flavor: "interstellar",
    stepMs: 320,
    meterSteps: 6,
    cutoffBase: 1450,
    organLevel: 0.72,
    brassLevel: 0.56,
    stringsLevel: 0.68,
    cs80Level: 0.16,
    pianoLevel: 0.54,
    bellArpLevel: 0.16,
    leadLevel: 0.44,
    guitarLevel: 0.0,
    bassPulseLevel: 0.48,
    drumLevel: 0.34,
    drumStyle: "tight",
    choirLevel: 0.44,
    hornLevel: 0.62,
    celloLevel: 0.56,
    bars: [146.83, 130.81, 116.54, 110.0],
    thirdRatios: [1.189, 1.26, 1.26, 1.2],
    pattern: [
      [1.0, 1.5, 2.0, 1.5, 2.25, 1.5],
      [1.0, 1.5, 2.0, 2.25, 2.0, 1.5],
      [1.0, 1.5, 2.0, 2.378, 2.0, 1.5],
      [1.0, 1.5, 2.0, 2.25, 2.0, 1.5],
    ],
  },

  // Vangelis Cosmos / Blade Runner CS-80 brass pads & celestial horn fanfare (~71 BPM)
  "vangelis-cosmos": {
    flavor: "vangelis-cosmos",
    stepMs: 420,
    meterSteps: 8,
    cutoffBase: 1620,
    organLevel: 0.24,
    brassLevel: 0.38,
    stringsLevel: 0.74,
    cs80Level: 0.68,
    pianoLevel: 0.42,
    bellArpLevel: 0.3,
    leadLevel: 0.62,
    guitarLevel: 0.0,
    bassPulseLevel: 0.34,
    drumLevel: 0.18,
    drumStyle: "tight",
    choirLevel: 0.54,
    hornLevel: 0.68,
    celloLevel: 0.52,
    bars: [155.56, 146.83, 130.81, 103.83],
    thirdRatios: [1.26, 1.26, 1.189, 1.26],
    pattern: [
      [1.0, 1.5, 2.0, 2.25, 2.378, 2.25, 2.0, 1.5],
      [1.0, 1.5, 1.888, 2.25, 2.67, 2.25, 1.888, 1.5],
      [1.0, 1.5, 2.0, 2.378, 2.67, 2.378, 2.0, 1.5],
      [1.0, 1.5, 1.888, 2.25, 2.828, 2.25, 1.888, 1.5],
    ],
  },

  // Kino Pulse — Russian cosmic post-punk chorus Strat guitar, pick bass & gated 80s drums (124 BPM)
  "kino-pulse": {
    flavor: "kino-pulse",
    stepMs: 242,
    meterSteps: 8,
    cutoffBase: 1750,
    organLevel: 0.0,
    brassLevel: 0.0,
    stringsLevel: 0.46,
    cs80Level: 0.14,
    pianoLevel: 0.26,
    bellArpLevel: 0.08,
    leadLevel: 0.58,
    guitarLevel: 0.68,
    bassPulseLevel: 0.66,
    drumLevel: 0.46,
    drumStyle: "postpunk",
    choirLevel: 0.24,
    hornLevel: 0.34,
    celloLevel: 0.44,
    bars: [110.0, 87.31, 130.81, 98.0],
    thirdRatios: [1.189, 1.26, 1.26, 1.189],
    pattern: [
      [1.0, 1.5, 2.0, 1.5, 2.378, 2.0, 1.5, 2.0],
      [1.0, 1.5, 2.0, 1.5, 2.52, 2.0, 1.5, 2.0],
      [1.0, 1.5, 2.0, 1.5, 2.52, 2.0, 1.5, 2.0],
      [1.0, 1.5, 2.0, 1.5, 2.378, 2.0, 1.5, 2.0],
    ],
  },

  // Solaris / Artemiev 80s — Soviet analog strings, glassy chimes & Bach cathedral chorale (~76 BPM)
  "solaris-80s": {
    flavor: "solaris-80s",
    stepMs: 395,
    meterSteps: 8,
    cutoffBase: 1280,
    organLevel: 0.42,
    brassLevel: 0.18,
    stringsLevel: 0.82,
    cs80Level: 0.42,
    pianoLevel: 0.46,
    bellArpLevel: 0.48,
    leadLevel: 0.52,
    guitarLevel: 0.0,
    bassPulseLevel: 0.28,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.52,
    hornLevel: 0.48,
    celloLevel: 0.64,
    bars: [146.83, 116.54, 98.0, 110.0],
    thirdRatios: [1.189, 1.26, 1.189, 1.2],
    pattern: [
      [1.0, 1.5, 2.0, 2.378, 3.0, 2.378, 2.0, 1.5],
      [1.0, 1.5, 1.888, 2.25, 3.0, 2.25, 1.888, 1.5],
      [1.0, 1.5, 2.0, 2.378, 3.0, 2.378, 2.0, 1.5],
      [1.0, 1.5, 1.888, 2.25, 2.67, 2.25, 1.888, 1.5],
    ],
  },

  // Glass Minimal — Additive polyrhythmic piano & spiccato motion (no organ, 144 BPM)
  "glass-minimal": {
    flavor: "glass-minimal",
    stepMs: 208,
    meterSteps: 6,
    cutoffBase: 1850,
    organLevel: 0.0,
    brassLevel: 0.16,
    stringsLevel: 0.62,
    cs80Level: 0.0,
    pianoLevel: 0.68,
    bellArpLevel: 0.42,
    leadLevel: 0.48,
    guitarLevel: 0.0,
    bassPulseLevel: 0.42,
    drumLevel: 0.18,
    drumStyle: "tight",
    choirLevel: 0.26,
    hornLevel: 0.42,
    celloLevel: 0.58,
    bars: [110.0, 87.31, 130.81, 164.81],
    thirdRatios: [1.189, 1.26, 1.26, 1.26],
    pattern: [
      [1.0, 1.5, 2.0, 1.5, 2.378, 1.5],
      [1.0, 1.5, 2.0, 1.5, 2.52, 1.5],
      [1.0, 1.5, 2.0, 1.5, 2.52, 1.5],
      [1.0, 1.5, 2.0, 1.5, 2.52, 1.5],
    ],
  },
};

export const ACT_MOTIFS: Record<AudioTrackId, MotifProfile> = {
  // Act 01: Red Coast & Solar Scale — Cold cosmic post-punk guitar beacon under radar antenna
  "red-coast": {
    ...THEME_MOTIFS["kino-pulse"],
    organLevel: 0.14,
    stringsLevel: 0.56,
    pianoLevel: 0.34,
    guitarLevel: 0.7,
    bassPulseLevel: 0.64,
    drumLevel: 0.42,
    choirLevel: 0.22,
    hornLevel: 0.42,
    celloLevel: 0.48,
  },

  // Act 02: Three Suns & Chaos — Phase-shifting orbital polyrhythms & spiccato turbulence
  "three-suns": {
    ...THEME_MOTIFS["glass-minimal"],
    stepMs: 224,
    stringsLevel: 0.68,
    pianoLevel: 0.64,
    bellArpLevel: 0.38,
    brassLevel: 0.32,
    drumLevel: 0.24,
    choirLevel: 0.3,
    hornLevel: 0.48,
    celloLevel: 0.6,
  },

  // Act 03: Trisolaris Planetary Sky — Lonely barren basalt & silent cathedral organ + French horn (zero drums)
  "surface-sky": {
    ...THEME_MOTIFS.interstellar,
    stepMs: 365,
    cutoffBase: 1180,
    organLevel: 0.54,
    stringsLevel: 0.7,
    cs80Level: 0.34,
    pianoLevel: 0.42,
    bellArpLevel: 0.22,
    leadLevel: 0.5,
    guitarLevel: 0.0,
    bassPulseLevel: 0.26,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.46,
    hornLevel: 0.64,
    celloLevel: 0.62,
  },

  // Act 04: Strong-Interaction Droplet — Mirror metal harmonics & crystalline glass bells
  "droplet-qcd": {
    ...THEME_MOTIFS["solaris-80s"],
    stepMs: 340,
    cutoffBase: 1680,
    organLevel: 0.28,
    brassLevel: 0.34,
    stringsLevel: 0.72,
    pianoLevel: 0.48,
    bellArpLevel: 0.44,
    leadLevel: 0.54,
    guitarLevel: 0.0,
    bassPulseLevel: 0.32,
    drumLevel: 0.14,
    drumStyle: "tight",
    choirLevel: 0.38,
    hornLevel: 0.44,
    celloLevel: 0.54,
  },

  // Alternate Dark-Domain state within Act 06
  "black-domain": {
    ...THEME_MOTIFS["solaris-80s"],
    stepMs: 470,
    cutoffBase: 760,
    organLevel: 0.52,
    stringsLevel: 0.64,
    cs80Level: 0.28,
    pianoLevel: 0.34,
    bellArpLevel: 0.22,
    brassLevel: 0.2,
    bassPulseLevel: 0.22,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.48,
    hornLevel: 0.34,
    celloLevel: 0.66,
  },

  // Act 06: Relativistic Photoid & Time — Signature cathedral pipe organ + tick
  "photoid-time": {
    ...THEME_MOTIFS.interstellar,
    organLevel: 0.76,
    brassLevel: 0.6,
    stringsLevel: 0.72,
    pianoLevel: 0.58,
    drumLevel: 0.36,
    choirLevel: 0.52,
    hornLevel: 0.68,
    celloLevel: 0.6,
  },

  // Act 07: Curvature & Cosmology — Vast CS-80 cosmos & space choir
  "geometry-cosmos": {
    ...THEME_MOTIFS["vangelis-cosmos"],
    cs80Level: 0.72,
    stringsLevel: 0.78,
    bellArpLevel: 0.36,
    choirLevel: 0.6,
    hornLevel: 0.7,
    celloLevel: 0.56,
  },

  // Act 08: 4D Fragment & 2D Foil — Shimmering 4D minimalism collapsing toward crystalline stillness
  dimensions: {
    ...THEME_MOTIFS["glass-minimal"],
    stepMs: 232,
    pianoLevel: 0.6,
    bellArpLevel: 0.5,
    stringsLevel: 0.7,
    drumLevel: 0.14,
    choirLevel: 0.38,
    hornLevel: 0.4,
    celloLevel: 0.58,
  },

  // Act 05: Dark Forest Deterrence — Gravitas organ, tense low cello & sparse sub pulse
  "dark-forest": {
    ...THEME_MOTIFS.interstellar,
    stepMs: 360,
    cutoffBase: 1080,
    organLevel: 0.48,
    brassLevel: 0.48,
    stringsLevel: 0.68,
    cs80Level: 0.3,
    pianoLevel: 0.4,
    bellArpLevel: 0.24,
    leadLevel: 0.48,
    bassPulseLevel: 0.46,
    drumLevel: 0.24,
    drumStyle: "tight",
    choirLevel: 0.46,
    hornLevel: 0.52,
    celloLevel: 0.66,
  },

  // Act 09: Pocket Universe 647 — Intimate 5 kg felt piano & glass bells sanctuary (zero organ/brass)
  "pocket-universe": {
    ...THEME_MOTIFS["solaris-80s"],
    stepMs: 410,
    cutoffBase: 1480,
    organLevel: 0.0,
    brassLevel: 0.0,
    stringsLevel: 0.64,
    cs80Level: 0.22,
    pianoLevel: 0.56,
    bellArpLevel: 0.42,
    leadLevel: 0.42,
    bassPulseLevel: 0.16,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.36,
    hornLevel: 0.22,
    celloLevel: 0.58,
  },

  // Act 10: Return of Mass & Epilogue — Full cathedral organ, choir & orchestra apotheosis
  "redemption-time": {
    ...THEME_MOTIFS.interstellar,
    stepMs: 345,
    cutoffBase: 1620,
    organLevel: 0.64,
    brassLevel: 0.5,
    stringsLevel: 0.78,
    cs80Level: 0.36,
    pianoLevel: 0.52,
    bellArpLevel: 0.3,
    leadLevel: 0.6,
    bassPulseLevel: 0.4,
    drumLevel: 0.22,
    drumStyle: "tight",
    choirLevel: 0.64,
    hornLevel: 0.72,
    celloLevel: 0.66,
  },
};
