import type { ActId, AudioThemeId } from "../state/observatoryStore";
import { ACT_DEFAULT_TRACK } from "../content/acts.manifest";
import {
  CUE_SHEET_V1,
  ACT_MOTIFS,
  THEME_MOTIFS,
  quantizeCueTransitionSec,
  type AudioTrackId,
  type MotifProfile,
  type MusicFlavor,
} from "./audio/motifs";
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
  physicsModulation?: {
    cutoffHz: number;
    tensionLayerGain: number;
    headroomGain: number;
  };
}
const MAX_ACTIVE_SFX = 18;
const MAX_CACHED_STUDIO_TRACKS = 3;

function cancelAndHoldParam(param: AudioParam, now: number): void {
  const held = param.value;
  if (typeof param.cancelAndHoldAtTime === "function") {
    try {
      param.cancelAndHoldAtTime(now);
      return;
    } catch { /* Some engines expose but reject this operation. */ }
  }
  param.cancelScheduledValues(now);
  param.setValueAtTime(held, now);
}

function scheduleCosineFade(param: AudioParam, incoming: boolean, now: number, seconds: number): void {
  const start = incoming ? 0 : param.value;
  cancelAndHoldParam(param, now);
  param.setValueAtTime(start, now);
  for (let i = 1; i <= 16; i++) {
    const u = i / 16;
    const angle = u * Math.PI / 2;
    param.linearRampToValueAtTime(incoming ? Math.sin(angle) : start * Math.cos(angle), now + u * seconds);
  }
}

let voiceDucked = false;
const voiceDuckListeners = new Set<(ducked: boolean) => void>();

export function setGlobalVoiceDucking(ducked: boolean): void {
  voiceDucked = ducked;
  for (const fn of voiceDuckListeners) fn(ducked);
}

interface Playback {
  flavor: MusicFlavor;
  studio: boolean;
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
}

export class CosmicAudioEngine {
  private audioCtx: AudioContext | null = null;
  private master: GainNode | null = null;
  private duck: GainNode | null = null;
  private vacuum: GainNode | null = null;
  private physicsGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private bins = new Float32Array(2048);
  private enabled = false;
  private volume = 0.52;
  private theme: AudioThemeId = "auto";
  private currentAct: AudioTrackId = "red-coast";
  private lastHz = -1;
  private readonly cache = new Map<MusicFlavor, AudioBuffer>();
  private readonly loading = new Map<MusicFlavor, Promise<AudioBuffer | null>>();
  private readonly playbacks = new Set<Playback>();
  private readonly effects = new Set<AudioScheduledSourceNode>();
  private active: Playback | null = null;
  private request = 0;
  private suspendTimer?: ReturnType<typeof setTimeout>;

  isEnabled(): boolean { return this.enabled; }

  private profile(): MotifProfile {
    if (this.theme !== "auto") return THEME_MOTIFS[this.theme];
    if (this.currentAct === "black-domain") return ACT_MOTIFS[this.currentAct];
    return { ...ACT_MOTIFS[this.currentAct], flavor: ACT_DEFAULT_TRACK[this.currentAct] };
  }

  getDiagnostics(): AudioDiagnostics {
    let power = 0;
    if (this.analyser && this.audioCtx?.state === "running" && this.enabled) {
      this.analyser.getFloatTimeDomainData(this.bins);
      for (const sample of this.bins) power += sample * sample;
    }
    const ctx = this.audioCtx;
    return {
      enabled: this.enabled,
      state: ctx?.state ?? "uninitialized",
      volume: this.volume,
      theme: this.theme,
      activeTrack: this.theme === "auto" ? this.currentAct : this.theme,
      bpm: this.profile().bpm,
      // Fixed quarter-second ticks never rewind on a tempo change or advance in suspension.
      stepCount: Math.floor((ctx?.currentTime ?? 0) * 4),
      rms: Math.sqrt(power / this.bins.length),
      ...(this.active && { source: this.active.studio ? "studio" : "procedural" }),
    };
  }

