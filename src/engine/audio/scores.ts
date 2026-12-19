import { ACT_MOTIFS, type AudioTrackId, type MusicFlavor } from "./motifs";

export type ConcertSection =
  | "intro"
  | "exposition"
  | "development"
  | "breakdown"
  | "climax"
  | "coda";

export interface MelodyNote {
  midi: number;
  durSteps: number;
  vel: number;
  glide?: boolean;
  layer?: "lead" | "horn" | "cello" | "choir";
}

export type DrumToken = "." | "K" | "S" | "H" | "O" | "A" | "T";

export interface ConcertBar {
  rootMidi: number;
  bassMidi: number;
  /** Exact voice-led chord MIDI pitches used by Organ, Strings, CS-80 & Choir */
  chordVoicing: readonly number[];
  /** Explicit harmonic ostinato MIDI pitches for Felt Piano (null = rest for phrasing) */
  ostinatoMidi: readonly (number | null)[];
  /** Optional bell/celesta counter-ostinato MIDI pitches */
  bellMidi?: readonly (number | null)[] | undefined;
  /** Optional bassline per-step MIDI pitches */
  bassPattern?: readonly (number | null)[] | undefined;
  /** Optional Karplus-Strong guitar hook MIDI pitches */
  guitarMidi?: readonly (number | null)[] | undefined;
  melody: ReadonlyArray<MelodyNote | null>;
  counter?: ReadonlyArray<MelodyNote | null> | undefined;
  drums?: readonly DrumToken[] | undefined;
  organRegister?: "foundation" | "full" | "cathedral" | "muted" | undefined;
  celloSustain?: number | null | undefined;
  enableBrassSwell?: boolean | undefined;
}

export interface ConcertScore {
  id: string;
  flavor: MusicFlavor;
  bars: readonly ConcertBar[]; // Always 32 bars (Full Symphonic Concert Form)
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function getConcertSection(barNumber: number): {
  barInForm: number;
  section: ConcertSection;
  barInSection: number;
  sectionLength: number;
} {
  const barInForm = ((barNumber % 32) + 32) % 32;
  if (barInForm < 4) {
    return { barInForm, section: "intro", barInSection: barInForm, sectionLength: 4 };
  }
  if (barInForm < 12) {
    return { barInForm, section: "exposition", barInSection: barInForm - 4, sectionLength: 8 };
  }
  if (barInForm < 18) {
    return { barInForm, section: "development", barInSection: barInForm - 12, sectionLength: 6 };
  }
  if (barInForm < 20) {
    return { barInForm, section: "breakdown", barInSection: barInForm - 18, sectionLength: 2 };
  }
  if (barInForm < 28) {
    return { barInForm, section: "climax", barInSection: barInForm - 20, sectionLength: 8 };
  }
  return { barInForm, section: "coda", barInSection: barInForm - 28, sectionLength: 4 };
}

export function getSectionDynamicMultiplier(
  section: ConcertSection,
  barInSection: number,
  sectionLength: number,
  stepInBar: number,
  meterSteps: number,
  tension01: number,
): number {
  const phase = barInSection / Math.max(1, sectionLength - 1);
  const beatArc =
    stepInBar === 0
      ? 1.08
      : stepInBar === Math.floor(meterSteps / 2)
        ? 1.02
        : 0.90 + 0.06 * Math.sin((stepInBar / Math.max(1, meterSteps)) * Math.PI);

  let base = 0.85;
  switch (section) {
    case "intro":
      // Bar 0 speaks clearly on featured solo texture while preserving wide room to grow
      base = 0.68 + phase * 0.14;
      break;
    case "exposition":
      base = 0.82 + phase * 0.14;
      break;
    case "development":
      base = 0.95 + Math.sin(phase * Math.PI) * 0.15;
      break;
    case "breakdown":
      // Quiet dramatic breath right before the climax
      base = 0.52 + phase * 0.16;
      break;
    case "climax":
      base = 1.15 + Math.sin(phase * Math.PI) * 0.16 + tension01 * 0.08;
      break;
    case "coda":
      base = 0.78 - phase * 0.2;
      break;
  }
  return Math.max(0.45, Math.min(1.42, base * beatArc));
}

export function humanizeStepSec(stepIdx: number, jitterMs = 4.2): number {
  const hash = Math.sin(stepIdx * 12.9898 + 78.233) * 43758.5453;
  const frac = (hash - Math.floor(hash)) * 2 - 1;
  const rubato = Math.sin(stepIdx * 0.19) * 0.35;
  return ((frac * 0.62 + rubato) * jitterMs) / 1000;
}

const m = (
  midi: number,
  durSteps: number,
  vel = 0.9,
  glide = false,
  layer: MelodyNote["layer"] = "lead",
): MelodyNote => ({ midi, durSteps, vel, glide, layer });

function bar(
  rootMidi: number,
  bassMidi: number,
  chordVoicing: readonly number[],
  ostinatoMidi: readonly (number | null)[],
  melody: ReadonlyArray<MelodyNote | null>,
  opts?: Partial<Omit<ConcertBar, "rootMidi" | "bassMidi" | "chordVoicing" | "ostinatoMidi" | "melody">>,
): ConcertBar {
  return {
    rootMidi,
    bassMidi,
    chordVoicing,
    ostinatoMidi,
    melody,
    bellMidi: opts?.bellMidi,
    bassPattern: opts?.bassPattern,
    guitarMidi: opts?.guitarMidi,
    counter: opts?.counter,
    drums: opts?.drums,
    organRegister: opts?.organRegister,
    celloSustain: opts?.celloSustain,
    enableBrassSwell: opts?.enableBrassSwell,
  };
}

// =========================================================================
// 1. INTERSTELLAR (6/8, D Dorian / A Minor Common-Tone E5 Pedal Cell)
// Signature Zimmer idea: fixed top pedal E5 (76) over climbing inner voice
// A4-B4-C5-D5-E5 & shifting modal bass F -> G -> Am -> G/B -> Dm -> E7sus4.
// =========================================================================
function createInterstellarScore(): ConcertScore {
  const Fmaj7 = [53, 57, 60, 64];
  const G6 = [55, 59, 62, 64];
  const Am7 = [57, 60, 64, 67];
  const GonB = [59, 62, 67, 71];
  const Dm9 = [50, 57, 60, 64];
  const Em7 = [52, 59, 62, 67];
  const E7sus = [52, 57, 59, 64];

  const cellA = [69, 76, 69, 76, 71, 76]; // A4-E5-A4-E5-B4-E5
  const cellB = [71, 76, 71, 76, 72, 76]; // B4-E5-B4-E5-C5-E5
  const cellC = [72, 76, 74, 76, 72, 76]; // C5-E5-D5-E5-C5-E5
  const cellD = [74, 76, 72, 76, 71, 76]; // D5-E5-C5-E5-B4-E5
  const cellDev = [69, 74, 76, 77, 76, 74]; // A4-D5-E5-F5-E5-D5
  const cellCoda = [69, 76, 74, 76, null, 76];

  const bellA = [null, 88, null, null, 83, null]; // High crystal E6/B5 accents
  const bellB = [null, 88, null, 84, null, 88];

  const dTick: readonly DrumToken[] = ["K", ".", ".", "H", ".", "."];
  const dBuild: readonly DrumToken[] = ["K", ".", "H", "K", "H", "O"];
  const dClimax: readonly DrumToken[] = ["A", "H", "K", "S", "H", "T"];
  const dDrive: readonly DrumToken[] = ["K", "H", "K", "S", "H", "O"];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Felt piano pedal cell + distant clock + rising low bass & solo cello
    bar(53, 41, Fmaj7, cellA, [null, null, null, null, null, null], {
      organRegister: "muted",
      celloSustain: 45,
    }),
    bar(55, 43, G6, cellB, [null, null, null, null, null, null], {
      organRegister: "muted",
    }),
    bar(57, 45, Am7, cellC, [null, null, null, m(69, 3, 0.78, false, "horn"), null, null], {
      organRegister: "foundation",
      celloSustain: 48,
    }),
    bar(59, 47, GonB, cellD, [m(71, 4, 0.84, true, "horn"), null, null, null, m(72, 2, 0.8, true, "horn"), null], {
      organRegister: "foundation",
    }),

    // EXPOSITION (4-11): Soaring French horn motif (F3..F5 strictly!) + cello counterpoint
    bar(53, 41, Fmaj7, cellA, [m(76, 3, 0.92, false, "horn"), null, null, m(72, 3, 0.86, true, "horn"), null, null], {
      bellMidi: bellA,
      counter: [null, m(53, 5, 0.7, false, "cello"), null, null, null, null],
      drums: dTick,
      organRegister: "full",
    }),
    bar(55, 43, G6, cellB, [m(74, 4, 0.9, true, "horn"), null, null, null, m(71, 2, 0.82, true, "horn"), null], {
      bellMidi: bellA,
      drums: dTick,
      organRegister: "full",
    }),
    bar(57, 45, Am7, cellC, [m(72, 3, 0.94, true, "horn"), null, null, m(74, 2, 0.88, true, "horn"), null, m(76, 1, 0.85, true, "horn")], {
      bellMidi: bellB,
      counter: [m(57, 3, 0.72, false, "cello"), null, null, m(55, 3, 0.7, true, "cello"), null, null],
      drums: dTick,
      organRegister: "full",
    }),
    bar(59, 47, GonB, cellD, [m(74, 5, 0.9, true, "horn"), null, null, null, null, m(71, 1, 0.76, false, "horn")], {
      bellMidi: bellB,
      drums: dTick,
      organRegister: "full",
    }),
    bar(50, 38, Dm9, cellA, [m(74, 3, 0.92, false, "horn"), null, null, m(76, 3, 0.94, true, "horn"), null, null], {
      bellMidi: bellB,
      bassPattern: [38, null, 45, 50, null, 45],
      drums: dBuild,
      organRegister: "full",
      celloSustain: 50,
    }),
    bar(52, 40, Em7, cellB, [m(76, 4, 0.96, true, "horn"), null, null, null, m(74, 2, 0.88, true, "horn"), null], {
      bellMidi: bellB,
      bassPattern: [40, null, 47, 52, null, 47],
      drums: dBuild,
      organRegister: "full",
    }),
    bar(53, 41, Fmaj7, cellC, [m(76, 3, 0.94, false, "lead"), null, null, m(79, 3, 0.96, true, "lead"), null, null], {
      bellMidi: bellB,
      counter: [m(53, 4, 0.75, false, "cello"), null, null, null, m(57, 2, 0.74, true, "cello"), null],
      drums: dBuild,
      organRegister: "full",
    }),
    bar(55, 43, G6, cellD, [m(74, 4, 0.9, true, "lead"), null, null, null, m(72, 2, 0.84, true, "lead"), null], {
      bellMidi: bellB,
      drums: dBuild,
      organRegister: "full",
    }),

    // DEVELOPMENT (12-17): D minor gravitational plunge + organ harmonic swell
    bar(50, 38, Dm9, cellDev, [m(77, 3, 0.95, false, "lead"), null, null, m(76, 3, 0.92, true, "lead"), null, null], {
      bellMidi: bellB,
      bassPattern: [38, null, 45, 38, 45, 50],
      drums: dDrive,
      organRegister: "cathedral",
      enableBrassSwell: true,
    }),
    bar(53, 41, Fmaj7, cellDev, [m(81, 3, 0.96, true, "lead"), null, null, m(79, 2, 0.9, true, "lead"), null, m(77, 1, 0.86, true, "lead")], {
      bellMidi: bellB,
      bassPattern: [41, null, 48, 41, 48, 53],
      drums: dDrive,
      organRegister: "cathedral",
    }),
    bar(55, 43, G6, cellC, [m(76, 4, 0.95, true, "lead"), null, null, null, m(74, 2, 0.88, true, "lead"), null], {
      bellMidi: bellB,
      drums: dDrive,
      organRegister: "cathedral",
    }),
    bar(52, 40, E7sus, cellD, [m(76, 6, 0.94, true, "horn"), null, null, null, null, null], {
      bellMidi: bellB,
      counter: [null, null, m(59, 4, 0.78, false, "cello"), null, null, null],
      drums: dDrive,
      organRegister: "cathedral",
      enableBrassSwell: true,
    }),
    bar(57, 45, Am7, cellC, [m(81, 3, 0.96, false, "lead"), null, null, m(79, 3, 0.92, true, "lead"), null, null], {
      bellMidi: bellB,
      drums: dDrive,
      organRegister: "cathedral",
    }),
    bar(52, 40, Em7, cellD, [m(76, 4, 0.88, true, "lead"), null, null, null, m(74, 2, 0.8, true, "lead"), null], {
      bellMidi: bellA,
      drums: ["K", ".", "H", "S", "T", "T"],
      organRegister: "full",
    }),

    // BREAKDOWN (18-19): Sudden quiet vacuum breath — solo felt piano + soft cello pulse
    bar(53, 41, Fmaj7, cellA, [m(60, 6, 0.72, false, "cello"), null, null, null, null, null], {
      organRegister: "muted",
      celloSustain: 45,
    }),
    bar(52, 40, E7sus, [69, 76, 71, 76, null, null], [m(59, 4, 0.7, true, "cello"), null, null, null, null, null], {
      organRegister: "muted",
    }),

    // CLIMAX (20-27): Full Cathedral Tutti — Organ + Horn Fanfare + Space Choir + Crash/Drums
    bar(53, 41, Fmaj7, cellC, [m(76, 3, 1.0, false, "horn"), null, null, m(77, 2, 0.98, true, "horn"), null, m(76, 1, 0.92, true, "horn")], {
      bellMidi: bellB,
      counter: [m(60, 6, 0.85, false, "cello"), null, null, null, null, null],
      bassPattern: [41, 41, 48, 41, 48, 53],
      drums: dClimax,
      organRegister: "cathedral",
      enableBrassSwell: true,
    }),
    bar(55, 43, G6, cellD, [m(74, 3, 0.98, true, "horn"), null, null, m(76, 3, 0.98, true, "horn"), null, null], {
      bellMidi: bellB,
      bassPattern: [43, 43, 50, 43, 50, 55],
      drums: dDrive,
      organRegister: "cathedral",
    }),
    bar(57, 45, Am7, cellC, [m(76, 2, 1.0, false, "horn"), null, m(74, 2, 0.95, true, "horn"), null, m(72, 2, 0.92, true, "horn"), null], {
      bellMidi: bellB,
      counter: [m(64, 6, 0.88, false, "cello"), null, null, null, null, null],
      bassPattern: [45, 45, 52, 45, 52, 57],
      drums: dDrive,
      organRegister: "cathedral",
      enableBrassSwell: true,
    }),
    bar(59, 47, GonB, cellB, [m(71, 3, 0.96, true, "horn"), null, null, m(74, 3, 0.98, true, "horn"), null, null], {
      bellMidi: bellB,
      bassPattern: [47, 47, 55, 47, 55, 59],
      drums: ["K", "H", "S", "T", "K", "O"],
      organRegister: "cathedral",
    }),
    bar(50, 38, Dm9, cellDev, [m(81, 3, 1.0, false, "lead"), null, null, m(84, 3, 1.0, true, "lead"), null, null], {
      bellMidi: bellB,
      counter: [m(62, 6, 0.88, false, "cello"), null, null, null, null, null],
      bassPattern: [38, 38, 45, 38, 45, 50],
      drums: dClimax,
      organRegister: "cathedral",
      enableBrassSwell: true,
    }),
    bar(52, 40, Em7, cellC, [m(83, 4, 0.98, true, "lead"), null, null, null, m(81, 2, 0.92, true, "lead"), null], {
      bellMidi: bellB,
      bassPattern: [40, 40, 47, 40, 47, 52],
      drums: dDrive,
      organRegister: "cathedral",
    }),
    bar(53, 41, Fmaj7, cellD, [m(79, 3, 0.96, true, "lead"), null, null, m(76, 3, 0.94, true, "lead"), null, null], {
      bellMidi: bellB,
      drums: dDrive,
      organRegister: "cathedral",
    }),
    bar(52, 40, E7sus, cellD, [m(76, 6, 0.96, true, "horn"), null, null, null, null, null], {
      bellMidi: bellB,
      drums: ["A", "H", "S", "K", "T", "O"],
      organRegister: "cathedral",
    }),

    // CODA (28-31): Strip back cleanly to intimate solo piano & resting low cello D2
    bar(50, 38, Dm9, cellA, [m(62, 4, 0.84, false, "cello"), null, null, null, null, null], {
      organRegister: "foundation",
      celloSustain: 50,
    }),
    bar(53, 41, Fmaj7, cellCoda, [m(60, 4, 0.78, true, "cello"), null, null, null, null, null], {
      organRegister: "foundation",
    }),
    bar(57, 45, Am7, [69, 76, 72, 76, null, null], [m(57, 6, 0.74, true, "cello"), null, null, null, null, null], {
      organRegister: "muted",
    }),
    bar(50, 38, [50, 57, 64, 69], [69, 76, null, 74, null, null], [null, null, null, null, null, null], {
      organRegister: "muted",
    }),
  ];

