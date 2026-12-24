import type { ActId, AudioThemeId } from "../state/observatoryStore";
import {
  ACT_MOTIFS,
  THEME_MOTIFS,
  type AudioTrackId,
  type MotifProfile,
  type MusicFlavor,
} from "./audio/motifs";
import { getAudioSampleBank } from "./audio/samples";
import {
  getConcertScore,
  getConcertSection,
  getSectionDynamicMultiplier,
  humanizeStepSec,
  midiToHz,
  type MelodyNote,
} from "./audio/scores";
import {
  CategoryVoicePool,
  SustainedEnsemblePool,
  playBraaam,
  playChorusGuitarSample,
  playClockTickSample,
  playDrumTokenSample,
  playFeltPianoSample,
  playGlassBellSample,
  playPickBassSample,
  playSpiccatoSample,
  type VoiceHost,
  type VoicePriority,
} from "./audio/voices";
import { getAudioWaveBank, type AudioWaveBank } from "./audio/waves";

export type PulseSoundKind =
  | "radio"
  | "chirp"
  | "chime"
  | "braaam"
  | "vacuum-silence"
  | "glass-crunch";

export interface AudioDiagnostics {
  enabled: boolean;
  state: string;
  volume: number;
  theme: AudioThemeId;
  activeTrack: string;
  bpm: number;
  stepCount: number;
  rms: number;
  source?: "studio" | "procedural";
}

export interface AudioNarrativeContext {
  act: ActId;
  era?: string;
  sunCount?: number;
  threeBodyChaos?: number;
  dropletAttack?: boolean;
  gravityWarp?: number;
  beta?: number;
  entropy?: number;
  curvature?: number;
  redCoastTransmitting?: boolean;
}

interface MixerStems {
  musicMixGain: GainNode;
  organBus: GainNode;
  stringsBus: GainNode;
  choirBus: GainNode;
  pianoBus: GainNode;
  leadBus: GainNode;
  celloBus: GainNode;
  guitarBus: GainNode;
  bassBus: GainNode;
  drumBus: GainNode;
  sfxBus: GainNode;
}

const MAX_ACTIVE_SFX = 18;
const MAX_CACHED_STUDIO_TRACKS = 3;

function cancelAndHoldParam(param: AudioParam, atTime: number): number {
  const held = Math.max(0.0001, param.value);
  try {
    const modern = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (typeof modern.cancelAndHoldAtTime === "function") {
      modern.cancelAndHoldAtTime(atTime);
      return Math.max(0.0001, param.value);
    }
  } catch {
    // Fallback below if browser rejects cancelAndHoldAtTime
  }
  try {
    param.cancelScheduledValues(atTime);
    param.setValueAtTime(held, atTime);
  } catch {
    // Ignore automation errors on closing contexts
  }
  return held;
}

function scheduleCosineFade(
  param: AudioParam,
  startVal: number,
  endVal: number,
  startTime: number,
  durationSec: number,
  segments = 6,
  equalPower = false,
): void {
  const dur = Math.max(0.015, durationSec);
  const s0 = Math.max(0.0001, startVal);
  const s1 = Math.max(0.0001, endVal);
  cancelAndHoldParam(param, startTime);
  param.setValueAtTime(s0, startTime);
  for (let i = 1; i <= segments; i++) {
    const u = i / segments;
    const w = equalPower
      ? s1 >= s0
        ? Math.sin(u * Math.PI * 0.5)
        : 1 - Math.cos(u * Math.PI * 0.5)
      : 0.5 - 0.5 * Math.cos(u * Math.PI);
    const val = Math.max(0.0001, s0 + (s1 - s0) * w);
    param.linearRampToValueAtTime(val, startTime + u * dur);
  }
}

const voiceDuckListeners = new Set<(ducked: boolean) => void>();

export function setGlobalVoiceDucking(ducked: boolean): void {
  for (const fn of voiceDuckListeners) fn(ducked);
}

export class CosmicAudioEngine implements VoiceHost {
  private audioCtx: AudioContext | null = null;
  ctx!: AudioContext;
  waveBank!: AudioWaveBank;
  brassDriveCurve: Float32Array<ArrayBuffer> | null = null;
  pinkNoiseBuffer: AudioBuffer | null = null;

  private masterGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Float32Array<ArrayBuffer> | null = null;
  private stems: MixerStems | null = null;
  private ensemblePool: SustainedEnsemblePool | null = null;
  private readonly oneShotPool = new CategoryVoicePool();

  private chorusLfo: OscillatorNode | null = null;
  private wetCutoffFilter: BiquadFilterNode | null = null;
  private studioMixGain: GainNode | null = null;
  private studioFilter: BiquadFilterNode | null = null;
  private readonly studioBuffers = new Map<MusicFlavor, AudioBuffer>();
  private readonly studioLoading = new Map<MusicFlavor, Promise<AudioBuffer | null>>();
  private activeStudioSource: AudioBufferSourceNode | null = null;
  private activeStudioGain: GainNode | null = null;
  private activeStudioFlavor: MusicFlavor | null = null;
  private studioRequestSeq = 0;
  private studioActive = false;

  private enabled = false;
  private volume = 0.52;
  private voiceDuckMultiplier = 1.0;
  private readonly onGlobalVoiceDuck = (ducked: boolean): void => {
    this.setVoiceDucking(ducked);
  };

  constructor() {
    voiceDuckListeners.add(this.onGlobalVoiceDuck);
  }
  private theme: AudioThemeId = "auto";
  private currentAct: AudioTrackId = "red-coast";
  private tension01 = 0.25;
  private clockIntervalSec = 0.9;
  private narrativeContext: AudioNarrativeContext | null = null;

  private schedulerTimer: number | null = null;
  private studioSilenceTimer: number | null = null;
  private disableTimer: number | null = null;
  private hideSuspendTimer: number | null = null;
  private nextNoteTime = 0;
  private nextClockTime = 0;
  private stepCount = 0;
  private activeSfxVoices = 0;
  private sfxStopFns = new Set<() => void>();
  private prevLeadHz = 0;
  private prevCounterHz = 0;
  private lastFilterHz = -1;
  private lastStudioFilterHz = -1;
  private gestureRecoveryArmed = false;

  private masterGainTarget(): number {
    return this.volume <= 0.001
      ? 0.0001
      : Math.pow(this.volume, 1.8) * 0.78;
  }

  setVoiceDucking(ducked: boolean): void {
    const next = ducked ? 0.22 : 1.0;
    if (Math.abs(this.voiceDuckMultiplier - next) < 1e-3) return;
    this.voiceDuckMultiplier = next;
    if (!this.audioCtx || !this.musicDuckGain || !this.enabled || document.hidden) return;
    const now = this.audioCtx.currentTime;
    cancelAndHoldParam(this.musicDuckGain.gain, now);
    this.musicDuckGain.gain.setTargetAtTime(next, now, ducked ? 0.09 : 0.18);
  }

