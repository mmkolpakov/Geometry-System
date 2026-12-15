/**
 * Procedural Hans Zimmer–Grade Orchestral & Multi-Motif Soundtrack Engine for Kontur (v5.0).
 *
 * Zero external audio assets — 100% Web Audio API synthesis with:
 *  - 6 persistent stem buses (organ, brass, strings, piano, guitar/bass, clock/FX)
 *  - 4.2 s 2-stage air-damped stereo cathedral ConvolverNode impulse response
 *  - Warm soft-clip saturator + IMAX mastering DynamicsCompressorNode (-14 dB threshold, 4:1 ratio)
 *  - Pre-baked shared waveshaper curves & pink-noise buffer + active voice cap (28 voices)
 *  - Orchestral & synth instruments:
 *      1. Contrabass Brass "Braaam" (3 detuned saw/sub voices + resonant brass sweep)
 *      2. Multi-Stop Cathedral Pipe Organ (16'/8'/4'/2-2/3'/2' PeriodicWave + wind-chest drift)
 *      3. 3-Voice Bowed Strings Ensemble (stereo spread + formant EQ + delayed vibrato)
 *      4. Unison Felt Piano + Tension 3+3+2 Spiccato Ostinato
 *      5. Chorus Post-Punk Guitar & Driving Bass Pulse ("Kino" & "Solaris 80s" motifs)
 *      6. 3-Layer Relativistic Horological Clock (Act 06 SR+GR time-dilation escapement)
 */

import { xorshiftNoise } from "../domain/random";
import type { ActId, AudioThemeId } from "../state/observatoryStore";

export type PulseSoundKind = "radio" | "chirp" | "chime" | "braaam";

export interface AudioDiagnostics {
  enabled: boolean;
  state: AudioContextState | "uninitialized";
  volume: number;
  theme: AudioThemeId;
  rms: number;
}

interface MotifProfile {
  labelKey: "interstellar" | "kino-pulse" | "solaris-80s";
  stepMs: number;
  bars: readonly number[]; // root Hz per bar
  thirdRatios: readonly number[]; // 1.2 minor / 1.25 major for 3-voice bowed strings
  pattern: readonly (readonly number[])[]; // frequency multipliers per step
  organLevel: number;
  pianoLevel: number;
  stringsLevel: number;
  brassLevel: number;
  guitarLevel: number;
  bassPulseLevel: number;
  cutoffBase: number;
}

const MAX_ACTIVE_VOICES = 28;