  return { id: "interstellar", flavor: "interstellar", bars };
}

// =========================================================================
// 2. KINO PULSE (4/4, A Minor Aeolian Post-Punk — Zero Wrong Chords!)
// Verse: Am -> C -> Dm -> G | Chorus: F -> G -> Am -> Em | Bridge: Dm -> Am -> E7 -> Am
// Features authentic 2-bar syncopated chorused Strat riffs, driving 8th pick bass, tom fills.
// =========================================================================
function createKinoScore(): ConcertScore {
  const Am = [57, 60, 64, 69];
  const CM = [60, 64, 67, 72];
  const Dm = [62, 65, 69, 72];
  const GM = [55, 59, 62, 67];
  const FM = [53, 57, 60, 65];
  const Em = [52, 55, 59, 64];
  const E7 = [52, 56, 59, 64]; // G# leading tone resolved cleanly to Am!

  // Clean rhythmic guitar riffs per chord (strictly chord/scale tones!)
  const gAm = [57, null, 64, 69, 67, null, 64, 60];
  const gCM = [60, null, 67, 72, 71, null, 67, 64];
  const gDm = [62, null, 69, 72, 74, null, 69, 65];
  const gGM = [55, null, 62, 67, 69, null, 67, 62];
  const gFM = [53, null, 60, 65, 64, null, 60, 57];
  const gEm = [52, null, 59, 64, 62, null, 59, 55];
  const gE7 = [52, null, 59, 64, 68, null, 64, 59];

  // Pick bass 8th-note grooves
  const bAm = [45, 45, 45, 52, 45, 45, 57, 52];
  const bCM = [36, 36, 36, 43, 36, 36, 48, 43];
  const bDm = [38, 38, 38, 45, 38, 38, 50, 45];
  const bGM = [43, 43, 43, 50, 43, 43, 55, 50];
  const bFM = [41, 41, 41, 48, 41, 41, 53, 48];
  const bEm = [40, 40, 40, 47, 40, 40, 52, 47];

  const dVerse: readonly DrumToken[] = ["K", "H", "S", "H", "K", "H", "S", "O"];
  const dFill: readonly DrumToken[] = ["K", "H", "S", "H", "K", "T", "S", "T"];
  const dChorus: readonly DrumToken[] = ["A", "H", "S", "H", "K", "K", "S", "O"];
  const dBreak: readonly DrumToken[] = ["K", ".", ".", ".", "K", ".", "H", "."];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Cold midnight radio tower + solitary chorused Strat hook & steady bass
    bar(57, 45, Am, gAm, [null, null, null, null, null, null, null, null], {
      guitarMidi: gAm,
      bassPattern: [45, null, null, null, 45, null, 52, null],
      drums: ["K", ".", "H", ".", "K", ".", "H", "."],
    }),
    bar(60, 36, CM, gCM, [null, null, null, null, null, null, null, null], {
      guitarMidi: gCM,
      bassPattern: [36, null, null, null, 36, null, 43, null],
      drums: ["K", ".", "H", ".", "K", ".", "S", "H"],
    }),
    bar(62, 38, Dm, gDm, [m(69, 3, 0.85, false, "lead"), null, null, m(72, 2, 0.82, true, "lead"), null, m(74, 3, 0.88, true, "lead"), null, null], {
      guitarMidi: gDm,
      bassPattern: bDm,
      drums: dVerse,
    }),
    bar(55, 43, GM, gGM, [m(71, 5, 0.86, true, "lead"), null, null, null, null, m(69, 2, 0.78, false, "lead"), null, null], {
      guitarMidi: gGM,
      bassPattern: bGM,
      drums: dFill,
    }),

    // EXPOSITION / VERSE (4-11): Tsoi Aeolian phrasing with pickup notes & counter-line
    bar(57, 45, Am, gAm, [m(76, 3, 0.94, false, "lead"), null, null, m(74, 2, 0.86, true, "lead"), null, m(72, 2, 0.88, true, "lead"), null, m(71, 1, 0.82, false, "lead")], {
      guitarMidi: gAm,
      bassPattern: bAm,
      drums: dChorus,
    }),
    bar(60, 36, CM, gCM, [m(72, 5, 0.94, true, "lead"), null, null, null, null, m(71, 2, 0.84, true, "lead"), null, m(69, 1, 0.8, false, "lead")], {
      guitarMidi: gCM,
      bassPattern: bCM,
      drums: dVerse,
    }),
    bar(62, 38, Dm, gDm, [m(69, 3, 0.92, true, "lead"), null, null, m(72, 2, 0.9, true, "lead"), null, m(74, 3, 0.94, true, "lead"), null, null], {
      guitarMidi: gDm,
      bassPattern: bDm,
      drums: dVerse,
    }),
    bar(55, 43, GM, gGM, [m(74, 3, 0.9, true, "lead"), null, null, m(71, 3, 0.88, true, "lead"), null, null, m(67, 2, 0.82, false, "lead"), null], {
      guitarMidi: gGM,
      bassPattern: bGM,
      drums: dFill,
    }),
    bar(53, 41, FM, gFM, [m(77, 3, 0.96, false, "lead"), null, null, m(76, 2, 0.9, true, "lead"), null, m(72, 3, 0.88, true, "lead"), null, null], {
      guitarMidi: gFM,
      bassPattern: bFM,
      counter: [null, null, null, null, m(60, 4, 0.72, false, "cello"), null, null, null],
      drums: dChorus,
    }),
    bar(55, 43, GM, gGM, [m(74, 4, 0.94, true, "lead"), null, null, null, m(71, 2, 0.88, true, "lead"), null, m(74, 2, 0.9, false, "lead"), null], {
      guitarMidi: gGM,
      bassPattern: bGM,
      drums: dVerse,
    }),
    bar(57, 45, Am, gAm, [m(76, 5, 0.98, false, "lead"), null, null, null, null, m(72, 2, 0.86, true, "lead"), null, null], {
      guitarMidi: gAm,
      bassPattern: bAm,
      drums: dVerse,
    }),
    bar(52, 40, Em, gEm, [m(71, 5, 0.92, true, "lead"), null, null, null, null, null, m(69, 2, 0.8, false, "lead"), null], {
      guitarMidi: gEm,
      bassPattern: bEm,
      drums: dFill,
    }),

    // DEVELOPMENT / BRIDGE (12-17): Dramatic harmonic turn Dm -> Am -> E7 -> Am -> FM -> E7
    bar(62, 38, Dm, gDm, [m(77, 3, 0.96, false, "horn"), null, null, m(74, 2, 0.9, true, "horn"), null, m(72, 3, 0.88, true, "horn"), null, null], {
      guitarMidi: gDm,
      bassPattern: bDm,
      drums: dChorus,
    }),
    bar(57, 45, Am, gAm, [m(72, 3, 0.94, true, "horn"), null, null, m(69, 3, 0.88, true, "horn"), null, null, m(72, 2, 0.86, false, "horn"), null], {
      guitarMidi: gAm,
      bassPattern: bAm,
      drums: dVerse,
    }),
    bar(52, 40, E7, gE7, [m(71, 3, 0.94, true, "horn"), null, null, m(68, 3, 0.92, true, "horn"), null, null, m(71, 2, 0.88, true, "horn"), null], {
      guitarMidi: gE7,
      bassPattern: bEm,
      drums: dVerse,
    }),
    bar(57, 45, Am, gAm, [m(69, 6, 0.92, true, "horn"), null, null, null, null, null, m(72, 2, 0.84, false, "horn"), null], {
      guitarMidi: gAm,
      bassPattern: bAm,
      drums: dFill,
    }),
    bar(53, 41, FM, gFM, [m(76, 3, 0.94, false, "lead"), null, null, m(77, 2, 0.94, true, "lead"), null, m(76, 3, 0.9, true, "lead"), null, null], {
      guitarMidi: gFM,
      bassPattern: bFM,
      drums: dChorus,
    }),
    bar(52, 40, E7, gE7, [m(74, 3, 0.92, true, "lead"), null, null, m(71, 3, 0.88, true, "lead"), null, null, m(68, 2, 0.86, true, "lead"), null], {
      guitarMidi: gE7,
      bassPattern: bEm,
      drums: ["K", "H", "S", "H", "T", "T", "S", "O"],
    }),

    // BREAKDOWN (18-19): Sparse heartbeat bass & muffled Strat guitar
    bar(57, 45, Am, [69, null, 72, null, 76, null, 72, null], [m(57, 6, 0.74, false, "cello"), null, null, null, null, null, null, null], {
      guitarMidi: [57, null, null, null, 64, null, null, null],
      bassPattern: [45, null, null, null, 45, null, 52, null],
      drums: dBreak,
    }),
    bar(55, 43, GM, [67, null, 71, null, 74, null, 71, null], [m(55, 4, 0.72, true, "cello"), null, null, null, m(59, 3, 0.78, true, "cello"), null, null, null], {
      guitarMidi: [55, null, null, null, 62, null, null, null],
      bassPattern: [43, null, null, null, 43, null, 50, 52],
      drums: ["K", ".", "H", ".", "S", "T", "S", "O"],
    }),

    // CLIMAX / ANTHEM CHORUS (20-27): Full energy F -> G -> Am -> Em -> F -> G -> E7 -> Am
    bar(53, 41, FM, gFM, [m(77, 3, 1.0, false, "lead"), null, null, m(76, 2, 0.96, true, "lead"), null, m(72, 3, 0.94, true, "lead"), null, null], {
      guitarMidi: gFM,
      bassPattern: bFM,
      bellMidi: [84, null, 81, null, 84, null, 89, null],
      drums: dChorus,
    }),
    bar(55, 43, GM, gGM, [m(74, 3, 0.98, true, "lead"), null, null, m(79, 3, 1.0, true, "lead"), null, null, m(74, 2, 0.92, true, "lead"), null], {
      guitarMidi: gGM,
      bassPattern: bGM,
      bellMidi: [83, null, 79, null, 83, null, 86, null],
      drums: dVerse,
    }),
    bar(57, 45, Am, gAm, [m(81, 4, 1.0, false, "lead"), null, null, null, m(79, 2, 0.94, true, "lead"), null, m(76, 2, 0.9, true, "lead"), null], {
      guitarMidi: gAm,
      bassPattern: bAm,
      drums: dChorus,
    }),
    bar(52, 40, Em, gEm, [m(74, 3, 0.94, true, "lead"), null, null, m(71, 3, 0.9, true, "lead"), null, null, m(74, 2, 0.88, false, "lead"), null], {
      guitarMidi: gEm,
      bassPattern: bEm,
      drums: dFill,
    }),
    bar(53, 41, FM, gFM, [m(77, 3, 1.0, false, "lead"), null, null, m(79, 2, 0.98, true, "lead"), null, m(81, 3, 1.0, true, "lead"), null, null], {
      guitarMidi: gFM,
      bassPattern: bFM,
      counter: [m(65, 4, 0.82, false, "choir"), null, null, null, m(69, 4, 0.84, true, "choir"), null, null, null],
      drums: dChorus,
    }),
    bar(55, 43, GM, gGM, [m(79, 3, 0.98, true, "lead"), null, null, m(74, 3, 0.94, true, "lead"), null, null, m(71, 2, 0.9, false, "lead"), null], {
      guitarMidi: gGM,
      bassPattern: bGM,
      drums: dVerse,
    }),
    bar(52, 40, E7, gE7, [m(76, 3, 0.96, false, "horn"), null, null, m(71, 2, 0.92, true, "horn"), null, m(68, 3, 0.94, true, "horn"), null, null], {
      guitarMidi: gE7,
      bassPattern: bEm,
      drums: dFill,
    }),
    bar(57, 45, Am, gAm, [m(69, 6, 0.96, true, "horn"), null, null, null, null, null, null, null], {
      guitarMidi: gAm,
      bassPattern: bAm,
      drums: ["A", "H", "S", "H", "K", "H", "S", "O"],
    }),

    // CODA (28-31): Signal fading into the cosmic dark, resolving cleanly on A minor
    bar(57, 45, Am, gAm, [m(72, 4, 0.82, false, "lead"), null, null, null, m(69, 4, 0.78, true, "lead"), null, null, null], {
      guitarMidi: gAm,
      bassPattern: [45, null, null, null, 45, null, null, null],
      drums: dBreak,
    }),
    bar(62, 38, Dm, gDm, [m(69, 5, 0.78, true, "lead"), null, null, null, null, null, null, null], {
      guitarMidi: gDm,
      bassPattern: [38, null, null, null, 38, null, null, null],
    }),
    bar(52, 40, Em, gEm, [m(67, 5, 0.74, true, "lead"), null, null, null, null, null, null, null], {
      guitarMidi: gEm,
      bassPattern: [40, null, null, null, 40, null, null, null],
    }),
    bar(57, 45, Am, [69, 72, 76, null, 72, null, 69, null], [m(69, 8, 0.76, false, "lead"), null, null, null, null, null, null, null], {
      guitarMidi: [57, 64, 69, null, null, null, null, null],
      bassPattern: [45, null, null, null, null, null, null, null],
    }),
  ];

  return { id: "kino-pulse", flavor: "kino-pulse", bars };
}