  private tryResumeContext = (): void => {
    if (!this.audioCtx || !this.enabled || document.hidden) return;
    if (this.audioCtx.state === "running") {
      this.disarmGestureRecovery();
      return;
    }
    void this.audioCtx
      .resume()
      .then(() => {
        if (!this.enabled || !this.audioCtx || !this.masterGain || document.hidden) return;
        this.disarmGestureRecovery();
        const t = this.audioCtx.currentTime;
        cancelAndHoldParam(this.masterGain.gain, t);
        this.masterGain.gain.setTargetAtTime(this.masterGainTarget(), t, 0.05);
        if (this.musicDuckGain) {
          cancelAndHoldParam(this.musicDuckGain.gain, t);
          this.musicDuckGain.gain.setTargetAtTime(this.voiceDuckMultiplier, t, 0.08);
        }
        this.nextNoteTime = Math.max(t + 0.02, this.nextNoteTime);
        this.nextClockTime = Math.max(t + 0.03, this.nextClockTime);
        this.syncSchedulerState();
        if (!this.studioActive) {
          void this.switchStudioTrack(this.activeProfile().flavor, 0.35);
        }
      })
      .catch(() => {
        this.armGestureRecovery();
      });
  };

  private readonly onGestureRecover = () => {
    this.tryResumeContext();
  };

  private armGestureRecovery(): void {
    if (this.gestureRecoveryArmed || typeof window === "undefined") return;
    this.gestureRecoveryArmed = true;
    window.addEventListener("pointerdown", this.onGestureRecover, { passive: true });
    window.addEventListener("keydown", this.onGestureRecover, { passive: true });
  }

  private disarmGestureRecovery(): void {
    if (!this.gestureRecoveryArmed || typeof window === "undefined") return;
    this.gestureRecoveryArmed = false;
    window.removeEventListener("pointerdown", this.onGestureRecover);
    window.removeEventListener("keydown", this.onGestureRecover);
  }

  private readonly onStateChange = () => {
    if (!this.audioCtx || !this.enabled || document.hidden) return;
    if (this.audioCtx.state !== "running") {
      this.tryResumeContext();
    }
  };

  private readonly onFocusRecover = () => {
    if (this.enabled && !document.hidden) {
      this.tryResumeContext();
    }
  };

  private readonly onVisibilityChange = () => {
    if (!this.audioCtx || !this.enabled || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    if (document.hidden) {
      this.stopScheduler();
      this.stopStudioPlayback(0.02);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.015);
      if (this.hideSuspendTimer !== null) window.clearTimeout(this.hideSuspendTimer);
      this.hideSuspendTimer = window.setTimeout(() => {
        this.hideSuspendTimer = null;
        if (document.hidden && this.audioCtx) {
          void this.audioCtx.suspend().catch(() => {});
        }
      }, 65);
    } else {
      if (this.hideSuspendTimer !== null) {
        window.clearTimeout(this.hideSuspendTimer);
        this.hideSuspendTimer = null;
      }
      this.tryResumeContext();
    }
  };

  isEnabled(): boolean {
    return this.enabled;
  }

  canAcquireVoice = (priority: VoicePriority = "normal"): boolean => {
    const cap =
      priority === "critical"
        ? MAX_ACTIVE_SFX + 4
        : priority === "high"
          ? MAX_ACTIVE_SFX
          : MAX_ACTIVE_SFX - 4;
    return this.activeSfxVoices < cap;
  };

  acquireVoice(onForceStop?: () => void, priority: VoicePriority = "normal"): boolean {
    if (!this.canAcquireVoice(priority)) return false;
    this.activeSfxVoices++;
    if (onForceStop) this.sfxStopFns.add(onForceStop);
    return true;
  }

  releaseVoice = (onForceStop?: () => void): void => {
    this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    if (onForceStop) this.sfxStopFns.delete(onForceStop);
  };

  private activeProfile(): MotifProfile {
    if (this.theme !== "auto") {
      return THEME_MOTIFS[this.theme] ?? THEME_MOTIFS.interstellar;
    }
    return ACT_MOTIFS[this.currentAct] ?? ACT_MOTIFS["red-coast"];
  }

  getDiagnostics(): AudioDiagnostics {
    let rms = 0;
    if (this.analyser && this.analyserBins) {
      this.analyser.getFloatTimeDomainData(this.analyserBins);
      let sum = 0;
      for (let i = 0; i < this.analyserBins.length; i++) {
        const s = this.analyserBins[i];
        sum += s * s;
      }
      rms = Math.sqrt(sum / this.analyserBins.length);
    }
    const prof = this.activeProfile();
    const bpm = Math.round(30 / (prof.stepMs / 1000));
    return {
      enabled: this.enabled,
      state: this.audioCtx?.state ?? "uninitialized",
      volume: this.volume,
      theme: this.theme,
      activeTrack: this.theme === "auto" ? this.currentAct : this.theme,
      bpm,
      stepCount: this.stepCount,
      rms: Number(rms.toFixed(4)),
      source: this.studioActive ? "studio" : "procedural",
    };
  }

  toggleFromUserGesture(
    enabled: boolean,
    act: AudioTrackId,
    volume: number,
    theme: AudioThemeId = this.theme,
  ): void {
    this.enabled = enabled;
    this.currentAct = act;
    this.volume = Math.max(0, Math.min(1, volume));
    this.theme = theme;

    if (this.disableTimer !== null) {
      window.clearTimeout(this.disableTimer);
      this.disableTimer = null;
    }

    if (enabled) {
      this.ensureInitialized();
      if (!this.audioCtx || !this.masterGain) return;
      void this.audioCtx.resume().catch(() => {
        this.armGestureRecovery();
      });
      const now = this.audioCtx.currentTime;
      cancelAndHoldParam(this.masterGain.gain, now);
      this.masterGain.gain.setTargetAtTime(this.masterGainTarget(), now, 0.04);
      if (this.musicDuckGain) {
        cancelAndHoldParam(this.musicDuckGain.gain, now);
        this.musicDuckGain.gain.setTargetAtTime(this.voiceDuckMultiplier, now, 0.08);
      }
      this.applyProfileImmediate(true, false);
    } else if (this.audioCtx && this.masterGain) {
      this.disarmGestureRecovery();
      this.studioRequestSeq++;
      const now = this.audioCtx.currentTime;
      this.cancelStudioSilence();
      this.stopScheduler();
      this.stopStudioPlayback(0.04);
      cancelAndHoldParam(this.masterGain.gain, now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.016);
      this.disableTimer = window.setTimeout(() => {
        this.disableTimer = null;
        if (this.enabled || !this.audioCtx) return;
        const t = this.audioCtx.currentTime;
        this.oneShotPool.stopAll(t);
        this.ensemblePool?.silenceAll(t);
        for (const stop of Array.from(this.sfxStopFns)) stop();
        this.sfxStopFns.clear();
        this.activeSfxVoices = 0;
        if (this.audioCtx.state === "running") {
          void this.audioCtx.suspend().catch(() => {});
        }
      }, 120);
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.audioCtx || !this.masterGain || !this.enabled || document.hidden) return;
    const now = this.audioCtx.currentTime;
    cancelAndHoldParam(this.masterGain.gain, now);
    this.masterGain.gain.setTargetAtTime(this.masterGainTarget(), now, 0.05);
  }

