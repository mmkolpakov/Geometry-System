import type { ActId, AudioThemeId } from "../state/observatoryStore";
import {
  ACT_MOTIFS,
  THEME_MOTIFS,
  type AudioTrackId,
  type MotifProfile,
} from "./audio/motifs";
import {
  getConcertSection,
  getConcertScore,
  getSectionDynamicMultiplier,
  humanizeStepSec,
  midiToHz,
  type MelodyNote,
} from "./audio/scores";
import {
  playAnalogDrumStep,
  playBassPulse,
  playBraaam,
  playCelloCounter,
  playChorusGuitar,
  playClockTick,
  playCs80BrassPad,
  playFeltPiano,
  playFrenchHornLead,
  playGlassBellArp,
  playPipeOrganChord,
  playSingingLead,
  playSpaceChoir,
  playSpiccato,
  playStringsChord,
  type VoiceHost,
  type VoicePriority,
} from "./audio/voices";
import { getAudioWaveBank, type AudioWaveBank } from "./audio/waves";

export type PulseSoundKind = "radio" | "chirp" | "chime" | "braaam";

export interface AudioDiagnostics {
  enabled: boolean;
  state: string;
  volume: number;
  theme: AudioThemeId;
  activeTrack: string;
  bpm: number;
  stepCount: number;
  rms: number;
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

interface TrackSlot {
  master: GainNode;
  brassBus: GainNode;
  stringsBus: GainNode;
  celloBus: GainNode;
  choirBus: GainNode;
  pianoBus: GainNode;
  guitarBus: GainNode;
  guitarBassBus: GainNode;
  leadBellBus: GainNode;
  drumBus: GainNode;
  organTap: GainNode;
  stopFns: Set<() => void>;
  cleanupTimer: number | null;
}

const MAX_ACTIVE_VOICES = 30;

export class CosmicAudioEngine implements VoiceHost {
  private audioCtx: AudioContext | null = null;
  ctx!: AudioContext;
  waveBank!: AudioWaveBank;
  brassDriveCurve: Float32Array<ArrayBuffer> | null = null;
  pinkNoiseBuffer: AudioBuffer | null = null;

  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBins: Float32Array<ArrayBuffer> | null = null;
  private clockFxBus: GainNode | null = null;

  private trackSlots: [TrackSlot, TrackSlot] | null = null;
  private activeSlotIdx: 0 | 1 = 0;
  private switchEpoch = 0;

  private organOscA: OscillatorNode | null = null;
  private organOscB: OscillatorNode | null = null;
  private organSub: OscillatorNode | null = null;
  private organDriftLfo: OscillatorNode | null = null;
  private chorusLfo: OscillatorNode | null = null;
  private organFilter: BiquadFilterNode | null = null;
  private organGain: GainNode | null = null;

  private enabled = false;
  private volume = 0.52;
  private theme: AudioThemeId = "auto";
  private currentAct: AudioTrackId = "red-coast";
  private tension01 = 0.25;
  private clockIntervalSec = 0.9;
  private narrativeContext: AudioNarrativeContext | null = null;

  private schedulerTimer: number | null = null;
  private disableTimer: number | null = null;
  private nextNoteTime = 0;
  private nextClockTime = 0;
  private stepCount = 0;
  private phaseShift = 0;
  private activeVoices = 0;
  private prevLeadHz = 0;
  private prevCounterHz = 0;
  private lastOrganFilterHz = -1;

  private readonly onVisibilityChange = () => {
    if (!this.audioCtx || !this.enabled || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    if (document.hidden) {
      this.stopScheduler();
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.03);
    } else {
      void this.audioCtx.resume().then(() => {
        if (!this.enabled || !this.audioCtx || !this.masterGain || document.hidden) return;
        const t = this.audioCtx.currentTime;
        this.masterGain.gain.cancelScheduledValues(t);
        this.masterGain.gain.setTargetAtTime(Math.max(0.001, this.volume * 0.44), t, 0.06);
        this.nextNoteTime = t + 0.025;
        this.nextClockTime = t + 0.04;
        this.startScheduler();
      });
    }
  };

  isEnabled(): boolean {
    return this.enabled;
  }

  private voiceCapForPriority(priority: VoicePriority): number {
    if (priority === "critical") return MAX_ACTIVE_VOICES + 4;
    if (priority === "high") return MAX_ACTIVE_VOICES;
    if (priority === "normal") return MAX_ACTIVE_VOICES - 4;
    return MAX_ACTIVE_VOICES - 10;
  }