// =========================================================================
// 3. SOLARIS / GUEST FROM THE FUTURE (4/4, D Minor -> F Major -> A7)
// Soviet 80s cosmic nostalgia: shimmering celesta bells + singing cantabile melody
// Strictly clash-free A7 (uses C# 61/73 everywhere, zero C natural clash!).
// =========================================================================
function createSolarisScore(): ConcertScore {
  const Dm9 = [50, 57, 60, 64];
  const Gm7 = [55, 58, 62, 65];
  const C7 = [48, 55, 58, 64];
  const Fmaj7 = [53, 57, 60, 64];
  const Bbmaj7 = [58, 62, 65, 69];
  const Em7b5 = [52, 58, 62, 64];
  const A7 = [57, 61, 64, 67];

  const arpDm = [62, 69, 72, 76, 74, 72, 69, 65];
  const arpGm = [67, 70, 74, 77, 74, 70, 67, 62];
  const arpC7 = [60, 67, 70, 76, 72, 70, 67, 64];
  const arpFM = [65, 69, 72, 76, 74, 72, 69, 64];
  const arpBb = [58, 65, 69, 74, 72, 69, 65, 62];
  const arpEm7 = [64, 67, 70, 74, 70, 67, 64, 58];
  const arpA7 = [61, 64, 67, 69, 73, 69, 67, 64]; // C# + E + G + A (zero C natural!)

  const bellDm = [74, null, 81, null, 84, null, 81, null];
  const bellGm = [79, null, 82, null, 86, null, 82, null];
  const bellC7 = [76, null, 82, null, 84, null, 79, null];
  const bellFM = [77, null, 81, null, 84, null, 81, null];
  const bellBb = [74, null, 81, null, 86, null, 81, null];
  const bellA7 = [73, null, 79, null, 81, null, 76, null];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Nostalgic crystal celesta chimes & warm low cello sigh
    bar(50, 38, Dm9, arpDm, [null, null, null, null, null, null, null, m(74, 2, 0.78, false, "lead")], {
      bellMidi: bellDm,
      organRegister: "muted",
      celloSustain: 50,
    }),
    bar(55, 43, Gm7, arpGm, [m(77, 3, 0.85, true, "lead"), null, null, m(74, 2, 0.8, true, "lead"), null, m(70, 3, 0.78, true, "lead"), null, null], {
      bellMidi: bellGm,
      organRegister: "muted",
    }),
    bar(48, 36, C7, arpC7, [m(76, 3, 0.86, true, "lead"), null, null, m(72, 3, 0.82, true, "lead"), null, null, m(70, 2, 0.76, false, "lead"), null], {
      bellMidi: bellC7,
      organRegister: "foundation",
    }),
    bar(53, 41, Fmaj7, arpFM, [m(69, 5, 0.88, true, "lead"), null, null, null, null, m(72, 2, 0.8, false, "lead"), null, m(74, 1, 0.78, false, "lead")], {
      bellMidi: bellFM,
      organRegister: "foundation",
    }),

    // EXPOSITION (4-11): Singing Krylatov/Artemiev cantabile arch through D minor & relative F
    bar(58, 46, Bbmaj7, arpBb, [m(77, 3, 0.94, false, "lead"), null, null, m(74, 2, 0.88, true, "lead"), null, m(72, 2, 0.86, true, "lead"), null, m(69, 1, 0.8, false, "lead")], {
      bellMidi: bellBb,
      counter: [null, null, m(58, 4, 0.68, false, "cello"), null, null, null, null, null],
      organRegister: "foundation",
    }),
    bar(52, 40, Em7b5, arpEm7, [m(74, 4, 0.92, true, "lead"), null, null, null, m(70, 2, 0.84, true, "lead"), null, m(67, 2, 0.8, false, "lead"), null], {
      bellMidi: bellGm,
      organRegister: "foundation",
    }),
    bar(57, 45, A7, arpA7, [m(69, 3, 0.9, true, "lead"), null, null, m(73, 3, 0.92, true, "lead"), null, null, m(76, 2, 0.88, true, "lead"), null], {
      bellMidi: bellA7,
      organRegister: "full",
    }),
    bar(50, 38, Dm9, arpDm, [m(74, 6, 0.94, true, "lead"), null, null, null, null, null, m(76, 2, 0.84, false, "lead"), null], {
      bellMidi: bellDm,
      counter: [null, null, null, m(57, 4, 0.72, false, "cello"), null, null, null, null],
      organRegister: "full",
    }),
    bar(50, 38, Dm9, arpDm, [m(77, 3, 0.94, false, "lead"), null, null, m(81, 3, 0.96, true, "lead"), null, null, m(79, 2, 0.9, true, "lead"), null], {
      bellMidi: bellDm,
      organRegister: "full",
    }),
    bar(55, 43, Gm7, arpGm, [m(77, 3, 0.92, true, "lead"), null, null, m(74, 3, 0.88, true, "lead"), null, null, m(77, 2, 0.86, false, "lead"), null], {
      bellMidi: bellGm,
      organRegister: "full",
    }),
    bar(48, 36, C7, arpC7, [m(76, 4, 0.94, true, "lead"), null, null, null, m(72, 2, 0.86, true, "lead"), null, m(76, 2, 0.88, false, "lead"), null], {
      bellMidi: bellC7,
      organRegister: "full",
    }),
    bar(53, 41, Fmaj7, arpFM, [m(81, 5, 0.96, true, "lead"), null, null, null, null, m(79, 2, 0.86, true, "lead"), null, m(77, 1, 0.82, false, "lead")], {
      bellMidi: bellFM,
      organRegister: "full",
    }),

    // DEVELOPMENT (12-17): Bach Chorale Organ & soaring Horn over crystal sky
    bar(58, 46, Bbmaj7, arpBb, [m(74, 3, 0.92, false, "horn"), null, null, m(77, 3, 0.95, true, "horn"), null, null, m(74, 2, 0.88, true, "horn"), null], {
      bellMidi: bellBb,
      counter: [m(58, 4, 0.78, false, "cello"), null, null, null, m(62, 4, 0.76, true, "cello"), null, null, null],
      organRegister: "cathedral",
    }),
    bar(55, 43, Gm7, arpGm, [m(70, 3, 0.9, true, "horn"), null, null, m(74, 3, 0.94, true, "horn"), null, null, m(77, 2, 0.92, true, "horn"), null], {
      bellMidi: bellGm,
      organRegister: "cathedral",
    }),
    bar(57, 45, A7, arpA7, [m(76, 4, 0.96, true, "horn"), null, null, null, m(73, 4, 0.94, true, "horn"), null, null, null], {
      bellMidi: bellA7,
      counter: [m(57, 4, 0.8, false, "cello"), null, null, null, m(55, 4, 0.78, true, "cello"), null, null, null],
      organRegister: "cathedral",
    }),
    bar(50, 38, Dm9, arpDm, [m(74, 5, 0.94, true, "horn"), null, null, null, null, m(69, 2, 0.84, false, "horn"), null, m(74, 1, 0.82, false, "horn")], {
      bellMidi: bellDm,
      organRegister: "cathedral",
    }),
    bar(53, 41, Fmaj7, arpFM, [m(77, 3, 0.95, false, "lead"), null, null, m(76, 2, 0.9, true, "lead"), null, m(72, 3, 0.88, true, "lead"), null, null], {
      bellMidi: bellFM,
      organRegister: "cathedral",
    }),
    bar(52, 40, Em7b5, arpEm7, [m(74, 4, 0.9, true, "lead"), null, null, null, m(70, 4, 0.84, true, "lead"), null, null, null], {
      bellMidi: bellGm,
      organRegister: "full",
    }),

    // BREAKDOWN (18-19): Suspended celesta echo across silent orbital vacuum
    bar(57, 45, A7, [64, null, 67, null, 73, null, 67, null], [m(57, 6, 0.74, false, "cello"), null, null, null, null, null, null, null], {
      bellMidi: [76, null, null, null, 73, null, null, null],
      organRegister: "muted",
    }),
    bar(50, 38, Dm9, [62, null, 69, null, 72, null, 69, null], [m(53, 5, 0.74, true, "cello"), null, null, null, null, m(57, 2, 0.72, false, "cello"), null, null], {
      bellMidi: [74, null, null, null, 81, null, null, null],
      organRegister: "muted",
    }),

    // CLIMAX (20-27): Full warm strings + nostalgic theme in high octave + choir
    bar(58, 46, Bbmaj7, arpBb, [m(81, 3, 0.98, false, "lead"), null, null, m(77, 2, 0.94, true, "lead"), null, m(74, 3, 0.92, true, "lead"), null, null], {
      bellMidi: bellBb,
      counter: [m(58, 6, 0.82, false, "cello"), null, null, null, null, null, null, null],
      organRegister: "cathedral",
    }),
    bar(48, 36, C7, arpC7, [m(79, 3, 0.96, true, "lead"), null, null, m(76, 3, 0.92, true, "lead"), null, null, m(72, 2, 0.88, true, "lead"), null], {
      bellMidi: bellC7,
      organRegister: "cathedral",
    }),
    bar(53, 41, Fmaj7, arpFM, [m(81, 4, 0.98, true, "lead"), null, null, null, m(84, 2, 0.96, true, "lead"), null, m(81, 2, 0.92, true, "lead"), null], {
      bellMidi: bellFM,
      organRegister: "cathedral",
    }),
    bar(55, 43, Gm7, arpGm, [m(79, 3, 0.95, true, "lead"), null, null, m(77, 2, 0.9, true, "lead"), null, m(74, 3, 0.88, true, "lead"), null, null], {
      bellMidi: bellGm,
      organRegister: "cathedral",
    }),
    bar(58, 46, Bbmaj7, arpBb, [m(86, 4, 1.0, false, "lead"), null, null, null, m(84, 2, 0.94, true, "lead"), null, m(81, 2, 0.9, true, "lead"), null], {
      bellMidi: bellBb,
      organRegister: "cathedral",
    }),
    bar(52, 40, Em7b5, arpEm7, [m(79, 3, 0.94, true, "lead"), null, null, m(76, 3, 0.9, true, "lead"), null, null, m(74, 2, 0.86, true, "lead"), null], {
      bellMidi: bellGm,
      organRegister: "cathedral",
    }),
    bar(57, 45, A7, arpA7, [m(76, 3, 0.96, false, "horn"), null, null, m(73, 3, 0.94, true, "horn"), null, null, m(69, 2, 0.88, true, "horn"), null], {
      bellMidi: bellA7,
      organRegister: "cathedral",
    }),
    bar(50, 38, Dm9, arpDm, [m(74, 6, 0.94, true, "horn"), null, null, null, null, null, null, null], {
      bellMidi: bellDm,
      organRegister: "full",
    }),

    // CODA (28-31): Dissolving stars & D minor celesta farewell
    bar(55, 43, Gm7, arpGm, [m(62, 4, 0.82, false, "cello"), null, null, null, m(58, 4, 0.76, true, "cello"), null, null, null], {
      bellMidi: bellGm,
      organRegister: "foundation",
    }),
    bar(57, 45, A7, [61, 64, 69, null, 73, null, 69, null], [m(57, 6, 0.78, true, "cello"), null, null, null, null, null, null, null], {
      bellMidi: bellA7,
      organRegister: "muted",
    }),
    bar(50, 38, Dm9, [62, 69, 72, null, 74, null, 69, null], [m(62, 6, 0.74, true, "cello"), null, null, null, null, null, null, null], {
      bellMidi: bellDm,
      organRegister: "muted",
    }),
    bar(50, 38, [50, 57, 62, 69], [62, null, 69, null, 74, null, null, null], [null, null, null, null, null, null, null, null], {
      bellMidi: [81, null, null, null, 86, null, null, null],
      organRegister: "muted",
    }),
  ];

  return { id: "solaris-80s", flavor: "solaris-80s", bars };
}

