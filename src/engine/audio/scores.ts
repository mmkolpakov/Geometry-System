import type { AudioTrackId, MusicFlavor } from "./motifs";

export type ConcertSection =
  | "intro"
  | "exposition"
  | "development"
  | "climax"
  | "coda";

export interface MelodyNote {
  midi: number;
  durSteps: number;
  vel: number;
  glide?: boolean;
  layer?: "lead" | "horn" | "cello" | "choir";
}

export type DrumToken = "." | "K" | "S" | "H" | "O" | "A";

export interface ConcertBar {
  rootMidi: number;
  bassMidi: number;
  chordOffsets: readonly number[];
  thirdRatio: number;
  ostinato: readonly number[];
  ostinatoB?: readonly number[] | undefined;
  melody: ReadonlyArray<MelodyNote | null>;
  counter?: ReadonlyArray<MelodyNote | null> | undefined;
  guitar?: ReadonlyArray<number | null> | undefined;
  drums?: readonly DrumToken[] | undefined;
  organRegister?: "foundation" | "full" | "cathedral" | "muted" | undefined;
  celloSustain?: number | null | undefined;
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
    return {
      barInForm,
      section: "exposition",
      barInSection: barInForm - 4,
      sectionLength: 8,
    };
  }
  if (barInForm < 20) {
    return {
      barInForm,
      section: "development",
      barInSection: barInForm - 12,
      sectionLength: 8,
    };
  }
  if (barInForm < 28) {
    return {
      barInForm,
      section: "climax",
      barInSection: barInForm - 20,
      sectionLength: 8,
    };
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
  // Subtle metrical breathing across the bar (strong beat -> lyrical release)
  const beatArc =
    stepInBar === 0
      ? 1.07
      : stepInBar === Math.floor(meterSteps / 2)
        ? 1.02
        : 0.92 + 0.06 * Math.sin((stepInBar / Math.max(1, meterSteps)) * Math.PI);

  let base = 1.0;
  switch (section) {
    case "intro":
      // Bar 0 punches clearly (>0.78) so immediate RMS diagnostics register crisp sound
      base = 0.78 + phase * 0.14;
      break;
    case "exposition":
      base = 0.88 + phase * 0.12;
      break;
    case "development":
      base = 0.94 + Math.sin(phase * Math.PI) * 0.14;
      break;
    case "climax":
      base = 1.08 + Math.sin(phase * Math.PI) * 0.14 + tension01 * 0.08;
      break;
    case "coda":
      base = 0.86 - phase * 0.18;
      break;
  }
  return Math.max(0.55, Math.min(1.28, base * beatArc));
}

export function humanizeStepSec(stepIdx: number, jitterMs = 4.8): number {
  // Deterministic non-repeating hash + rubato sine so rhythm breathes without AudioWorklet jitter
  const hash = Math.sin(stepIdx * 12.9898 + 78.233) * 43758.5453;
  const frac = (hash - Math.floor(hash)) * 2 - 1;
  const rubato = Math.sin(stepIdx * 0.19) * 0.35;
  return ((frac * 0.65 + rubato) * jitterMs) / 1000;
}

const m = (
  midi: number,
  durSteps: number,
  vel = 0.9,
  glide = false,
  layer: MelodyNote["layer"] = "lead",
): MelodyNote => ({ midi, durSteps, vel, glide, layer });

function buildBar(
  rootMidi: number,
  bassMidi: number,
  chordOffsets: readonly number[],
  thirdRatio: number,
  ostinato: readonly number[],
  melody: ReadonlyArray<MelodyNote | null>,
  opts?: {
    ostinatoB?: readonly number[];
    counter?: ReadonlyArray<MelodyNote | null>;
    guitar?: ReadonlyArray<number | null>;
    drums?: readonly DrumToken[];
    organRegister?: ConcertBar["organRegister"];
    celloSustain?: number | null;
  },
): ConcertBar {
  return {
    rootMidi,
    bassMidi,
    chordOffsets,
    thirdRatio,
    ostinato,
    ostinatoB: opts?.ostinatoB,
    melody,
    counter: opts?.counter,
    guitar: opts?.guitar,
    drums: opts?.drums,
    organRegister: opts?.organRegister,
    celloSustain: opts?.celloSustain,
  };
}