  setTheme(theme: AudioThemeId): void {
    const changed = this.theme !== theme;
    this.theme = theme;
    if (!changed || !this.enabled || !this.audioCtx) return;
    this.tryResumeContext();
    this.applyProfileImmediate(true, true);
  }

  private applyProfileImmediate(resetBar: boolean, crossfade: boolean): void {
    const ctx = this.audioCtx;
    const stems = this.stems;
    if (!ctx || !stems) return;
    const prof = this.activeProfile();
    const now = ctx.currentTime;
    const hasCachedStudio = this.studioBuffers.has(prof.flavor);

    if (crossfade && !hasCachedStudio) {
      this.oneShotPool.stopAll(now);
      this.ensemblePool?.silenceAll(now);
    }

    if (this.wetCutoffFilter) {
      const targetHz = prof.cutoffBase + this.tension01 * 720;
      this.lastFilterHz = targetHz;
      this.wetCutoffFilter.frequency.cancelScheduledValues(now);
      this.wetCutoffFilter.frequency.setTargetAtTime(targetHz, now, 0.04);
    }

    if (resetBar) {
      this.stepCount = 0;
      this.prevLeadHz = 0;
      this.prevCounterHz = 0;
      const startAt = crossfade ? now + 0.036 : now + 0.015;
      this.nextNoteTime = startAt;
      this.nextClockTime = startAt + 0.025;
      if (this.enabled && !document.hidden) {
        if (!hasCachedStudio && !this.activeStudioSource) {
          this.studioActive = false;
          cancelAndHoldParam(stems.musicMixGain.gain, now);
          stems.musicMixGain.gain.setTargetAtTime(0.68, now, 0.025);
          try {
            this.scheduleStepAt(startAt);
          } catch (err) {
            console.warn("[audio] step schedule error:", err);
          }
        } else {
          this.stepCount = 1;
        }
        this.nextNoteTime = startAt + prof.stepMs / 1000;
        this.syncSchedulerState();
        void this.switchStudioTrack(prof.flavor, crossfade ? 0.65 : 0.35);
      }
    }
  }

