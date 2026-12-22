import type { ActId, AudioThemeId } from "../../state/observatoryStore";

export type MusicFlavor = Exclude<AudioThemeId, "auto">;
export type AudioTrackId = ActId | "black-domain";

export interface MotifProfile {
  flavor: MusicFlavor;
  stepMs: number;
  meterSteps: number;
  transposeSemis: number;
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
}

export const THEME_MOTIFS: Record<MusicFlavor, MotifProfile> = {
  // Hans Zimmer Interstellar — 6/8 pendulum E5 common-tone pedal, felt piano, cello & cathedral organ (~92 BPM)
  interstellar: {
    flavor: "interstellar",
    stepMs: 325,
    meterSteps: 6,
    transposeSemis: 0,
    cutoffBase: 1420,
    organLevel: 0.72,
    brassLevel: 0.56,
    stringsLevel: 0.66,
    cs80Level: 0.14,
    pianoLevel: 0.62,
    bellArpLevel: 0.14,
    leadLevel: 0.42,
    guitarLevel: 0.0,
    bassPulseLevel: 0.48,
    drumLevel: 0.34,
    drumStyle: "tight",
    choirLevel: 0.46,
    hornLevel: 0.64,
    celloLevel: 0.6,
  },

  // Vangelis Cosmos / Blade Runner — expansive CS-80 brass swells & French horn fanfare (~71 BPM)
  "vangelis-cosmos": {
    flavor: "vangelis-cosmos",
    stepMs: 420,
    meterSteps: 8,
    transposeSemis: 0,
    cutoffBase: 1580,
    organLevel: 0.22,
    brassLevel: 0.4,
    stringsLevel: 0.74,
    cs80Level: 0.72,
    pianoLevel: 0.44,
    bellArpLevel: 0.32,
    leadLevel: 0.58,
    guitarLevel: 0.0,
    bassPulseLevel: 0.36,
    drumLevel: 0.2,
    drumStyle: "tight",
    choirLevel: 0.54,
    hornLevel: 0.7,
    celloLevel: 0.54,
  },

  // Kino Pulse — Russian Aeolian post-punk Stratocaster hooks, driving pick bass & 80s drums (124 BPM)
  "kino-pulse": {
    flavor: "kino-pulse",
    stepMs: 242,
    meterSteps: 8,
    transposeSemis: 0,
    cutoffBase: 1750,
    organLevel: 0.0,
    brassLevel: 0.0,
    stringsLevel: 0.44,
    cs80Level: 0.14,
    pianoLevel: 0.26,
    bellArpLevel: 0.1,
    leadLevel: 0.56,
    guitarLevel: 0.74,
    bassPulseLevel: 0.68,
    drumLevel: 0.48,
    drumStyle: "postpunk",
    choirLevel: 0.22,
    hornLevel: 0.32,
    celloLevel: 0.42,
  },

  // Solaris / Guest from the Future 80s — Soviet analog nostalgia, shimmering celesta chimes & cantabile lead
  "solaris-80s": {
    flavor: "solaris-80s",
    stepMs: 365,
    meterSteps: 8,
    transposeSemis: 0,
    cutoffBase: 1360,
    organLevel: 0.38,
    brassLevel: 0.16,
    stringsLevel: 0.8,
    cs80Level: 0.42,
    pianoLevel: 0.48,
    bellArpLevel: 0.56,
    leadLevel: 0.6,
    guitarLevel: 0.0,
    bassPulseLevel: 0.3,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.5,
    hornLevel: 0.48,
    celloLevel: 0.64,
  },

  // Glass Minimal — True 3+3+2 additive piano/marimba interlock & chromatic mediant pivots (~144 BPM)
  "glass-minimal": {
    flavor: "glass-minimal",
    stepMs: 208,
    meterSteps: 8,
    transposeSemis: 0,
    cutoffBase: 1840,
    organLevel: 0.0,
    brassLevel: 0.14,
    stringsLevel: 0.62,
    cs80Level: 0.0,
    pianoLevel: 0.68,
    bellArpLevel: 0.48,
    leadLevel: 0.46,
    guitarLevel: 0.0,
    bassPulseLevel: 0.42,
    drumLevel: 0.18,
    drumStyle: "tight",
    choirLevel: 0.28,
    hornLevel: 0.4,
    celloLevel: 0.58,
  },

  // Red Coast Elegy (Chen Xue Ran / Tencent Three-Body) — D Dorian solo cello, piano & distant radio pulse (~66 BPM)
  "red-coast-elegy": {
    flavor: "red-coast-elegy",
    stepMs: 455,
    meterSteps: 8,
    transposeSemis: 0,
    cutoffBase: 1240,
    organLevel: 0.0,
    brassLevel: 0.0,
    stringsLevel: 0.72,
    cs80Level: 0.2,
    pianoLevel: 0.64,
    bellArpLevel: 0.42,
    leadLevel: 0.54,
    guitarLevel: 0.0,
    bassPulseLevel: 0.26,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.36,
    hornLevel: 0.24,
    celloLevel: 0.78,
  },

  // Droplet Menace (Ramin Djawadi / Netflix 3 Body Problem) — C# minor 3/4 Morse-code spiccato & braaams (~128 BPM)
  "droplet-menace": {
    flavor: "droplet-menace",
    stepMs: 234,
    meterSteps: 6,
    transposeSemis: 0,
    cutoffBase: 1620,
    organLevel: 0.18,
    brassLevel: 0.74,
    stringsLevel: 0.58,
    cs80Level: 0.18,
    pianoLevel: 0.22,
    bellArpLevel: 0.14,
    leadLevel: 0.48,
    guitarLevel: 0.0,
    bassPulseLevel: 0.66,
    drumLevel: 0.52,
    drumStyle: "tight",
    choirLevel: 0.34,
    hornLevel: 0.76,
    celloLevel: 0.7,
  },

  // Bunker Requiem — Eb minor/Lydian 7/8 industrial bunker reverb, organ & horn (~92 BPM)
  "bunker-requiem": {
    flavor: "bunker-requiem",
    stepMs: 326,
    meterSteps: 7,
    transposeSemis: 0,
    cutoffBase: 1120,
    organLevel: 0.64,
    brassLevel: 0.62,
    stringsLevel: 0.52,
    cs80Level: 0.16,
    pianoLevel: 0.18,
    bellArpLevel: 0.08,
    leadLevel: 0.44,
    guitarLevel: 0.0,
    bassPulseLevel: 0.6,
    drumLevel: 0.42,
    drumStyle: "tight",
    choirLevel: 0.52,
    hornLevel: 0.72,
    celloLevel: 0.66,
  },

  // Arrival Eternity (Johann Johannsson) — A minor -> A major bowed drones & transcendent resolution (~74 BPM)
  "arrival-eternity": {
    flavor: "arrival-eternity",
    stepMs: 405,
    meterSteps: 8,
    transposeSemis: 0,
    cutoffBase: 1460,
    organLevel: 0.22,
    brassLevel: 0.26,
    stringsLevel: 0.86,
    cs80Level: 0.28,
    pianoLevel: 0.38,
    bellArpLevel: 0.38,
    leadLevel: 0.62,
    guitarLevel: 0.0,
    bassPulseLevel: 0.24,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.62,
    hornLevel: 0.54,
    celloLevel: 0.72,
  },
};