const ACT_MOTIFS: Record<ActId, MotifProfile> = {
  "red-coast": {
    labelKey: "solaris-80s",
    stepMs: 360,
    bars: [110.0, 87.31, 130.81, 98.0], // Am -> F -> C -> G
    thirdRatios: [1.2, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.4, 3.0],
      [2.0, 3.0, 3.75, 4.5, 4.0, 3.75, 3.0, 2.5],
      [1.5, 2.25, 2.5, 3.0, 3.375, 3.0, 2.5, 2.25],
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.5, 2.25],
    ],
    organLevel: 0.24,
    pianoLevel: 0.34,
    stringsLevel: 0.26,
    brassLevel: 0.14,
    guitarLevel: 0.08,
    bassPulseLevel: 0.14,
    cutoffBase: 760,
  },
  "three-suns": {
    labelKey: "kino-pulse",
    stepMs: 255,
    bars: [110.0, 87.31, 130.81, 98.0], // Am -> F -> C -> G
    thirdRatios: [1.2, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 2.4, 3.0, 2.4, 4.0, 3.0, 3.375, 3.0],
      [2.0, 2.5, 3.0, 2.5, 3.75, 3.0, 4.0, 3.0],
      [2.0, 2.5, 3.0, 2.5, 4.0, 3.0, 3.375, 3.0],
      [2.0, 2.5, 3.0, 2.5, 3.375, 3.0, 3.75, 3.0],
    ],
    organLevel: 0.18,
    pianoLevel: 0.14,
    stringsLevel: 0.18,
    brassLevel: 0.24,
    guitarLevel: 0.34,
    bassPulseLevel: 0.38,
    cutoffBase: 920,
  },
  "surface-sky": {
    labelKey: "kino-pulse",
    stepMs: 280,
    bars: [82.41, 98.0, 73.42, 92.5], // Em -> G -> D -> F#m
    thirdRatios: [1.2, 1.25, 1.25, 1.2],
    pattern: [
      [2.0, 3.0, 3.375, 2.4, 4.0, 3.375, 3.0, 2.4],
      [2.0, 2.5, 3.0, 2.5, 3.75, 3.0, 2.5, 2.0],
      [2.0, 3.0, 3.75, 3.0, 4.5, 3.75, 3.0, 2.5],
      [2.0, 2.4, 3.0, 2.4, 3.375, 3.0, 2.4, 2.0],
    ],
    organLevel: 0.22,
    pianoLevel: 0.14,
    stringsLevel: 0.24,
    brassLevel: 0.3,
    guitarLevel: 0.3,
    bassPulseLevel: 0.32,
    cutoffBase: 820,
  },
  "droplet-qcd": {
    labelKey: "interstellar",
    stepMs: 310,
    bars: [146.83, 130.81, 116.54, 110.0], // Dm -> C -> Bb -> A mirror tension
    thirdRatios: [1.2, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 3.0, 4.0, 3.56, 3.0, 4.0, 4.75, 4.0],
      [2.0, 3.0, 3.75, 3.0, 4.0, 3.75, 3.0, 2.5],
      [2.0, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5, 3.0],
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.4, 3.0],
    ],
    organLevel: 0.34,
    pianoLevel: 0.28,
    stringsLevel: 0.28,
    brassLevel: 0.36,
    guitarLevel: 0.06,
    bassPulseLevel: 0.2,
    cutoffBase: 700,
  },
  "dark-forest": {
    labelKey: "solaris-80s",
    stepMs: 440,
    bars: [82.41, 73.42, 65.41, 73.42], // Em -> D -> C -> D cold void
    thirdRatios: [1.2, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 3.0, 3.56, 3.0, 4.0, 3.0, 2.4, 3.0],
      [2.0, 3.0, 3.75, 3.0, 4.5, 3.0, 2.5, 3.0],
      [2.0, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5, 2.0],
      [2.0, 3.0, 3.375, 3.0, 4.0, 3.375, 3.0, 2.5],
    ],
    organLevel: 0.36,
    pianoLevel: 0.26,
    stringsLevel: 0.32,
    brassLevel: 0.22,
    guitarLevel: 0.0,
    bassPulseLevel: 0.1,
    cutoffBase: 560,
  },
  "photoid-time": {
    labelKey: "interstellar",
    stepMs: 340,
    bars: [110.0, 98.0, 87.31, 98.0], // Am -> G -> F -> G cathedral organ + felt piano + clock
    thirdRatios: [1.2, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 3.0, 3.56, 3.0, 4.0, 3.0, 3.56, 3.0],
      [2.0, 3.0, 3.75, 3.0, 4.0, 3.0, 3.75, 3.0],
      [2.0, 3.0, 3.75, 3.0, 4.5, 3.0, 3.75, 3.0],
      [2.0, 3.0, 3.56, 3.0, 4.0, 3.0, 3.375, 3.0],
    ],
    organLevel: 0.42,
    pianoLevel: 0.36,
    stringsLevel: 0.32,
    brassLevel: 0.36,
    guitarLevel: 0.0,
    bassPulseLevel: 0.14,
    cutoffBase: 780,
  },
  "geometry-cosmos": {
    labelKey: "interstellar",
    stepMs: 310,
    bars: [98.0, 110.0, 130.81, 146.83], // soaring G -> Am -> C -> Dm
    thirdRatios: [1.25, 1.2, 1.25, 1.2],
    pattern: [
      [2.0, 3.0, 3.375, 4.0, 4.5, 4.0, 3.375, 3.0],
      [2.0, 2.4, 3.0, 3.56, 4.0, 3.56, 3.0, 2.4],
      [1.5, 2.5, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5],
      [1.5, 2.25, 3.0, 3.375, 4.0, 3.375, 3.0, 2.25],
    ],
    organLevel: 0.36,
    pianoLevel: 0.34,
    stringsLevel: 0.34,
    brassLevel: 0.24,
    guitarLevel: 0.08,
    bassPulseLevel: 0.16,
    cutoffBase: 880,
  },
  dimensions: {
    labelKey: "solaris-80s",
    stepMs: 295,
    bars: [130.81, 116.54, 103.83, 123.47], // crystalline C -> Bb -> Ab -> B
    thirdRatios: [1.25, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 3.0, 3.375, 4.5, 3.375, 3.0, 4.0, 3.0],
      [2.0, 3.0, 3.75, 4.5, 3.75, 3.0, 4.0, 2.5],
      [2.0, 2.5, 3.75, 4.5, 3.75, 2.5, 3.0, 2.5],
      [2.0, 3.0, 3.56, 4.0, 3.56, 3.0, 2.5, 3.0],
    ],
    organLevel: 0.26,
    pianoLevel: 0.36,
    stringsLevel: 0.3,
    brassLevel: 0.28,
    guitarLevel: 0.06,
    bassPulseLevel: 0.1,
    cutoffBase: 940,
  },
  "pocket-universe": {
    labelKey: "interstellar",
    stepMs: 420,
    bars: [87.31, 98.0, 110.0, 73.42], // intimate Fmaj -> G6 -> Am -> Dm
    thirdRatios: [1.25, 1.25, 1.2, 1.2],
    pattern: [
      [2.0, 2.5, 3.0, 3.75, 3.0, 2.5, 2.0, 2.5],
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.5, 3.0],
      [2.0, 2.4, 3.0, 3.56, 3.0, 2.4, 2.0, 2.4],
      [2.0, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5, 2.0],
    ],
    organLevel: 0.24,
    pianoLevel: 0.4,
    stringsLevel: 0.32,
    brassLevel: 0.14,
    guitarLevel: 0.0,
    bassPulseLevel: 0.0,
    cutoffBase: 640,
  },
  "redemption-time": {
    labelKey: "interstellar",
    stepMs: 360,
    bars: [82.41, 98.0, 110.0, 123.47], // luminous E -> G -> A -> B Lydian chorale
    thirdRatios: [1.25, 1.25, 1.25, 1.25],
    pattern: [
      [2.0, 3.0, 3.75, 4.5, 5.0, 4.5, 3.75, 3.0],
      [2.0, 3.0, 3.75, 4.0, 4.5, 4.0, 3.75, 3.0],
      [2.0, 3.0, 3.75, 4.5, 4.0, 3.75, 3.0, 2.5],
      [1.5, 2.5, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5],
    ],
    organLevel: 0.42,
    pianoLevel: 0.34,
    stringsLevel: 0.38,
    brassLevel: 0.26,
    guitarLevel: 0.1,
    bassPulseLevel: 0.12,
    cutoffBase: 980,
  },
};