// =========================================================================
// 4. VANGELIS COSMOS (4/4, Eb Lydian / C Minor CS-80 Brass & Horn Fanfare)
// Authentic Vangelis voicings + mid-register French horn (MIDI 58..75)
// =========================================================================
function createVangelisScore(): ConcertScore {
  const EbLyd = [51, 55, 58, 62, 69]; // EbMaj7#11 (includes A = 69!)
  const Fm9 = [53, 60, 63, 67];
  const DbMaj = [49, 56, 60, 65];
  const Cm9 = [48, 55, 58, 62];
  const AbMaj = [56, 60, 63, 67];
  const Bb13s = [58, 63, 65, 68];

  const arpEb = [63, 70, 74, 75, 74, 70, 67, 63];
  const arpFm = [65, 72, 75, 79, 75, 72, 67, 65];
  const arpDb = [61, 68, 72, 77, 72, 68, 65, 61];
  const arpCm = [60, 67, 70, 74, 70, 67, 63, 60];
  const arpAb = [56, 63, 67, 72, 70, 67, 63, 60];
  const arpBb = [58, 65, 68, 75, 72, 68, 65, 63];

  const dSpace: readonly DrumToken[] = ["K", ".", ".", "H", ".", ".", "K", "."];
  const dPulse: readonly DrumToken[] = ["K", ".", "H", "S", ".", "H", "K", "O"];
  const dPeak: readonly DrumToken[] = ["A", "H", "K", "S", "H", "K", "S", "T"];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Floating Eb Lydian horizon
    bar(51, 39, EbLyd, arpEb, [null, null, m(67, 4, 0.84, false, "horn"), null, null, null, m(70, 2, 0.8, true, "horn"), null], {
      enableBrassSwell: true,
    }),
    bar(53, 41, Fm9, arpFm, [m(72, 5, 0.88, true, "horn"), null, null, null, null, m(70, 2, 0.82, true, "horn"), null, null], {
      enableBrassSwell: true,
    }),
    bar(49, 37, DbMaj, arpDb, [m(68, 4, 0.86, true, "horn"), null, null, null, m(72, 3, 0.84, true, "horn"), null, null, null], {}),
    bar(48, 36, Cm9, arpCm, [m(70, 6, 0.9, true, "horn"), null, null, null, null, null, null, null], {
      celloSustain: 48,
    }),

    // EXPOSITION (4-11): CS-80 brass swells + majestic horn fanfare
    bar(51, 39, EbLyd, arpEb, [m(63, 2, 0.92, false, "horn"), null, m(70, 3, 0.95, true, "horn"), null, null, m(69, 3, 0.9, true, "horn"), null, null], {
      drums: dSpace,
      enableBrassSwell: true,
    }),
    bar(53, 41, Fm9, arpFm, [m(67, 4, 0.92, true, "horn"), null, null, null, m(72, 3, 0.94, true, "horn"), null, null, null], {
      drums: dSpace,
    }),
    bar(56, 44, AbMaj, arpAb, [m(75, 4, 0.96, true, "horn"), null, null, null, m(74, 2, 0.9, true, "horn"), null, m(72, 2, 0.88, true, "horn"), null], {
      drums: dSpace,
      enableBrassSwell: true,
    }),
    bar(58, 46, Bb13s, arpBb, [m(70, 6, 0.94, true, "horn"), null, null, null, null, null, null, null], {
      drums: dSpace,
    }),
    bar(51, 39, EbLyd, arpEb, [m(75, 3, 0.96, false, "lead"), null, null, m(74, 2, 0.92, true, "lead"), null, m(70, 3, 0.88, true, "lead"), null, null], {
      drums: dPulse,
      counter: [null, null, m(55, 5, 0.72, false, "cello"), null, null, null, null, null],
      enableBrassSwell: true,
    }),
    bar(53, 41, Fm9, arpFm, [m(72, 4, 0.94, true, "lead"), null, null, null, m(75, 3, 0.92, true, "lead"), null, null, null], {
      drums: dPulse,
    }),
    bar(49, 37, DbMaj, arpDb, [m(77, 4, 0.96, true, "lead"), null, null, null, m(72, 3, 0.9, true, "lead"), null, null, null], {
      drums: dPulse,
      enableBrassSwell: true,
    }),
    bar(48, 36, Cm9, arpCm, [m(74, 5, 0.94, true, "lead"), null, null, null, null, m(70, 2, 0.84, false, "lead"), null, null], {
      drums: dPulse,
    }),

    // DEVELOPMENT (12-17): Deep space nebula choir & sub-bass anchor
    bar(56, 44, AbMaj, arpAb, [m(72, 4, 0.92, false, "horn"), null, null, null, m(75, 4, 0.96, true, "horn"), null, null, null], {
      drums: dPulse,
      counter: [m(56, 6, 0.8, false, "cello"), null, null, null, null, null, null, null],
      enableBrassSwell: true,
    }),
    bar(49, 37, DbMaj, arpDb, [m(77, 3, 0.96, true, "horn"), null, null, m(75, 3, 0.92, true, "horn"), null, null, m(72, 2, 0.88, true, "horn"), null], {
      drums: dPulse,
    }),
    bar(53, 41, Fm9, arpFm, [m(70, 4, 0.92, true, "horn"), null, null, null, m(72, 4, 0.94, true, "horn"), null, null, null], {
      drums: dPulse,
      enableBrassSwell: true,
    }),
    bar(58, 46, Bb13s, arpBb, [m(75, 6, 0.96, true, "horn"), null, null, null, null, null, null, null], {
      drums: dPulse,
    }),
    bar(51, 39, EbLyd, arpEb, [m(74, 3, 0.94, true, "lead"), null, null, m(70, 3, 0.9, true, "lead"), null, null, m(67, 2, 0.86, true, "lead"), null], {
      drums: dSpace,
    }),
    bar(48, 36, Cm9, arpCm, [m(72, 6, 0.9, true, "lead"), null, null, null, null, null, null, null], {
      drums: dSpace,
    }),

    // BREAKDOWN (18-19): Vast vacuum glow
    bar(56, 44, AbMaj, [67, null, 72, null, 75, null, 72, null], [m(55, 6, 0.72, false, "cello"), null, null, null, null, null, null, null], {}),
    bar(58, 46, Bb13s, [68, null, 72, null, 75, null, 72, null], [m(58, 6, 0.76, true, "cello"), null, null, null, null, null, null, null], {}),

    // CLIMAX (20-27): Full Vangelis CS-80 Brass + Horn + Choir Triumph
    bar(51, 39, EbLyd, arpEb, [m(75, 3, 1.0, false, "horn"), null, null, m(74, 2, 0.98, true, "horn"), null, m(70, 3, 0.96, true, "horn"), null, null], {
      drums: dPeak,
      enableBrassSwell: true,
    }),
    bar(53, 41, Fm9, arpFm, [m(72, 3, 0.98, true, "horn"), null, null, m(75, 3, 1.0, true, "horn"), null, null, m(74, 2, 0.94, true, "horn"), null], {
      drums: dPulse,
    }),
    bar(56, 44, AbMaj, arpAb, [m(75, 4, 1.0, true, "horn"), null, null, null, m(72, 2, 0.94, true, "horn"), null, m(70, 2, 0.9, true, "horn"), null], {
      drums: dPeak,
      enableBrassSwell: true,
    }),
    bar(58, 46, Bb13s, arpBb, [m(72, 3, 0.98, true, "horn"), null, null, m(75, 3, 1.0, true, "horn"), null, null, m(74, 2, 0.94, true, "horn"), null], {
      drums: dPulse,
    }),
    bar(49, 37, DbMaj, arpDb, [m(80, 4, 1.0, false, "lead"), null, null, null, m(77, 2, 0.94, true, "lead"), null, m(75, 2, 0.9, true, "lead"), null], {
      drums: dPeak,
      enableBrassSwell: true,
    }),
    bar(48, 36, Cm9, arpCm, [m(74, 4, 0.96, true, "lead"), null, null, null, m(70, 4, 0.92, true, "lead"), null, null, null], {
      drums: dPulse,
    }),
    bar(56, 44, AbMaj, arpAb, [m(75, 4, 0.98, true, "lead"), null, null, null, m(72, 4, 0.92, true, "lead"), null, null, null], {
      drums: dPulse,
    }),
    bar(58, 46, Bb13s, arpBb, [m(74, 6, 0.96, true, "horn"), null, null, null, null, null, null, null], {
      drums: dPeak,
    }),

    // CODA (28-31): Warm CS-80 horizon drift into Eb Lydian stasis
    bar(51, 39, EbLyd, arpEb, [m(70, 5, 0.84, false, "horn"), null, null, null, null, null, null, null], {
      enableBrassSwell: true,
    }),
    bar(53, 41, Fm9, arpFm, [m(67, 5, 0.8, true, "horn"), null, null, null, null, null, null, null], {}),
    bar(51, 39, EbLyd, [63, null, 70, null, 75, null, 70, null], [m(67, 6, 0.76, true, "horn"), null, null, null, null, null, null, null], {}),
    bar(51, 39, [51, 58, 63, 70], [63, null, 70, null, 74, null, null, null], [null, null, null, null, null, null, null, null], {}),
  ];

  return { id: "vangelis-cosmos", flavor: "vangelis-cosmos", bars };
}