  private initialize(): void {
    if (this.audioCtx || typeof window === "undefined" || !window.AudioContext) return;
    const ctx = this.audioCtx = new window.AudioContext();
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = this.bins.length;
    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    this.duck = ctx.createGain();
    this.duck.gain.value = voiceDucked ? 0.22 : 1;
    this.duck.connect(this.master);
    this.vacuum = ctx.createGain();
    this.vacuum.connect(this.duck);
    this.physicsGain = ctx.createGain();
    this.physicsGain.gain.value = 1;
    this.physicsGain.connect(this.vacuum);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 15100;
    this.filter.Q.value = 0;
    this.filter.connect(this.physicsGain);
    voiceDuckListeners.add(this.onVoiceDuck);
    document.addEventListener("visibilitychange", this.syncState);
    window.addEventListener("focus", this.syncState);
    window.addEventListener("pointerdown", this.recover);
    window.addEventListener("keydown", this.recover);
    ctx.addEventListener("statechange", this.onStateChange);
  }

  private onVoiceDuck = (ducked: boolean): void => this.setVoiceDucking(ducked);

  setVoiceDucking(ducked: boolean): void {
    if (!this.audioCtx || !this.duck) return;
    const now = this.audioCtx.currentTime;
    cancelAndHoldParam(this.duck.gain, now);
    this.duck.gain.setTargetAtTime(ducked ? 0.22 : 1, now, ducked ? 0.09 : 0.18);
  }

  private audible(): boolean {
    return this.enabled && this.volume > 0.001 && !document.hidden;
  }

  private recover = (): void => {
    if (this.audioCtx?.state !== "running" && this.audible()) this.syncState();
  };

  private onStateChange = (): void => {
    if (this.audioCtx?.state === "running" !== this.audible()) this.syncState();
  };

  private syncState = (): void => {
    if (!this.audioCtx || !this.master) return;
    clearTimeout(this.suspendTimer);
    const now = this.audioCtx.currentTime;
    const audible = this.audible();
    cancelAndHoldParam(this.master.gain, now);
    this.master.gain.setTargetAtTime(audible ? this.volume ** 1.8 * 0.78 : 0, now, audible ? 0.04 : 0.012);
    if (audible) {
      if (this.audioCtx.state !== "running") void this.audioCtx.resume().catch(() => {});
    } else {
      const suspend = () => {
        if (!this.audioCtx || this.audible()) return;
        this.stopEffects();
        void this.audioCtx.suspend().catch(() => {});
      };
      if (document.hidden) suspend();
      else this.suspendTimer = setTimeout(suspend, 90);
    }
  };

  toggleFromUserGesture(enabled: boolean, act: AudioTrackId, volume: number, theme = this.theme): void {
    this.enabled = enabled;
    this.currentAct = act;
    this.theme = theme;
    if (enabled) this.initialize();
    this.setVolume(volume);
    if (enabled) void this.selectTrack();
    else {
      this.request++;
      this.stopPlaybacks();
      this.stopEffects();
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncState();
  }

  setTheme(theme: AudioThemeId): void {
    if (this.theme === theme) return;
    this.theme = theme;
    if (this.enabled) {
      this.recover();
      void this.selectTrack();
    }
  }

  private async decode(ctx: AudioContext, flavor: MusicFlavor): Promise<AudioBuffer | null> {
    try {
      const response = await fetch(`./audio/tracks/${flavor}.ogg`);
      if (!response.ok || ctx !== this.audioCtx) return null;
      return await ctx.decodeAudioData(await response.arrayBuffer());
    } catch {
      return null;
    }
  }

  private async load(ctx: AudioContext, flavor: MusicFlavor): Promise<AudioBuffer | null> {
    let buffer: AudioBuffer | null = this.cache.get(flavor) ?? null;
    if (!buffer) {
      const pending = this.loading.get(flavor) ?? this.decode(ctx, flavor);
      this.loading.set(flavor, pending);
      buffer = await pending;
      if (ctx !== this.audioCtx) return null;
      this.loading.delete(flavor);
      if (!buffer) return null;
    }
    this.cache.delete(flavor);
    this.cache.set(flavor, buffer);
    if (this.cache.size > MAX_CACHED_STUDIO_TRACKS) this.cache.delete(this.cache.keys().next().value!);
    return buffer;
  }

  private drone(ctx: AudioContext, gain: GainNode): OscillatorNode[] {
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 360;
    const level = ctx.createGain();
    level.gain.value = 0.065;
    lowpass.connect(level);
    level.connect(gain);
    return (["sine", "triangle"] as const).map((type, i) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = 110;
      osc.detune.value = i ? 5 : -5;
      osc.connect(lowpass);
      return osc;
    });
  }

