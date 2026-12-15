/**
 * Procedural 6-Track Web Audio Synthesizer & Mastering Chain for Ephemeris v6.0.
 * Fixes theme-switching ramp lags, scheduler catch-up bursts, and dispose resets,
 * exposing `window.__ephemerisAudioDiag` (+ `window.__konturAudioDiag` alias).
 */

import type { ActId, AudioThemeId } from "../state/observatoryStore";
import { ACT_MOTIFS, THEME_MOTIFS, type MotifProfile } from "./audio/motifs";
import {
  createCathedralImpulse,
  createOrganWave,
  createPinkNoiseBuffer,
  createSoftClipCurve,
  playAnalogDrumStep,
  playBassPulse,
  playBraaam,
  playChorusGuitar,
  playClockTick,
  playCs80BrassPad,
  playFeltPiano,
  playGlassBellArp,
  playSpiccato,
  playStringsChord,
  type VoiceHost,
} from "./audio/voices";

export type PulseSoundKind = "radio" | "chirp" | "chime" | "braaam";

export interface AudioDiagnostics {
  enabled: boolean;
  state: AudioContextState | "uninitialized";
  volume: number;
  theme: AudioThemeId;
  activeTrack: Exclude<AudioThemeId, "auto">;
  bpm: number;
  stepCount: number;
  rms: number;
}

const MAX_ACTIVE_VOICES = 28;

export class CosmicAudioEngine implements VoiceHost {
  ctx!: AudioContext;
  pinkNoiseBuffer: AudioBuffer | null = null;
  brassDriveCurve: Float32Array<ArrayBuffer> | null = null;

  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Float32Array<ArrayBuffer> | null = null;