// =========================================================================
// 5. GLASS MINIMAL (3+3+2 Additive Rhythm, A Minor Chromatic Mediants)
// Authentic Philip Glass DNA: Am -> F -> DbMaj7 -> Fm -> Ab -> E7 -> Am
// =========================================================================
function createGlassScore(): ConcertScore {
  const Am = [57, 60, 64, 69];
  const FM = [53, 57, 60, 65];
  const DbM = [49, 53, 56, 61];
  const Fm = [53, 56, 60, 65];
  const AbM = [56, 60, 63, 68];
  const E7 = [52, 56, 59, 64];

  // Genuine 3+3+2 (steps 0-2, 3-5, 6-7) interlock patterns strictly on chord tones
  const addAm = [69, 72, 76, 69, 72, 76, 69, 76];
  const addFM = [65, 69, 72, 65, 69, 72, 65, 72];
  const addDb = [61, 65, 68, 61, 65, 68, 61, 68];
  const addFm = [65, 68, 72, 65, 68, 72, 65, 72];
  const addAb = [68, 72, 75, 68, 72, 75, 68, 75];
  const addE7 = [64, 68, 71, 64, 68, 71, 64, 71];

  const bAm = [76, 81, 84, 76, 81, 84, 76, 81];
  const bFM = [72, 77, 81, 72, 77, 81, 72, 77];
  const bDb = [68, 73, 77, 68, 73, 77, 68, 73];
  const bFm = [72, 77, 80, 72, 77, 80, 72, 77];
  const bAb = [75, 80, 84, 75, 80, 84, 75, 80];
  const bE7 = [71, 76, 80, 71, 76, 80, 71, 76];

  const dMin: readonly DrumToken[] = ["K", ".", ".", "K", ".", ".", "S", "."];
  const dPeak: readonly DrumToken[] = ["A", ".", "H", "K", ".", "H", "S", "O"];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Pure 3+3+2 Am -> F felt piano & glass marimba interlock
    bar(57, 45, Am, addAm, [null, null, null, null, null, null, null, null], { bellMidi: bAm }),
    bar(57, 45, Am, addAm, [m(64, 6, 0.8, false, "cello"), null, null, null, null, null, null, null], { bellMidi: bAm }),
    bar(53, 41, FM, addFM, [m(53, 6, 0.82, true, "cello"), null, null, null, null, null, null, null], { bellMidi: bFM }),
    bar(53, 41, FM, addFM, [m(60, 6, 0.82, true, "cello"), null, null, null, null, null, null, null], { bellMidi: bFM }),

    // EXPOSITION (4-11): Mediant cycle Am -> F -> DbMaj7 -> Fm
    bar(57, 45, Am, addAm, [m(76, 3, 0.9, false, "horn"), null, null, m(72, 3, 0.88, true, "horn"), null, null, m(69, 2, 0.84, true, "horn"), null], {
      bellMidi: bAm,
      drums: dMin,
    }),
    bar(53, 41, FM, addFM, [m(77, 3, 0.92, true, "horn"), null, null, m(72, 3, 0.88, true, "horn"), null, null, m(69, 2, 0.84, true, "horn"), null], {
      bellMidi: bFM,
      drums: dMin,
    }),
    bar(49, 37, DbM, addDb, [m(77, 3, 0.94, false, "horn"), null, null, m(73, 3, 0.9, true, "horn"), null, null, m(68, 2, 0.86, true, "horn"), null], {
      bellMidi: bDb,
      drums: dMin,
    }),
    bar(53, 41, Fm, addFm, [m(72, 6, 0.92, true, "horn"), null, null, null, null, null, m(68, 2, 0.84, false, "horn"), null], {
      bellMidi: bFm,
      drums: dMin,
    }),
    bar(57, 45, Am, addAm, [m(81, 3, 0.94, false, "lead"), null, null, m(76, 3, 0.9, true, "lead"), null, null, m(72, 2, 0.86, true, "lead"), null], {
      bellMidi: bAm,
      drums: dMin,
    }),
    bar(53, 41, FM, addFM, [m(81, 3, 0.94, true, "lead"), null, null, m(77, 3, 0.92, true, "lead"), null, null, m(72, 2, 0.86, true, "lead"), null], {
      bellMidi: bFM,
      drums: dMin,
    }),
    bar(56, 44, AbM, addAb, [m(80, 3, 0.96, true, "lead"), null, null, m(75, 3, 0.92, true, "lead"), null, null, m(72, 2, 0.88, true, "lead"), null], {
      bellMidi: bAb,
      drums: dMin,
    }),
    bar(52, 40, E7, addE7, [m(76, 3, 0.94, true, "lead"), null, null, m(71, 3, 0.9, true, "lead"), null, null, m(68, 2, 0.88, true, "lead"), null], {
      bellMidi: bE7,
      drums: dMin,
    }),

    // DEVELOPMENT (12-17): Rapid mediant pivot tension
    bar(49, 37, DbM, addDb, [m(61, 3, 0.92, false, "cello"), null, null, m(53, 3, 0.94, true, "cello"), null, null, null, null], {
      bellMidi: bDb,
      drums: dMin,
    }),
    bar(53, 41, Fm, addFm, [m(60, 3, 0.92, true, "cello"), null, null, m(63, 3, 0.94, true, "cello"), null, null, null, null], {
      bellMidi: bFm,
      drums: dMin,
    }),
    bar(56, 44, AbM, addAb, [m(75, 3, 0.94, true, "horn"), null, null, m(72, 3, 0.9, true, "horn"), null, null, null, null], {
      bellMidi: bAb,
      drums: dMin,
    }),
    bar(52, 40, E7, addE7, [m(76, 3, 0.96, true, "horn"), null, null, m(74, 3, 0.92, true, "horn"), null, null, m(71, 2, 0.88, true, "horn"), null], {
      bellMidi: bE7,
      drums: dMin,
    }),
    bar(57, 45, Am, addAm, [m(72, 6, 0.92, true, "horn"), null, null, null, null, null, null, null], {
      bellMidi: bAm,
      drums: dMin,
    }),
    bar(53, 41, FM, addFM, [m(77, 6, 0.92, true, "horn"), null, null, null, null, null, null, null], {
      bellMidi: bFM,
      drums: dMin,
    }),

    // BREAKDOWN (18-19): Sparse single-octave chime breath
    bar(49, 37, DbM, [61, null, null, 68, null, null, 65, null], [null, null, null, null, null, null, null, null], {
      bellMidi: [77, null, null, 73, null, null, null, null],
    }),
    bar(52, 40, E7, [64, null, null, 68, null, null, 71, null], [null, null, null, null, null, null, null, null], {
      bellMidi: [76, null, null, 71, null, null, null, null],
    }),

    // CLIMAX (20-27): Full Glass propulsion across Db -> Ab -> F -> E7 -> Am
    bar(57, 45, Am, addAm, [m(81, 3, 0.98, false, "lead"), null, null, m(84, 3, 1.0, true, "lead"), null, null, m(81, 2, 0.94, true, "lead"), null], {
      bellMidi: bAm,
      drums: dPeak,
    }),
    bar(53, 41, FM, addFM, [m(81, 3, 0.98, true, "lead"), null, null, m(77, 3, 0.96, true, "lead"), null, null, m(72, 2, 0.9, true, "lead"), null], {
      bellMidi: bFM,
      drums: dMin,
    }),
    bar(49, 37, DbM, addDb, [m(80, 3, 0.98, false, "lead"), null, null, m(77, 3, 0.96, true, "lead"), null, null, m(73, 2, 0.92, true, "lead"), null], {
      bellMidi: bDb,
      drums: dPeak,
    }),
    bar(56, 44, AbM, addAb, [m(80, 3, 0.98, true, "lead"), null, null, m(84, 3, 1.0, true, "lead"), null, null, m(80, 2, 0.94, true, "lead"), null], {
      bellMidi: bAb,
      drums: dMin,
    }),
    bar(53, 41, Fm, addFm, [m(77, 3, 0.98, true, "horn"), null, null, m(75, 3, 0.94, true, "horn"), null, null, m(72, 2, 0.9, true, "horn"), null], {
      bellMidi: bFm,
      drums: dPeak,
    }),
    bar(53, 41, FM, addFM, [m(77, 3, 0.96, true, "horn"), null, null, m(76, 3, 0.92, true, "horn"), null, null, m(72, 2, 0.88, true, "horn"), null], {
      bellMidi: bFM,
      drums: dMin,
    }),
    bar(52, 40, E7, addE7, [m(74, 3, 0.96, true, "horn"), null, null, m(71, 3, 0.94, true, "horn"), null, null, m(68, 2, 0.9, true, "horn"), null], {
      bellMidi: bE7,
      drums: dPeak,
    }),
    bar(57, 45, Am, addAm, [m(76, 6, 0.98, true, "horn"), null, null, null, null, null, null, null], {
      bellMidi: bAm,
      drums: dMin,
    }),

    // CODA (28-31): Dissolving cleanly into A minor stillness
    bar(53, 41, FM, addFM, [m(60, 6, 0.8, false, "cello"), null, null, null, null, null, null, null], {
      bellMidi: bFM,
    }),
    bar(52, 40, E7, [64, 68, 71, 64, 68, null, null, null], [m(56, 6, 0.78, true, "cello"), null, null, null, null, null, null, null], {
      bellMidi: bE7,
    }),
    bar(57, 45, Am, [69, 72, 76, 69, 72, null, 69, null], [m(57, 6, 0.76, true, "cello"), null, null, null, null, null, null, null], {
      bellMidi: bAm,
    }),
    bar(57, 45, Am, [69, null, 76, null, 72, null, null, null], [null, null, null, null, null, null, null, null], {
      bellMidi: [81, null, null, null, 88, null, null, null],
    }),
  ];

  return { id: "glass-minimal", flavor: "glass-minimal", bars };
}

