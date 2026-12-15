/**
 * Procedural Multi-Motif Cosmic Soundtrack & Sonification Engine for Kontur (v3.5).
 *
 * Zero external MP3/WAV files — 100% Web Audio synthesis with:
 *  - Procedural 3.6 s stereo hall ConvolverNode impulse response + dry/wet bus + dynamics compressor
 *  - Jitter-free lookahead Web Audio clock scheduler
 *  - Rich instruments:
 *      1. Cathedral Pipe Organ (custom 16'/8'/4'/2-2/3'/2' PeriodicWave drawbars + ±3 cent chorus pair)
 *      2. Felt Piano / Glass Celesta (harmonic overtones + filtered hammer-felt transient + stereo pan)
 *      3. Chorus Post-Punk Guitar & Driving Bass Pulse (inspired by late-Soviet rock energy)
 *      4. Relativistic Horizon Clock (Act 06 tick whose interval reflects SR+GR dilation)
 *  - 10-Act Cultural Leitmotif Matrix ("auto" follows act; selectable override for Interstellar / Kino / Solaris 80s vibes).
 */

import { xorshiftNoise } from "../domain/random";
import type { ActId, AudioThemeId } from "../state/observatoryStore";

export type PulseSoundKind = "radio" | "chirp" | "chime";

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
  pattern: readonly (readonly number[])[]; // frequency multipliers per step
  organLevel: number;
  pianoLevel: number;
  guitarLevel: number;
  bassPulseLevel: number;
  cutoffBase: number;
}