  private brassBus: GainNode | null = null;
  private stringsBus: GainNode | null = null;
  private pianoBus: GainNode | null = null;
  private guitarBassBus: GainNode | null = null;
  private clockFxBus: GainNode | null = null;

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
      return THEME_MOTIFS[this.theme];
    }
    return ACT_MOTIFS[this.currentAct];
  }

  getDiagnostics(): AudioDiagnostics {
    let rms = 0;
    if (this.analyser && this.analyserBins && this.audioCtx?.state === "running") {
      this.analyser.getFloatTimeDomainData(this.analyserBins);
      let sq = 0;
      for (let i = 0; i < this.analyserBins.length; i++) {
        const s = this.analyserBins[i];
        sq += s * s;
      }
      rms = Math.sqrt(sq / this.analyserBins.length);
    }
    const prof = this.activeProfile();
    const bpm = Math.round(30 / (prof.stepMs / 1000));
    return {
      enabled: this.enabled,
      state: this.audioCtx ? this.audioCtx.state : "uninitialized",
      volume: this.volume,
      theme: this.theme,
      activeTrack: prof.trackId,
      bpm,
      stepCount: this.stepCount,
      rms,
    };
  }

  private onVisibilityChange = (): void => {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    if (document.hidden || !this.enabled) {
      this.stopScheduler();
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.14);
    } else {
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume();
      }
      this.nextNoteTime = now + 0.03;
      this.nextClockTime = now + 0.05;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.25);
      this.startScheduler();
    }
  };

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
      if (this.audioCtx?.state === "suspended") {
        void this.audioCtx.resume();
      }
      if (this.masterGain && this.audioCtx && !document.hidden) {
        const now = this.audioCtx.currentTime;
        this.applyProfileImmediate(true);
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(
          Math.max(0.002, this.masterGain.gain.value),
          now,
        );
        this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.22);
      }
      this.startScheduler();
    } else {
      if (this.masterGain && this.audioCtx) {
        this.masterGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.audioCtx.currentTime, 0.2);
      }
      this.stopScheduler();
    }
  }

  setVolume(volume01: number): void {
    this.volume = Math.max(0, Math.min(1, volume01));
    if (this.audioCtx && this.masterGain && this.enabled && !document.hidden) {
      const now = this.audioCtx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.08);
    }
  }

  setTheme(theme: AudioThemeId): void {
    const changed = this.theme !== theme;
    this.theme = theme;
    if (this.audioCtx && this.enabled && changed) {
      this.applyProfileImmediate(true);
    }
  }

  private applyProfileImmediate(resetBar: boolean): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const prof = this.activeProfile();
    const now = ctx.currentTime;

    if (resetBar) {
      this.stepCount = 0;
      this.nextNoteTime = now + 0.02;
      this.nextClockTime = now + 0.04;
    }

    if (this.organOscA && this.organOscB && this.organSub && this.organFilter && this.organGain) {
      const barIdx = resetBar ? 0 : Math.floor(this.stepCount / 8) % prof.bars.length;
      const rootHz = prof.bars[barIdx];
      this.organOscA.frequency.cancelScheduledValues(now);
      this.organOscB.frequency.cancelScheduledValues(now);
      this.organSub.frequency.cancelScheduledValues(now);
      this.organFilter.frequency.cancelScheduledValues(now);
      this.organGain.gain.cancelScheduledValues(now);

      this.organOscA.frequency.setTargetAtTime(rootHz, now, 0.05);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, now, 0.05);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, now, 0.05);
      this.organFilter.frequency.setTargetAtTime(
        prof.cutoffBase + this.tension01 * 640,
        now,
        0.08,
      );
      this.organGain.gain.setTargetAtTime(
        prof.organLevel * (0.48 + this.tension01 * 0.25),
        now,
        0.06,
      );
    }

    if (this.enabled && !document.hidden && resetBar) {
      this.scheduleStepAt(now + 0.02);
      this.nextNoteTime = now + 0.02 + prof.stepMs / 1000;
      this.startScheduler();
    }
  }

  private ensureInitialized(): void {
    if (this.audioCtx || typeof window === "undefined") return;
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

    dryBus.connect(masterGain);
    wetSend.connect(convolver);
    convolver.connect(wetHPF);
    wetHPF.connect(masterGain);

    masterGain.connect(softClip);
    softClip.connect(compressor);
    compressor.connect(analyser);
    analyser.connect(ctx.destination);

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

    this.audioCtx = ctx;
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
    if (!this.enabled || !this.audioCtx) return;
    if (this.nextNoteTime < this.audioCtx.currentTime) {
      this.nextNoteTime = this.audioCtx.currentTime + 0.03;
    }
    this.schedulerTimer = window.setInterval(() => {
      if (!this.enabled || document.hidden || !this.audioCtx) return;
      const now = this.audioCtx.currentTime;
      // Guard against browser timer catch-up bursts after tab throttling
      if (this.nextNoteTime < now - 0.15) {
        this.nextNoteTime = now + 0.025;
      }
      if (this.nextClockTime < now - 0.15) {
        this.nextClockTime = now + 0.04;
      }
      const horizon = now + 0.14;
      while (this.nextNoteTime < horizon) {
        this.scheduleStepAt(this.nextNoteTime);
        const prof = this.activeProfile();
        this.nextNoteTime += prof.stepMs / 1000;
      }
      if (this.currentAct === "photoid-time") {
        while (this.nextClockTime < horizon) {
          if (this.clockFxBus) playClockTick(this, this.clockFxBus, this.nextClockTime);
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

  acquireVoice(): boolean {
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return false;
    this.activeVoices++;
    return true;
  }

  releaseVoice = (): void => {
    this.activeVoices = Math.max(0, this.activeVoices - 1);
  };

  private scheduleStepAt(t: number): void {
    if (
      !this.audioCtx ||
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
    const third = prof.thirdRatios[barIdx] ?? 1.2;

    if (isBarStart) {
      this.organOscA.frequency.setTargetAtTime(rootHz, t, 0.35);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, t, 0.35);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, t, 0.35);
      this.organGain.gain.setTargetAtTime(
        prof.organLevel * (0.48 + this.tension01 * 0.25),
        t,
        0.35,
      );

      if (this.stringsBus && prof.stringsLevel > 0.08 && barNumber % 2 === 0) {
        playStringsChord(this, this.stringsBus, rootHz * 2, third, this.tension01, t, prof.stringsLevel * 0.16);
      }

      if (this.brassBus && prof.cs80Level > 0.15) {
        playCs80BrassPad(this, this.brassBus, rootHz * 2, third, t, prof.cs80Level * 0.15);
      }

      if (this.brassBus && this.tension01 >= 0.72 && barIdx === 0 && prof.brassLevel > 0.12) {
        playBraaam(this, this.brassBus, rootHz, t, prof.brassLevel * (0.34 + this.tension01 * 0.16));
      }
    }

    const mult = prof.pattern[barIdx][stepInBar];
    const leadHz = rootHz * mult;

    if (this.pianoBus && prof.pianoLevel > 0.04) {
      playFeltPiano(
        this,
        this.pianoBus,
        leadHz,
        t,
        prof.pianoLevel * 0.26,
        ((stepIdx % 5) - 2) * 0.16,
      );
    }

    if (this.pianoBus && prof.bellArpLevel > 0.05) {
      playGlassBellArp(
        this,
        this.pianoBus,
        leadHz * 2.0,
        t,
        prof.bellArpLevel * 0.18,
        ((stepIdx % 3) - 1) * 0.28,
      );
    }

    if (
      this.stringsBus &&
      (prof.flavor === "glass-minimal" || this.tension01 > 0.52) &&
      (stepInBar === 0 || stepInBar === 3 || stepInBar === 6)
    ) {
      const spiccAmp =
        prof.flavor === "glass-minimal"
          ? 0.12
          : 0.07 + (this.tension01 - 0.52) * 0.22;
      playSpiccato(
        this,
        this.stringsBus,
        rootHz * (stepInBar === 6 ? 1.5 : 1.0),
        t,
        spiccAmp,
      );
    }

    if (this.guitarBassBus && prof.guitarLevel > 0.05 && [0, 2, 3, 5, 6].includes(stepInBar)) {
      playChorusGuitar(this, this.guitarBassBus, leadHz * 0.5, t, prof.guitarLevel * 0.22);
    }

    if (this.guitarBassBus && prof.bassPulseLevel > 0.05) {
      const accent = isBarStart || stepInBar === 4 ? 1.15 : 0.82;
      playBassPulse(this, this.guitarBassBus, rootHz * 0.5, t, prof.bassPulseLevel * 0.24 * accent);
    }

    if (this.guitarBassBus && prof.drumLevel > 0.05) {
      playAnalogDrumStep(this, this.guitarBassBus, stepInBar, t, prof.drumLevel);
    }
  }

  update(act: ActId, tension01 = 0.25, dilationFactor = 1): void {
    const actChanged = this.currentAct !== act;
    this.currentAct = act;
    this.tension01 = Math.max(0, Math.min(1, tension01));
    this.clockIntervalSec = Math.max(
      0.75,
      Math.min(3.2, 0.75 + Math.log10(Math.max(1, dilationFactor)) * 0.32),
    );

    if (!this.enabled || !this.audioCtx || !this.organFilter || !this.organGain) {
      return;
    }

    if (actChanged && this.theme === "auto") {
      this.applyProfileImmediate(true);
    } else {
      const prof = this.activeProfile();
      const now = this.audioCtx.currentTime;
      this.organFilter.frequency.setTargetAtTime(
        prof.cutoffBase + this.tension01 * 640,
        now,
        0.55,
      );
    }
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    if (!this.enabled || !this.audioCtx || !this.clockFxBus || document.hidden) return;
    const now = this.audioCtx.currentTime;

    if (kind === "braaam") {
      if (this.brassBus) {
        playBraaam(this, this.brassBus, this.activeProfile().bars[0], now, 0.38);
      }
      return;
    }

    if (kind === "radio") {
      const osc = this.audioCtx.createOscillator();
      const g = this.audioCtx.createGain();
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
      const osc = this.audioCtx.createOscillator();
      const g = this.audioCtx.createGain();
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

    if (this.pianoBus) {
      for (const freq of [440, 659.25]) {
        playFeltPiano(this, this.pianoBus, freq, now, 0.2, 0);
      }
    }
  }

  dispose(): void {
    this.enabled = false;
    this.stepCount = 0;
    this.nextNoteTime = 0;
    this.nextClockTime = 0;
    this.stopScheduler();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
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
    __ephemerisAudioDiag?: () => AudioDiagnostics;
    __konturAudioDiag?: () => AudioDiagnostics;
  }
}

if (typeof window !== "undefined") {
  const diag = () => cosmicAudio.getDiagnostics();
  window.__ephemerisAudioDiag = diag;
  window.__konturAudioDiag = diag;
}
