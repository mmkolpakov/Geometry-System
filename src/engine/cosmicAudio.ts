/**
 * Procedural Interstellar-inspired Pipe Organ & Celesta Soundtrack + Sonification (v3.2).
 *
 * Original zero-asset procedural Web Audio composition:
 *  - Cathedral Pipe Organ Progression: warm layered drawbar harmonics (fundamental + octave + twelfth)
 *    moving gently through an emotional A-minor cosmic progression (F -> G -> Am -> Em)
 *    shifted gently per act and fed into stereo cathedral delay reverb + compressor.
 *  - Minimalist Polyrhythmic Piano/Celesta Arpeggio: soft E4–A4–B4–C5 motif ticking cleanly
 *    through the cosmic soundscape (paused automatically when tab is hidden).
 *  - Act 06 Relativistic Clock: low wooden pulse whose tempo slows down with SR+GR time dilation.
 *  - Tactile scientific audio cues ("radio" beacon, "chirp" GW sweep, "chime" fifth bell).
 */

import type { ActId } from "../state/observatoryStore";

// Contemplative Am -> F -> C -> G pipe-organ progression anchored gently by act semitone offset
const ACT_SEMITONE_SHIFT: Record<ActId, number> = {
  "red-coast": 0, // A minor
  "three-suns": -2, // G minor
  "surface-sky": 2, // B minor
  "droplet-qcd": 5, // D minor
  "dark-forest": -5, // E minor
  "photoid-time": -3, // F# minor
  "geometry-cosmos": 0,
  dimensions: 3, // C minor
  "pocket-universe": -4, // F minor
  "redemption-time": 7, // E minor bright
};

// Base bass roots (Hz) for the 4-bar cathedral organ cycle around A2
const ORGAN_PROGRESSION = [110.0, 87.31, 130.81, 98.0]; // A2 -> F2 -> C3 -> G2
// Contemplative upper-register ostinato triad/ninth intervals relative to bar root
const ARP_STEPS = [
  [2.0, 3.0, 3.375, 3.56, 3.375, 3.0], // Am / add9 color
  [2.0, 3.0, 3.75, 4.0, 3.75, 3.0], // Fmaj7 color
  [1.5, 2.25, 2.5, 3.0, 2.5, 2.25], // Cmaj7 color
  [2.0, 3.0, 3.375, 4.0, 3.375, 3.0], // Gsus4 / G6 color
];

export type PulseSoundKind = "radio" | "chirp" | "chime";