  canAcquireVoice = (priority: VoicePriority = "normal"): boolean =>
    this.activeVoices < this.voiceCapForPriority(priority);

  private activeProfile(): MotifProfile {
    if (this.theme !== "auto") {
      return THEME_MOTIFS[this.theme] ?? THEME_MOTIFS.interstellar;
    }
    return ACT_MOTIFS[this.currentAct] ?? ACT_MOTIFS["red-coast"];
  }

  private activeSlot(): TrackSlot | null {
    return this.trackSlots ? this.trackSlots[this.activeSlotIdx] : null;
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
      void this.audioCtx.resume();
      const now = this.audioCtx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(Math.max(0.001, this.volume * 0.44), now, 0.04);
      this.applyProfileImmediate(true, false);
    } else if (this.audioCtx && this.masterGain) {
      const now = this.audioCtx.currentTime;
      this.stopScheduler();
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.025);
      this.disableTimer = window.setTimeout(() => {
        this.disableTimer = null;
        if (this.enabled || !this.trackSlots) return;
        for (const slot of this.trackSlots) {
          const fns = Array.from(slot.stopFns);
          for (const stop of fns) stop();
          slot.stopFns.clear();
        }
        this.activeVoices = 0;
      }, 65);
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.audioCtx || !this.masterGain || !this.enabled || document.hidden) return;
    const now = this.audioCtx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(Math.max(0.001, this.volume * 0.44), now, 0.06);
  }

  setTheme(theme: AudioThemeId): void {
    const changed = this.theme !== theme;
    this.theme = theme;
    if (!changed || !this.enabled || !this.audioCtx) return;
    this.applyProfileImmediate(true, true);
  }

  private swapTrackSlot(fadeSec = 0.045): void {
    if (!this.trackSlots || !this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const epoch = ++this.switchEpoch;
    const oldIdx = this.activeSlotIdx;
    const nextIdx: 0 | 1 = oldIdx === 0 ? 1 : 0;
    const oldSlot = this.trackSlots[oldIdx];
    const newSlot = this.trackSlots[nextIdx];

    if (oldSlot.cleanupTimer !== null) {
      window.clearTimeout(oldSlot.cleanupTimer);
      oldSlot.cleanupTimer = null;
    }

    oldSlot.master.gain.cancelScheduledValues(now);
    oldSlot.master.gain.setValueAtTime(Math.max(0.001, oldSlot.master.gain.value), now);
    oldSlot.master.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
    oldSlot.organTap.gain.cancelScheduledValues(now);
    oldSlot.organTap.gain.setTargetAtTime(0.0001, now, 0.015);

    const fnsToStop = Array.from(oldSlot.stopFns);
    oldSlot.stopFns.clear();
    oldSlot.cleanupTimer = window.setTimeout(() => {
      oldSlot.cleanupTimer = null;
      for (const stop of fnsToStop) stop();
      if (this.switchEpoch === epoch && this.audioCtx) {
        oldSlot.master.gain.setValueAtTime(0.0001, this.audioCtx.currentTime);
      }
    }, Math.round(fadeSec * 1000) + 18);

    if (newSlot.cleanupTimer !== null) {
      window.clearTimeout(newSlot.cleanupTimer);
      newSlot.cleanupTimer = null;
    }
    newSlot.master.gain.cancelScheduledValues(now);
    newSlot.master.gain.setValueAtTime(0.001, now);
    newSlot.master.gain.exponentialRampToValueAtTime(1.0, now + fadeSec);

    newSlot.organTap.gain.cancelScheduledValues(now);
    newSlot.organTap.gain.setTargetAtTime(1.0, now, 0.02);

    this.activeSlotIdx = nextIdx;
  }

  private applyProfileImmediate(resetBar: boolean, crossfade: boolean): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const prof = this.activeProfile();
    const now = ctx.currentTime;

    if (crossfade) {
      this.swapTrackSlot(0.045);
    }

    if (resetBar) {
      this.stepCount = 0;
      this.phaseShift = 0;
      this.prevLeadHz = 0;
      this.prevCounterHz = 0;
      this.nextNoteTime = now + 0.015;
      this.nextClockTime = now + 0.04;
    }

    if (this.organOscA && this.organOscB && this.organSub && this.organFilter && this.organGain) {
      const score = getConcertScore(
        this.currentAct,
        this.theme === "auto" ? undefined : this.theme,
      );
      const barNumber = resetBar ? 0 : Math.floor(this.stepCount / prof.meterSteps);
      const bar = score.bars[barNumber % score.bars.length];
      const rootHz = midiToHz(bar.rootMidi - 12);

      this.organOscA.frequency.cancelScheduledValues(now);
      this.organOscB.frequency.cancelScheduledValues(now);
      this.organSub.frequency.cancelScheduledValues(now);
      this.organFilter.frequency.cancelScheduledValues(now);
      this.organGain.gain.cancelScheduledValues(now);

      this.organOscA.frequency.setTargetAtTime(rootHz, now, 0.025);
      this.organOscB.frequency.setTargetAtTime(rootHz * 1.5, now, 0.025);
      this.organSub.frequency.setTargetAtTime(rootHz * 0.5, now, 0.025);
      const filterHz = prof.cutoffBase + this.tension01 * 680;
      this.lastOrganFilterHz = filterHz;
      this.organFilter.frequency.setTargetAtTime(filterHz, now, 0.04);
      const organTarget =
        prof.organLevel > 0.01
          ? prof.organLevel * (0.44 + this.tension01 * 0.24)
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
    chorusSendBus: GainNode,
    roomSendBus: GainNode,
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

    const chorusMaster = ctx.createGain();
    chorusMaster.gain.value = initialGain;
    chorusMaster.connect(chorusSendBus);

    const roomMaster = ctx.createGain();
    roomMaster.gain.value = initialGain;
    roomMaster.connect(roomSendBus);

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
    const organStem = makeStem(0.72, 0.72, 0.0);
    organTap.connect(organStem);

    // Route guitar into shared BBD chorus & drums into shared gated live-room (scaled by slot gain!)
    const guitarBus = makeStem(0.72, 0.42, 0.28);
    const guitarChorusSend = ctx.createGain();
    guitarChorusSend.gain.value = 0.65;
    guitarBus.connect(guitarChorusSend);
    guitarChorusSend.connect(chorusMaster);

    const drumBus = makeStem(0.88, 0.14, 0.0);
    const drumRoomSend = ctx.createGain();
    drumRoomSend.gain.value = 0.28;
    drumBus.connect(drumRoomSend);
    drumRoomSend.connect(roomMaster);

    const origMaster = master;
    const syncSlotGains = [wetMaster.gain, delayMaster.gain, chorusMaster.gain, roomMaster.gain];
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
              for (const sg of syncSlotGains) sg.value = v;
            },
            cancelScheduledValues(t: number) {
              g.cancelScheduledValues(t);
              for (const sg of syncSlotGains) sg.cancelScheduledValues(t);
            },
            setValueAtTime(v: number, t: number) {
              g.setValueAtTime(v, t);
              for (const sg of syncSlotGains) sg.setValueAtTime(v, t);
            },
            setTargetAtTime(v: number, t: number, tc: number) {
              g.setTargetAtTime(v, t, tc);
              for (const sg of syncSlotGains) sg.setTargetAtTime(v, t, tc);
            },
            exponentialRampToValueAtTime(v: number, t: number) {
              g.exponentialRampToValueAtTime(v, t);
              for (const sg of syncSlotGains) sg.exponentialRampToValueAtTime(v, t);
            },
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    return {
      master: slotProxyMaster,
      brassBus: makeStem(0.76, 0.62, 0.14),
      stringsBus: makeStem(0.58, 0.86, 0.08),
      celloBus: makeStem(0.78, 0.64, 0.08),
      choirBus: makeStem(0.46, 0.92, 0.12),
      pianoBus: makeStem(0.68, 0.74, 0.24),
      guitarBus,
      guitarBassBus: makeStem(0.9, 0.28, 0.06),
      leadBellBus: makeStem(0.72, 0.62, 0.36),
      drumBus,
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
    const waveBank = getAudioWaveBank(ctx);

    // Warm mastering chain: Analog tape EQ -> Glue Compressor -> Soft-Clip -> Analyser
    const warmthShelf = ctx.createBiquadFilter();
    warmthShelf.type = "lowshelf";
    warmthShelf.frequency.value = 135;
    warmthShelf.gain.value = 2.6;

    const mudCut = ctx.createBiquadFilter();
    mudCut.type = "peaking";
    mudCut.frequency.value = 285;
    mudCut.Q.value = 1.25;
    mudCut.gain.value = -1.8;

    const airLift = ctx.createBiquadFilter();
    airLift.type = "highshelf";
    airLift.frequency.value = 6800;
    airLift.gain.value = 1.6;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.4;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.22;

    const softClip = ctx.createWaveShaper();
    softClip.curve = waveBank.warmDriveCurve;
    softClip.oversample = "2x";

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const analyserBins = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const drySumBus = ctx.createGain();
    drySumBus.gain.value = 0.88;

    const wetSendBus = ctx.createGain();
    wetSendBus.gain.value = 0.7;

    const convolver = ctx.createConvolver();
    convolver.buffer = waveBank.cathedralImpulse;
    const wetHPF = ctx.createBiquadFilter();
    wetHPF.type = "highpass";
    wetHPF.frequency.value = 125;

    drySumBus.connect(masterGain);
    wetSendBus.connect(convolver);
    convolver.connect(wetHPF);
    wetHPF.connect(masterGain);

    // Shared 80s Gated Live-Room Convolver (one instance across the entire engine)
    const roomSendBus = ctx.createGain();
    roomSendBus.gain.value = 1.0;
    const roomConv = ctx.createConvolver();
    roomConv.buffer = waveBank.roomImpulse;
    roomSendBus.connect(roomConv);
    roomConv.connect(masterGain);

    // Shared BBD Stereo Chorus (one LFO + two delay lines across the entire engine)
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
    gDepthL.gain.value = 0.0038;
    gDepthR.gain.value = -0.0038;
    chorusLfo.connect(gDepthL);
    chorusLfo.connect(gDepthR);
    gDepthL.connect(gDelayL.delayTime);
    gDepthR.connect(gDelayR.delayTime);
    chorusLfo.start();
    chorusSendBus.connect(gDelayL);
    chorusSendBus.connect(gDelayR);
    gDelayL.connect(gPanL);
    gDelayR.connect(gPanR);
    gPanL.connect(masterGain);
    gPanR.connect(masterGain);

    // Ping-pong warm analog tape delay
    const tapeDelaySendBus = ctx.createGain();
    tapeDelaySendBus.gain.value = 0.52;
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.31;
    delayR.delayTime.value = 0.465;
    const delayLp = ctx.createBiquadFilter();
    delayLp.type = "lowpass";
    delayLp.frequency.value = 1950;
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.22;
    fbR.gain.value = 0.22;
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
    mudCut.connect(airLift);
    airLift.connect(compressor);
    compressor.connect(softClip);
    softClip.connect(analyser);
    analyser.connect(ctx.destination);

    // Clock FX bus
    const clockFxBus = ctx.createGain();
    const clockDry = ctx.createGain();
    const clockWet = ctx.createGain();
    clockDry.gain.value = 0.84;
    clockWet.gain.value = 0.42;
    clockFxBus.connect(clockDry);
    clockFxBus.connect(clockWet);
    clockDry.connect(drySumBus);
    clockWet.connect(wetSendBus);

    // Continuous cathedral pipe-organ drone feeding active TrackSlot
    const prof = this.activeProfile();
    const score = getConcertScore(
      this.currentAct,
      this.theme === "auto" ? undefined : this.theme,
    );
    const rootHz = midiToHz(score.bars[0].rootMidi - 12);

    const organFilter = ctx.createBiquadFilter();
    organFilter.type = "lowpass";
    organFilter.frequency.value = prof.cutoffBase;
    organFilter.Q.value = 0.85;
    this.lastOrganFilterHz = prof.cutoffBase;

    const organOscA = ctx.createOscillator();
    organOscA.setPeriodicWave(waveBank.organFoundationWave);
    organOscA.frequency.value = rootHz;
    organOscA.detune.value = -3.5;

    const organOscB = ctx.createOscillator();
    organOscB.setPeriodicWave(waveBank.organMixtureWave);
    organOscB.frequency.value = rootHz * 1.5;
    organOscB.detune.value = 3.5;
    const gFifth = ctx.createGain();
    gFifth.gain.value = 0.38;

    const organSub = ctx.createOscillator();
    organSub.type = "sine";
    organSub.frequency.value = rootHz * 0.5;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.56;

    const organDriftLfo = ctx.createOscillator();
    organDriftLfo.type = "sine";
    organDriftLfo.frequency.value = 0.085;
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
    organGain.gain.value = prof.organLevel > 0.01 ? prof.organLevel * 0.5 : 0.0001;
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
      chorusSendBus,
      roomSendBus,
      organGain,
      1.0,
    );
    const slot1 = this.buildTrackSlot(
      ctx,
      drySumBus,
      wetSendBus,
      tapeDelaySendBus,
      chorusSendBus,
      roomSendBus,
      organGain,
      0.0001,
    );

    document.addEventListener("visibilitychange", this.onVisibilityChange);

    this.audioCtx = ctx;
    this.ctx = ctx;
    this.waveBank = waveBank;
    this.brassDriveCurve = waveBank.brassDriveCurve;
    this.pinkNoiseBuffer = waveBank.pinkNoiseBuffer;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.analyserBins = analyserBins;
    this.clockFxBus = clockFxBus;
    this.trackSlots = [slot0, slot1];
    this.activeSlotIdx = 0;
    this.organOscA = organOscA;
    this.organOscB = organOscB;
    this.organSub = organSub;
    this.organDriftLfo = organDriftLfo;
    this.chorusLfo = chorusLfo;
    this.organFilter = organFilter;
    this.organGain = organGain;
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
      // Only reset after severe background stalls (>350ms), letting 220ms horizon absorb WebGL GC jitter cleanly
      if (this.nextNoteTime < now - 0.35) {
        this.nextNoteTime = now + 0.02;
      }
      if (this.nextClockTime < now - 0.35) {
        this.nextClockTime = now + 0.04;
      }
      const horizon = now + 0.22;
      const prof = this.activeProfile();
      while (this.nextNoteTime < horizon) {
        this.scheduleStepAt(this.nextNoteTime);
        this.nextNoteTime += prof.stepMs / 1000;
      }
      const playRelClock =
        this.currentAct === "photoid-time" ||
        this.currentAct === "black-domain" ||
        (this.theme === "interstellar" && prof.flavor === "interstellar");
      if (playRelClock) {
        while (this.nextClockTime < horizon) {
          if (this.clockFxBus) {
            const amp = this.currentAct === "photoid-time" ? 0.28 : 0.14;
            playClockTick(this, this.clockFxBus, this.nextClockTime, amp);
          }
          this.nextClockTime += this.clockIntervalSec;
        }
      }
    }, 25);
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  acquireVoice(onForceStop?: () => void, priority: VoicePriority = "normal"): boolean {
    if (!this.canAcquireVoice(priority)) return false;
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

  private triggerMelodyEvent(
    slot: TrackSlot,
    note: MelodyNote,
    prevHz: number,
    t: number,
    stepDurSec: number,
    baseAmp: number,
    panVal: number,
    isCounter: boolean,
  ): number {
    const hz = midiToHz(note.midi);
    const durSec = Math.max(0.32, note.durSteps * stepDurSec);
    const amp = baseAmp * note.vel;
    const fromHz = note.glide ? prevHz : 0;

    switch (note.layer ?? (isCounter ? "cello" : "lead")) {
      case "horn":
        playFrenchHornLead(this, slot.brassBus, hz, fromHz, t, durSec, amp, panVal);
        break;
      case "cello":
        playCelloCounter(this, slot.celloBus, hz, fromHz, t, durSec, amp, panVal);
        break;
      case "choir":
        playSpaceChoir(this, slot.choirBus, hz, t, durSec, amp);
        break;
      default:
        playSingingLead(this, slot.leadBellBus, hz, fromHz, t, durSec, amp, panVal);
        break;
    }
    return hz;
  }

  private scheduleStepAt(rawT: number): void {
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
    const score = getConcertScore(
      this.currentAct,
      this.theme === "auto" ? undefined : this.theme,
    );
    const stepsPerBar = prof.meterSteps;
    const stepIdx = this.stepCount++;
    const barNumber = Math.floor(stepIdx / stepsPerBar);
    const stepInBar = stepIdx % stepsPerBar;
    const isBarStart = stepInBar === 0;

    const { barInForm, section, barInSection, sectionLength } =
      getConcertSection(barNumber);
    const bar = score.bars[barInForm];
    const stepDurSec = prof.stepMs / 1000;
    const barDurSec = stepDurSec * stepsPerBar;

    const t =
      stepInBar === 0
        ? rawT
        : Math.max(this.audioCtx.currentTime + 0.002, rawT + humanizeStepSec(stepIdx));

    const dyn = getSectionDynamicMultiplier(
      section,
      barInSection,
      sectionLength,
      stepInBar,
      stepsPerBar,
      this.tension01,
    );

    const droneRootHz = midiToHz(bar.rootMidi - 12);
    const bassHz = midiToHz(bar.bassMidi);

    const climaxBoost =
      section === "climax"
        ? 1.18
        : section === "development"
          ? 1.08
          : section === "coda"
            ? 0.72
            : 1.0;

    // === LANE 1: BAR DOWNBEAT HARMONY ===
    if (isBarStart) {
      if (prof.flavor === "glass-minimal" && barInForm > 0 && barInForm % 2 === 0) {
        this.phaseShift = (this.phaseShift + 1) % 6;
      }

      this.organOscA.frequency.cancelScheduledValues(t);
      this.organOscB.frequency.cancelScheduledValues(t);
      this.organSub.frequency.cancelScheduledValues(t);
      this.organGain.gain.cancelScheduledValues(t);

      this.organOscA.frequency.setTargetAtTime(droneRootHz, t, 0.35);
      this.organOscB.frequency.setTargetAtTime(droneRootHz * 1.5, t, 0.35);
      this.organSub.frequency.setTargetAtTime(droneRootHz * 0.5, t, 0.35);
      const organTarget =
        prof.organLevel > 0.01
          ? prof.organLevel * (0.42 + this.tension01 * 0.25) * climaxBoost
          : 0.0001;
      this.organGain.gain.setTargetAtTime(organTarget, t, 0.28);

      if (prof.organLevel > 0.28 && (barInForm % 2 === 0 || section === "climax")) {
        const chordHz = bar.chordOffsets.map((off) => midiToHz(bar.rootMidi - 12 + off));
        const reg =
          bar.organRegister ??
          (section === "climax"
            ? "cathedral"
            : section === "exposition" || section === "development"
              ? "full"
              : "foundation");
        playPipeOrganChord(
          this,
          slot.brassBus,
          chordHz,
          t,
          barDurSec * 1.85,
          prof.organLevel * 0.14 * dyn,
          reg,
        );
      }

      if (prof.stringsLevel > 0.08 && barInForm % 2 === 0) {
        playStringsChord(
          this,
          slot.stringsBus,
          midiToHz(bar.rootMidi),
          bar.thirdRatio,
          this.tension01,
          t,
          prof.stringsLevel * 0.15 * dyn,
          barDurSec * 1.9,
        );
      }

      if (prof.cs80Level > 0.15 && (barInForm % 2 === 0 || section === "climax")) {
        playCs80BrassPad(
          this,
          slot.brassBus,
          midiToHz(bar.rootMidi),
          bar.thirdRatio,
          t,
          prof.cs80Level * 0.14 * dyn,
          barDurSec * 1.85,
        );
      }

      if (bar.celloSustain && prof.celloLevel > 0.15) {
        playCelloCounter(
          this,
          slot.celloBus,
          midiToHz(bar.celloSustain),
          0,
          t,
          barDurSec * 1.9,
          prof.celloLevel * 0.16 * dyn,
          -0.34,
        );
      }

      if (
        (this.tension01 >= 0.72 || section === "climax") &&
        barInSection === 0 &&
        prof.brassLevel > 0.18
      ) {
        playBraaam(
          this,
          slot.brassBus,
          droneRootHz,
          t,
          prof.brassLevel * (0.28 + this.tension01 * 0.16),
        );
      }
    }

    // === LANE 2: FELT PIANO + ADDITIVE PHASE GLASS BELLS ===
    const arpArr = bar.ostinato;
    const offset = arpArr[stepInBar % arpArr.length] ?? 0;
    const ostHz = midiToHz(bar.rootMidi + offset);

    if (prof.pianoLevel > 0.04) {
      const pianoAmp = prof.pianoLevel * 0.24 * dyn;
      playFeltPiano(
        this,
        slot.pianoBus,
        ostHz,
        t,
        pianoAmp,
        ((stepIdx % 5) - 2) * 0.16,
      );
    }

    if (prof.bellArpLevel > 0.05) {
      const phaseArr = bar.ostinatoB ?? arpArr;
      const bellIdx = (stepInBar + this.phaseShift) % phaseArr.length;
      const bellOff = phaseArr[bellIdx] ?? 0;
      const bellStepGate =
        prof.flavor === "glass-minimal" ||
        stepInBar % 2 === 0 ||
        section === "development" ||
        section === "climax";
      if (bellStepGate) {
        playGlassBellArp(
          this,
          slot.leadBellBus,
          midiToHz(bar.rootMidi + 12 + bellOff),
          t,
          prof.bellArpLevel * 0.16 * dyn,
          ((stepIdx % 3) - 1) * 0.3,
        );
      }
    }

    // === LANE 3: INDEPENDENT LYRICAL MELODY ===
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
      const panVal = stepInBar < stepsPerBar / 2 ? -0.16 : 0.18;
      if (baseLevel > 0.06) {
        this.prevLeadHz = this.triggerMelodyEvent(
          slot,
          melCell,
          this.prevLeadHz,
          t,
          stepDurSec,
          baseLevel * 0.2 * dyn,
          panVal,
          false,
        );
      }
    }

    // === LANE 4: POLYPHONIC COUNTER-MELODY & SPACE CHOIR ===
    if (bar.counter) {
      const counterCell = bar.counter[stepInBar % bar.counter.length] ?? null;
      if (counterCell) {
        const layer = counterCell.layer ?? "cello";
        const baseLevel =
          layer === "choir"
            ? prof.choirLevel
            : layer === "horn"
              ? prof.hornLevel
              : prof.celloLevel;
        if (baseLevel > 0.06) {
          this.prevCounterHz = this.triggerMelodyEvent(
            slot,
            counterCell,
            this.prevCounterHz,
            t,
            stepDurSec,
            baseLevel * 0.17 * dyn,
            -0.32,
            true,
          );
        }
      }
    }

    // === LANE 5: SPICCATO + KINO BBD CHORUS GUITAR + PICK BASS + DRUMS ===
    if (
      (prof.flavor === "glass-minimal" || this.tension01 > 0.48 || section === "climax") &&
      prof.stringsLevel > 0.14 &&
      (stepInBar === 0 || stepInBar === 3 || stepInBar === Math.max(4, stepsPerBar - 2))
    ) {
      const spiccAmp =
        (prof.flavor === "glass-minimal" ? 0.11 : 0.06 + (this.tension01 - 0.4) * 0.18) * dyn;
      playSpiccato(
        this,
        slot.stringsBus,
        midiToHz(bar.rootMidi + (stepInBar === 0 ? 0 : 7)),
        t,
        spiccAmp,
      );
    }

    if (prof.guitarLevel > 0.05) {
      const gtrOff = bar.guitar
        ? bar.guitar[stepInBar % bar.guitar.length]
        : [0, 7, 12, null, 7, 12, null, 7][stepInBar % 8];
      if (gtrOff !== null && gtrOff !== undefined) {
        playChorusGuitar(
          this,
          slot.guitarBus,
          midiToHz(bar.rootMidi - 12 + gtrOff),
          t,
          prof.guitarLevel * 0.25 * dyn,
        );
      }
    }

    if (prof.bassPulseLevel > 0.05) {
      const driveAccent = isBarStart || stepInBar === Math.floor(stepsPerBar / 2) ? 1.15 : 0.82;
      playBassPulse(
        this,
        slot.guitarBassBus,
        bassHz,
        t,
        prof.bassPulseLevel * 0.24 * driveAccent * dyn,
      );
    }

    if (prof.drumLevel > 0.05 && prof.drumStyle !== "none") {
      const token = bar.drums ? bar.drums[stepInBar % bar.drums.length] : undefined;
      playAnalogDrumStep(
        this,
        slot.drumBus,
        stepInBar,
        t,
        prof.drumLevel * dyn,
        prof.drumStyle,
        token,
      );
    }
  }

  update(
    act: ActId,
    tension01 = 0.25,
    dilationFactor = 1,
    context?: AudioNarrativeContext,
  ): void {
    const resolvedAct: AudioTrackId =
      context?.act === "photoid-time" && context.era === "black-domain"
        ? "black-domain"
        : act;
    const actChanged = this.currentAct !== resolvedAct;
    this.currentAct = resolvedAct;
    this.narrativeContext = context ?? null;
    this.tension01 = Math.max(0, Math.min(1, tension01));

    const prof = this.activeProfile();
    const beatSec = Math.max(0.55, (prof.stepMs * 2) / 1000);
    this.clockIntervalSec = Math.max(
      beatSec,
      Math.min(3.2, beatSec + Math.log10(Math.max(1, dilationFactor)) * 0.34),
    );

    if (!this.enabled || !this.audioCtx || !this.organFilter || !this.organGain) {
      return;
    }

    if (actChanged && this.theme === "auto") {
      this.applyProfileImmediate(true, true);
    } else {
      const chaosBrightness = this.narrativeContext?.threeBodyChaos
        ? this.narrativeContext.threeBodyChaos * 320
        : 0;
      const targetHz = prof.cutoffBase + this.tension01 * 680 + chaosBrightness;
      if (Math.abs(targetHz - this.lastOrganFilterHz) > 4) {
        this.lastOrganFilterHz = targetHz;
        const now = this.audioCtx.currentTime;
        this.organFilter.frequency.cancelScheduledValues(now);
        this.organFilter.frequency.setTargetAtTime(targetHz, now, 0.55);
      }
    }
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    const slot = this.activeSlot();
    if (!this.enabled || !this.audioCtx || !this.clockFxBus || document.hidden) return;
    const now = this.audioCtx.currentTime;

    if (kind === "braaam") {
      if (slot) {
        playBraaam(
          this,
          slot.brassBus,
          midiToHz(getConcertScore(this.currentAct).bars[0].rootMidi - 12),
          now,
          0.38,
        );
      }
      return;
    }

    if (kind === "radio") {
      if (!this.canAcquireVoice("high")) return;
      let cleaned = false;
      const osc = this.audioCtx.createOscillator();
      const g = this.audioCtx.createGain();
      const stopQuick = () => {
        if (cleaned) return;
        cleaned = true;
        this.releaseVoice(stopQuick);
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setTargetAtTime(0.0001, this.audioCtx?.currentTime ?? now, 0.01);
          osc.stop((this.audioCtx?.currentTime ?? now) + 0.03);
        } catch {
          // already ended
        }
      };
      if (!this.acquireVoice(stopQuick, "high")) {
        osc.disconnect();
        g.disconnect();
        return;
      }
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880.0, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      osc.connect(g);
      g.connect(this.clockFxBus);
      osc.onended = () => {
        if (!cleaned) {
          cleaned = true;
          this.releaseVoice(stopQuick);
        }
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.48);
      return;
    }

    if (kind === "chirp") {
      if (!this.canAcquireVoice("high")) return;
      let cleaned = false;
      const osc = this.audioCtx.createOscillator();
      const g = this.audioCtx.createGain();
      const stopQuick = () => {
        if (cleaned) return;
        cleaned = true;
        this.releaseVoice(stopQuick);
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setTargetAtTime(0.0001, this.audioCtx?.currentTime ?? now, 0.01);
          osc.stop((this.audioCtx?.currentTime ?? now) + 0.03);
        } catch {
          // already ended
        }
      };
      if (!this.acquireVoice(stopQuick, "high")) {
        osc.disconnect();
        g.disconnect();
        return;
      }
      osc.type = "sine";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.34);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      osc.connect(g);
      g.connect(this.clockFxBus);
      osc.onended = () => {
        if (!cleaned) {
          cleaned = true;
          this.releaseVoice(stopQuick);
        }
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now);
      osc.stop(now + 0.52);
      return;
    }

    if (slot) {
      for (const freq of [587.33, 880.0]) {
        playFeltPiano(this, slot.pianoBus, freq, now, 0.2, 0);
      }
    }
  }

  dispose(): void {
    this.enabled = false;
    this.stepCount = 0;
    this.phaseShift = 0;
    this.prevLeadHz = 0;
    this.prevCounterHz = 0;
    this.lastOrganFilterHz = -1;
    this.nextNoteTime = 0;
    this.nextClockTime = 0;
    this.stopScheduler();
    if (this.disableTimer !== null) {
      window.clearTimeout(this.disableTimer);
      this.disableTimer = null;
    }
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
    for (const node of [
      this.organOscA,
      this.organOscB,
      this.organSub,
      this.organDriftLfo,
      this.chorusLfo,
    ]) {
      try {
        node?.stop();
        node?.disconnect();
      } catch {
        // already stopped
      }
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
      this.organDriftLfo = null;
      this.chorusLfo = null;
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