// =========================================================================
// 6. RED COAST ELEGY (4/4, D Dorian — Solo Cello, Felt Piano & Radio Chimes)
// =========================================================================
function createRedCoastElegyScore(): ConcertScore {
  const Dm9 = [50, 53, 57, 64];
  const G6 = [55, 59, 62, 64];
  const Fmaj7 = [53, 57, 60, 64];
  const Cadd9 = [48, 52, 55, 62];
  const Am7 = [57, 60, 64, 67];
  const Em7 = [52, 55, 59, 62];

  const pDm = [62, null, 69, 65, 64, null, 69, null];
  const pG6 = [62, null, 67, 71, 64, null, 67, null];
  const pFM = [65, null, 69, 72, 64, null, 69, null];
  const pC9 = [60, null, 67, 64, 62, null, 67, null];
  const pAm = [64, null, 69, 72, 67, null, 69, null];
  const pEm = [64, null, 67, 71, 62, null, 67, null];

  const bDm = [null, 81, null, null, 74, null, null, null];
  const bG6 = [null, 83, null, null, 79, null, null, null];
  const bFM = [null, 81, null, null, 77, null, null, null];
  const bC9 = [null, 79, null, null, 74, null, null, null];
  const bAm = [null, 81, null, null, 76, null, null, null];

  const seq: ReadonlyArray<{
    r: number;
    b: number;
    c: readonly number[];
    p: readonly (number | null)[];
    bell: readonly (number | null)[];
    cello: number;
    mel: ReadonlyArray<MelodyNote | null>;
  }> = [
    { r: 50, b: 38, c: Dm9, p: pDm, bell: bDm, cello: 50, mel: [m(62, 4, 0.86, false, "cello"), null, null, null, m(60, 4, 0.82, true, "cello"), null, null, null] },
    { r: 55, b: 43, c: G6, p: pG6, bell: bG6, cello: 55, mel: [m(59, 4, 0.88, true, "cello"), null, null, null, m(62, 4, 0.84, true, "cello"), null, null, null] },
    { r: 53, b: 41, c: Fmaj7, p: pFM, bell: bFM, cello: 53, mel: [m(64, 4, 0.9, true, "cello"), null, null, null, m(60, 4, 0.84, true, "cello"), null, null, null] },
    { r: 48, b: 36, c: Cadd9, p: pC9, bell: bC9, cello: 48, mel: [m(62, 5, 0.86, true, "cello"), null, null, null, null, m(60, 3, 0.78, true, "cello"), null, null] },
    { r: 57, b: 45, c: Am7, p: pAm, bell: bAm, cello: 57, mel: [m(64, 3, 0.92, false, "cello"), null, null, m(62, 2, 0.88, true, "cello"), null, m(60, 3, 0.85, true, "cello"), null, null] },
    { r: 50, b: 38, c: Dm9, p: pDm, bell: bDm, cello: 50, mel: [m(57, 4, 0.9, true, "cello"), null, null, null, m(62, 4, 0.92, true, "cello"), null, null, null] },
    { r: 52, b: 40, c: Em7, p: pEm, bell: bG6, cello: 52, mel: [m(59, 4, 0.88, true, "cello"), null, null, null, m(55, 4, 0.82, true, "cello"), null, null, null] },
    { r: 50, b: 38, c: Dm9, p: pDm, bell: bDm, cello: 50, mel: [m(57, 6, 0.88, true, "cello"), null, null, null, null, null, null, null] },
  ];

  const bars: ConcertBar[] = Array.from({ length: 32 }, (_, idx) => {
    const t = seq[idx % seq.length];
    const isClimax = idx >= 20 && idx < 28;
    const isQuiet = idx < 4 || idx === 18 || idx === 19 || idx >= 28;
    return bar(t.r, t.b, t.c, t.p, isQuiet && idx < 2 ? [null, null, null, null, null, null, null, null] : t.mel, {
      bellMidi: isQuiet ? undefined : t.bell,
      celloSustain: t.cello,
      counter: isClimax ? [m(74, 4, 0.82, false, "lead"), null, null, null, m(76, 4, 0.86, true, "lead"), null, null, null] : undefined,
      organRegister: "muted",
    });
  });

  return { id: "red-coast-elegy", flavor: "red-coast-elegy", bars };
}