export class CosmicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private organFund: OscillatorNode | null = null;
  private organOct: OscillatorNode | null = null;
  private organTwelfth: OscillatorNode | null = null;
  private organFilter: BiquadFilterNode | null = null;
  private arpTimer: number | null = null;
  private clockTimer: number | null = null;
  private enabled = false;
  private currentAct: ActId = "red-coast";
  private clockIntervalMs = 1100;
  private stepCount = 0;

  private onVisibilityChange = (): void => {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (document.hidden || !this.enabled) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.16);
    } else {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.11, now, 0.65);
    }
  };

  setEnabled(next: boolean, act: ActId): void {
    this.enabled = next;
    this.currentAct = act;
    if (next) {
      this.ensureInitialized(act);
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx && !document.hidden) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.11, this.ctx.currentTime, 0.65);
      }
      this.startSchedulers();
    } else {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
      }
      this.stopSchedulers();
    }
  }

  private shiftedHz(baseHz: number, act: ActId): number {
    return baseHz * Math.pow(2, ACT_SEMITONE_SHIFT[act] / 12);
  }

  private ensureInitialized(act: ActId): void {
    if (this.ctx || typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.ratio.value = 3.5;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    // Cathedral stereo delay reverb bus (shared by pipe organ & celesta ostinato)
    const wetBus = ctx.createGain();
    wetBus.gain.value = 0.72;
    const delayA = ctx.createDelay(1.2);
    delayA.delayTime.value = 0.38;
    const delayB = ctx.createDelay(1.2);
    delayB.delayTime.value = 0.57;
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 1450;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;

    wetBus.connect(masterGain);
    wetBus.connect(delayA);
    delayA.connect(damp);
    damp.connect(delayB);
    delayB.connect(fb);
    fb.connect(delayA);
    damp.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Pipe organ drawbars (Fundamental 8' + Octave 4' + Nazard 2-2/3')
    const organFilter = ctx.createBiquadFilter();
    organFilter.type = "lowpass";
    organFilter.frequency.value = 420;
    organFilter.Q.value = 0.9;

    const rootHz = this.shiftedHz(ORGAN_PROGRESSION[0], act);
    const organFund = ctx.createOscillator();
    organFund.type = "triangle";
    organFund.frequency.value = rootHz;

    const organOct = ctx.createOscillator();
    organOct.type = "sine";
    organOct.frequency.value = rootHz * 2.0;
    const gOct = ctx.createGain();
    gOct.gain.value = 0.36;

    const organTwelfth = ctx.createOscillator();
    organTwelfth.type = "sine";
    organTwelfth.frequency.value = rootHz * 2.996;
    const gTwelfth = ctx.createGain();
    gTwelfth.gain.value = 0.14;

    organFund.connect(organFilter);
    organOct.connect(gOct);
    gOct.connect(organFilter);
    organTwelfth.connect(gTwelfth);
    gTwelfth.connect(organFilter);

    const organGain = ctx.createGain();
    organGain.gain.value = 0.34;
    organFilter.connect(organGain);
    organGain.connect(wetBus);

    organFund.start();
    organOct.start();
    organTwelfth.start();

    document.addEventListener("visibilitychange", this.onVisibilityChange);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.wetBus = wetBus;
    this.organFund = organFund;
    this.organOct = organOct;
    this.organTwelfth = organTwelfth;
    this.organFilter = organFilter;
  }

  private startSchedulers(): void {
    this.stopSchedulers();
    if (!this.enabled) return;

    this.arpTimer = window.setInterval(() => {
      if (!this.enabled || document.hidden) return;
      this.playOstinatoStep();
    }, 420);

    if (this.currentAct === "photoid-time") {
      this.clockTimer = window.setInterval(() => {
        if (!this.enabled || document.hidden) return;
        this.triggerRelativisticTick();
      }, this.clockIntervalMs);
    }
  }

  private stopSchedulers(): void {
    if (this.arpTimer !== null) {
      window.clearInterval(this.arpTimer);
      this.arpTimer = null;
    }
    if (this.clockTimer !== null) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
  }

  private playOstinatoStep(): void {
    if (
      !this.ctx ||
      !this.wetBus ||
      !this.organFund ||
      !this.organOct ||
      !this.organTwelfth
    ) {
      return;
    }
    const barIdx = Math.floor(this.stepCount / 12) % ORGAN_PROGRESSION.length;
    const arpIdx = this.stepCount % 6;
    const chordChange = this.stepCount % 12 === 0;
    this.stepCount++;

    const now = this.ctx.currentTime;
    const baseRoot = this.shiftedHz(ORGAN_PROGRESSION[barIdx], this.currentAct);

    if (chordChange) {
      this.organFund.frequency.setTargetAtTime(baseRoot, now, 0.55);
      this.organOct.frequency.setTargetAtTime(baseRoot * 2.0, now, 0.55);
      this.organTwelfth.frequency.setTargetAtTime(baseRoot * 2.996, now, 0.55);
    }

    // Soft glass-piano / celesta note above the pipe organ
    const mult = ARP_STEPS[barIdx][arpIdx];
    const noteHz = baseRoot * mult * 1.0;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(noteHz, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.095, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    if (typeof this.ctx.createStereoPanner === "function") {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = Math.sin(this.stepCount * 0.75) * 0.38;
      osc.connect(env);
      env.connect(pan);
      pan.connect(this.wetBus);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
        pan.disconnect();
      };
    } else {
      osc.connect(env);
      env.connect(this.wetBus);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }

    osc.start(now);
    osc.stop(now + 0.75);
  }

  update(act: ActId, tension01 = 0.25, dilationFactor = 1): void {
    const actChanged = this.currentAct !== act;
    this.currentAct = act;
    const nextInterval = Math.round(
      Math.max(
        750,
        Math.min(3200, 750 + Math.log10(Math.max(1, dilationFactor)) * 320),
      ),
    );
    const intervalChanged = Math.abs(nextInterval - this.clockIntervalMs) > 90;
    this.clockIntervalMs = nextInterval;

    if (this.enabled && (actChanged || intervalChanged)) {
      this.startSchedulers();
    }

    if (!this.enabled || !this.ctx || !this.organFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    const tClamp = Math.max(0, Math.min(1, tension01));
    this.organFilter.frequency.setTargetAtTime(340 + tClamp * 480, now, 0.7);
  }

  private triggerRelativisticTick(): void {
    if (!this.enabled || !this.ctx || !this.wetBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.05);
    bp.type = "bandpass";
    bp.frequency.value = 480;
    bp.Q.value = 2.8;

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(bp);
    bp.connect(g);
    g.connect(this.wetBus);
    osc.onended = () => {
      osc.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.16);
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    if (!this.enabled || !this.ctx || !this.wetBus || document.hidden) return;
    const now = this.ctx.currentTime;

    if (kind === "radio") {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880.0, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(g);
      g.connect(this.wetBus);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.45);
      return;
    }

    if (kind === "chirp") {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.34);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
      osc.connect(g);
      g.connect(this.wetBus);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.48);
      return;
    }

    for (const freq of [440, 659.25]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      osc.connect(g);
      g.connect(this.wetBus);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.48);
    }
  }

  dispose(): void {
    this.stopSchedulers();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.wetBus = null;
      this.organFund = null;
      this.organOct = null;
      this.organTwelfth = null;
      this.organFilter = null;
    }
  }
}