  private ensureInitialized(): void {
    if (this.audioCtx || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const waveBank = getAudioWaveBank(ctx);
    // Warm up procedural multisample buffers (piano, celesta, Karplus-Strong guitar, bass, drums, tick)
    getAudioSampleBank(ctx);

    // Separate procedural synth EQ/compressor from pre-mastered studio MP3 path
    const warmthShelf = ctx.createBiquadFilter();
    warmthShelf.type = "lowshelf";
    warmthShelf.frequency.value = 135;
    warmthShelf.gain.value = 1.0;

    const mudCut = ctx.createBiquadFilter();
    mudCut.type = "peaking";
    mudCut.frequency.value = 285;
    mudCut.Q.value = 1.25;
    mudCut.gain.value = -1.5;

    const airLift = ctx.createBiquadFilter();
    airLift.type = "highshelf";
    airLift.frequency.value = 6800;
    airLift.gain.value = 0.8;

    const procCompressor = ctx.createDynamicsCompressor();
    procCompressor.threshold.value = -12;
    procCompressor.knee.value = 18;
    procCompressor.ratio.value = 1.6;
    procCompressor.attack.value = 0.035;
    procCompressor.release.value = 0.35;

    // Transparent master safety limiter (replaces un-oversampled WaveShaper distortion)
    const safetyLimiter = ctx.createDynamicsCompressor();
    safetyLimiter.threshold.value = -1.5;
    safetyLimiter.knee.value = 4;
    safetyLimiter.ratio.value = 10;
    safetyLimiter.attack.value = 0.005;
    safetyLimiter.release.value = 0.24;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const analyserBins = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = this.voiceDuckMultiplier;

    const musicMixGain = ctx.createGain();
    musicMixGain.gain.value = 1.0;

    // Pre-mastered concert-hall MP3 studio stem bus -> clean linear path to masterGain
    const studioMixGain = ctx.createGain();
    studioMixGain.gain.value = 0.76;
    const studioFilter = ctx.createBiquadFilter();
    studioFilter.type = "lowpass";
    studioFilter.frequency.value = 16500;
    studioFilter.Q.value = 0.55;
    studioMixGain.connect(studioFilter);
    studioFilter.connect(musicDuckGain);

    const drySumBus = ctx.createGain();
    drySumBus.gain.value = 0.9;
    drySumBus.connect(musicMixGain);
    musicMixGain.connect(warmthShelf);
    warmthShelf.connect(mudCut);
    mudCut.connect(airLift);
    airLift.connect(procCompressor);
    procCompressor.connect(musicDuckGain);
    musicDuckGain.connect(masterGain);

    // Single crisp Cathedral ConvolverNode (1.55s stereo diffused tail)
    const wetSendBus = ctx.createGain();
    wetSendBus.gain.value = 0.64;
    const convolver = ctx.createConvolver();
    convolver.buffer = waveBank.cathedralImpulse;
    const wetHPF = ctx.createBiquadFilter();
    wetHPF.type = "highpass";
    wetHPF.frequency.value = 135;
    const wetLPF = ctx.createBiquadFilter();
    wetLPF.type = "lowpass";
    wetLPF.frequency.value = 2600;
    wetSendBus.connect(convolver);
    convolver.connect(wetHPF);
    wetHPF.connect(wetLPF);
    wetLPF.connect(musicMixGain);

    // Shared BBD Stereo Chorus for Analog Strings & Post-Punk Strat Guitar
    const chorusSendBus = ctx.createGain();
    chorusSendBus.gain.value = 1.0;
    const gDelayL = ctx.createDelay(0.05);
    const gDelayR = ctx.createDelay(0.05);
    gDelayL.delayTime.value = 0.014;
    gDelayR.delayTime.value = 0.021;
    const gPanL = ctx.createStereoPanner();
    const gPanR = ctx.createStereoPanner();
    gPanL.pan.value = -0.68;
    gPanR.pan.value = 0.68;
    const chorusLfo = ctx.createOscillator();
    chorusLfo.frequency.value = 0.48;
    const gDepthL = ctx.createGain();
    const gDepthR = ctx.createGain();
    gDepthL.gain.value = 0.0036;
    gDepthR.gain.value = -0.0036;
    chorusLfo.connect(gDepthL);
    chorusLfo.connect(gDepthR);
    gDepthL.connect(gDelayL.delayTime);
    gDepthR.connect(gDelayR.delayTime);
    chorusLfo.start();
    chorusSendBus.connect(gDelayL);
    chorusSendBus.connect(gDelayR);
    gDelayL.connect(gPanL);
    gDelayR.connect(gPanR);
    gPanL.connect(musicMixGain);
    gPanR.connect(musicMixGain);

    // Warm ping-pong tape delay for atmospheric depth
    const tapeDelaySendBus = ctx.createGain();
    tapeDelaySendBus.gain.value = 0.46;
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.31;
    delayR.delayTime.value = 0.465;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 1950;
    const fbL = ctx.createGain();
    const delayRIn = ctx.createGain();
    fbL.gain.value = 0.24;
    delayRIn.gain.value = 0.88;
    const panDelayL = ctx.createStereoPanner();
    const panDelayR = ctx.createStereoPanner();
    panDelayL.pan.value = -0.62;
    panDelayR.pan.value = 0.62;

    tapeDelaySendBus.connect(delayL);
    delayL.connect(delayLp);
    delayLp.connect(panDelayL);
    panDelayL.connect(musicMixGain);
    delayLp.connect(delayRIn);
    delayRIn.connect(delayR);
    delayR.connect(panDelayR);
    panDelayR.connect(musicMixGain);
    delayR.connect(fbL);
    fbL.connect(delayL);

    masterGain.connect(safetyLimiter);
    safetyLimiter.connect(analyser);
    analyser.connect(ctx.destination);

    const makeStem = (dryAmt: number, wetAmt: number, delayAmt = 0, chorusAmt = 0): GainNode => {
      const bus = ctx.createGain();
      const d = ctx.createGain();
      d.gain.value = dryAmt;
      bus.connect(d);
      d.connect(drySumBus);
      if (wetAmt > 0) {
        const w = ctx.createGain();
        w.gain.value = wetAmt;
        bus.connect(w);
        w.connect(wetSendBus);
      }
      if (delayAmt > 0) {
        const dl = ctx.createGain();
        dl.gain.value = delayAmt;
        bus.connect(dl);
        dl.connect(tapeDelaySendBus);
      }
      if (chorusAmt > 0) {
        const ch = ctx.createGain();
        ch.gain.value = chorusAmt;
        bus.connect(ch);
        ch.connect(chorusSendBus);
      }
      return bus;
    };

    const sfxBus = ctx.createGain();
    const sfxDry = ctx.createGain();
    const sfxEcho = ctx.createDelay(0.5);
    const sfxEchoLp = ctx.createBiquadFilter();
    const sfxWet = ctx.createGain();
    sfxDry.gain.value = 0.90;
    sfxEcho.delayTime.value = 0.21;
    sfxEchoLp.type = "lowpass";
    sfxEchoLp.frequency.value = 2400;
    sfxWet.gain.value = 0.24;
    sfxBus.connect(sfxDry);
    sfxBus.connect(sfxEcho);
    sfxEcho.connect(sfxEchoLp);
    sfxEchoLp.connect(sfxWet);
    sfxDry.connect(masterGain);
    sfxWet.connect(masterGain);

    const stems: MixerStems = {
      musicMixGain,
      organBus: makeStem(0.76, 0.72),
      stringsBus: makeStem(0.62, 0.78, 0.08, 0.24),
      choirBus: makeStem(0.48, 0.88, 0.14),
      pianoBus: makeStem(0.78, 0.56, 0.22),
      leadBus: makeStem(0.78, 0.54, 0.34),
      celloBus: makeStem(0.84, 0.52, 0.08),
      guitarBus: makeStem(0.76, 0.36, 0.26, 0.58),
      bassBus: makeStem(0.95, 0.14),
      drumBus: makeStem(0.92, 0.16),
      sfxBus,
    };

    const ensemblePool = new SustainedEnsemblePool(ctx, waveBank, {
      organBus: stems.organBus,
      stringsBus: stems.stringsBus,
      brassBus: stems.leadBus,
      choirBus: stems.choirBus,
      leadBus: stems.leadBus,
      celloBus: stems.celloBus,
    });

    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("focus", this.onFocusRecover);
    ctx.addEventListener("statechange", this.onStateChange);

    this.audioCtx = ctx;
    this.ctx = ctx;
    this.waveBank = waveBank;
    this.brassDriveCurve = waveBank.brassDriveCurve;
    this.pinkNoiseBuffer = waveBank.pinkNoiseBuffer;
    this.masterGain = masterGain;
    this.musicDuckGain = musicDuckGain;
    this.analyser = analyser;
    this.analyserBins = analyserBins;
    this.stems = stems;
    this.ensemblePool = ensemblePool;
    this.chorusLfo = chorusLfo;
    this.wetCutoffFilter = wetLPF;
    this.studioMixGain = studioMixGain;
    this.studioFilter = studioFilter;
  }

  private touchStudioBuffer(flavor: MusicFlavor, decoded: AudioBuffer): void {
    this.studioBuffers.delete(flavor);
    this.studioBuffers.set(flavor, decoded);
    while (this.studioBuffers.size > MAX_CACHED_STUDIO_TRACKS) {
      let evicted = false;
      for (const key of this.studioBuffers.keys()) {
        if (key !== flavor && key !== this.activeStudioFlavor) {
          this.studioBuffers.delete(key);
          evicted = true;
          break;
        }
      }
      if (!evicted) break;
    }
  }

  private async loadStudioTrack(flavor: MusicFlavor): Promise<AudioBuffer | null> {
    const cached = this.studioBuffers.get(flavor);
    if (cached) {
      this.touchStudioBuffer(flavor, cached);
      return cached;
    }
    const inflight = this.studioLoading.get(flavor);
    if (inflight) return inflight;
    const ctx = this.audioCtx;
    if (!ctx) return null;

    const targetCtx = ctx;
    let task!: Promise<AudioBuffer | null>;
    task = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(`./audio/tracks/${flavor}.ogg`);
        if (!res.ok) return null;
        const raw = await res.arrayBuffer();
        if (this.audioCtx !== targetCtx) return null;
        const decoded = await targetCtx.decodeAudioData(raw);
        if (this.audioCtx !== targetCtx) return null;
        this.touchStudioBuffer(flavor, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        if (this.studioLoading.get(flavor) === task) {
          this.studioLoading.delete(flavor);
        }
      }
    })();