// =========================================================================
// 7. DROPLET MENACE (6/8, C# Minor — Urgent Morse-Code Ostinato & Brass)
// =========================================================================
function createDropletMenaceScore(): ConcertScore {
  const Csm = [49, 52, 56, 61];
  const AM = [57, 61, 64, 68];
  const Fsm = [54, 57, 61, 64];
  const Gs7 = [56, 60, 63, 68]; // G# B#(=C) D# G# — zero B natural clash!

  const oCs = [61, 61, 64, 61, 68, 64];
  const oAM = [61, 61, 64, 69, 68, 64];
  const oFs = [61, 61, 66, 61, 69, 66];
  const oGs = [60, 60, 63, 68, 63, 60];

  const dPulse: readonly DrumToken[] = ["K", ".", "H", "K", "S", "H"];
  const dRaid: readonly DrumToken[] = ["A", "H", "K", "S", "K", "T"];

  const seq = [
    { r: 49, b: 37, c: Csm, o: oCs, mel: [m(68, 3, 0.94, false, "horn"), null, null, m(64, 3, 0.88, true, "horn"), null, null] },
    { r: 57, b: 45, c: AM, o: oAM, mel: [m(69, 4, 0.94, true, "horn"), null, null, null, m(68, 2, 0.88, true, "horn"), null] },
    { r: 54, b: 42, c: Fsm, o: oFs, mel: [m(66, 3, 0.92, true, "horn"), null, null, m(69, 3, 0.96, true, "horn"), null, null] },
    { r: 56, b: 44, c: Gs7, o: oGs, mel: [m(68, 4, 0.96, true, "horn"), null, null, null, m(63, 2, 0.9, true, "horn"), null] },
  ];

  const bars: ConcertBar[] = Array.from({ length: 32 }, (_, idx) => {
    const t = seq[idx % seq.length];
    const isClimax = idx >= 20 && idx < 28;
    const isBreak = idx === 18 || idx === 19;
    return bar(t.r, t.b, t.c, t.o, isBreak ? [m(49, 6, 0.78, false, "cello"), null, null, null, null, null] : t.mel, {
      bassPattern: isBreak ? [t.b, null, null, t.b, null, null] : [t.b, t.b, t.b + 7, t.b, t.b + 12, t.b + 7],
      drums: idx < 2 || isBreak ? ["K", ".", ".", "H", ".", "."] : isClimax ? dRaid : dPulse,
      organRegister: isClimax ? "cathedral" : "foundation",
      enableBrassSwell: isClimax || idx === 12 || idx === 16,
    });
  });

  return { id: "droplet-menace", flavor: "droplet-menace", bars };
}