// Original evocative progressions honoring the cultural touchstones requested by listeners:
//  - "solaris-80s": warm crystalline retro-future synth/celesta reminiscent of Artemyev / Krylatov cosmic wonder
//  - "kino-pulse": driving Am–F–C–G eighth-note bass + chorused clean post-punk guitar pulse
//  - "interstellar": cathedral 16' organ + contemplative cyclical felt-piano ostinato + clock
const ACT_MOTIFS: Record<ActId, MotifProfile> = {
  "red-coast": {
    labelKey: "solaris-80s",
    stepMs: 360,
    bars: [110.0, 87.31, 130.81, 98.0], // Am -> F -> C -> G
    pattern: [
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.4, 3.0],
      [2.0, 3.0, 3.75, 4.5, 4.0, 3.75, 3.0, 2.5],
      [1.5, 2.25, 2.5, 3.0, 3.375, 3.0, 2.5, 2.25],
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.5, 2.25],
    ],
    organLevel: 0.22,
    pianoLevel: 0.34,
    guitarLevel: 0.08,
    bassPulseLevel: 0.14,
    cutoffBase: 760,
  },
  "three-suns": {
    labelKey: "kino-pulse",
    stepMs: 255, // crisp driving post-punk pulse (~117 BPM eighths)
    bars: [110.0, 87.31, 130.81, 98.0], // Am -> F -> C -> G
    pattern: [
      [2.0, 2.4, 3.0, 2.4, 4.0, 3.0, 3.375, 3.0],
      [2.0, 2.5, 3.0, 2.5, 3.75, 3.0, 4.0, 3.0],
      [2.0, 2.5, 3.0, 2.5, 4.0, 3.0, 3.375, 3.0],
      [2.0, 2.5, 3.0, 2.5, 3.375, 3.0, 3.75, 3.0],
    ],
    organLevel: 0.16,
    pianoLevel: 0.12,
    guitarLevel: 0.34,
    bassPulseLevel: 0.38,
    cutoffBase: 920,
  },
  "surface-sky": {
    labelKey: "kino-pulse",
    stepMs: 280,
    bars: [82.41, 98.0, 73.42, 92.5], // Em -> G -> D -> F#m dark desert horizon
    pattern: [
      [2.0, 3.0, 3.375, 2.4, 4.0, 3.375, 3.0, 2.4],
      [2.0, 2.5, 3.0, 2.5, 3.75, 3.0, 2.5, 2.0],
      [2.0, 3.0, 3.75, 3.0, 4.5, 3.75, 3.0, 2.5],
      [2.0, 2.4, 3.0, 2.4, 3.375, 3.0, 2.4, 2.0],
    ],
    organLevel: 0.2,
    pianoLevel: 0.14,
    guitarLevel: 0.3,
    bassPulseLevel: 0.32,
    cutoffBase: 820,
  },
  "droplet-qcd": {
    labelKey: "interstellar",
    stepMs: 320,
    bars: [146.83, 130.81, 116.54, 110.0], // Dm -> C -> Bb -> A mirror tension
    pattern: [
      [2.0, 3.0, 4.0, 3.56, 3.0, 4.0, 4.75, 4.0],
      [2.0, 3.0, 3.75, 3.0, 4.0, 3.75, 3.0, 2.5],
      [2.0, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5, 3.0],
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.4, 3.0],
    ],
    organLevel: 0.32,
    pianoLevel: 0.28,
    guitarLevel: 0.06,
    bassPulseLevel: 0.18,
    cutoffBase: 680,
  },
  "dark-forest": {
    labelKey: "solaris-80s",
    stepMs: 440,
    bars: [82.41, 73.42, 65.41, 73.42], // deep E2 -> D2 -> C2 -> D2 cold void
    pattern: [
      [2.0, 3.0, 3.56, 3.0, 4.0, 3.0, 2.4, 3.0],
      [2.0, 3.0, 3.75, 3.0, 4.5, 3.0, 2.5, 3.0],
      [2.0, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5, 2.0],
      [2.0, 3.0, 3.375, 3.0, 4.0, 3.375, 3.0, 2.5],
    ],
    organLevel: 0.34,
    pianoLevel: 0.26,
    guitarLevel: 0.0,
    bassPulseLevel: 0.1,
    cutoffBase: 540,
  },
  "photoid-time": {
    labelKey: "interstellar",
    stepMs: 340,
    bars: [110.0, 98.0, 87.31, 98.0], // Am -> G -> F -> G cathedral organ + cyclical felt piano
    pattern: [
      [2.0, 3.0, 3.56, 3.0, 4.0, 3.0, 3.56, 3.0],
      [2.0, 3.0, 3.75, 3.0, 4.0, 3.0, 3.75, 3.0],
      [2.0, 3.0, 3.75, 3.0, 4.5, 3.0, 3.75, 3.0],
      [2.0, 3.0, 3.56, 3.0, 4.0, 3.0, 3.375, 3.0],
    ],
    organLevel: 0.38,
    pianoLevel: 0.36,
    guitarLevel: 0.0,
    bassPulseLevel: 0.12,
    cutoffBase: 760,
  },
  "geometry-cosmos": {
    labelKey: "interstellar",
    stepMs: 310,
    bars: [98.0, 110.0, 130.81, 146.83], // soaring G -> Am -> C -> Dm
    pattern: [
      [2.0, 3.0, 3.375, 4.0, 4.5, 4.0, 3.375, 3.0],
      [2.0, 2.4, 3.0, 3.56, 4.0, 3.56, 3.0, 2.4],
      [1.5, 2.5, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5],
      [1.5, 2.25, 3.0, 3.375, 4.0, 3.375, 3.0, 2.25],
    ],
    organLevel: 0.34,
    pianoLevel: 0.34,
    guitarLevel: 0.08,
    bassPulseLevel: 0.16,
    cutoffBase: 860,
  },
  dimensions: {
    labelKey: "solaris-80s",
    stepMs: 295,
    bars: [130.81, 116.54, 103.83, 123.47], // crystalline C -> Bb -> Ab -> B7
    pattern: [
      [2.0, 3.0, 3.375, 4.5, 3.375, 3.0, 4.0, 3.0],
      [2.0, 3.0, 3.75, 4.5, 3.75, 3.0, 4.0, 2.5],
      [2.0, 2.5, 3.75, 4.5, 3.75, 2.5, 3.0, 2.5],
      [2.0, 3.0, 3.56, 4.0, 3.56, 3.0, 2.5, 3.0],
    ],
    organLevel: 0.24,
    pianoLevel: 0.36,
    guitarLevel: 0.06,
    bassPulseLevel: 0.1,
    cutoffBase: 920,
  },
  "pocket-universe": {
    labelKey: "interstellar",
    stepMs: 420,
    bars: [87.31, 98.0, 110.0, 73.42], // intimate Fmaj -> G6 -> Am -> Dm
    pattern: [
      [2.0, 2.5, 3.0, 3.75, 3.0, 2.5, 2.0, 2.5],
      [2.0, 3.0, 3.375, 4.0, 3.375, 3.0, 2.5, 3.0],
      [2.0, 2.4, 3.0, 3.56, 3.0, 2.4, 2.0, 2.4],
      [2.0, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5, 2.0],
    ],
    organLevel: 0.22,
    pianoLevel: 0.4,
    guitarLevel: 0.0,
    bassPulseLevel: 0.0,
    cutoffBase: 640,
  },
  "redemption-time": {
    labelKey: "interstellar",
    stepMs: 360,
    bars: [82.41, 98.0, 110.0, 123.47], // luminous E -> G -> A -> B Lydian chorale
    pattern: [
      [2.0, 3.0, 3.75, 4.5, 5.0, 4.5, 3.75, 3.0],
      [2.0, 3.0, 3.75, 4.0, 4.5, 4.0, 3.75, 3.0],
      [2.0, 3.0, 3.75, 4.5, 4.0, 3.75, 3.0, 2.5],
      [1.5, 2.5, 3.0, 3.75, 4.0, 3.75, 3.0, 2.5],
    ],
    organLevel: 0.4,
    pianoLevel: 0.34,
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

function createHallImpulse(ctx: AudioContext, durationSec = 3.5): AudioBuffer {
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
      const env =
        (i < rate * 0.025 ? i / (rate * 0.025) : 1) * Math.exp(-t * 1.45);
      // Warm early reflections between 18 ms and 78 ms
      const early =
        Math.abs(t - 0.021) < 0.001 ||
        Math.abs(t - 0.043) < 0.001 ||
        Math.abs(t - 0.067) < 0.001
          ? 1.55
          : 1.0;
      const [n, nextSeed] = xorshiftNoise(seed);
      seed = nextSeed;
      lp = lp * 0.62 + n * 0.38;
      data[i] = lp * env * early * 0.34;
    }
    if (ch === 0) seedL = seed;
    else seedR = seed;
  }
  return impulse;
}