const THEME_OVERRIDE_MAP: Record<Exclude<AudioThemeId, "auto">, ActId> = {
  interstellar: "photoid-time",
  "kino-pulse": "three-suns",
  "solaris-80s": "red-coast",
};

function createCathedralImpulse(ctx: AudioContext, durationSec = 4.2): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, length, rate);
  let seedL = 0x9e3779b9;
  let seedR = 0x85ebca6b;

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let seed = ch === 0 ? seedL : seedR;
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      // 2-stage chamber early reflections -> grand cathedral decay + progressive HF air damping
      const attack = i < rate * 0.022 ? i / (rate * 0.022) : 1;
      const env = attack * (0.58 * Math.exp(-t * 1.15) + 0.42 * Math.exp(-t * 2.65));
      const early =
        Math.abs(t - 0.019) < 0.001 ||
        Math.abs(t - 0.037) < 0.001 ||
        Math.abs(t - 0.058) < 0.001 ||
        Math.abs(t - 0.089) < 0.001
          ? 1.48
          : 1.0;
      const [n, nextSeed] = xorshiftNoise(seed);
      seed = nextSeed;
      const airDamp = Math.min(0.86, 0.44 + (t / durationSec) * 0.42);
      lp = lp * airDamp + n * (1 - airDamp);
      data[i] = lp * env * early * 0.36;
    }
    if (ch === 0) seedL = seed;
    else seedR = seed;
  }
  return impulse;
}

function createOrganWave(ctx: AudioContext): PeriodicWave {
  // Multi-stop pipe organ: 16' + 8' + 4' + 2-2/3' Nazard + 2' Principal + warm reed upper harmonics
  const real = new Float32Array(10);
  const imag = new Float32Array([0, 1.0, 0.54, 0.28, 0.34, 0.1, 0.18, 0.05, 0.09, 0.04]);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createSoftClipCurve(drive = 1.45, samples = 1024): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 0.5): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x517cc1b7;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const [white, nextSeed] = xorshiftNoise(seed);
    seed = nextSeed;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.296516;
    b2 = 0.57 * b2 + white * 1.052691;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
  }
  return buffer;
}