// =========================================================================
// 8. BUNKER REQUIEM (7/8 2+2+3, Eb Minor — Industrial Cathedral & Horn)
// =========================================================================
function createBunkerRequiemScore(): ConcertScore {
  const Ebm = [51, 54, 58, 63];
  const Bmaj7 = [47, 51, 54, 58];
  const Abm7 = [56, 59, 63, 66];
  const Bb7 = [58, 62, 65, 68]; // Bb D F Ab — zero Db clash!

  const oEb = [63, 66, 70, 66, 63, 70, 66];
  const oBM = [63, 66, 71, 66, 63, 70, 66];
  const oAb = [63, 66, 68, 66, 63, 68, 66];
  const oBb = [62, 65, 68, 65, 62, 70, 65];

  const d78: readonly DrumToken[] = ["K", ".", "S", ".", "K", "H", "O"];
  const d78Peak: readonly DrumToken[] = ["A", "H", "S", "K", "K", "T", "O"];

  const seq = [
    { r: 51, b: 39, c: Ebm, o: oEb, mel: [m(70, 4, 0.94, false, "horn"), null, null, null, m(66, 3, 0.88, true, "horn"), null, null] },
    { r: 47, b: 35, c: Bmaj7, o: oBM, mel: [m(66, 4, 0.92, true, "horn"), null, null, null, m(63, 3, 0.86, true, "horn"), null, null] },
    { r: 56, b: 44, c: Abm7, o: oAb, mel: [m(68, 4, 0.94, true, "horn"), null, null, null, m(66, 3, 0.9, true, "horn"), null, null] },
    { r: 58, b: 46, c: Bb7, o: oBb, mel: [m(70, 4, 0.96, true, "horn"), null, null, null, m(65, 3, 0.9, true, "horn"), null, null] },
  ];

  const bars: ConcertBar[] = Array.from({ length: 32 }, (_, idx) => {
    const t = seq[idx % seq.length];
    const isClimax = idx >= 20 && idx < 28;
    const isBreak = idx === 18 || idx === 19;
    return bar(t.r, t.b, t.c, t.o, isBreak ? [m(51, 7, 0.78, false, "cello"), null, null, null, null, null, null] : t.mel, {
      bassPattern: [t.b, null, t.b, null, t.b + 7, null, t.b],
      drums: idx < 4 || isBreak || idx >= 28 ? undefined : isClimax ? d78Peak : d78,
      organRegister: isBreak ? "muted" : isClimax ? "cathedral" : "full",
      celloSustain: t.r,
      enableBrassSwell: isClimax,
    });
  });

  return { id: "bunker-requiem", flavor: "bunker-requiem", bars };
}

// =========================================================================
// 9. ARRIVAL ETERNITY (4/4, A Minor -> A Major Transcendent Resolution)
// =========================================================================
function createArrivalEternityScore(): ConcertScore {
  const Am9 = [57, 60, 64, 71];
  const Fmaj7 = [53, 57, 60, 64];
  const Dm9 = [50, 53, 57, 64];
  const Em7 = [52, 55, 59, 62];
  const Amaj7 = [57, 61, 64, 68]; // C# + G# — radiant Picardie climax (zero C natural!)
  const Dmaj7 = [50, 54, 57, 61]; // F# + C# — zero F natural!
  const E6 = [52, 56, 59, 61];    // G# + C# — zero G natural!

  const oAm = [69, null, 72, null, 76, null, 71, null];
  const oFM = [65, null, 69, null, 72, null, 76, null];
  const oDm = [62, null, 69, null, 72, null, 76, null];
  const oEm = [64, null, 67, null, 71, null, 74, null];
  const oAM = [69, null, 73, null, 76, null, 80, null];
  const oDM = [62, null, 66, null, 69, null, 73, null];
  const oE6 = [64, null, 68, null, 71, null, 76, null];

  const minorSeq = [
    { r: 57, b: 45, c: Am9, o: oAm, mel: [m(76, 4, 0.88, false, "lead"), null, null, null, m(72, 4, 0.84, true, "lead"), null, null, null], cello: 57 },
    { r: 53, b: 41, c: Fmaj7, o: oFM, mel: [m(72, 4, 0.9, true, "lead"), null, null, null, m(76, 4, 0.88, true, "lead"), null, null, null], cello: 53 },
    { r: 50, b: 38, c: Dm9, o: oDm, mel: [m(74, 4, 0.9, true, "lead"), null, null, null, m(69, 4, 0.85, true, "lead"), null, null, null], cello: 50 },
    { r: 52, b: 40, c: Em7, o: oEm, mel: [m(71, 6, 0.88, true, "lead"), null, null, null, null, null, null, null], cello: 52 },
  ];

  const majorSeq = [
    { r: 57, b: 45, c: Amaj7, o: oAM, mel: [m(76, 4, 0.96, false, "lead"), null, null, null, m(80, 4, 0.98, true, "lead"), null, null, null], cello: 57 },
    { r: 50, b: 38, c: Dmaj7, o: oDM, mel: [m(81, 4, 0.98, true, "lead"), null, null, null, m(78, 4, 0.94, true, "lead"), null, null, null], cello: 50 },
    { r: 52, b: 40, c: E6, o: oE6, mel: [m(76, 4, 0.96, true, "lead"), null, null, null, m(73, 4, 0.92, true, "lead"), null, null, null], cello: 52 },
    { r: 57, b: 45, c: Amaj7, o: oAM, mel: [m(73, 6, 0.94, true, "lead"), null, null, null, null, null, null, null], cello: 57 },
  ];

  const bars: ConcertBar[] = Array.from({ length: 32 }, (_, idx) => {
    const useMajor = idx >= 20;
    const seq = useMajor ? majorSeq : minorSeq;
    const t = seq[idx % seq.length];
    const isClimax = idx >= 20 && idx < 28;
    return bar(t.r, t.b, t.c, t.o, t.mel, {
      bellMidi: idx >= 4 ? [null, t.o[2] ? t.o[2] + 12 : null, null, null, t.o[4] ? t.o[4] + 12 : null, null, null, null] : undefined,
      counter: isClimax ? [m(64, 4, 0.82, false, "choir"), null, null, null, m(69, 4, 0.84, true, "choir"), null, null, null] : undefined,
      celloSustain: t.cello,
      organRegister: isClimax ? "full" : "muted",
    });
  });

  return { id: "arrival-eternity", flavor: "arrival-eternity", bars };
}

const CORE_SCORES: Record<MusicFlavor, ConcertScore> = {
  interstellar: createInterstellarScore(),
  "vangelis-cosmos": createVangelisScore(),
  "kino-pulse": createKinoScore(),
  "solaris-80s": createSolarisScore(),
  "glass-minimal": createGlassScore(),
  "red-coast-elegy": createRedCoastElegyScore(),
  "droplet-menace": createDropletMenaceScore(),
  "bunker-requiem": createBunkerRequiemScore(),
  "arrival-eternity": createArrivalEternityScore(),
};

function transposeScore(score: ConcertScore, semis: number): ConcertScore {
  if (!semis) return score;
  const shiftNote = (n: MelodyNote | null): MelodyNote | null =>
    n ? { ...n, midi: n.midi + semis } : null;
  const shiftOpt = (arr: readonly (number | null)[] | undefined) =>
    arr ? arr.map((x) => (x === null ? null : x + semis)) : undefined;

  return {
    id: `${score.id}+${semis}`,
    flavor: score.flavor,
    bars: score.bars.map((b) => ({
      ...b,
      rootMidi: b.rootMidi + semis,
      bassMidi: b.bassMidi + semis,
      chordVoicing: b.chordVoicing.map((m0) => m0 + semis),
      ostinatoMidi: b.ostinatoMidi.map((x) => (x === null ? null : x + semis)),
      bellMidi: shiftOpt(b.bellMidi),
      bassPattern: shiftOpt(b.bassPattern),
      guitarMidi: shiftOpt(b.guitarMidi),
      melody: b.melody.map(shiftNote),
      counter: b.counter?.map(shiftNote),
      celloSustain: typeof b.celloSustain === "number" ? b.celloSustain + semis : b.celloSustain,
    })),
  };
}

const TRACK_SCORE_CACHE = new Map<string, ConcertScore>();

export function getConcertScore(trackId: AudioTrackId, flavor?: MusicFlavor): ConcertScore {
  if (flavor) return CORE_SCORES[flavor];
  const cached = TRACK_SCORE_CACHE.get(trackId);
  if (cached) return cached;
  const prof = ACT_MOTIFS[trackId] ?? ACT_MOTIFS["red-coast"];
  const base = CORE_SCORES[prof.flavor];
  const out = transposeScore(base, prof.transposeSemis);
  TRACK_SCORE_CACHE.set(trackId, out);
  return out;
}