// =========================================================================
// 1. INTERSTELLAR — 6/8 Cathedral Organ, Felt Piano & Relativistic Clock
// Key: D Minor -> Development Modulation to F Minor / Bb -> Climax D Minor
// =========================================================================
function createInterstellarScore(): ConcertScore {
  const Dm = [0, 3, 7, 12];
  const C6 = [0, 4, 9, 12];
  const Bb6 = [0, 4, 7, 10];
  const Asus = [0, 5, 7, 12];
  const Fm = [0, 3, 7, 12];
  const DbM = [0, 4, 7, 11];
  const Eb6 = [0, 4, 9, 12];
  const C7sus = [0, 5, 7, 10];

  const arpA = [0, 7, 12, 7, 14, 7]; // D4-A4-D5-A4-E5-A4 (Trisolaris/Endurance pulse)
  const arpB = [0, 7, 12, 15, 12, 7];
  const arpDev = [0, 7, 12, 16, 12, 7];
  const arpPeak = [0, 7, 12, 14, 15, 19];
  const arpCoda = [0, 7, 14, 7, 12, 7];

  const drumsLight: readonly DrumToken[] = ["K", ".", ".", "H", ".", "."];
  const drumsDrive: readonly DrumToken[] = ["K", ".", "H", "K", "H", "O"];
  const drumsClimax: readonly DrumToken[] = ["A", "H", "K", "S", "H", "O"];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Sparse clock + felt piano motif (immediate audible open fifth D-A-E)
    buildBar(62, 38, Dm, 1.189, arpA, [m(74, 3, 0.85, false, "horn"), null, null, m(76, 3, 0.78, true, "horn"), null, null], {
      organRegister: "foundation",
      celloSustain: 50,
    }),
    buildBar(60, 36, C6, 1.26, arpA, [m(72, 4, 0.82, true, "horn"), null, null, null, m(74, 2, 0.72, true, "horn"), null], {
      organRegister: "foundation",
    }),
    buildBar(58, 34, Bb6, 1.26, arpB, [m(74, 3, 0.86, true, "horn"), null, null, m(77, 3, 0.88, true, "horn"), null, null], {
      organRegister: "foundation",
      celloSustain: 46,
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(76, 5, 0.9, true, "horn"), null, null, null, null, null], {
      organRegister: "foundation",
    }),

    // EXPOSITION (4-11): Lyrical violin/horn melody over rolling 6/8 ostinato
    buildBar(62, 38, Dm, 1.189, arpA, [m(81, 3, 0.92, false, "horn"), null, null, m(86, 3, 0.95, true, "horn"), null, null], {
      counter: [null, null, m(69, 3, 0.65, false, "cello"), null, null, null],
      drums: drumsLight,
      organRegister: "full",
      celloSustain: 50,
    }),
    buildBar(60, 36, C6, 1.26, arpA, [m(84, 3, 0.9, true, "horn"), null, null, m(81, 2, 0.82, true, "horn"), null, m(79, 1, 0.75, true, "horn")], {
      drums: drumsLight,
      organRegister: "full",
    }),
    buildBar(58, 34, Bb6, 1.26, arpB, [m(82, 4, 0.92, true, "horn"), null, null, null, m(81, 2, 0.84, true, "horn"), null], {
      counter: [m(65, 4, 0.68, false, "cello"), null, null, null, m(69, 2, 0.65, true, "cello"), null],
      drums: drumsLight,
      organRegister: "full",
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(79, 2, 0.85, true, "horn"), null, m(76, 4, 0.88, true, "horn"), null, null, null], {
      drums: drumsLight,
      organRegister: "full",
    }),
    buildBar(62, 38, Dm, 1.189, arpB, [m(86, 3, 0.96, false, "lead"), null, null, m(88, 2, 0.94, true, "lead"), null, m(89, 1, 0.9, true, "lead")], {
      drums: drumsDrive,
      organRegister: "full",
      celloSustain: 50,
    }),
    buildBar(60, 36, C6, 1.26, arpB, [m(88, 3, 0.95, true, "lead"), null, null, m(84, 3, 0.88, true, "lead"), null, null], {
      counter: [null, null, m(72, 3, 0.7, false, "cello"), null, null, null],
      drums: drumsDrive,
      organRegister: "full",
    }),
    buildBar(58, 34, Bb6, 1.26, arpPeak, [m(86, 4, 0.96, true, "lead"), null, null, null, m(82, 2, 0.86, true, "lead"), null], {
      drums: drumsDrive,
      organRegister: "full",
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(81, 3, 0.9, true, "lead"), null, null, m(88, 3, 0.92, true, "lead"), null, null], {
      drums: drumsDrive,
      organRegister: "full",
    }),

    // DEVELOPMENT (12-19): Modulation up minor third to F minor -> Db -> Eb -> C7sus
    buildBar(65, 41, Fm, 1.189, arpDev, [m(84, 3, 0.94, false, "cello"), null, null, m(89, 3, 0.98, true, "cello"), null, null], {
      counter: [m(72, 6, 0.78, false, "choir"), null, null, null, null, null],
      drums: drumsDrive,
      organRegister: "full",
      celloSustain: 53,
    }),
    buildBar(61, 37, DbM, 1.26, arpDev, [m(89, 2, 0.94, true, "cello"), null, m(87, 2, 0.9, true, "cello"), null, m(85, 2, 0.86, true, "cello"), null], {
      drums: drumsDrive,
      organRegister: "full",
    }),
    buildBar(63, 39, Eb6, 1.26, arpPeak, [m(87, 3, 0.96, true, "horn"), null, null, m(91, 3, 0.98, true, "horn"), null, null], {
      counter: [m(75, 5, 0.8, false, "choir"), null, null, null, null, null],
      drums: drumsDrive,
      organRegister: "full",
    }),
    buildBar(60, 36, C7sus, 1.2, arpPeak, [m(84, 4, 0.94, true, "horn"), null, null, null, m(88, 2, 0.96, true, "horn"), null], {
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(65, 41, Fm, 1.189, arpPeak, [m(92, 3, 1.0, true, "lead"), null, null, m(89, 3, 0.94, true, "lead"), null, null], {
      counter: [m(77, 6, 0.85, false, "choir"), null, null, null, null, null],
      drums: drumsClimax,
      organRegister: "cathedral",
      celloSustain: 53,
    }),
    buildBar(61, 37, DbM, 1.26, arpDev, [m(89, 2, 0.95, true, "lead"), null, m(92, 2, 0.98, true, "lead"), null, m(94, 2, 1.0, true, "lead"), null], {
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(63, 39, Eb6, 1.26, arpPeak, [m(96, 4, 1.02, true, "lead"), null, null, null, m(94, 2, 0.94, true, "lead"), null], {
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(93, 6, 1.05, true, "horn"), null, null, null, null, null], {
      counter: [m(69, 6, 0.92, false, "choir"), null, null, null, null, null],
      drums: drumsClimax,
      organRegister: "cathedral",
    }),

    // CLIMAX (20-27): Full Cathedral Pipe Organ Mixture + Choir + Horns in Home Key D Minor
    buildBar(62, 38, Dm, 1.189, arpPeak, [m(86, 3, 1.06, false, "horn"), null, null, m(93, 3, 1.08, true, "horn"), null, null], {
      counter: [m(74, 6, 0.9, false, "choir"), null, null, null, null, null],
      drums: drumsClimax,
      organRegister: "cathedral",
      celloSustain: 50,
    }),
    buildBar(60, 36, C6, 1.26, arpPeak, [m(91, 3, 1.04, true, "horn"), null, null, m(88, 3, 0.98, true, "horn"), null, null], {
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(58, 34, Bb6, 1.26, arpPeak, [m(89, 4, 1.06, true, "lead"), null, null, null, m(86, 2, 0.96, true, "lead"), null], {
      counter: [m(70, 6, 0.92, false, "choir"), null, null, null, null, null],
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(88, 3, 1.04, true, "lead"), null, null, m(93, 3, 1.06, true, "lead"), null, null], {
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(62, 38, Dm, 1.189, arpPeak, [m(98, 3, 1.08, true, "lead"), null, null, m(93, 3, 1.0, true, "lead"), null, null], {
      counter: [m(74, 6, 0.95, false, "choir"), null, null, null, null, null],
      drums: drumsClimax,
      organRegister: "cathedral",
      celloSustain: 50,
    }),
    buildBar(60, 36, C6, 1.26, arpPeak, [m(96, 3, 1.06, true, "lead"), null, null, m(91, 3, 0.98, true, "lead"), null, null], {
      drums: drumsClimax,
      organRegister: "cathedral",
    }),
    buildBar(58, 34, Bb6, 1.26, arpB, [m(94, 4, 1.04, true, "horn"), null, null, null, m(93, 2, 0.96, true, "horn"), null], {
      drums: drumsDrive,
      organRegister: "cathedral",
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(88, 6, 0.98, true, "horn"), null, null, null, null, null], {
      drums: drumsLight,
      organRegister: "full",
    }),

    // CODA (28-31): Felt Piano + Cello dissolving to Cosmic D–A–E Fifth Beacon
    buildBar(62, 38, Dm, 1.189, arpCoda, [m(81, 4, 0.82, false, "cello"), null, null, null, m(74, 2, 0.72, true, "cello"), null], {
      organRegister: "foundation",
      celloSustain: 50,
    }),
    buildBar(58, 34, Bb6, 1.26, arpCoda, [m(77, 4, 0.76, true, "cello"), null, null, null, null, null], {
      organRegister: "foundation",
    }),
    buildBar(57, 33, Asus, 1.2, arpCoda, [m(76, 4, 0.72, true, "horn"), null, null, null, null, null], {
      organRegister: "muted",
    }),
    buildBar(62, 38, [0, 7, 14, 19], 1.189, [0, 7, 14, 7, 12, 7], [m(74, 6, 0.75, false, "horn"), null, null, null, null, null], {
      counter: [null, null, m(86, 4, 0.62, false, "choir"), null, null, null],
      organRegister: "muted",
    }),
  ];
  return { id: "interstellar", flavor: "interstellar", bars };
}

// =========================================================================
// 2. VANGELIS COSMOS — 8-Step CS-80 Brass, French Horn & Space Choir
// Key: Eb Major -> Modulation to C Minor -> Climax Eb Lydian -> Coda
// =========================================================================
function createVangelisScore(): ConcertScore {
  const EbM = [0, 4, 7, 14];
  const BbD = [0, 4, 7, 12];
  const Cm7 = [0, 3, 7, 10];
  const AbM = [0, 4, 7, 14];
  const Fm9 = [0, 3, 7, 14];
  const Gm7 = [0, 3, 7, 10];

  const arpA = [0, 7, 12, 14, 15, 14, 12, 7];
  const arpB = [0, 7, 11, 14, 19, 14, 11, 7];
  const arpPeak = [0, 7, 12, 16, 19, 16, 12, 7];

  const dSoft: readonly DrumToken[] = ["K", ".", ".", ".", "H", ".", ".", "."];
  const dPulse: readonly DrumToken[] = ["K", ".", "H", ".", "S", ".", "H", "O"];

  const bars: ConcertBar[] = [
    // INTRO (0-3)
    buildBar(63, 39, EbM, 1.26, arpA, [m(79, 4, 0.88, false, "horn"), null, null, null, m(82, 4, 0.84, true, "horn"), null, null, null], {
      celloSustain: 51,
      organRegister: "foundation",
    }),
    buildBar(62, 38, BbD, 1.26, arpA, [m(77, 6, 0.84, true, "horn"), null, null, null, null, null, m(79, 2, 0.78, true, "horn"), null], {
      organRegister: "foundation",
    }),
    buildBar(60, 36, Cm7, 1.189, arpA, [m(75, 4, 0.86, true, "horn"), null, null, null, m(79, 4, 0.88, true, "horn"), null, null, null], {
      counter: [m(67, 8, 0.7, false, "choir"), null, null, null, null, null, null, null],
      organRegister: "foundation",
    }),
    buildBar(56, 32, AbM, 1.26, arpB, [m(80, 6, 0.9, true, "horn"), null, null, null, null, null, m(79, 2, 0.82, true, "horn"), null], {
      organRegister: "foundation",
    }),

    // EXPOSITION (4-11)
    buildBar(63, 39, EbM, 1.26, arpA, [m(82, 4, 0.94, false, "lead"), null, null, null, m(87, 4, 0.98, true, "lead"), null, null, null], {
      drums: dSoft,
      celloSustain: 51,
    }),
    buildBar(62, 38, BbD, 1.26, arpA, [m(86, 4, 0.92, true, "lead"), null, null, null, m(82, 4, 0.88, true, "lead"), null, null, null], {
      drums: dSoft,
    }),
    buildBar(60, 36, Cm7, 1.189, arpA, [m(84, 5, 0.95, true, "lead"), null, null, null, null, m(82, 3, 0.88, true, "lead"), null, null], {
      counter: [m(72, 6, 0.76, false, "choir"), null, null, null, null, null, null, null],
      drums: dSoft,
    }),
    buildBar(56, 32, AbM, 1.26, arpB, [m(80, 4, 0.9, true, "lead"), null, null, null, m(84, 4, 0.92, true, "lead"), null, null, null], {
      drums: dSoft,
    }),
    buildBar(63, 39, EbM, 1.26, arpPeak, [m(87, 4, 0.96, false, "horn"), null, null, null, m(89, 2, 0.94, true, "horn"), null, m(91, 2, 0.96, true, "horn"), null], {
      drums: dPulse,
      celloSustain: 51,
    }),
    buildBar(62, 38, BbD, 1.26, arpB, [m(89, 4, 0.95, true, "horn"), null, null, null, m(86, 4, 0.9, true, "horn"), null, null, null], {
      drums: dPulse,
    }),
    buildBar(60, 36, Cm7, 1.189, arpA, [m(84, 4, 0.94, true, "lead"), null, null, null, m(87, 4, 0.96, true, "lead"), null, null, null], {
      drums: dPulse,
    }),
    buildBar(56, 32, AbM, 1.26, arpB, [m(91, 6, 0.98, true, "lead"), null, null, null, null, null, m(89, 2, 0.92, true, "lead"), null], {
      drums: dPulse,
    }),

    // DEVELOPMENT (12-19): Modulation Fm9 -> Gm7 -> AbMaj9 -> Bb7sus
    buildBar(65, 41, Fm9, 1.189, arpA, [m(87, 4, 0.96, false, "cello"), null, null, null, m(92, 4, 1.0, true, "cello"), null, null, null], {
      counter: [m(72, 8, 0.82, false, "choir"), null, null, null, null, null, null, null],
      drums: dPulse,
      celloSustain: 53,
    }),
    buildBar(67, 43, Gm7, 1.189, arpA, [m(91, 4, 0.98, true, "cello"), null, null, null, m(89, 4, 0.94, true, "cello"), null, null, null], {
      drums: dPulse,
    }),
    buildBar(68, 44, AbM, 1.26, arpPeak, [m(92, 4, 1.02, true, "horn"), null, null, null, m(96, 4, 1.04, true, "horn"), null, null, null], {
      counter: [m(75, 8, 0.86, false, "choir"), null, null, null, null, null, null, null],
      drums: dPulse,
    }),
    buildBar(70, 46, [0, 5, 7, 10], 1.2, arpPeak, [m(94, 6, 1.02, true, "horn"), null, null, null, null, null, m(91, 2, 0.96, true, "horn"), null], {
      drums: dPulse,
      organRegister: "full",
    }),
    buildBar(65, 41, Fm9, 1.189, arpPeak, [m(92, 4, 1.0, true, "lead"), null, null, null, m(91, 4, 0.96, true, "lead"), null, null, null], {
      drums: dPulse,
    }),
    buildBar(67, 43, Gm7, 1.189, arpA, [m(89, 4, 0.98, true, "lead"), null, null, null, m(91, 4, 1.0, true, "lead"), null, null, null], {
      drums: dPulse,
    }),
    buildBar(68, 44, AbM, 1.26, arpPeak, [m(96, 5, 1.05, true, "lead"), null, null, null, null, m(94, 3, 1.0, true, "lead"), null, null], {
      counter: [m(80, 8, 0.9, false, "choir"), null, null, null, null, null, null, null],
      drums: dPulse,
    }),
    buildBar(70, 46, [0, 4, 7, 14], 1.26, arpPeak, [m(94, 8, 1.06, true, "horn"), null, null, null, null, null, null, null], {
      drums: dPulse,
      organRegister: "cathedral",
    }),

    // CLIMAX (20-27)
    buildBar(63, 39, EbM, 1.26, arpPeak, [m(91, 4, 1.06, false, "horn"), null, null, null, m(99, 4, 1.08, true, "horn"), null, null, null], {
      counter: [m(75, 8, 0.92, false, "choir"), null, null, null, null, null, null, null],
      drums: dPulse,
      organRegister: "cathedral",
      celloSustain: 51,
    }),
    buildBar(62, 38, BbD, 1.26, arpPeak, [m(98, 4, 1.05, true, "horn"), null, null, null, m(94, 4, 1.0, true, "horn"), null, null, null], {
      drums: dPulse,
      organRegister: "cathedral",
    }),
    buildBar(60, 36, Cm7, 1.189, arpPeak, [m(96, 4, 1.06, true, "lead"), null, null, null, m(94, 2, 1.0, true, "lead"), null, m(91, 2, 0.96, true, "lead"), null], {
      counter: [m(72, 8, 0.9, false, "choir"), null, null, null, null, null, null, null],
      drums: dPulse,
      organRegister: "cathedral",
    }),
    buildBar(56, 32, AbM, 1.26, arpB, [m(92, 6, 1.04, true, "lead"), null, null, null, null, null, m(91, 2, 0.98, true, "lead"), null], {
      drums: dPulse,
      organRegister: "cathedral",
    }),
    buildBar(63, 39, EbM, 1.26, arpPeak, [m(94, 4, 1.05, true, "lead"), null, null, null, m(99, 4, 1.08, true, "lead"), null, null, null], {
      drums: dPulse,
      organRegister: "cathedral",
    }),
    buildBar(62, 38, BbD, 1.26, arpA, [m(98, 4, 1.02, true, "horn"), null, null, null, m(94, 4, 0.98, true, "horn"), null, null, null], {
      drums: dPulse,
      organRegister: "full",
    }),
    buildBar(56, 32, AbM, 1.26, arpB, [m(92, 5, 0.98, true, "horn"), null, null, null, null, m(91, 3, 0.92, true, "horn"), null, null], {
      drums: dSoft,
      organRegister: "full",
    }),
    buildBar(62, 38, BbD, 1.26, arpA, [m(89, 8, 0.92, true, "horn"), null, null, null, null, null, null, null], {
      drums: dSoft,
      organRegister: "foundation",
    }),

    // CODA (28-31)
    buildBar(63, 39, EbM, 1.26, arpA, [m(82, 6, 0.84, false, "cello"), null, null, null, null, null, null, null], {
      organRegister: "foundation",
      celloSustain: 51,
    }),
    buildBar(60, 36, Cm7, 1.189, arpA, [m(79, 6, 0.78, true, "cello"), null, null, null, null, null, null, null], {
      organRegister: "foundation",
    }),
    buildBar(56, 32, AbM, 1.26, arpB, [m(80, 6, 0.74, true, "horn"), null, null, null, null, null, null, null], {
      organRegister: "muted",
    }),
    buildBar(62, 38, [0, 7, 14, 19], 1.189, [0, 7, 14, 7, 12, 7, 14, 7], [m(74, 8, 0.72, false, "choir"), null, null, null, null, null, null, null], {
      organRegister: "muted",
    }),
  ];
  return { id: "vangelis-cosmos", flavor: "vangelis-cosmos", bars };
}

// =========================================================================
// 3. KINO PULSE — 8-Step Heroic Post-Punk Guitar, Pick Bass & Symphonic Chorus
// Evokes "Zvezda po imeni Solntse" / cosmic road under Red Coast night sky
// Key: A Minor -> Development D Minor / Bb Maj -> Climax A Minor
// =========================================================================
function createKinoScore(): ConcertScore {
  const Am = [0, 3, 7, 12];
  const F = [0, 4, 7, 12];
  const C = [0, 4, 7, 12];
  const Em = [0, 3, 7, 12];
  const Dm = [0, 3, 7, 12];
  const G = [0, 4, 7, 12];

  const arpAm = [0, 7, 12, 7, 15, 12, 7, 12];
  const arpMaj = [0, 7, 12, 7, 16, 12, 7, 12];
  const gtrA = [0, null, 7, 12, 7, null, 15, 12];
  const gtrMaj = [0, null, 7, 12, 7, null, 16, 12];
  const dIntro: readonly DrumToken[] = ["K", ".", "H", ".", "S", ".", "H", "."];
  const dKino: readonly DrumToken[] = ["K", "H", "S", "H", "K", "H", "S", "O"];
  const dAnthem: readonly DrumToken[] = ["A", "H", "S", "K", "K", "H", "S", "O"];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Iconic clean chorus Strat figure + driving motorik bass + gated snare
    buildBar(57, 33, Am, 1.189, arpAm, [m(69, 4, 0.9, false, "lead"), null, null, null, m(72, 4, 0.88, true, "lead"), null, null, null], {
      guitar: gtrA,
      drums: dIntro,
      organRegister: "muted",
    }),
    buildBar(53, 29, F, 1.26, arpMaj, [m(74, 4, 0.9, true, "lead"), null, null, null, m(72, 4, 0.86, true, "lead"), null, null, null], {
      guitar: gtrMaj,
      drums: dIntro,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(76, 5, 0.92, true, "lead"), null, null, null, null, m(74, 3, 0.88, true, "lead"), null, null], {
      guitar: gtrMaj,
      drums: dIntro,
    }),
    buildBar(55, 31, G, 1.26, arpMaj, [m(74, 3, 0.88, true, "lead"), null, null, m(71, 5, 0.9, true, "lead"), null, null, null, null], {
      guitar: gtrMaj,
      drums: dKino,
    }),

    // EXPOSITION (4-11): Soaring vocal-synth phrase over jangly BBD guitar
    buildBar(57, 33, Am, 1.189, arpAm, [m(76, 3, 0.94, false, "lead"), null, null, m(76, 2, 0.9, true, "lead"), null, m(79, 3, 0.96, true, "lead"), null, null], {
      guitar: gtrA,
      drums: dKino,
      celloSustain: 45,
    }),
    buildBar(53, 29, F, 1.26, arpMaj, [m(81, 4, 0.96, true, "lead"), null, null, null, m(79, 2, 0.9, true, "lead"), null, m(77, 2, 0.88, true, "lead"), null], {
      guitar: gtrMaj,
      drums: dKino,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(79, 4, 0.94, true, "lead"), null, null, null, m(76, 4, 0.9, true, "lead"), null, null, null], {
      guitar: gtrMaj,
      drums: dKino,
      counter: [m(64, 6, 0.7, false, "cello"), null, null, null, null, null, null, null],
    }),
    buildBar(55, 31, Em, 1.189, arpAm, [m(74, 3, 0.9, true, "lead"), null, null, m(71, 5, 0.92, true, "lead"), null, null, null, null], {
      guitar: gtrA,
      drums: dKino,
    }),
    buildBar(57, 33, Am, 1.189, arpAm, [m(81, 3, 0.98, false, "lead"), null, null, m(83, 2, 0.96, true, "lead"), null, m(84, 3, 1.0, true, "lead"), null, null], {
      guitar: gtrA,
      drums: dKino,
      celloSustain: 45,
    }),
    buildBar(53, 29, F, 1.26, arpMaj, [m(81, 4, 0.96, true, "lead"), null, null, null, m(77, 4, 0.92, true, "lead"), null, null, null], {
      guitar: gtrMaj,
      drums: dKino,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(83, 3, 0.96, true, "lead"), null, null, m(84, 2, 0.98, true, "lead"), null, m(88, 3, 1.02, true, "lead"), null, null], {
      guitar: gtrMaj,
      drums: dKino,
    }),
    buildBar(55, 31, G, 1.26, arpMaj, [m(86, 6, 1.0, true, "lead"), null, null, null, null, null, m(83, 2, 0.92, true, "lead"), null], {
      guitar: gtrMaj,
      drums: dKino,
    }),

    // DEVELOPMENT (12-19): Modulation Dm -> Bb -> Gm -> E7
    buildBar(62, 38, Dm, 1.189, arpAm, [m(86, 4, 0.98, false, "cello"), null, null, null, m(89, 4, 1.02, true, "cello"), null, null, null], {
      guitar: gtrA,
      drums: dAnthem,
      celloSustain: 50,
    }),
    buildBar(58, 34, F, 1.26, arpMaj, [m(89, 3, 0.98, true, "cello"), null, null, m(86, 2, 0.94, true, "cello"), null, m(84, 3, 0.92, true, "cello"), null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(55, 31, Em, 1.189, arpAm, [m(83, 4, 0.96, true, "lead"), null, null, null, m(79, 4, 0.92, true, "lead"), null, null, null], {
      guitar: gtrA,
      drums: dAnthem,
      counter: [m(71, 6, 0.8, false, "choir"), null, null, null, null, null, null, null],
    }),
    buildBar(52, 28, [0, 4, 7, 10], 1.26, arpMaj, [m(80, 6, 0.98, true, "lead"), null, null, null, null, null, m(83, 2, 1.0, true, "lead"), null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(62, 38, Dm, 1.189, arpAm, [m(86, 3, 1.02, false, "lead"), null, null, m(88, 2, 1.0, true, "lead"), null, m(89, 3, 1.04, true, "lead"), null, null], {
      guitar: gtrA,
      drums: dAnthem,
      celloSustain: 50,
    }),
    buildBar(58, 34, F, 1.26, arpMaj, [m(86, 4, 1.0, true, "lead"), null, null, null, m(82, 4, 0.94, true, "lead"), null, null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(88, 4, 1.04, true, "horn"), null, null, null, m(91, 4, 1.06, true, "horn"), null, null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(52, 28, [0, 4, 7, 12], 1.26, arpMaj, [m(88, 6, 1.04, true, "horn"), null, null, null, null, null, null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),

    // CLIMAX (20-27): Full Stadium Anthem w/ Strings + Guitar + Horn/Synth Duet
    buildBar(57, 33, Am, 1.189, arpAm, [m(81, 3, 1.04, false, "lead"), null, null, m(84, 2, 1.04, true, "lead"), null, m(88, 3, 1.08, true, "lead"), null, null], {
      counter: [m(69, 8, 0.86, false, "choir"), null, null, null, null, null, null, null],
      guitar: gtrA,
      drums: dAnthem,
      celloSustain: 45,
    }),
    buildBar(53, 29, F, 1.26, arpMaj, [m(86, 4, 1.06, true, "lead"), null, null, null, m(84, 4, 1.0, true, "lead"), null, null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(88, 4, 1.06, true, "lead"), null, null, null, m(91, 4, 1.08, true, "lead"), null, null, null], {
      counter: [m(72, 8, 0.88, false, "choir"), null, null, null, null, null, null, null],
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(55, 31, G, 1.26, arpMaj, [m(91, 3, 1.06, true, "lead"), null, null, m(86, 5, 1.02, true, "lead"), null, null, null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(57, 33, Am, 1.189, arpAm, [m(93, 4, 1.08, true, "lead"), null, null, null, m(88, 4, 1.02, true, "lead"), null, null, null], {
      guitar: gtrA,
      drums: dAnthem,
      celloSustain: 45,
    }),
    buildBar(53, 29, F, 1.26, arpMaj, [m(89, 4, 1.04, true, "lead"), null, null, null, m(86, 4, 0.98, true, "lead"), null, null, null], {
      guitar: gtrMaj,
      drums: dAnthem,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(88, 5, 1.02, true, "lead"), null, null, null, null, m(84, 3, 0.95, true, "lead"), null, null], {
      guitar: gtrMaj,
      drums: dKino,
    }),
    buildBar(55, 31, Em, 1.189, arpAm, [m(83, 6, 0.96, true, "lead"), null, null, null, null, null, null, null], {
      guitar: gtrA,
      drums: dIntro,
    }),

    // CODA (28-31): Lonely Strat guitar riff echoing into space
    buildBar(57, 33, Am, 1.189, arpAm, [m(81, 5, 0.84, false, "cello"), null, null, null, null, m(76, 3, 0.78, true, "cello"), null, null], {
      guitar: gtrA,
      drums: dIntro,
    }),
    buildBar(53, 29, F, 1.26, arpMaj, [m(77, 6, 0.8, true, "cello"), null, null, null, null, null, null, null], {
      guitar: gtrMaj,
    }),
    buildBar(60, 36, C, 1.26, arpMaj, [m(76, 6, 0.76, true, "horn"), null, null, null, null, null, null, null], {
      guitar: gtrMaj,
    }),
    buildBar(62, 38, [0, 7, 14, 19], 1.189, [0, 7, 14, 7, 12, 7, 14, 7], [m(74, 8, 0.75, false, "lead"), null, null, null, null, null, null, null], {
      guitar: [0, null, 7, null, 14, null, null, null],
    }),
  ];
  return { id: "kino-pulse", flavor: "kino-pulse", bars };
}

// =========================================================================
// 4. SOLARIS 80s — Soviet Tape Strings, Glass Bells, Bach Organ & Cello Lament
// Key: D Minor -> Development Bb Minor -> Climax F Minor Chorale -> Coda
// =========================================================================
function createSolarisScore(): ConcertScore {
  const Dm = [0, 3, 7, 14];
  const BbM = [0, 4, 7, 11];
  const Gm = [0, 3, 7, 12];
  const A7b9 = [0, 4, 7, 13];
  const Fm = [0, 3, 7, 12];
  const Bbm = [0, 3, 7, 12];
  const GbM = [0, 4, 7, 11];

  const arpA = [0, 7, 12, 15, 19, 15, 12, 7];
  const arpMaj = [0, 7, 11, 14, 19, 14, 11, 7];
  const arpChorale = [0, 7, 12, 14, 17, 14, 12, 7];

  const bars: ConcertBar[] = [
    // INTRO (0-3): Glass bells + oceanic strings
    buildBar(62, 38, Dm, 1.189, arpA, [m(74, 5, 0.85, false, "cello"), null, null, null, null, m(77, 3, 0.82, true, "cello"), null, null], {
      organRegister: "foundation",
      celloSustain: 50,
    }),
    buildBar(58, 34, BbM, 1.26, arpMaj, [m(76, 4, 0.82, true, "cello"), null, null, null, m(74, 4, 0.78, true, "cello"), null, null, null], {
      organRegister: "foundation",
    }),
    buildBar(55, 31, Gm, 1.189, arpA, [m(74, 4, 0.84, true, "cello"), null, null, null, m(70, 4, 0.8, true, "cello"), null, null, null], {
      counter: [m(67, 8, 0.7, false, "choir"), null, null, null, null, null, null, null],
      organRegister: "foundation",
    }),
    buildBar(57, 33, A7b9, 1.2, arpA, [m(73, 6, 0.86, true, "cello"), null, null, null, null, null, m(74, 2, 0.8, true, "cello"), null], {
      organRegister: "foundation",
    }),

    // EXPOSITION (4-11): Artemiev longing melody
    buildBar(62, 38, Dm, 1.189, arpA, [m(81, 4, 0.92, false, "lead"), null, null, null, m(86, 4, 0.95, true, "lead"), null, null, null], {
      organRegister: "full",
      celloSustain: 50,
    }),
    buildBar(58, 34, BbM, 1.26, arpMaj, [m(85, 3, 0.92, true, "lead"), null, null, m(86, 3, 0.94, true, "lead"), null, null, m(81, 2, 0.86, true, "lead"), null], {
      organRegister: "full",
    }),
    buildBar(55, 31, Gm, 1.189, arpA, [m(82, 4, 0.92, true, "lead"), null, null, null, m(79, 4, 0.88, true, "lead"), null, null, null], {
      counter: [m(70, 6, 0.76, false, "cello"), null, null, null, null, null, null, null],
      organRegister: "full",
    }),
    buildBar(57, 33, A7b9, 1.2, arpA, [m(81, 6, 0.9, true, "lead"), null, null, null, null, null, m(76, 2, 0.84, true, "lead"), null], {
      organRegister: "full",
    }),
    buildBar(62, 38, Dm, 1.189, arpChorale, [m(89, 4, 0.96, false, "lead"), null, null, null, m(88, 2, 0.92, true, "lead"), null, m(86, 2, 0.9, true, "lead"), null], {
      organRegister: "full",
      celloSustain: 50,
    }),
    buildBar(58, 34, BbM, 1.26, arpMaj, [m(84, 4, 0.92, true, "lead"), null, null, null, m(81, 4, 0.88, true, "lead"), null, null, null], {
      organRegister: "full",
    }),
    buildBar(55, 31, Gm, 1.189, arpA, [m(82, 3, 0.94, true, "lead"), null, null, m(86, 3, 0.96, true, "lead"), null, null, m(84, 2, 0.9, true, "lead"), null], {
      organRegister: "full",
    }),
    buildBar(57, 33, A7b9, 1.2, arpA, [m(81, 8, 0.94, true, "horn"), null, null, null, null, null, null, null], {
      organRegister: "full",
    }),

    // DEVELOPMENT (12-19): Bach-Artemiev F minor / Bb minor organ modulation
    buildBar(65, 41, Fm, 1.189, arpChorale, [m(89, 4, 0.98, false, "horn"), null, null, null, m(92, 4, 1.0, true, "horn"), null, null, null], {
      counter: [m(77, 8, 0.84, false, "choir"), null, null, null, null, null, null, null],
      organRegister: "cathedral",
      celloSustain: 53,
    }),
    buildBar(58, 34, Bbm, 1.189, arpChorale, [m(94, 4, 1.0, true, "horn"), null, null, null, m(89, 4, 0.94, true, "horn"), null, null, null], {
      organRegister: "cathedral",
    }),
    buildBar(61, 37, GbM, 1.26, arpMaj, [m(92, 4, 0.98, true, "cello"), null, null, null, m(90, 4, 0.95, true, "cello"), null, null, null], {
      organRegister: "cathedral",
    }),
    buildBar(60, 36, [0, 4, 7, 13], 1.2, arpA, [m(89, 4, 0.96, true, "cello"), null, null, null, m(88, 4, 0.98, true, "cello"), null, null, null], {
      organRegister: "cathedral",
    }),
    buildBar(65, 41, Fm, 1.189, arpChorale, [m(96, 4, 1.02, true, "lead"), null, null, null, m(92, 4, 0.96, true, "lead"), null, null, null], {
      counter: [m(72, 8, 0.88, false, "choir"), null, null, null, null, null, null, null],
      organRegister: "cathedral",
    }),
    buildBar(58, 34, Bbm, 1.189, arpChorale, [m(94, 5, 1.02, true, "lead"), null, null, null, null, m(89, 3, 0.95, true, "lead"), null, null], {
      organRegister: "cathedral",
    }),
    buildBar(61, 37, GbM, 1.26, arpMaj, [m(92, 4, 1.0, true, "lead"), null, null, null, m(89, 4, 0.94, true, "lead"), null, null, null], {
      organRegister: "cathedral",
    }),
    buildBar(57, 33, A7b9, 1.2, arpChorale, [m(88, 6, 1.02, true, "horn"), null, null, null, null, null, m(89, 2, 0.98, true, "horn"), null], {
      organRegister: "cathedral",
    }),

    // CLIMAX (20-27): Transcendent cathedral organ & choir chorale in D minor
    buildBar(62, 38, Dm, 1.189, arpChorale, [m(93, 4, 1.06, false, "horn"), null, null, null, m(98, 4, 1.08, true, "horn"), null, null, null], {
      counter: [m(74, 8, 0.94, false, "choir"), null, null, null, null, null, null, null],
      organRegister: "cathedral",
      celloSustain: 50,
    }),
    buildBar(58, 34, BbM, 1.26, arpMaj, [m(96, 4, 1.04, true, "horn"), null, null, null, m(93, 4, 0.98, true, "horn"), null, null, null], {
      organRegister: "cathedral",
    }),
    buildBar(55, 31, Gm, 1.189, arpChorale, [m(94, 4, 1.04, true, "lead"), null, null, null, m(91, 4, 0.98, true, "lead"), null, null, null], {
      counter: [m(70, 8, 0.9, false, "choir"), null, null, null, null, null, null, null],
      organRegister: "cathedral",
    }),
    buildBar(57, 33, A7b9, 1.2, arpA, [m(93, 6, 1.04, true, "lead"), null, null, null, null, null, m(88, 2, 0.96, true, "lead"), null], {
      organRegister: "cathedral",
    }),
    buildBar(62, 38, Dm, 1.189, arpChorale, [m(93, 4, 1.02, true, "lead"), null, null, null, m(89, 4, 0.96, true, "lead"), null, null, null], {
      organRegister: "full",
    }),
    buildBar(58, 34, BbM, 1.26, arpMaj, [m(86, 4, 0.96, true, "horn"), null, null, null, m(89, 4, 0.94, true, "horn"), null, null, null], {
      organRegister: "full",
    }),
    buildBar(55, 31, Gm, 1.189, arpA, [m(86, 6, 0.92, true, "cello"), null, null, null, null, null, m(82, 2, 0.86, true, "cello"), null], {
      organRegister: "foundation",
    }),
    buildBar(57, 33, A7b9, 1.2, arpA, [m(81, 8, 0.9, true, "cello"), null, null, null, null, null, null, null], {
      organRegister: "foundation",
    }),

    // CODA (28-31): Ocean mist bell & D–A–E fifth
    buildBar(62, 38, Dm, 1.189, arpA, [m(81, 6, 0.8, false, "cello"), null, null, null, null, null, null, null], {
      organRegister: "foundation",
    }),
    buildBar(58, 34, BbM, 1.26, arpMaj, [m(77, 6, 0.76, true, "cello"), null, null, null, null, null, null, null], {
      organRegister: "muted",
    }),
    buildBar(57, 33, A7b9, 1.2, arpA, [m(76, 6, 0.72, true, "choir"), null, null, null, null, null, null, null], {
      organRegister: "muted",
    }),
    buildBar(62, 38, [0, 7, 14, 19], 1.189, [0, 7, 14, 7, 12, 7, 14, 7], [m(74, 8, 0.74, false, "choir"), null, null, null, null, null, null, null], {
      organRegister: "muted",
    }),
  ];
  return { id: "solaris-80s", flavor: "solaris-80s", bars };
}

// =========================================================================
// 5. GLASS MINIMAL — 6-Step True Additive Phase-Shifting (No Organ, Pure Momentum)
// Key: A Minor -> Development C Minor / Eb -> Climax A Minor Polyrhythm -> Coda
// =========================================================================
function createGlassScore(): ConcertScore {
  const Am = [0, 3, 7, 12];
  const F = [0, 4, 7, 12];
  const C = [0, 4, 7, 12];
  const E = [0, 4, 7, 12];
  const Cm = [0, 3, 7, 12];
  const Ab = [0, 4, 7, 12];
  const Eb = [0, 4, 7, 12];
  const G = [0, 4, 7, 12];

  // Phase A vs Phase B shifted by 1 step (additive Reich/Glass interlock)
  const phA = [0, 7, 12, 7, 15, 7];
  const phB = [7, 12, 15, 0, 12, 7];
  const phMajA = [0, 7, 12, 7, 16, 7];
  const phMajB = [7, 12, 16, 0, 12, 7];

  const dMin: readonly DrumToken[] = ["K", ".", "H", "K", ".", "H"];
  const dPoly: readonly DrumToken[] = ["K", "H", ".", "K", "H", "O"];

  const bars: ConcertBar[] = [
    // INTRO (0-3)
    buildBar(57, 45, Am, 1.189, phA, [m(81, 3, 0.85, false, "cello"), null, null, m(84, 3, 0.82, true, "cello"), null, null], {
      ostinatoB: phB,
      organRegister: "muted",
    }),
    buildBar(53, 41, F, 1.26, phMajA, [m(81, 6, 0.84, true, "cello"), null, null, null, null, null], {
      ostinatoB: phMajB,
    }),
    buildBar(60, 48, C, 1.26, phMajA, [m(84, 3, 0.86, true, "cello"), null, null, m(88, 3, 0.88, true, "cello"), null, null], {
      ostinatoB: phMajB,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(83, 6, 0.86, true, "cello"), null, null, null, null, null], {
      ostinatoB: phMajB,
    }),

    // EXPOSITION (4-11): Polyrhythmic 2-against-3 & 3-against-2 bells + spiccato
    buildBar(57, 45, Am, 1.189, phA, [m(88, 4, 0.92, false, "lead"), null, null, null, m(84, 2, 0.86, true, "lead"), null], {
      ostinatoB: phB,
      drums: dMin,
    }),
    buildBar(53, 41, F, 1.26, phMajA, [m(86, 3, 0.9, true, "lead"), null, null, m(84, 3, 0.88, true, "lead"), null, null], {
      ostinatoB: phMajB,
      drums: dMin,
    }),
    buildBar(60, 48, C, 1.26, phMajA, [m(88, 4, 0.94, true, "lead"), null, null, null, m(91, 2, 0.92, true, "lead"), null], {
      ostinatoB: phMajB,
      drums: dMin,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(88, 3, 0.92, true, "lead"), null, null, m(83, 3, 0.88, true, "lead"), null, null], {
      ostinatoB: phMajB,
      drums: dMin,
    }),
    buildBar(57, 45, Am, 1.189, phA, [m(93, 3, 0.96, false, "lead"), null, null, m(88, 3, 0.92, true, "lead"), null, null], {
      ostinatoB: phB,
      drums: dPoly,
    }),
    buildBar(53, 41, F, 1.26, phMajA, [m(91, 3, 0.94, true, "lead"), null, null, m(89, 3, 0.92, true, "lead"), null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(60, 48, C, 1.26, phMajA, [m(91, 4, 0.96, true, "lead"), null, null, null, m(88, 2, 0.9, true, "lead"), null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(88, 6, 0.96, true, "lead"), null, null, null, null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),

    // DEVELOPMENT (12-19): Sudden Einstein-on-the-Beach shift to C minor -> Ab -> Eb -> G
    buildBar(60, 48, Cm, 1.189, phA, [m(84, 3, 0.98, false, "horn"), null, null, m(91, 3, 1.0, true, "horn"), null, null], {
      ostinatoB: phB,
      drums: dPoly,
      celloSustain: 48,
    }),
    buildBar(56, 44, Ab, 1.26, phMajA, [m(92, 4, 1.0, true, "horn"), null, null, null, m(91, 2, 0.94, true, "horn"), null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(63, 39, Eb, 1.26, phMajA, [m(91, 3, 0.98, true, "horn"), null, null, m(87, 3, 0.94, true, "horn"), null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(55, 43, G, 1.26, phMajA, [m(91, 4, 1.0, true, "horn"), null, null, null, m(86, 2, 0.96, true, "horn"), null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(60, 48, Cm, 1.189, phA, [m(96, 3, 1.04, true, "lead"), null, null, m(91, 3, 0.98, true, "lead"), null, null], {
      ostinatoB: phB,
      counter: [m(72, 6, 0.85, false, "choir"), null, null, null, null, null],
      drums: dPoly,
    }),
    buildBar(56, 44, Ab, 1.26, phMajA, [m(94, 3, 1.02, true, "lead"), null, null, m(92, 3, 0.98, true, "lead"), null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(63, 39, Eb, 1.26, phMajA, [m(96, 4, 1.04, true, "lead"), null, null, null, m(94, 2, 0.98, true, "lead"), null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(95, 6, 1.04, true, "horn"), null, null, null, null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),

    // CLIMAX (20-27)
    buildBar(57, 45, Am, 1.189, phA, [m(93, 3, 1.06, false, "lead"), null, null, m(96, 3, 1.08, true, "lead"), null, null], {
      ostinatoB: phB,
      counter: [m(76, 6, 0.9, false, "choir"), null, null, null, null, null],
      drums: dPoly,
      celloSustain: 45,
    }),
    buildBar(53, 41, F, 1.26, phMajA, [m(93, 4, 1.04, true, "lead"), null, null, null, m(91, 2, 0.98, true, "lead"), null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(60, 48, C, 1.26, phMajA, [m(96, 3, 1.06, true, "lead"), null, null, m(100, 3, 1.08, true, "lead"), null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(95, 6, 1.04, true, "lead"), null, null, null, null, null], {
      ostinatoB: phMajB,
      drums: dPoly,
    }),
    buildBar(57, 45, Am, 1.189, phA, [m(93, 4, 1.02, true, "horn"), null, null, null, m(88, 2, 0.96, true, "horn"), null], {
      ostinatoB: phB,
      drums: dPoly,
    }),
    buildBar(53, 41, F, 1.26, phMajA, [m(89, 3, 0.98, true, "horn"), null, null, m(86, 3, 0.94, true, "horn"), null, null], {
      ostinatoB: phMajB,
      drums: dMin,
    }),
    buildBar(60, 48, C, 1.26, phMajA, [m(88, 4, 0.94, true, "cello"), null, null, null, m(84, 2, 0.88, true, "cello"), null], {
      ostinatoB: phMajB,
      drums: dMin,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(83, 6, 0.9, true, "cello"), null, null, null, null, null], {
      ostinatoB: phMajB,
    }),

    // CODA (28-31): Dissolving into 2D stillness & D–A–E horizon motif
    buildBar(57, 45, Am, 1.189, phA, [m(81, 4, 0.82, false, "cello"), null, null, null, null, null], {
      ostinatoB: phB,
    }),
    buildBar(53, 41, F, 1.26, phMajA, [m(81, 4, 0.78, true, "cello"), null, null, null, null, null], {
      ostinatoB: phMajB,
    }),
    buildBar(64, 40, E, 1.26, phMajA, [m(76, 4, 0.74, true, "cello"), null, null, null, null, null], {
      ostinatoB: phMajB,
    }),
    buildBar(62, 38, [0, 7, 14, 19], 1.189, [0, 7, 14, 7, 12, 7], [m(74, 6, 0.74, false, "lead"), null, null, null, null, null], {
      ostinatoB: [7, 14, 19, 0, 14, 7],
    }),
  ];
  return { id: "glass-minimal", flavor: "glass-minimal", bars };
}

const CORE_SCORES: Record<MusicFlavor, ConcertScore> = {
  interstellar: createInterstellarScore(),
  "vangelis-cosmos": createVangelisScore(),
  "kino-pulse": createKinoScore(),
  "solaris-80s": createSolarisScore(),
  "glass-minimal": createGlassScore(),
};

const ACT_FLAVOR_DEFAULTS: Record<AudioTrackId, MusicFlavor> = {
  "red-coast": "kino-pulse",
  "three-suns": "glass-minimal",
  "surface-sky": "interstellar",
  "droplet-qcd": "solaris-80s",
  "black-domain": "solaris-80s",
  "photoid-time": "interstellar",
  "geometry-cosmos": "vangelis-cosmos",
  dimensions: "glass-minimal",
  "dark-forest": "interstellar",
  "pocket-universe": "solaris-80s",
  "redemption-time": "interstellar",
};

export function getConcertScore(trackId: AudioTrackId, flavor?: MusicFlavor): ConcertScore {
  if (flavor) return CORE_SCORES[flavor];
  return CORE_SCORES[ACT_FLAVOR_DEFAULTS[trackId] ?? "interstellar"];
}