export const ACT_MOTIFS: Record<AudioTrackId, MotifProfile> = {
  // Act 01: Red Coast — Cold post-punk Strat beacon under the radio dish (A minor)
  "red-coast": {
    ...THEME_MOTIFS["kino-pulse"],
    organLevel: 0.1,
    stringsLevel: 0.5,
    pianoLevel: 0.34,
    guitarLevel: 0.74,
    bassPulseLevel: 0.66,
    drumLevel: 0.44,
    hornLevel: 0.38,
  },

  // Act 02: Three Suns — Additive 3+3+2 orbital polyrhythms in C minor
  "three-suns": {
    ...THEME_MOTIFS["glass-minimal"],
    stepMs: 220,
    transposeSemis: 3,
    pianoLevel: 0.66,
    bellArpLevel: 0.44,
    brassLevel: 0.28,
    drumLevel: 0.24,
    celloLevel: 0.62,
  },

  // Act 03: Trisolaris Sky — Barren desert elegy, lonely horn & cello (C minor, zero drums)
  "surface-sky": {
    ...THEME_MOTIFS["red-coast-elegy"],
    stepMs: 365,
    transposeSemis: -2,
    cutoffBase: 1180,
    organLevel: 0.56,
    stringsLevel: 0.68,
    cs80Level: 0.3,
    pianoLevel: 0.46,
    bellArpLevel: 0.24,
    drumLevel: 0.0,
    drumStyle: "none",
    hornLevel: 0.66,
    celloLevel: 0.64,
  },

  // Act 04: Strong-Interaction Droplet — Urgent C# minor Morse-code menace & brass braaams
  "droplet-qcd": {
    ...THEME_MOTIFS["droplet-menace"],
  },

  // Black Domain alternate state in Act 06 — Deep suspended C minor slowed down in time dilation
  "black-domain": {
    ...THEME_MOTIFS["solaris-80s"],
    stepMs: 470,
    transposeSemis: -2,
    cutoffBase: 760,
    organLevel: 0.48,
    stringsLevel: 0.62,
    pianoLevel: 0.36,
    bellArpLevel: 0.26,
    drumLevel: 0.0,
    drumStyle: "none",
    hornLevel: 0.32,
    celloLevel: 0.68,
  },

  // Act 05: Dark Forest Deterrence — Gravitas F minor requiem, brooding cello & tight sub pulse
  "dark-forest": {
    ...THEME_MOTIFS["bunker-requiem"],
    stepMs: 350,
    transposeSemis: 3,
    cutoffBase: 1120,
    organLevel: 0.5,
    brassLevel: 0.48,
    stringsLevel: 0.66,
    pianoLevel: 0.44,
    bellArpLevel: 0.2,
    drumLevel: 0.24,
    drumStyle: "tight",
    hornLevel: 0.54,
    celloLevel: 0.68,
  },

  // Act 06: Relativistic Photoid & Time — Signature cathedral pipe organ & clock tick
  "photoid-time": {
    ...THEME_MOTIFS.interstellar,
    organLevel: 0.76,
    brassLevel: 0.6,
    stringsLevel: 0.7,
    pianoLevel: 0.58,
    drumLevel: 0.36,
    choirLevel: 0.5,
    hornLevel: 0.68,
  },

  // Act 07: Curvature & Cosmology — Expansive Vangelis CS-80 brass & choir
  "geometry-cosmos": {
    ...THEME_MOTIFS["vangelis-cosmos"],
    cs80Level: 0.74,
    stringsLevel: 0.76,
    bellArpLevel: 0.34,
    choirLevel: 0.58,
    hornLevel: 0.7,
  },

  // Act 08: 4D Fragment & Dual-Vector Foil — Glass minimalism collapsing in B minor
  dimensions: {
    ...THEME_MOTIFS["glass-minimal"],
    stepMs: 228,
    transposeSemis: 2,
    pianoLevel: 0.62,
    bellArpLevel: 0.52,
    stringsLevel: 0.68,
    drumLevel: 0.14,
    choirLevel: 0.36,
  },

  // Act 09: Pocket Universe 647 — Intimate 5 kg felt piano & celesta bells in E minor (zero organ/brass)
  "pocket-universe": {
    ...THEME_MOTIFS["solaris-80s"],
    stepMs: 390,
    transposeSemis: 2,
    cutoffBase: 1480,
    organLevel: 0.0,
    brassLevel: 0.0,
    stringsLevel: 0.64,
    cs80Level: 0.22,
    pianoLevel: 0.6,
    bellArpLevel: 0.48,
    leadLevel: 0.48,
    bassPulseLevel: 0.18,
    drumLevel: 0.0,
    drumStyle: "none",
    choirLevel: 0.34,
    hornLevel: 0.0,
    celloLevel: 0.58,
  },

  // Act 10: Return of Mass & Epilogue — Transcendent bowed strings & A major resolution
  "redemption-time": {
    ...THEME_MOTIFS["arrival-eternity"],
  },
};