function createOrganWave(ctx: AudioContext): PeriodicWave {
  // 16' + 8' + 4' + 2-2/3' + 2' + subtle reed partials
  const real = new Float32Array(9);
  const imag = new Float32Array([0, 1.0, 0.52, 0.24, 0.32, 0.08, 0.14, 0.04, 0.08]);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

export class CosmicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private wetSend: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Float32Array<ArrayBuffer> | null = null;
  private organOscA: OscillatorNode | null = null;
  private organOscB: OscillatorNode | null = null;
  private organSub: OscillatorNode | null = null;
  private organFilter: BiquadFilterNode | null = null;
  private organGain: GainNode | null = null;

  private schedulerTimer: number | null = null;
  private enabled = false;
  private currentAct: ActId = "red-coast";
  private theme: AudioThemeId = "auto";
  private volume = 0.72;
  private tension01 = 0.25;
  private clockIntervalSec = 1.1;
  private nextNoteTime = 0;
  private nextClockTime = 0;
  private stepCount = 0;

  private targetGain(): number {
    if (!this.enabled || document.hidden) {
      return 0.0001;
    }
    return Math.max(0.0001, Math.pow(this.volume, 1.35) * 0.68);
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
        this.masterGain.gain.setValueAtTime(Math.max(0.002, this.masterGain.gain.value), now);
        this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.25);
        // Schedule first melodic note immediately inside user gesture window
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
        prof.cutoffBase + this.tension01 * 560,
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
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.015;
    compressor.release.value = 0.25;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const analyserBins = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const dryBus = ctx.createGain();
    dryBus.gain.value = 0.9;

    const wetSend = ctx.createGain();
    wetSend.gain.value = 0.7;

    const convolver = ctx.createConvolver();
    convolver.buffer = createHallImpulse(ctx, 3.6);
    const wetHPF = ctx.createBiquadFilter();
    wetHPF.type = "highpass";
    wetHPF.frequency.value = 120;

    dryBus.connect(masterGain);
    wetSend.connect(convolver);
    convolver.connect(wetHPF);
    wetHPF.connect(masterGain);

    masterGain.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(ctx.destination);

    // Rich Cathedral Pipe Organ voice (custom PeriodicWave + ±3c chorus pair + 16' sub pedal)
    const organWave = createOrganWave(ctx);
    const prof = this.activeProfile();
    const rootHz = prof.bars[0];

    const organFilter = ctx.createBiquadFilter();
    organFilter.type = "lowpass";
    organFilter.frequency.value = prof.cutoffBase;
    organFilter.Q.value = 0.8;

    const organOscA = ctx.createOscillator();
    organOscA.setPeriodicWave(organWave);
    organOscA.frequency.value = rootHz;
    organOscA.detune.value = -3;

    const organOscB = ctx.createOscillator();
    organOscB.setPeriodicWave(organWave);
    organOscB.frequency.value = rootHz * 1.5; // cathedral fifth harmonic voice
    organOscB.detune.value = 3;
    const gFifth = ctx.createGain();
    gFifth.gain.value = 0.42;

    const organSub = ctx.createOscillator();
    organSub.type = "sine";
    organSub.frequency.value = rootHz * 0.5;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.48;

    organOscA.connect(organFilter);
    organOscB.connect(gFifth);
    gFifth.connect(organFilter);
    organSub.connect(gSub);
    gSub.connect(organFilter);

    const organGain = ctx.createGain();
    organGain.gain.value = prof.organLevel * 0.55;
    organFilter.connect(organGain);
    organGain.connect(dryBus);
    organGain.connect(wetSend);

    organOscA.start();
    organOscB.start();
    organSub.start();

    document.addEventListener("visibilitychange", this.onVisibilityChange);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.dryBus = dryBus;
    this.wetSend = wetSend;
    this.analyser = analyser;
    this.analyserBins = analyserBins;
    this.organOscA = organOscA;
    this.organOscB = organOscB;
    this.organSub = organSub;
    this.organFilter = organFilter;
    this.organGain = organGain;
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

  private scheduleStepAt(t: number): void {
    if (
      !this.ctx ||
      !this.dryBus ||
      !this.wetSend ||
      !this.organOscA ||
      !this.organOscB ||
      !this.organSub ||
      !this.organGain
    ) {
      return;
    }

    const prof = this.activeProfile();
    const barIdx = Math.floor(this.stepCount / 8) % prof.bars.length;
    const stepInBar = this.stepCount % prof.pattern[barIdx].length;
    const isBarStart = stepInBar === 0;
    const stepIdx = this.stepCount++;

    const rootHz = prof.bars[barIdx];
    if (isBarStart) {
      this.organOscA.frequency.setTargetAtTime(rootHz, t, 0.35);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, t, 0.35);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, t, 0.35);
      this.organGain.gain.setTargetAtTime(prof.organLevel * 0.55, t, 0.35);
    }

    const mult = prof.pattern[barIdx][stepInBar];
    const leadHz = rootHz * mult;

    // 1. Felt Piano / Celesta voice (harmonic overtones + warm hammer softness)
    if (prof.pianoLevel > 0.04) {
      this.triggerFeltPiano(leadHz, t, prof.pianoLevel * 0.28, (stepIdx % 5 - 2) * 0.16);
    }

    // 2. Post-punk chorused guitar chime (beats 0, 2, 3, 5, 6 in Kinetics/Kino tracks)
    if (prof.guitarLevel > 0.05 && [0, 2, 3, 5, 6].includes(stepInBar)) {
      this.triggerChorusGuitar(leadHz * 0.5, t, prof.guitarLevel * 0.22);
    }

    // 3. Steady 8th-note root bass pulse (Kino heartbeat drive)
    if (prof.bassPulseLevel > 0.05) {
      const accent = isBarStart || stepInBar === 4 ? 1.15 : 0.82;
      this.triggerBassPulse(rootHz * 0.5, t, prof.bassPulseLevel * 0.24 * accent);
    }
  }

  private triggerFeltPiano(hz: number, t: number, amp: number, panVal: number): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const h2 = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();

    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(hz, t);
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(hz * 2.0, t);
    h2.gain.setValueAtTime(0.32, t);
    h2.gain.exponentialRampToValueAtTime(0.04, t + 0.55);

    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(4800, hz * 5.5), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, hz * 1.8), t + 1.2);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.75);

    osc1.connect(lp);
    osc2.connect(h2);
    h2.connect(lp);
    lp.connect(env);

    const cleanupNodes = this.routeDryWetPan(env, panVal, 0.48, 0.85);
    osc1.onended = () => {
      osc1.disconnect();
      osc2.disconnect();
      h2.disconnect();
      lp.disconnect();
      env.disconnect();
      for (const n of cleanupNodes) n.disconnect();
    };
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 1.8);
    osc2.stop(t + 1.8);
  }

  private triggerChorusGuitar(hz: number, t: number, amp: number): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    const oL = this.ctx.createOscillator();
    const oR = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    oL.type = "sawtooth";
    oR.type = "triangle";
    oL.frequency.setValueAtTime(hz, t);
    oR.frequency.setValueAtTime(hz * 1.0045, t); // rich chorus detune

    bp.type = "bandpass";
    bp.frequency.setValueAtTime(Math.min(3400, hz * 3.8), t);
    bp.Q.value = 1.1;

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);

    oL.connect(bp);
    oR.connect(bp);
    bp.connect(env);
    const cleanupNodes = this.routeDryWetPan(env, 0.24, 0.6, 0.72);
    oL.onended = () => {
      oL.disconnect();
      oR.disconnect();
      bp.disconnect();
      env.disconnect();
      for (const n of cleanupNodes) n.disconnect();
    };
    oL.start(t);
    oR.start(t);
    oL.stop(t + 0.5);
    oR.stop(t + 0.5);
  }

  private triggerBassPulse(hz: number, t: number, amp: number): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, t);
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.19);
    lp.Q.value = 2.0;

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.dryBus);
    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      env.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.26);
  }

  private routeDryWetPan(
    node: AudioNode,
    panVal: number,
    dryAmt: number,
    wetAmt: number,
  ): AudioNode[] {
    if (!this.ctx || !this.dryBus || !this.wetSend) return [];
    const dryG = this.ctx.createGain();
    const wetG = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    dryG.gain.value = dryAmt;
    wetG.gain.value = wetAmt;
    pan.pan.value = Math.max(-0.8, Math.min(0.8, panVal));

    node.connect(pan);
    pan.connect(dryG);
    pan.connect(wetG);
    dryG.connect(this.dryBus);
    wetG.connect(this.wetSend);
    return [pan, dryG, wetG];
  }

  private scheduleClockAt(t: number): void {
    if (!this.enabled || !this.ctx || !this.dryBus || !this.wetSend) return;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(185, t + 0.045);
    bp.type = "bandpass";
    bp.frequency.value = 540;
    bp.Q.value = 3.0;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    osc.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.wetSend);
    osc.onended = () => {
      osc.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.14);
  }

  update(act: ActId, tension01 = 0.25, dilationFactor = 1): void {
    const actChanged = this.currentAct !== act;
    this.currentAct = act;
    this.tension01 = Math.max(0, Math.min(1, tension01));
    this.clockIntervalSec =
      Math.max(0.75, Math.min(3.2, 0.75 + Math.log10(Math.max(1, dilationFactor)) * 0.32));

    if (!this.enabled || !this.ctx || !this.organFilter || !this.organGain) {
      return;
    }

    const prof = this.activeProfile();
    const now = this.ctx.currentTime;
    this.organFilter.frequency.setTargetAtTime(
      prof.cutoffBase + this.tension01 * 560,
      now,
      0.6,
    );
    if (actChanged) {
      this.organGain.gain.setTargetAtTime(prof.organLevel * 0.55, now, 0.55);
      this.nextClockTime = Math.max(this.nextClockTime, now + 0.1);
    }
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    if (!this.enabled || !this.ctx || !this.dryBus || !this.wetSend || document.hidden) return;
    const now = this.ctx.currentTime;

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
      g.connect(this.dryBus);
      g.connect(this.wetSend);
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
      g.connect(this.dryBus);
      g.connect(this.wetSend);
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
      this.dryBus = null;
      this.wetSend = null;
      this.analyser = null;
      this.analyserBins = null;
      this.organOscA = null;
      this.organOscB = null;
      this.organSub = null;
      this.organFilter = null;
      this.organGain = null;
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
