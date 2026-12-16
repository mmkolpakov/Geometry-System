/**
 * Procedural 6-Track Web Audio Synthesizer & Mastering Chain for Ephemeris v8.0.
 * Features dual-slot instant crossfade track switching, proper AudioContext.resume() chaining,
 * stereo ping-pong tape delay, warmth EQ -> compressor -> brickwall limiter mastering,
 * and active-voice shutdown hooks exposing `window.__ephemerisAudioDiag`.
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
  playSingingLead,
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

interface TrackSlot {
  master: GainNode;
  brassBus: GainNode;
  stringsBus: GainNode;
  pianoBus: GainNode;
  guitarBassBus: GainNode;
  leadBellBus: GainNode;
  drumBus: GainNode;
  organTap: GainNode;
  stopFns: Set<() => void>;
  cleanupTimer: number | null;
}

const MAX_ACTIVE_VOICES = 36;

export class CosmicAudioEngine implements VoiceHost {
  ctx!: AudioContext;
  pinkNoiseBuffer: AudioBuffer | null = null;
  brassDriveCurve: Float32Array<ArrayBuffer> | null = null;

  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Float32Array<ArrayBuffer> | null = null;

  private clockFxBus: GainNode | null = null;

  private trackSlots: [TrackSlot, TrackSlot] | null = null;
  private activeSlotIdx: 0 | 1 = 0;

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
  private prevLeadHz = 0;
  private switchEpoch = 0;

  private targetGain(): number {
    if (!this.enabled || document.hidden) {
      return 0.0001;
    }
    return Math.max(0.0001, Math.pow(this.volume, 1.32) * 0.78);
  }

  private activeProfile(): MotifProfile {
    if (this.theme !== "auto") {
      return THEME_MOTIFS[this.theme];
    }
    return ACT_MOTIFS[this.currentAct];
  }

  private activeSlot(): TrackSlot | null {
    return this.trackSlots ? this.trackSlots[this.activeSlotIdx] : null;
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
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.12);
    } else {
      if (this.audioCtx.state === "suspended") {
        void this.audioCtx.resume().then(() => {
          if (!this.enabled || document.hidden || !this.audioCtx || !this.masterGain) return;
          this.fadeMasterIn();
          this.startScheduler();
        });
      }
      this.nextNoteTime = now + 0.025;
      this.nextClockTime = now + 0.05;
      this.fadeMasterIn();
      this.startScheduler();
    }
  };

  private fadeMasterIn(): void {
    if (!this.audioCtx || !this.masterGain || !this.enabled || document.hidden) return;
    const now = this.audioCtx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.002, this.masterGain.gain.value), now);
    this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.14);
  }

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
      const ctx = this.audioCtx;
      if (!ctx) return;

      if (ctx.state === "suspended") {
        void ctx.resume().then(() => {
          if (!this.enabled || this.audioCtx !== ctx || document.hidden) return;
          this.applyProfileImmediate(true, false);
          this.fadeMasterIn();
          this.startScheduler();
        });
      } else if (!document.hidden) {
        this.applyProfileImmediate(true, false);
        this.fadeMasterIn();
        this.startScheduler();
      }
    } else {
      if (this.masterGain && this.audioCtx) {
        const now = this.audioCtx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.06);
      }
      this.stopScheduler();
    }
  }

  setVolume(volume01: number): void {
    this.volume = Math.max(0, Math.min(1, volume01));
    if (this.audioCtx && this.masterGain && this.enabled && !document.hidden) {
      const now = this.audioCtx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.06);
    }
  }

  setTheme(theme: AudioThemeId): void {
    const changed = this.theme !== theme;
    this.theme = theme;
    if (!this.enabled) return;
    this.ensureInitialized();
    const ctx = this.audioCtx;
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().then(() => {
        if (!this.enabled || this.audioCtx !== ctx) return;
        this.applyProfileImmediate(true, changed);
        this.fadeMasterIn();
      });
    } else if (changed) {
      this.applyProfileImmediate(true, true);
    }
  }

  private swapTrackSlot(fadeSec = 0.035): void {
    if (!this.audioCtx || !this.trackSlots) return;
    const now = this.audioCtx.currentTime;
    const oldSlot = this.trackSlots[this.activeSlotIdx];
    const nextIdx: 0 | 1 = this.activeSlotIdx === 0 ? 1 : 0;
    const newSlot = this.trackSlots[nextIdx];
    const epoch = ++this.switchEpoch;

    if (oldSlot.cleanupTimer !== null) {
      window.clearTimeout(oldSlot.cleanupTimer);
      oldSlot.cleanupTimer = null;
    }

    oldSlot.master.gain.cancelScheduledValues(now);
    oldSlot.master.gain.setValueAtTime(Math.max(0.001, oldSlot.master.gain.value), now);
    oldSlot.master.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);

    oldSlot.organTap.gain.cancelScheduledValues(now);
    oldSlot.organTap.gain.setTargetAtTime(0.0001, now, 0.012);

    const fnsToStop = Array.from(oldSlot.stopFns);
    oldSlot.stopFns.clear();
    oldSlot.cleanupTimer = window.setTimeout(() => {
      oldSlot.cleanupTimer = null;
      for (const stop of fnsToStop) stop();
      if (this.switchEpoch === epoch) {
        oldSlot.master.gain.setValueAtTime(0.0001, this.audioCtx?.currentTime ?? 0);
      }
    }, Math.round(fadeSec * 1000) + 12);

    if (newSlot.cleanupTimer !== null) {
      window.clearTimeout(newSlot.cleanupTimer);
      newSlot.cleanupTimer = null;
    }
    newSlot.master.gain.cancelScheduledValues(now);
    newSlot.master.gain.setValueAtTime(0.001, now);
    newSlot.master.gain.exponentialRampToValueAtTime(1.0, now + fadeSec);

    newSlot.organTap.gain.cancelScheduledValues(now);
    newSlot.organTap.gain.setTargetAtTime(1.0, now, 0.018);

    this.activeSlotIdx = nextIdx;
  }

  private applyProfileImmediate(resetBar: boolean, crossfade: boolean): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const prof = this.activeProfile();
    const now = ctx.currentTime;

    if (crossfade) {
      this.swapTrackSlot(0.035);
    }

    if (resetBar) {
      this.stepCount = 0;
      this.prevLeadHz = 0;
      this.nextNoteTime = now + 0.015;
      this.nextClockTime = now + 0.04;
    }

    if (this.organOscA && this.organOscB && this.organSub && this.organFilter && this.organGain) {
      const barIdx = resetBar
        ? 0
        : Math.floor(this.stepCount / prof.meterSteps) % prof.bars.length;
      const rootHz = prof.bars[barIdx];
      this.organOscA.frequency.cancelScheduledValues(now);
      this.organOscB.frequency.cancelScheduledValues(now);
      this.organSub.frequency.cancelScheduledValues(now);
      this.organFilter.frequency.cancelScheduledValues(now);
      this.organGain.gain.cancelScheduledValues(now);

      this.organOscA.frequency.setTargetAtTime(rootHz, now, 0.025);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, now, 0.025);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, now, 0.025);
      this.organFilter.frequency.setTargetAtTime(
        prof.cutoffBase + this.tension01 * 640,
        now,
        0.04,
      );
      const organTarget =
        prof.organLevel > 0.01
          ? prof.organLevel * (0.48 + this.tension01 * 0.25)
          : 0.0001;
      this.organGain.gain.setTargetAtTime(organTarget, now, 0.025);
    }

    if (this.enabled && !document.hidden && resetBar) {
      this.scheduleStepAt(now + 0.015);
      this.nextNoteTime = now + 0.015 + prof.stepMs / 1000;
      this.startScheduler();
    }
  }

  private buildTrackSlot(
    ctx: AudioContext,
    drySumBus: GainNode,
    wetSendBus: GainNode,
    tapeDelaySendBus: GainNode,
    organGainNode: GainNode,
    initialGain: number,
  ): TrackSlot {
    const master = ctx.createGain();
    master.gain.value = initialGain;

    const wetMaster = ctx.createGain();
    wetMaster.gain.value = initialGain;
    wetMaster.connect(wetSendBus);

    const delayMaster = ctx.createGain();
    delayMaster.gain.value = initialGain;
    delayMaster.connect(tapeDelaySendBus);

    master.connect(drySumBus);

    const makeStem = (dryAmt: number, wetAmt: number, delayAmt = 0): GainNode => {
      const bus = ctx.createGain();
      const d = ctx.createGain();
      const w = ctx.createGain();
      d.gain.value = dryAmt;
      w.gain.value = wetAmt;
      bus.connect(d);
      bus.connect(w);
      d.connect(master);
      w.connect(wetMaster);
      if (delayAmt > 0) {
        const dl = ctx.createGain();
        dl.gain.value = delayAmt;
        bus.connect(dl);
        dl.connect(delayMaster);
      }
      return bus;
    };

    const organTap = ctx.createGain();
    organTap.gain.value = initialGain;
    organGainNode.connect(organTap);
    const organStem = makeStem(0.74, 0.68, 0.0);
    organTap.connect(organStem);

    // Synchronize wetMaster/delayMaster gain automation with slot.master cleanly
    const origMaster = master;
    const slotProxyMaster = new Proxy(origMaster, {
      get(target, prop, receiver) {
        if (prop === "gain") {
          const g = target.gain;
          return {
            get value() {
              return g.value;
            },
            set value(v: number) {
              g.value = v;
              wetMaster.gain.value = v;
              delayMaster.gain.value = v;
            },
            cancelScheduledValues(t: number) {
              g.cancelScheduledValues(t);
              wetMaster.gain.cancelScheduledValues(t);
              delayMaster.gain.cancelScheduledValues(t);
            },
            setValueAtTime(v: number, t: number) {
              g.setValueAtTime(v, t);
              wetMaster.gain.setValueAtTime(v, t);
              delayMaster.gain.setValueAtTime(v, t);
            },
            setTargetAtTime(v: number, t: number, tc: number) {
              g.setTargetAtTime(v, t, tc);
              wetMaster.gain.setTargetAtTime(v, t, tc);
              delayMaster.gain.setTargetAtTime(v, t, tc);
            },
            exponentialRampToValueAtTime(v: number, t: number) {
              g.exponentialRampToValueAtTime(v, t);
              wetMaster.gain.exponentialRampToValueAtTime(v, t);
              delayMaster.gain.exponentialRampToValueAtTime(v, t);
            },
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    return {
      master: slotProxyMaster,
      brassBus: makeStem(0.78, 0.58, 0.14),
      stringsBus: makeStem(0.62, 0.82, 0.08),
      pianoBus: makeStem(0.7, 0.72, 0.22),
      guitarBassBus: makeStem(0.86, 0.36, 0.24),
      leadBellBus: makeStem(0.74, 0.56, 0.38),
      drumBus: makeStem(0.92, 0.12, 0.0),
      organTap,
      stopFns: new Set(),
      cleanupTimer: null,
    };
  }

  private ensureInitialized(): void {
    if (this.audioCtx || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();

    // Warmth mastering EQ -> gentle compressor -> brickwall soft-clip limiter -> analyser
    const warmthShelf = ctx.createBiquadFilter();
    warmthShelf.type = "lowshelf";
    warmthShelf.frequency.value = 140;
    warmthShelf.gain.value = 2.5;

    const mudCut = ctx.createBiquadFilter();
    mudCut.type = "peaking";
    mudCut.frequency.value = 280;
    mudCut.Q.value = 1.2;
    mudCut.gain.value = -1.5;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -15;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.6;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.22;

    const softClip = ctx.createWaveShaper();
    softClip.curve = createSoftClipCurve(1.28);
    softClip.oversample = "2x";

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const analyserBins = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const drySumBus = ctx.createGain();
    drySumBus.gain.value = 0.88;

    const wetSendBus = ctx.createGain();
    wetSendBus.gain.value = 0.68;

    const convolver = ctx.createConvolver();
    convolver.buffer = createCathedralImpulse(ctx, 4.2);
    const wetHPF = ctx.createBiquadFilter();
    wetHPF.type = "highpass";
    wetHPF.frequency.value = 120;

    drySumBus.connect(masterGain);
    wetSendBus.connect(convolver);
    convolver.connect(wetHPF);
    wetHPF.connect(masterGain);

    // Stereo ping-pong tape delay (310ms L / 465ms R, LP 1900Hz, feedback 0.24)
    const tapeDelaySendBus = ctx.createGain();
    tapeDelaySendBus.gain.value = 0.55;
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.31;
    delayR.delayTime.value = 0.465;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 1900;
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.24;
    fbR.gain.value = 0.24;
    const panDelayL = ctx.createStereoPanner();
    const panDelayR = ctx.createStereoPanner();
    panDelayL.pan.value = -0.62;
    panDelayR.pan.value = 0.62;

    tapeDelaySendBus.connect(delayL);
    delayL.connect(delayLp);
    delayLp.connect(panDelayL);
    panDelayL.connect(masterGain);
    delayLp.connect(fbR);
    fbR.connect(delayR);
    delayR.connect(panDelayR);
    panDelayR.connect(masterGain);
    delayR.connect(fbL);
    fbL.connect(delayL);

    masterGain.connect(warmthShelf);
    warmthShelf.connect(mudCut);
    mudCut.connect(compressor);
    compressor.connect(softClip);
    softClip.connect(analyser);
    analyser.connect(ctx.destination);

    // Clock FX bus (dry/wet directly into master)
    const clockFxBus = ctx.createGain();
    const clockDry = ctx.createGain();
    const clockWet = ctx.createGain();
    clockDry.gain.value = 0.84;
    clockWet.gain.value = 0.44;
    clockFxBus.connect(clockDry);
    clockFxBus.connect(clockWet);
    clockDry.connect(drySumBus);
    clockWet.connect(wetSendBus);

    // Continuous organ voice feeding active TrackSlot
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
    organGain.gain.value = prof.organLevel > 0.01 ? prof.organLevel * 0.55 : 0.0001;
    organFilter.connect(organGain);

    organOscA.start();
    organOscB.start();
    organSub.start();
    organDriftLfo.start();

    const slot0 = this.buildTrackSlot(
      ctx,
      drySumBus,
      wetSendBus,
      tapeDelaySendBus,
      organGain,
      1.0,
    );
    const slot1 = this.buildTrackSlot(
      ctx,
      drySumBus,
      wetSendBus,
      tapeDelaySendBus,
      organGain,
      0.0001,
    );

    document.addEventListener("visibilitychange", this.onVisibilityChange);

    this.audioCtx = ctx;
    this.ctx = ctx;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.analyserBins = analyserBins;
    this.clockFxBus = clockFxBus;
    this.trackSlots = [slot0, slot1];
    this.activeSlotIdx = 0;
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
      this.nextNoteTime = this.audioCtx.currentTime + 0.025;
    }
    this.schedulerTimer = window.setInterval(() => {
      if (!this.enabled || document.hidden || !this.audioCtx) return;
      const now = this.audioCtx.currentTime;
      if (this.nextNoteTime < now - 0.15) {
        this.nextNoteTime = now + 0.02;
      }
      if (this.nextClockTime < now - 0.15) {
        this.nextClockTime = now + 0.04;
      }
      const horizon = now + 0.12;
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
    }, 40);
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  acquireVoice(onForceStop?: () => void): boolean {
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return false;
    this.activeVoices++;
    const slot = this.activeSlot();
    if (onForceStop && slot) {
      slot.stopFns.add(onForceStop);
    }
    return true;
  }

  releaseVoice = (onForceStop?: () => void): void => {
    this.activeVoices = Math.max(0, this.activeVoices - 1);
    if (onForceStop && this.trackSlots) {
      this.trackSlots[0].stopFns.delete(onForceStop);
      this.trackSlots[1].stopFns.delete(onForceStop);
    }
  };

  private scheduleStepAt(t: number): void {
    const slot = this.activeSlot();
    if (
      !this.audioCtx ||
      !slot ||
      !this.organOscA ||
      !this.organOscB ||
      !this.organSub ||
      !this.organGain
    ) {
      return;
    }

    const prof = this.activeProfile();
    const stepsPerBar = prof.meterSteps;
    const barNumber = Math.floor(this.stepCount / stepsPerBar);
    const barIdx = barNumber % prof.bars.length;
    const row = prof.pattern[barIdx];
    const stepInBar = this.stepCount % row.length;
    const isBarStart = stepInBar === 0;
    const stepIdx = this.stepCount++;

    const rootHz = prof.bars[barIdx];
    const third = prof.thirdRatios[barIdx] ?? 1.2;

    if (isBarStart) {
      this.organOscA.frequency.setTargetAtTime(rootHz, t, 0.35);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, t, 0.35);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, t, 0.35);
      const organTarget =
        prof.organLevel > 0.01
          ? prof.organLevel * (0.48 + this.tension01 * 0.25)
          : 0.0001;
      this.organGain.gain.setTargetAtTime(organTarget, t, 0.28);

      if (prof.stringsLevel > 0.08 && barNumber % 2 === 0) {
        playStringsChord(
          this,
          slot.stringsBus,
          rootHz * 2,
          third,
          this.tension01,
          t,
          prof.stringsLevel * 0.16,
        );
      }

      if (prof.cs80Level > 0.15) {
        playCs80BrassPad(this, slot.brassBus, rootHz * 2, third, t, prof.cs80Level * 0.15);
      }

      if (this.tension01 >= 0.72 && barIdx === 0 && prof.brassLevel > 0.12) {
        playBraaam(
          this,
          slot.brassBus,
          rootHz,
          t,
          prof.brassLevel * (0.34 + this.tension01 * 0.16),
        );
      }
    }

    const mult = row[stepInBar];
    const leadHz = rootHz * mult;

    if (prof.pianoLevel > 0.04) {
      playFeltPiano(
        this,
        slot.pianoBus,
        leadHz,
        t,
        prof.pianoLevel * 0.26,
        ((stepIdx % 5) - 2) * 0.16,
      );
    }

    if (prof.bellArpLevel > 0.05) {
      playGlassBellArp(
        this,
        slot.leadBellBus,
        leadHz * 2.0,
        t,
        prof.bellArpLevel * 0.18,
        ((stepIdx % 3) - 1) * 0.28,
      );
    }

    if (prof.leadLevel > 0.08 && (stepInBar === 0 || stepInBar === 3 || stepInBar === 5)) {
      const melodyHz = leadHz * (prof.flavor === "kino-pulse" ? 1.0 : 2.0);
      playSingingLead(
        this,
        slot.leadBellBus,
        melodyHz,
        this.prevLeadHz || melodyHz * 0.96,
        t,
        (prof.stepMs / 1000) * 1.9,
        prof.leadLevel * 0.14,
        stepInBar === 3 ? -0.18 : 0.18,
      );
      this.prevLeadHz = melodyHz;
    }

    if (
      (prof.flavor === "glass-minimal" || this.tension01 > 0.52) &&
      prof.stringsLevel > 0.12 &&
      (stepInBar === 0 || stepInBar === 3 || stepInBar === 6)
    ) {
      const spiccAmp =
        prof.flavor === "glass-minimal"
          ? 0.12
          : 0.07 + (this.tension01 - 0.52) * 0.22;
      playSpiccato(this, slot.stringsBus, rootHz * (stepInBar === 6 ? 1.5 : 1.0), t, spiccAmp);
    }

    if (prof.guitarLevel > 0.05 && [0, 2, 3, 5, 6].includes(stepInBar)) {
      playChorusGuitar(this, slot.guitarBassBus, leadHz * 0.5, t, prof.guitarLevel * 0.24);
    }

    if (prof.bassPulseLevel > 0.05) {
      const accent = isBarStart || stepInBar === 4 ? 1.15 : 0.82;
      playBassPulse(
        this,
        slot.guitarBassBus,
        rootHz * 0.5,
        t,
        prof.bassPulseLevel * 0.24 * accent,
      );
    }

    if (prof.drumLevel > 0.05 && prof.drumStyle !== "none") {
      playAnalogDrumStep(this, slot.drumBus, stepInBar, t, prof.drumLevel, prof.drumStyle);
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
      this.applyProfileImmediate(true, true);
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
    const slot = this.activeSlot();
    if (!this.enabled || !this.audioCtx || !this.clockFxBus || document.hidden) return;
    const now = this.audioCtx.currentTime;

    if (kind === "braaam") {
      if (slot) {
        playBraaam(this, slot.brassBus, this.activeProfile().bars[0], now, 0.38);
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

    if (slot) {
      for (const freq of [440, 659.25]) {
        playFeltPiano(this, slot.pianoBus, freq, now, 0.2, 0);
      }
    }
  }

  dispose(): void {
    this.enabled = false;
    this.stepCount = 0;
    this.prevLeadHz = 0;
    this.nextNoteTime = 0;
    this.nextClockTime = 0;
    this.stopScheduler();
    if (this.trackSlots) {
      for (const slot of this.trackSlots) {
        if (slot.cleanupTimer !== null) {
          window.clearTimeout(slot.cleanupTimer);
          slot.cleanupTimer = null;
        }
        for (const stop of slot.stopFns) stop();
        slot.stopFns.clear();
      }
      this.trackSlots = null;
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
      this.masterGain = null;
      this.analyser = null;
      this.analyserBins = null;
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