export class CosmicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Float32Array<ArrayBuffer> | null = null;

  // Persistent stem buses feeding dry/cathedral mastering chain
  private brassBus: GainNode | null = null;
  private stringsBus: GainNode | null = null;
  private pianoBus: GainNode | null = null;
  private guitarBassBus: GainNode | null = null;
  private clockFxBus: GainNode | null = null;

  // Persistent organ cathedral generator
  private organOscA: OscillatorNode | null = null;
  private organOscB: OscillatorNode | null = null;
  private organSub: OscillatorNode | null = null;
  private organFilter: BiquadFilterNode | null = null;
  private organGain: GainNode | null = null;

  // Pre-baked shared curves & noise buffer
  private brassDriveCurve: Float32Array<ArrayBuffer> | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private schedulerTimer: number | null = null;
  private enabled = false;
  private currentAct: ActId = "red-coast";
  private theme: AudioThemeId = "auto";
  private volume = 0.72;
  private tension01 = 0.25;
  private clockIntervalSec = 1.0;
  private nextNoteTime = 0;
  private nextClockTime = 0;
  private stepCount = 0;
  private activeVoices = 0;

  private targetGain(): number {
    if (!this.enabled || document.hidden) {
      return 0.0001;
    }
    return Math.max(0.0001, Math.pow(this.volume, 1.32) * 0.76);
  }

  private activeProfile(): MotifProfile {
    if (this.theme !== "auto") {
      return ACT_MOTIFS[THEME_OVERRIDE_MAP[this.theme]];
    }
    return ACT_MOTIFS[this.currentAct];
  }

  getDiagnostics(): AudioDiagnostics {
    let rms = 0;
    if (this.analyser && this.analyserBins && this.ctx?.state === "running") {
      this.analyser.getFloatTimeDomainData(this.analyserBins);
      let sq = 0;
      for (let i = 0; i < this.analyserBins.length; i++) {
        const s = this.analyserBins[i];
        sq += s * s;
      }
      rms = Math.sqrt(sq / this.analyserBins.length);
    }
    return {
      enabled: this.enabled,
      state: this.ctx ? this.ctx.state : "uninitialized",
      volume: this.volume,
      theme: this.theme,
      rms,
    };
  }

  private onVisibilityChange = (): void => {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (document.hidden || !this.enabled) {
      this.stopScheduler();
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.14);
    } else {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      this.nextNoteTime = now + 0.03;
      this.nextClockTime = now + 0.05;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.32);
      this.startScheduler();
    }
  };

  /** Called synchronously from user click handlers so browsers unlock AudioContext cleanly. */
  toggleFromUserGesture(
    next: boolean,
    act: ActId,
    volume: number,
    theme: AudioThemeId,
  ): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.theme = theme;
    this.setEnabled(next, act);
  }

  setEnabled(next: boolean, act: ActId): void {
    this.enabled = next;
    this.currentAct = act;
    if (next) {
      this.ensureInitialized();
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx && !document.hidden) {
        const now = this.ctx.currentTime;
        this.nextNoteTime = now + 0.015;
        this.nextClockTime = now + 0.04;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(
          Math.max(0.002, this.masterGain.gain.value),
          now,
        );
        this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.25);
        this.scheduleStepAt(this.nextNoteTime);
        this.nextNoteTime += this.activeProfile().stepMs / 1000;
      }
      this.startScheduler();
    } else {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.22);
      }
      this.stopScheduler();
    }
  }

  setVolume(volume01: number): void {
    this.volume = Math.max(0, Math.min(1, volume01));
    if (this.ctx && this.masterGain && this.enabled && !document.hidden) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.08);
    }
  }

  setTheme(theme: AudioThemeId): void {
    this.theme = theme;
    if (this.ctx && this.organFilter && this.organGain && this.enabled) {
      const prof = this.activeProfile();
      const now = this.ctx.currentTime;
      this.organFilter.frequency.setTargetAtTime(
        prof.cutoffBase + this.tension01 * 640,
        now,
        0.5,
      );
      this.organGain.gain.setTargetAtTime(prof.organLevel * 0.55, now, 0.45);
    }
  }

  private ensureInitialized(): void {
    if (this.ctx || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const softClip = ctx.createWaveShaper();
    softClip.curve = createSoftClipCurve(1.38);
    softClip.oversample = "2x";

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.24;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const analyserBins = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const dryBus = ctx.createGain();
    dryBus.gain.value = 0.88;

    const wetSend = ctx.createGain();
    wetSend.gain.value = 0.72;

    const convolver = ctx.createConvolver();
    convolver.buffer = createCathedralImpulse(ctx, 4.2);
    const wetHPF = ctx.createBiquadFilter();
    wetHPF.type = "highpass";
    wetHPF.frequency.value = 115;

    // Connect dry & 4.2s cathedral reverb into mastering stage
    dryBus.connect(masterGain);
    wetSend.connect(convolver);
    convolver.connect(wetHPF);
    wetHPF.connect(masterGain);

    masterGain.connect(softClip);
    softClip.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(ctx.destination);

    // Build 6 persistent stem buses
    const makeStem = (dryAmt: number, wetAmt: number): GainNode => {
      const bus = ctx.createGain();
      const d = ctx.createGain();
      const w = ctx.createGain();
      d.gain.value = dryAmt;
      w.gain.value = wetAmt;
      bus.connect(d);
      bus.connect(w);
      d.connect(dryBus);
      w.connect(wetSend);
      return bus;
    };

    const subOrganBus = makeStem(0.74, 0.68);
    const brassBus = makeStem(0.76, 0.62);
    const stringsBus = makeStem(0.62, 0.82);
    const pianoBus = makeStem(0.68, 0.78);
    const guitarBassBus = makeStem(0.84, 0.42);
    const clockFxBus = makeStem(0.82, 0.48);

    // Rich Cathedral Pipe Organ voice (custom PeriodicWave + ±3.5c chorus + 16' sub + wind-chest drift)
    const organWave = createOrganWave(ctx);
    const prof = this.activeProfile();
    const rootHz = prof.bars[0];

    const organFilter = ctx.createBiquadFilter();
    organFilter.type = "lowpass";
    organFilter.frequency.value = prof.cutoffBase;
    organFilter.Q.value = 0.85;

    const organOscA = ctx.createOscillator();
    organOscA.setPeriodicWave(organWave);
    organOscA.frequency.value = rootHz;
    organOscA.detune.value = -3.5;

    const organOscB = ctx.createOscillator();
    organOscB.setPeriodicWave(organWave);
    organOscB.frequency.value = rootHz * 1.5;
    organOscB.detune.value = 3.5;
    const gFifth = ctx.createGain();
    gFifth.gain.value = 0.42;

    const organSub = ctx.createOscillator();
    organSub.type = "sine";
    organSub.frequency.value = rootHz * 0.5;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.52;

    // Gentle 0.09 Hz wind-chest detune breathing
    const organDriftLfo = ctx.createOscillator();
    organDriftLfo.type = "sine";
    organDriftLfo.frequency.value = 0.09;
    const driftDepth = ctx.createGain();
    driftDepth.gain.value = 2.6;
    organDriftLfo.connect(driftDepth);
    driftDepth.connect(organOscA.detune);
    driftDepth.connect(organOscB.detune);

    organOscA.connect(organFilter);
    organOscB.connect(gFifth);
    gFifth.connect(organFilter);
    organSub.connect(gSub);
    gSub.connect(organFilter);

    const organGain = ctx.createGain();
    organGain.gain.value = prof.organLevel * 0.55;
    organFilter.connect(organGain);
    organGain.connect(subOrganBus);

    organOscA.start();
    organOscB.start();
    organSub.start();
    organDriftLfo.start();

    document.addEventListener("visibilitychange", this.onVisibilityChange);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.analyserBins = analyserBins;
    this.brassBus = brassBus;
    this.stringsBus = stringsBus;
    this.pianoBus = pianoBus;
    this.guitarBassBus = guitarBassBus;
    this.clockFxBus = clockFxBus;
    this.organOscA = organOscA;
    this.organOscB = organOscB;
    this.organSub = organSub;
    this.organFilter = organFilter;
    this.organGain = organGain;
    this.brassDriveCurve = createSoftClipCurve(2.2);
    this.pinkNoiseBuffer = createPinkNoiseBuffer(ctx, 0.5);
  }

  private startScheduler(): void {
    this.stopScheduler();
    if (!this.enabled || !this.ctx) return;
    if (this.nextNoteTime < this.ctx.currentTime) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }
    this.schedulerTimer = window.setInterval(() => {
      if (!this.enabled || document.hidden || !this.ctx) return;
      const horizon = this.ctx.currentTime + 0.14;
      while (this.nextNoteTime < horizon) {
        this.scheduleStepAt(this.nextNoteTime);
        const prof = this.activeProfile();
        this.nextNoteTime += prof.stepMs / 1000;
      }
      if (this.currentAct === "photoid-time") {
        while (this.nextClockTime < horizon) {
          this.scheduleClockAt(this.nextClockTime);
          this.nextClockTime += this.clockIntervalSec;
        }
      }
    }, 45);
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private acquireVoice(): boolean {
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return false;
    this.activeVoices++;
    return true;
  }

  private releaseVoice = (): void => {
    this.activeVoices = Math.max(0, this.activeVoices - 1);
  };

  private scheduleStepAt(t: number): void {
    if (
      !this.ctx ||
      !this.organOscA ||
      !this.organOscB ||
      !this.organSub ||
      !this.organGain
    ) {
      return;
    }

    const prof = this.activeProfile();
    const barNumber = Math.floor(this.stepCount / 8);
    const barIdx = barNumber % prof.bars.length;
    const stepInBar = this.stepCount % prof.pattern[barIdx].length;
    const isBarStart = stepInBar === 0;
    const stepIdx = this.stepCount++;

    const rootHz = prof.bars[barIdx];
    if (isBarStart) {
      this.organOscA.frequency.setTargetAtTime(rootHz, t, 0.35);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, t, 0.35);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, t, 0.35);
      this.organGain.gain.setTargetAtTime(
        prof.organLevel * (0.48 + this.tension01 * 0.25),
        t,
        0.35,
      );

      // 3-Voice Bowed Strings swell on every 2nd bar
      if (prof.stringsLevel > 0.08 && barNumber % 2 === 0) {
        const third = prof.thirdRatios[barIdx] ?? 1.2;
        this.triggerStringsChord(rootHz * 2, third, t, prof.stringsLevel * 0.16);
      }

      // Contrabass Brass "Braaam" hits on bar 0 when tension >= 0.72
      if (this.tension01 >= 0.72 && barIdx === 0 && prof.brassLevel > 0.12) {
        this.triggerBraaam(rootHz, t, prof.brassLevel * (0.34 + this.tension01 * 0.16));
      }
    }

    const mult = prof.pattern[barIdx][stepInBar];
    const leadHz = rootHz * mult;

    // 1. Unison Felt Piano voice + felt-hammer click
    if (prof.pianoLevel > 0.04) {
      this.triggerFeltPiano(
        leadHz,
        t,
        prof.pianoLevel * 0.26,
        ((stepIdx % 5) - 2) * 0.16,
      );
    }

    // 2. Tension 3+3+2 Spiccato Ostinato on beats [0, 3, 6]
    if (this.tension01 > 0.52 && (stepInBar === 0 || stepInBar === 3 || stepInBar === 6)) {
      const spiccAmp = 0.07 + (this.tension01 - 0.52) * 0.22;
      this.triggerSpiccato(rootHz * (stepInBar === 6 ? 1.5 : 1.0), t, spiccAmp);
    }

    // 3. Post-punk chorused guitar chime (beats 0, 2, 3, 5, 6 in Kino/Solaris tracks)
    if (prof.guitarLevel > 0.05 && [0, 2, 3, 5, 6].includes(stepInBar)) {
      this.triggerChorusGuitar(leadHz * 0.5, t, prof.guitarLevel * 0.22);
    }

    // 4. Steady 8th-note root bass pulse (Kino heartbeat drive)
    if (prof.bassPulseLevel > 0.05) {
      const accent = isBarStart || stepInBar === 4 ? 1.15 : 0.82;
      this.triggerBassPulse(rootHz * 0.5, t, prof.bassPulseLevel * 0.24 * accent);
    }
  }

  private triggerBraaam(rootHz: number, t: number, amp: number): void {
    if (!this.ctx || !this.brassBus || !this.brassDriveCurve || !this.acquireVoice()) return;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const oSub = this.ctx.createOscillator();
    const shaper = this.ctx.createWaveShaper();
    const lp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    o1.type = "sawtooth";
    o2.type = "sawtooth";
    oSub.type = "triangle";
    const baseHz = Math.max(46, Math.min(92, rootHz * 0.5));
    o1.frequency.setValueAtTime(baseHz, t);
    o2.frequency.setValueAtTime(baseHz * 1.006, t);
    oSub.frequency.setValueAtTime(baseHz * 0.5, t);

    shaper.curve = this.brassDriveCurve;

    lp.type = "lowpass";
    lp.Q.value = 2.4;
    lp.frequency.setValueAtTime(140, t);
    lp.frequency.exponentialRampToValueAtTime(980, t + 0.14);
    lp.frequency.exponentialRampToValueAtTime(210, t + 2.45);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.09);
    env.gain.setValueAtTime(amp * 0.85, t + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 2.65);

    o1.connect(shaper);
    o2.connect(shaper);
    oSub.connect(lp);
    shaper.connect(lp);
    lp.connect(env);
    env.connect(this.brassBus);

    o1.onended = () => {
      this.releaseVoice();
      o1.disconnect();
      o2.disconnect();
      oSub.disconnect();
      shaper.disconnect();
      lp.disconnect();
      env.disconnect();
    };
    o1.start(t);
    o2.start(t);
    oSub.start(t);
    o1.stop(t + 2.7);
    o2.stop(t + 2.7);
    oSub.stop(t + 2.7);
  }

  private triggerStringsChord(rootHz: number, thirdRatio: number, t: number, amp: number): void {
    if (!this.ctx || !this.stringsBus || !this.acquireVoice()) return;
    const ratios = [1.0, thirdRatio, 1.5];
    const formant = this.ctx.createBiquadFilter();
    formant.type = "peaking";
    formant.frequency.value = 1120;
    formant.Q.value = 1.4;
    formant.gain.value = 3.2;

    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2850 + this.tension01 * 1100;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.65);
    env.gain.setValueAtTime(amp * 0.86, t + 2.1);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);

    // Delayed 5.1 Hz ensemble vibrato
    const vibLfo = this.ctx.createOscillator();
    vibLfo.frequency.value = 5.1;
    const vibGain = this.ctx.createGain();
    vibGain.gain.setValueAtTime(0, t);
    vibGain.gain.linearRampToValueAtTime(6.0, t + 0.45);
    vibLfo.connect(vibGain);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < ratios.length; i++) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(rootHz * ratios[i], t);
      o.detune.value = (i - 1) * 4.5;
      vibGain.connect(o.detune);
      o.connect(formant);
      oscs.push(o);
    }
    formant.connect(lp);
    lp.connect(env);
    env.connect(this.stringsBus);

    oscs[0].onended = () => {
      this.releaseVoice();
      for (const o of oscs) o.disconnect();
      vibLfo.disconnect();
      vibGain.disconnect();
      formant.disconnect();
      lp.disconnect();
      env.disconnect();
    };
    vibLfo.start(t);
    vibLfo.stop(t + 3.45);
    for (const o of oscs) {
      o.start(t);
      o.stop(t + 3.45);
    }
  }

  private triggerFeltPiano(hz: number, t: number, amp: number, panVal: number): void {
    if (!this.ctx || !this.pianoBus || !this.acquireVoice()) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const oscUnison = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const h2 = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.8, Math.min(0.8, panVal));

    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(hz, t);
    oscUnison.type = "triangle";
    oscUnison.frequency.setValueAtTime(hz, t);
    oscUnison.detune.value = 2.5;

    osc2.type = "sine";
    osc2.frequency.setValueAtTime(hz * 2.0, t);
    h2.gain.setValueAtTime(0.28, t);
    h2.gain.exponentialRampToValueAtTime(0.035, t + 0.55);

    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(4400, hz * 5.2), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(400, hz * 1.7), t + 1.2);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.75);

    osc1.connect(lp);
    oscUnison.connect(lp);
    osc2.connect(h2);
    h2.connect(lp);
    lp.connect(env);
    env.connect(pan);
    pan.connect(this.pianoBus);

    // Felt hammer transient using shared pink noise buffer
    let hammerSrc: AudioBufferSourceNode | null = null;
    let hammerGain: GainNode | null = null;
    if (this.pinkNoiseBuffer) {
      hammerSrc = this.ctx.createBufferSource();
      hammerSrc.buffer = this.pinkNoiseBuffer;
      hammerGain = this.ctx.createGain();
      hammerGain.gain.setValueAtTime(amp * 0.16, t);
      hammerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
      hammerSrc.connect(hammerGain);
      hammerGain.connect(pan);
      hammerSrc.start(t, 0, 0.03);
    }

    osc1.onended = () => {
      this.releaseVoice();
      osc1.disconnect();
      oscUnison.disconnect();
      osc2.disconnect();
      h2.disconnect();
      lp.disconnect();
      env.disconnect();
      pan.disconnect();
      hammerSrc?.disconnect();
      hammerGain?.disconnect();
    };
    osc1.start(t);
    oscUnison.start(t);
    osc2.start(t);
    osc1.stop(t + 1.8);
    oscUnison.stop(t + 1.8);
    osc2.stop(t + 1.8);
  }

  private triggerSpiccato(hz: number, t: number, amp: number): void {
    if (!this.ctx || !this.stringsBus || !this.acquireVoice()) return;
    const o1 = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    o1.type = "sawtooth";
    o1.frequency.setValueAtTime(hz, t);
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(Math.min(2600, hz * 3.4), t);
    bp.Q.value = 1.6;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

    o1.connect(bp);
    bp.connect(env);
    env.connect(this.stringsBus);
    o1.onended = () => {
      this.releaseVoice();
      o1.disconnect();
      bp.disconnect();
      env.disconnect();
    };
    o1.start(t);
    o1.stop(t + 0.18);
  }

  private triggerChorusGuitar(hz: number, t: number, amp: number): void {
    if (!this.ctx || !this.guitarBassBus || !this.acquireVoice()) return;
    const oL = this.ctx.createOscillator();
    const oR = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = 0.24;

    oL.type = "sawtooth";
    oR.type = "triangle";
    oL.frequency.setValueAtTime(hz, t);
    oR.frequency.setValueAtTime(hz * 1.0045, t);

    bp.type = "bandpass";
    bp.frequency.setValueAtTime(Math.min(3400, hz * 3.8), t);
    bp.Q.value = 1.1;

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);

    oL.connect(bp);
    oR.connect(bp);
    bp.connect(env);
    env.connect(pan);
    pan.connect(this.guitarBassBus);
    oL.onended = () => {
      this.releaseVoice();
      oL.disconnect();
      oR.disconnect();
      bp.disconnect();
      env.disconnect();
      pan.disconnect();
    };
    oL.start(t);
    oR.start(t);
    oL.stop(t + 0.5);
    oR.stop(t + 0.5);
  }

  private triggerBassPulse(hz: number, t: number, amp: number): void {
    if (!this.ctx || !this.guitarBassBus || !this.acquireVoice()) return;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, t);
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(440, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.19);
    lp.Q.value = 2.0;

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.guitarBassBus);
    osc.onended = () => {
      this.releaseVoice();
      osc.disconnect();
      lp.disconnect();
      env.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.26);
  }

  private scheduleClockAt(t: number): void {
    if (!this.enabled || !this.ctx || !this.clockFxBus || !this.acquireVoice()) return;
    // 3-layer Horological Clock: woody/brass body + sub-pendulum thud + pink escapement click
    const oscBody = this.ctx.createOscillator();
    const oscSub = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    oscBody.type = "triangle";
    oscBody.frequency.setValueAtTime(640, t);
    oscBody.frequency.exponentialRampToValueAtTime(185, t + 0.045);
    bp.type = "bandpass";
    bp.frequency.value = 560;
    bp.Q.value = 3.0;

    oscSub.type = "sine";
    oscSub.frequency.setValueAtTime(98, t);
    oscSub.frequency.exponentialRampToValueAtTime(44, t + 0.08);
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.55;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

    oscBody.connect(bp);
    bp.connect(g);
    oscSub.connect(subGain);
    subGain.connect(g);
    g.connect(this.clockFxBus);

    let clickSrc: AudioBufferSourceNode | null = null;
    let clickHp: BiquadFilterNode | null = null;
    let clickGain: GainNode | null = null;
    if (this.pinkNoiseBuffer) {
      clickSrc = this.ctx.createBufferSource();
      clickSrc.buffer = this.pinkNoiseBuffer;
      clickHp = this.ctx.createBiquadFilter();
      clickHp.type = "bandpass";
      clickHp.frequency.value = 1850;
      clickHp.Q.value = 2.4;
      clickGain = this.ctx.createGain();
      clickGain.gain.setValueAtTime(0.14, t);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      clickSrc.connect(clickHp);
      clickHp.connect(clickGain);
      clickGain.connect(this.clockFxBus);
      clickSrc.start(t, 0, 0.025);
    }

    oscBody.onended = () => {
      this.releaseVoice();
      oscBody.disconnect();
      oscSub.disconnect();
      subGain.disconnect();
      bp.disconnect();
      g.disconnect();
      clickSrc?.disconnect();
      clickHp?.disconnect();
      clickGain?.disconnect();
    };
    oscBody.start(t);
    oscSub.start(t);
    oscBody.stop(t + 0.15);
    oscSub.stop(t + 0.15);
  }

  update(act: ActId, tension01 = 0.25, dilationFactor = 1): void {
    const actChanged = this.currentAct !== act;
    this.currentAct = act;
    this.tension01 = Math.max(0, Math.min(1, tension01));
    this.clockIntervalSec = Math.max(
      0.75,
      Math.min(3.2, 0.75 + Math.log10(Math.max(1, dilationFactor)) * 0.32),
    );

    if (!this.enabled || !this.ctx || !this.organFilter || !this.organGain) {
      return;
    }

    const prof = this.activeProfile();
    const now = this.ctx.currentTime;
    this.organFilter.frequency.setTargetAtTime(
      prof.cutoffBase + this.tension01 * 640,
      now,
      0.55,
    );
    if (actChanged) {
      this.organGain.gain.setTargetAtTime(prof.organLevel * 0.55, now, 0.55);
      this.nextClockTime = Math.max(this.nextClockTime, now + 0.1);
    }
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    if (!this.enabled || !this.ctx || !this.clockFxBus || document.hidden) return;
    const now = this.ctx.currentTime;

    if (kind === "braaam") {
      const rootHz = this.activeProfile().bars[0];
      this.triggerBraaam(rootHz, now, 0.38);
      return;
    }

    if (kind === "radio") {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880.0, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      osc.connect(g);
      g.connect(this.clockFxBus);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.48);
      return;
    }

    if (kind === "chirp") {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.34);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      osc.connect(g);
      g.connect(this.clockFxBus);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.52);
      return;
    }

    for (const freq of [440, 659.25]) {
      this.triggerFeltPiano(freq, now, 0.2, 0);
    }
  }

  dispose(): void {
    this.stopScheduler();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.analyser = null;
      this.analyserBins = null;
      this.brassBus = null;
      this.stringsBus = null;
      this.pianoBus = null;
      this.guitarBassBus = null;
      this.clockFxBus = null;
      this.organOscA = null;
      this.organOscB = null;
      this.organSub = null;
      this.organFilter = null;
      this.organGain = null;
      this.brassDriveCurve = null;
      this.pinkNoiseBuffer = null;
      this.activeVoices = 0;
    }
  }
}

export const cosmicAudio = new CosmicAudioEngine();

declare global {
  interface Window {
    __konturAudioDiag?: () => AudioDiagnostics;
  }
}

if (typeof window !== "undefined") {
  window.__konturAudioDiag = () => cosmicAudio.getDiagnostics();
}