  private async selectTrack(): Promise<void> {
    const ctx = this.audioCtx;
    const flavor = this.profile().flavor;
    // Even returning to the playing track must invalidate an intervening request.
    const id = ++this.request;
    if (!ctx || (this.active?.flavor === flavor && this.active.studio)) return;
    const buffer = await this.load(ctx, flavor);
    if (id !== this.request || ctx !== this.audioCtx || !this.enabled || !this.filter) return;
    const gain = ctx.createGain();
    gain.connect(this.filter);
    const sources: AudioScheduledSourceNode[] = [];
    if (buffer) {
      const loop = ctx.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      loop.connect(gain);
      sources.push(loop);
    } else {
      sources.push(...this.drone(ctx, gain));
    }
    const now = ctx.currentTime + quantizeCueTransitionSec(
      ctx.currentTime,
      this.profile().bpm,
      CUE_SHEET_V1.quantization.subdivisionBeats,
      CUE_SHEET_V1.quantization.maxWaitSec,
    );
    const previous = this.active;
    const fade = previous?.studio ? 0.85 : 0.12;
    if (previous) {
      scheduleCosineFade(previous.gain.gain, false, now, fade);
      for (const source of previous.sources) source.stop(now + fade);
    }
    const playback = { flavor, studio: !!buffer, gain, sources };
    this.active = playback;
    this.playbacks.add(playback);
    scheduleCosineFade(gain.gain, true, now, fade);
    sources[0].onended = () => this.release(playback);
    for (const source of sources) source.start(now);
  }

  private release(playback: Playback): void {
    for (const source of playback.sources) source.disconnect();
    playback.gain.disconnect();
    this.playbacks.delete(playback);
  }

  update(act: ActId, tension01 = 0.25, dilationFactor = 1, context?: AudioNarrativeContext): void {
    const before = this.profile().flavor;
    this.currentAct = context?.act === "photoid-time" && context.era === "black-domain" ? "black-domain" : act;
    if (!this.enabled || !this.audioCtx || !this.filter) return;
    if (before !== this.profile().flavor) void this.selectTrack();
    const tension = Math.max(0, Math.min(1, tension01));
    const entropy = Math.max(0, Math.min(1, context?.entropy ?? 0));
    const boost = Math.min(1.5, Math.abs(context?.beta ?? 0)) * 1600
      + Math.min(1.5, Math.abs(context?.curvature ?? 0)) * 750;
    const damping = (this.currentAct === "black-domain" ? 7800 : 0)
      + entropy ** 2 * 9200 + Math.log10(Math.max(1, dilationFactor)) * 1100;
    const proceduralHz = Math.max(1800, Math.min(18000, 14400 + tension * 2800 + boost - damping));
    const modulation = context?.physicsModulation;
    const modulationCutoff = modulation
      ? Math.max(320, Math.min(6400, modulation.cutoffHz))
      : 6400;
    const mod01 = (modulationCutoff - 320) / (6400 - 320);
    const hz = modulation
      ? this.active?.studio === true
        ? Math.max(1800, Math.min(18000, proceduralHz * (0.62 + 0.38 * mod01)))
        : modulationCutoff
      : proceduralHz;
    const now = this.audioCtx.currentTime;
    if (Math.abs(hz - this.lastHz) > 25) {
      this.lastHz = hz;
      cancelAndHoldParam(this.filter.frequency, now);
      this.filter.frequency.setTargetAtTime(hz, now, 0.35);
    }
    if (modulation) {
      const targetGain = Math.max(
        0.78,
        Math.min(1, 0.78 + modulation.headroomGain * 0.14 + modulation.tensionLayerGain * 0.08),
      );
      if (this.physicsGain) {
        cancelAndHoldParam(this.physicsGain.gain, now);
        this.physicsGain.gain.setTargetAtTime(targetGain, now, 0.25);
      }
    }
  }