    this.studioLoading.set(flavor, task);
    return task;
  }

  private cancelStudioSilence(): void {
    if (this.studioSilenceTimer !== null) {
      window.clearTimeout(this.studioSilenceTimer);
      this.studioSilenceTimer = null;
    }
  }

  private stopStudioPlayback(fadeSec = 0.04): void {
    this.cancelStudioSilence();
    const ctx = this.audioCtx;
    const src = this.activeStudioSource;
    const g = this.activeStudioGain;
    this.activeStudioSource = null;
    this.activeStudioGain = null;
    this.activeStudioFlavor = null;
    this.studioActive = false;

    if (!src || !g || !ctx) return;
    const now = ctx.currentTime;
    try {
      const curGain = cancelAndHoldParam(g.gain, now);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // already disconnected
        }
      };
      if (fadeSec > 0.005) {
        scheduleCosineFade(g.gain, curGain, 0.0001, now, fadeSec, 6, true);
        src.stop(now + fadeSec + 0.03);
      } else {
        g.gain.setValueAtTime(0.0001, now);
        src.stop(now);
      }
    } catch {
      // already stopped
    }
  }

  private async switchStudioTrack(flavor: MusicFlavor, crossfadeSec: number): Promise<void> {
    const seq = ++this.studioRequestSeq;

    const activateBuffer = (buf: AudioBuffer, fadeSec: number): void => {
      const curCtx = this.audioCtx;
      const curStems = this.stems;
      if (!this.enabled || !curCtx || !curStems || !this.studioMixGain || document.hidden) return;
      if (seq !== this.studioRequestSeq) return;

      const t = curCtx.currentTime;
      if (this.activeStudioFlavor === flavor && this.activeStudioSource) {
        this.studioActive = true;
        cancelAndHoldParam(curStems.musicMixGain.gain, t);
        curStems.musicMixGain.gain.setTargetAtTime(0.0001, t, Math.max(0.05, fadeSec * 0.3));
        this.syncSchedulerState();
        return;
      }

      if (this.activeStudioSource) {
        this.stopStudioPlayback(fadeSec);
      }

      const src = curCtx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const g = curCtx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      scheduleCosineFade(g.gain, 0.0001, 1.0, t, Math.max(0.02, fadeSec), 8, true);

      src.connect(g);
      g.connect(this.studioMixGain);
      src.start(t);

      this.activeStudioSource = src;
      this.activeStudioGain = g;
      this.activeStudioFlavor = flavor;
      this.studioActive = true;

      // Smooth cosine fade-out for procedural Web Audio bridge, then silence ensemble voices & pause idle scheduler
      const fadeDur = Math.max(0.02, fadeSec);
      const procStart = cancelAndHoldParam(curStems.musicMixGain.gain, t);
      scheduleCosineFade(curStems.musicMixGain.gain, procStart, 0.0001, t, fadeDur, 8);
      this.cancelStudioSilence();
      const finishProceduralHandoff = () => {
        this.studioSilenceTimer = null;
        if (!this.enabled || !this.studioActive || !this.audioCtx) return;
        const nowDone = this.audioCtx.currentTime;
        this.ensemblePool?.silenceAll(nowDone);
        this.oneShotPool.stopAll(nowDone);
        this.syncSchedulerState();
      };
      if (fadeDur > 0.05 && typeof window !== "undefined") {
        this.studioSilenceTimer = window.setTimeout(
          finishProceduralHandoff,
          Math.round((fadeDur + 0.04) * 1000),
        );
      } else {
        finishProceduralHandoff();
      }
    };

    const cached = this.studioBuffers.get(flavor);
    if (cached) {
      this.touchStudioBuffer(flavor, cached);
      activateBuffer(cached, crossfadeSec);
      return;
    }

    // Keep outgoing studio track gliding while next MP3 decodes; fall back to procedural bridge on slow net (>450ms) or decode failure
    const activateProceduralBridge = (fadeOutSec: number, rampTau: number) => {
      if (seq !== this.studioRequestSeq || !this.enabled) return;
      this.cancelStudioSilence();
      if (this.activeStudioSource) {
        this.stopStudioPlayback(fadeOutSec);
      }
      this.studioActive = false;
      if (this.audioCtx && this.stems) {
        const t = this.audioCtx.currentTime;
        cancelAndHoldParam(this.stems.musicMixGain.gain, t);
        this.stems.musicMixGain.gain.setTargetAtTime(0.68, t, rampTau);
      }
      this.syncSchedulerState();
    };
    let fallbackTimer: number | null = null;
    if (!this.activeStudioSource) {
      activateProceduralBridge(0.18, 0.04);
    } else if (typeof window !== "undefined") {
      fallbackTimer = window.setTimeout(() => {
        fallbackTimer = null;
        activateProceduralBridge(0.28, 0.08);
      }, 450);
    }
    const decoded = await this.loadStudioTrack(flavor);
    if (fallbackTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(fallbackTimer);
    }
    if (seq !== this.studioRequestSeq || !this.enabled) return;
    if (decoded) {
      activateBuffer(decoded, 0.95);
    } else {
      activateProceduralBridge(0.28, 0.08);
    }
  }

  private needsLiveClock(): boolean {
    const prof = this.activeProfile();
    return (
      this.currentAct === "photoid-time" ||
      this.currentAct === "black-domain" ||
      (this.theme === "interstellar" && prof.flavor === "interstellar")
    );
  }

  private syncSchedulerState(): void {
    if (!this.enabled || !this.audioCtx || document.hidden) {
      this.stopScheduler();
      return;
    }
    if (!this.studioActive || this.studioSilenceTimer !== null || this.needsLiveClock()) {
      if (this.schedulerTimer === null) {
        this.startScheduler();
      }
    } else {
      this.stopScheduler();
    }
  }

  private startScheduler(): void {
    this.stopScheduler();
    if (!this.enabled || !this.audioCtx) return;
    if (this.nextNoteTime < this.audioCtx.currentTime) {
      this.nextNoteTime = this.audioCtx.currentTime + 0.025;
    }

    this.schedulerTimer = window.setInterval(() => {
      if (!this.enabled || document.hidden || !this.audioCtx) return;
      if (this.audioCtx.state !== "running") {
        this.tryResumeContext();
        return;
      }

      const prof = this.activeProfile();
      const playRelClock = this.needsLiveClock();

      // Pause idle 28ms interval immediately once studio crossfade finishes and no live clock ticks are needed
      if (this.studioActive && this.studioSilenceTimer === null && !playRelClock) {
        this.stopScheduler();
        return;
      }

      const now = this.audioCtx.currentTime;
      if (this.nextNoteTime < now - 0.35) {
        this.nextNoteTime = now + 0.02;
      }
      if (this.nextClockTime < now - 0.35) {
        this.nextClockTime = now + 0.04;
      }

      const horizon = now + 0.19;
      if (!this.studioActive || this.studioSilenceTimer !== null) {
        const stepDurSec = prof.stepMs / 1000;
        let stepsScheduled = 0;

        while (this.nextNoteTime < horizon && stepsScheduled < 2) {
          const scheduledT = Math.max(now + 0.008, this.nextNoteTime);
          // Advance BEFORE scheduling so a single bad note can never trap nextNoteTime in an error loop
          this.nextNoteTime = scheduledT + stepDurSec;
          stepsScheduled++;
          try {
            this.scheduleStepAt(scheduledT);
          } catch (err) {
            console.warn("[audio] scheduleStepAt error:", err);
          }
        }
      }

      if (playRelClock && this.stems) {
        let ticks = 0;
        while (this.nextClockTime < horizon && ticks < 2) {
          const tickT = Math.max(now + 0.008, this.nextClockTime);
          this.nextClockTime = tickT + this.clockIntervalSec;
          ticks++;
          const amp = this.currentAct === "photoid-time" ? 0.28 : 0.15;
          playClockTickSample(this.audioCtx, this.oneShotPool, this.stems.sfxBus, tickT, amp);
        }
      }
    }, 28);
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private triggerMelodyEvent(
    note: MelodyNote,
    prevHz: number,
    t: number,
    stepDurSec: number,
    baseAmp: number,
    isCounter: boolean,
  ): number {
    if (!this.ensemblePool || !this.stems) return prevHz;
    const hz = midiToHz(note.midi);
    const durSec = Math.max(0.3, note.durSteps * stepDurSec);
    const amp = Math.max(0.01, baseAmp * note.vel);
    const fromHz = note.glide ? prevHz : 0;
    const layer = note.layer ?? (isCounter ? "cello" : "lead");

    if (layer === "choir") {
      this.ensemblePool.triggerChoir([hz, hz * 1.498], t, durSec, amp);
    } else {
      this.ensemblePool.triggerSolo(layer, hz, fromHz, t, durSec, amp);
    }
    return hz;
  }

  private scheduleStepAt(rawT: number): void {
    const ctx = this.audioCtx;
    const stems = this.stems;
    const pool = this.ensemblePool;
    if (!ctx || !stems || !pool) return;

    const prof = this.activeProfile();
    const score = getConcertScore(
      this.currentAct,
      this.theme === "auto" ? undefined : this.theme,
    );
    const stepsPerBar = prof.meterSteps;
    const stepIdx = this.stepCount++;
    const barNumber = Math.floor(stepIdx / stepsPerBar);
    const stepInBar = stepIdx % stepsPerBar;
    const isBarStart = stepInBar === 0;

    const { barInForm, section, barInSection, sectionLength } = getConcertSection(barNumber);
    const bar = score.bars[barInForm];
    const stepDurSec = prof.stepMs / 1000;
    const barDurSec = stepDurSec * stepsPerBar;

    // Clamp ALL timestamps safely into the future to eliminate Web Audio past-event burst clumping
    const t =
      stepInBar === 0
        ? Math.max(ctx.currentTime + 0.008, rawT)
        : Math.max(ctx.currentTime + 0.008, rawT + humanizeStepSec(stepIdx));

    const dyn = getSectionDynamicMultiplier(
      section,
      barInSection,
      sectionLength,
      stepInBar,
      stepsPerBar,
      this.tension01,
    );

    const isQuietSection = section === "breakdown" || section === "coda";

    // === LANE 1: BAR DOWNBEAT SUSTAINED ENSEMBLE (ZERO NODE ALLOCATION!) ===
    if (isBarStart) {
      const chordHz = bar.chordVoicing.map((mNote) => midiToHz(mNote));

      if (prof.organLevel > 0.2 && !isQuietSection) {
        const reg =
          bar.organRegister ??
          (section === "climax"
            ? "cathedral"
            : section === "exposition" || section === "development"
              ? "full"
              : "foundation");
        const barHold = barInForm % 2 === 0 || section === "climax" ? barDurSec * 1.05 : barDurSec * 0.92;
        pool.triggerPipeOrgan(chordHz, t, barHold, prof.organLevel * 0.22 * dyn, reg);
      }

      if (prof.stringsLevel > 0.12 && !isQuietSection && (barInForm % 2 === 0 || section === "climax")) {
        const brassMix = Math.min(
          1,
          prof.cs80Level * 0.72 + (bar.enableBrassSwell ? 0.35 : 0) + (section === "climax" ? 0.25 : 0),
        );
        pool.triggerStringsAndBrass(
          chordHz,
          t,
          barDurSec * 1.9,
          (prof.stringsLevel * 0.16 + prof.cs80Level * 0.09) * dyn,
          brassMix,
        );
      }

      if (prof.choirLevel > 0.2 && (section === "development" || section === "climax")) {
        const choirPitches = chordHz.slice(1, 3);
        if (choirPitches.length > 0) {
          pool.triggerChoir(choirPitches, t, barDurSec * 1.5, prof.choirLevel * 0.12 * dyn);
        }
      }

      if (bar.celloSustain && prof.celloLevel > 0.15) {
        pool.triggerSolo("cello", midiToHz(bar.celloSustain), 0, t, barDurSec * 1.7, prof.celloLevel * 0.2 * dyn);
      }

      if (
        (this.tension01 >= 0.72 || section === "climax") &&
        barInSection === 0 &&
        prof.brassLevel > 0.18
      ) {
        playBraaam(
          this,
          stems.leadBus,
          midiToHz(bar.bassMidi),
          t,
          Math.max(0.08, prof.brassLevel * (0.28 + this.tension01 * 0.14)),
        );
      }
    }

    // === LANE 2: FELT PIANO + CRYSTAL CELESTA BELLS (PRE-RENDERED BUFFER SAMPLES) ===
    const pianoMidi = bar.ostinatoMidi[stepInBar % bar.ostinatoMidi.length] ?? null;
    if (pianoMidi !== null && prof.pianoLevel > 0.04) {
      const pianoAmp = prof.pianoLevel * 0.34 * dyn;
      playFeltPianoSample(
        ctx,
        this.oneShotPool,
        stems.pianoBus,
        midiToHz(pianoMidi),
        t,
        pianoAmp,
        ((stepIdx % 5) - 2) * 0.14,
      );
    }

    if (prof.bellArpLevel > 0.05 && !isQuietSection) {
      const bellArr = bar.bellMidi ?? bar.ostinatoMidi;
      const bellMidi = bellArr[stepInBar % bellArr.length] ?? null;
      const bellGate =
        bar.bellMidi !== undefined ||
        prof.flavor === "glass-minimal" ||
        prof.flavor === "solaris-80s" ||
        stepInBar % 2 === 0;
      if (bellMidi !== null && bellGate) {
        const pitchMidi = bar.bellMidi ? bellMidi : bellMidi + 12;
        playGlassBellSample(
          ctx,
          this.oneShotPool,
          stems.leadBus,
          midiToHz(pitchMidi),
          t,
          prof.bellArpLevel * 0.22 * dyn,
          ((stepIdx % 3) - 1) * 0.26,
        );
      }
    }

    // === LANE 3 & 4: INDEPENDENT CANTABILE MELODY & COUNTERPOINT ===
    const melCell = bar.melody[stepInBar % bar.melody.length] ?? null;
    if (melCell) {
      const layer = melCell.layer ?? "lead";
      const baseLevel =
        layer === "horn"
          ? prof.hornLevel
          : layer === "cello"
            ? prof.celloLevel
            : layer === "choir"
              ? prof.choirLevel
              : prof.leadLevel;
      if (baseLevel > 0.06) {
        this.prevLeadHz = this.triggerMelodyEvent(
          melCell,
          this.prevLeadHz,
          t,
          stepDurSec,
          baseLevel * 0.28 * dyn,
          false,
        );
      }
    }

    if (bar.counter && !isQuietSection) {
      const counterCell = bar.counter[stepInBar % bar.counter.length] ?? null;
      if (counterCell) {
        const layer = counterCell.layer ?? "cello";
        const baseLevel =
          layer === "choir" ? prof.choirLevel : layer === "horn" ? prof.hornLevel : prof.celloLevel;
        if (baseLevel > 0.06) {
          this.prevCounterHz = this.triggerMelodyEvent(
            counterCell,
            this.prevCounterHz,
            t,
            stepDurSec,
            baseLevel * 0.22 * dyn,
            true,
          );
        }
      }
    }

    // === LANE 5: SPICCATO + KARPLUS-STRONG GUITAR + PICK BASS + 80s DRUMS ===
    if (
      !isQuietSection &&
      (prof.flavor === "glass-minimal" || this.tension01 > 0.48 || section === "climax") &&
      prof.stringsLevel > 0.14 &&
      (stepInBar === 0 || stepInBar === 3 || stepInBar === 6)
    ) {
      const rawSpicc =
        (prof.flavor === "glass-minimal" ? 0.14 : 0.07 + Math.max(0, this.tension01 - 0.35) * 0.18) *
        dyn;
      const spiccAmp = Math.max(0.025, rawSpicc);
      const spiccMidi = bar.ostinatoMidi[stepInBar % bar.ostinatoMidi.length] ?? bar.rootMidi + 12;
      playSpiccatoSample(ctx, this.oneShotPool, stems.stringsBus, midiToHz(spiccMidi), t, spiccAmp);
    }

    if (prof.guitarLevel > 0.05 && bar.guitarMidi) {
      const gMidi = bar.guitarMidi[stepInBar % bar.guitarMidi.length] ?? null;
      if (gMidi !== null) {
        playChorusGuitarSample(
          ctx,
          this.oneShotPool,
          stems.guitarBus,
          midiToHz(gMidi),
          t,
          prof.guitarLevel * 0.34 * dyn,
          0.12,
        );
      }
    }

    if (prof.bassPulseLevel > 0.05 && (section !== "intro" || bar.bassPattern)) {
      const bMidi = bar.bassPattern
        ? bar.bassPattern[stepInBar % bar.bassPattern.length]
        : isBarStart || stepInBar === Math.floor(stepsPerBar / 2)
          ? bar.bassMidi
          : null;
      if (bMidi !== null && bMidi !== undefined) {
        const driveAccent = isBarStart || stepInBar === Math.floor(stepsPerBar / 2) ? 1.15 : 0.85;
        playPickBassSample(
          ctx,
          this.oneShotPool,
          stems.bassBus,
          midiToHz(bMidi),
          t,
          prof.bassPulseLevel * 0.34 * driveAccent * dyn,
        );
      }
    }

    if (prof.drumLevel > 0.05 && prof.drumStyle !== "none" && bar.drums) {
      const token = bar.drums[stepInBar % bar.drums.length] ?? ".";
      if (token !== ".") {
        playDrumTokenSample(
          ctx,
          this.oneShotPool,
          stems.drumBus,
          token,
          t,
          prof.drumLevel * 0.56 * dyn,
        );
      }
    }
  }

  update(
    act: ActId,
    tension01 = 0.25,
    dilationFactor = 1,
    context?: AudioNarrativeContext,
  ): void {
    const resolvedAct: AudioTrackId =
      context?.act === "photoid-time" && context.era === "black-domain" ? "black-domain" : act;
    const actChanged = this.currentAct !== resolvedAct;
    this.currentAct = resolvedAct;
    this.narrativeContext = context ?? null;
    this.tension01 = Math.max(0, Math.min(1, tension01));

    const prof = this.activeProfile();
    const beatSec =
      prof.flavor === "interstellar"
        ? 60 / 92
        : Math.max(0.55, (prof.stepMs * 2) / 1000);
    this.clockIntervalSec = Math.max(
      beatSec,
      Math.min(3.2, beatSec + Math.log10(Math.max(1, dilationFactor)) * 0.34),
    );

    if (!this.enabled || !this.audioCtx) return;
    if (this.audioCtx.state !== "running" && !document.hidden) {
      this.tryResumeContext();
    }

    const ctxInfo = this.narrativeContext;
    const betaNorm = Math.min(1.5, Math.abs(ctxInfo?.beta ?? 0));
    const entropyNorm = Math.max(0, Math.min(1, ctxInfo?.entropy ?? 0));
    const curvNorm = Math.min(1.5, Math.abs(ctxInfo?.curvature ?? 0));

    if (this.studioFilter) {
      const blackDomainDamp = this.currentAct === "black-domain" ? -7800 : 0;
      const entropyDamp = entropyNorm * entropyNorm * 9200;
      const physicsBoost = betaNorm * 1600 + curvNorm * 750 - entropyDamp + blackDomainDamp;
      const studioHz = Math.max(
        1800,
        Math.min(18000, 14400 + this.tension01 * 2800 + physicsBoost),
      );
      if (Math.abs(studioHz - this.lastStudioFilterHz) > 25) {
        this.lastStudioFilterHz = studioHz;
        const now = this.audioCtx.currentTime;
        cancelAndHoldParam(this.studioFilter.frequency, now);
        this.studioFilter.frequency.setTargetAtTime(studioHz, now, 0.35);
      }
    }

    if (actChanged && this.theme === "auto") {
      this.applyProfileImmediate(true, true);
    } else {
      if (actChanged) {
        this.syncSchedulerState();
      }
      if (this.wetCutoffFilter) {
        const chaosBrightness = ctxInfo?.threeBodyChaos
          ? ctxInfo.threeBodyChaos * 320
          : 0;
        const physicsWet = betaNorm * 420 + curvNorm * 240 - entropyNorm * 320;
        const targetHz = Math.max(
          380,
          Math.min(4600, prof.cutoffBase + this.tension01 * 720 + chaosBrightness + physicsWet),
        );
        if (Math.abs(targetHz - this.lastFilterHz) > 8) {
          this.lastFilterHz = targetHz;
          const now = this.audioCtx.currentTime;
          this.wetCutoffFilter.frequency.cancelScheduledValues(now);
          this.wetCutoffFilter.frequency.setTargetAtTime(targetHz, now, 0.35);
        }
      }
    }
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    const ctx = this.audioCtx;
    const stems = this.stems;
    if (!this.enabled || !ctx || !stems || document.hidden) return;
    const now = ctx.currentTime;

    if (kind === "vacuum-silence") {
      // Waterdrop (2015) / My Three-Body S3: 1.5s eerie vacuum silence dip before kinetic strike (0 KB asset).
      // Duck musicDuckGain (common bus downstream of both studioMixGain and procedural musicMixGain)
      // and restore to voiceDuckMultiplier so active Tomoko narration ducking is preserved.
      if (this.musicDuckGain) {
        try {
          cancelAndHoldParam(this.musicDuckGain.gain, now);
          this.musicDuckGain.gain.setTargetAtTime(0.04, now, 0.06);
          this.musicDuckGain.gain.setTargetAtTime(this.voiceDuckMultiplier, now + 1.55, 0.45);
        } catch {
          // ignore audio automation error on suspended context
        }
      }
      return;
    }

    if (kind === "glass-crunch") {
      // My Three-Body S4 Dual-Vector Foil: crisp procedural glass-crystalline crunch (0 KB asset)
      const dur = 0.42;
      const bufLen = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        const env = Math.pow(1 - i / bufLen, 2.2);
        const crackle = Math.random() > 0.86 ? (Math.random() * 2 - 1) * 1.4 : (Math.random() * 2 - 1) * 0.25;
        data[i] = crackle * env;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(3400, now);
      bp.frequency.exponentialRampToValueAtTime(6800, now + dur);
      bp.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(stems.sfxBus);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        g.disconnect();
      };
      src.start(now);
      return;
    }

    if (kind === "braaam") {
      const explicitFlavor = this.theme === "auto" ? undefined : this.theme;
      const bassMidi = getConcertScore(this.currentAct, explicitFlavor).bars[0].bassMidi;
      playBraaam(this, stems.sfxBus, midiToHz(bassMidi), now, 0.36);
      return;
    }

    if (kind === "radio" || kind === "chirp") {
      if (!this.canAcquireVoice("high")) return;
      let cleaned = false;
      const nodes: (OscillatorNode | GainNode)[] = [];
      const stopQuick = () => {
        if (cleaned) return;
        cleaned = true;
        this.releaseVoice(stopQuick);
        const cur = ctx.currentTime;
        for (const n of nodes) {
          try {
            if ("gain" in n) {
              n.gain.cancelScheduledValues(cur);
              n.gain.setTargetAtTime(0.0001, cur, 0.01);
            } else {
              n.stop(cur + 0.03);
            }
          } catch {
            // already stopped
          }
        }
      };
      if (!this.acquireVoice(stopQuick, "high")) return;

      const spawnTone = (
        type: OscillatorType,
        startOffset: number,
        dur: number,
        peak: number,
        setup: (osc: OscillatorNode, t0: number) => void,
        onDone?: () => void,
      ) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        nodes.push(osc, g);
        const t0 = now + startOffset;
        osc.type = type;
        setup(osc, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(stems.sfxBus);
        osc.onended = () => {
          osc.disconnect();
          g.disconnect();
          if (onDone) onDone();
        };
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      };

      const finish = () => {
        if (!cleaned) {
          cleaned = true;
          this.releaseVoice(stopQuick);
        }
      };

      if (kind === "radio") {
        // Click-free 2-pip Red Coast telemetry bell (separately enveloped pips + soft echo tap)
        const f0 = 587.33;
        spawnTone("sine", 0, 0.14, 0.12, (o, t0) => {
          o.frequency.setValueAtTime(f0, t0);
        });
        spawnTone("triangle", 0, 0.13, 0.055, (o, t0) => {
          o.frequency.setValueAtTime(f0 * 1.5, t0);
        });
        spawnTone("sine", 0.13, 0.42, 0.13, (o, t0) => {
          o.frequency.setValueAtTime(f0 * 1.5, t0);
        });
        spawnTone("triangle", 0.13, 0.36, 0.055, (o, t0) => {
          o.frequency.setValueAtTime(f0 * 2.0, t0);
        });
        spawnTone("sine", 0.32, 0.48, 0.06, (o, t0) => {
          o.frequency.setValueAtTime(f0 * 1.5, t0);
        }, finish);
      } else {
        // Quadratic LIGO GW chirp (72 -> 340 Hz) paired with subtle 52 Hz sub-bass thump
        spawnTone("sine", 0, 0.42, 0.16, (o, t0) => {
          o.frequency.setValueAtTime(72, t0);
          const steps = 16;
          for (let i = 1; i <= steps; i++) {
            const frac = i / steps;
            o.frequency.linearRampToValueAtTime(72 + (340 - 72) * frac * frac, t0 + frac * 0.36);
          }
        }, finish);
        spawnTone("sine", 0, 0.32, 0.12, (o, t0) => {
          o.frequency.setValueAtTime(52, t0);
          o.frequency.exponentialRampToValueAtTime(34, t0 + 0.30);
        });
      }
      return;
    }

    // Warm 3-note open-fifth/ninth piano chime (routed to sfxBus so it stays audible over studio MP3s)
    playFeltPianoSample(ctx, this.oneShotPool, stems.sfxBus, 587.33, now, 0.22, -0.22);
    playFeltPianoSample(ctx, this.oneShotPool, stems.sfxBus, 880.0, now + 0.06, 0.20, 0.0);
    playFeltPianoSample(ctx, this.oneShotPool, stems.sfxBus, 1318.51, now + 0.12, 0.16, 0.22);
  }

  dispose(): void {
    voiceDuckListeners.delete(this.onGlobalVoiceDuck);
    this.enabled = false;
    this.stepCount = 0;
    this.prevLeadHz = 0;
    this.prevCounterHz = 0;
    this.lastFilterHz = -1;
    this.lastStudioFilterHz = -1;
    if (this.hideSuspendTimer !== null) {
      window.clearTimeout(this.hideSuspendTimer);
      this.hideSuspendTimer = null;
    }
    if (this.studioSilenceTimer !== null) {
      window.clearTimeout(this.studioSilenceTimer);
      this.studioSilenceTimer = null;
    }
    this.nextNoteTime = 0;
    this.nextClockTime = 0;
    this.stopScheduler();
    this.studioRequestSeq++;
    this.stopStudioPlayback(0);
    this.studioBuffers.clear();
    this.studioLoading.clear();
    this.disarmGestureRecovery();

    if (this.disableTimer !== null) {
      window.clearTimeout(this.disableTimer);
      this.disableTimer = null;
    }
    if (this.audioCtx) {
      this.oneShotPool.stopAll(this.audioCtx.currentTime);
    }
    for (const stop of Array.from(this.sfxStopFns)) stop();
    this.sfxStopFns.clear();
    this.activeSfxVoices = 0;

    this.ensemblePool?.dispose();
    this.ensemblePool = null;

    if (this.chorusLfo) {
      try {
        this.chorusLfo.stop();
        this.chorusLfo.disconnect();
      } catch {
        // already stopped
      }
      this.chorusLfo = null;
    }

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", this.onFocusRecover);
    }
    if (this.audioCtx) {
      this.audioCtx.removeEventListener("statechange", this.onStateChange);
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.masterGain = null;
      this.musicDuckGain = null;
      this.analyser = null;
      this.analyserBins = null;
      this.stems = null;
      this.wetCutoffFilter = null;
      this.studioMixGain = null;
      this.studioFilter = null;
      this.brassDriveCurve = null;
      this.pinkNoiseBuffer = null;
    }
  }
}

export const cosmicAudio = new CosmicAudioEngine();

declare global {
  interface Window {
    __ephemerisAudioDiag?: () => AudioDiagnostics;
  }
}

if (typeof window !== "undefined") {
  window.__ephemerisAudioDiag = () => cosmicAudio.getDiagnostics();
}