  triggerPulse(kind: PulseSoundKind = "chime"): void {
    const ctx = this.audioCtx;
    if (!ctx || !this.master || !this.vacuum || !this.audible() || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (kind === "vacuum-silence") {
      const depth = this.vacuum.gain;
      cancelAndHoldParam(depth, now);
      depth.setTargetAtTime(0.04, now, 0.06);
      depth.setTargetAtTime(1, now + 1.55, 0.45);
      return;
    }
    if (this.effects.size >= MAX_ACTIVE_SFX) return;
    const envelope = ctx.createGain();
    envelope.connect(this.master);
    let source: AudioScheduledSourceNode;
    let processor: AudioNode | undefined;
    let duration: number;
    if (kind === "glass-crunch") {
      duration = 0.42;
      const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() > 0.86 ? 1 : 0.18);
      const burst = ctx.createBufferSource();
      burst.buffer = noise;
      source = burst;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.setValueAtTime(3400, now);
      band.frequency.exponentialRampToValueAtTime(6800, now + duration);
      band.Q.value = 3.2;
      processor = band;
    } else {
      const [start, end, seconds] = {
        radio: [940, 880, 0.16], chirp: [620, 1840, 0.23],
        chime: [1320, 1318, 0.85], braaam: [76, 36, 1.65],
      }[kind];
      duration = seconds;
      const osc = ctx.createOscillator();
      osc.type = kind === "radio" ? "square" : kind === "braaam" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(start, now);
      osc.frequency.exponentialRampToValueAtTime(end, now + duration);
      source = osc;
      if (kind === "braaam") {
        const shaper = ctx.createWaveShaper();
        shaper.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i - 128) / 40));
        shaper.oversample = "2x";
        processor = shaper;
      }
    }
    source.connect(processor ?? envelope);
    processor?.connect(envelope);
    const peak = kind === "braaam" || kind === "glass-crunch" ? 0.26 : 0.09;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(peak, now + (kind === "braaam" ? 0.09 : 0.01));
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    this.effects.add(source);
    source.onended = () => {
      source.disconnect();
      processor?.disconnect();
      envelope.disconnect();
      this.effects.delete(source);
    };
    source.start(now);
    source.stop(now + duration);
  }

  private stopEffects(): void {
    for (const source of this.effects) {
      source.stop();
      source.disconnect();
    }
    this.effects.clear();
  }

  private stopPlaybacks(): void {
    for (const playback of this.playbacks) {
      for (const source of playback.sources) {
        source.onended = null;
        source.stop();
      }
      this.release(playback);
    }
    this.active = null;
  }

  dispose(): void {
    this.enabled = false;
    this.request++;
    clearTimeout(this.suspendTimer);
    voiceDuckListeners.delete(this.onVoiceDuck);
    const ctx = this.audioCtx;
    if (!ctx) return;
    document.removeEventListener("visibilitychange", this.syncState);
    window.removeEventListener("focus", this.syncState);
    window.removeEventListener("pointerdown", this.recover);
    window.removeEventListener("keydown", this.recover);
    ctx.removeEventListener("statechange", this.onStateChange);
    this.stopEffects();
    this.stopPlaybacks();
    this.cache.clear();
    this.loading.clear();
    this.lastHz = -1;
    this.active = this.audioCtx = null;
    this.master = this.duck = this.vacuum = this.physicsGain = this.filter = this.analyser = null;
    void ctx.close().catch(() => {});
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
