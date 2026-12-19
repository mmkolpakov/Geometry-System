/**
 * Low-overhead procedural Web Audio synthesis & pre-allocated ensemble voice pool.
 * - One-shots (piano, glass bell, Karplus-Strong guitar, bass, drums, clock) use cached
 *   multisample buffers (2-3 nodes/note) with per-category voice stealing (zero dropouts).
 * - Sustained instruments (pipe organ, strings, CS-80 brass, space choir, solo horn/cello)
 *   live in a fixed pre-allocated voice pool (zero runtime node/GC churn).
 */

import { getAudioSampleBank, pickPitchZone, type PitchZoneBuffer } from "./samples";
import type { DrumToken } from "./scores";
import {
  createCathedralImpulse,
  createPinkNoiseBuffer,
  createSoftClipCurve,
  type AudioWaveBank,
} from "./waves";

export { createCathedralImpulse, createPinkNoiseBuffer, createSoftClipCurve };

export type VoicePriority = "critical" | "high" | "normal" | "low";
export type SampleCategory = "piano" | "bell" | "guitar" | "bass" | "drum" | "spiccato" | "fx";

export interface VoiceHost {
  ctx: AudioContext;
  waveBank: AudioWaveBank;
  brassDriveCurve: Float32Array<ArrayBuffer> | null;
  pinkNoiseBuffer: AudioBuffer | null;
  canAcquireVoice: (priority?: VoicePriority) => boolean;
  acquireVoice: (onForceStop?: () => void, priority?: VoicePriority) => boolean;
  releaseVoice: (onForceStop?: () => void) => void;
}

const CATEGORY_CAPS: Record<SampleCategory, number> = {
  piano: 7,
  bell: 6,
  guitar: 5,
  bass: 3,
  drum: 6,
  spiccato: 4,
  fx: 4,
};

interface ActiveOneShot {
  stopAt: (now: number) => void;
  startTime: number;
  endTime: number;
}

export class CategoryVoicePool {
  private queues: Record<SampleCategory, ActiveOneShot[]> = {
    piano: [],
    bell: [],
    guitar: [],
    bass: [],
    drum: [],
    spiccato: [],
    fx: [],
  };

  register(cat: SampleCategory, shot: ActiveOneShot, ctxTime: number): void {
    const q = this.queues[cat];
    // Prune already finished notes first
    while (q.length > 0 && q[0].endTime <= ctxTime - 0.02) {
      q.shift();
    }
    const cap = CATEGORY_CAPS[cat];
    while (q.length >= cap) {
      const oldest = q.shift();
      oldest?.stopAt(ctxTime);
    }
    q.push(shot);
  }

  stopAll(ctxTime: number): void {
    for (const cat of Object.keys(this.queues) as SampleCategory[]) {
      const q = this.queues[cat];
      while (q.length > 0) {
        q.shift()?.stopAt(ctxTime);
      }
    }
  }

  get activeCount(): number {
    let n = 0;
    for (const cat of Object.keys(this.queues) as SampleCategory[]) {
      n += this.queues[cat].length;
    }
    return n;
  }
}

function safeExpTarget(v: number): number {
  return Math.max(0.0001, Number.isFinite(v) ? v : 0.0001);
}

export function playSampledNote(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  cat: SampleCategory,
  bus: GainNode,
  buffer: AudioBuffer,
  playbackRate: number,
  t: number,
  amp: number,
  durSec = buffer.duration / Math.max(0.25, playbackRate),
  pan = 0,
): void {
  const safeT = Math.max(ctx.currentTime + 0.004, t);
  const safeAmp = Math.max(0.001, Math.min(1.5, amp));
  const safeRate = Math.max(0.25, Math.min(4.0, playbackRate));
  const playDur = Math.max(0.06, Math.min(durSec, buffer.duration / safeRate + 0.04));

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(safeRate, safeT);

  const env = ctx.createGain();
  env.gain.setValueAtTime(safeAmp, safeT);
  const releaseStart = Math.max(safeT + 0.02, safeT + playDur - 0.045);
  env.gain.setValueAtTime(safeAmp, releaseStart);
  env.gain.exponentialRampToValueAtTime(0.0001, releaseStart + 0.055);

  let panner: StereoPannerNode | null = null;
  if (Math.abs(pan) > 0.04 && typeof ctx.createStereoPanner === "function") {
    panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), safeT);
    src.connect(env);
    env.connect(panner);
    panner.connect(bus);
  } else {
    src.connect(env);
    env.connect(bus);
  }

  let stopped = false;
  const entry: ActiveOneShot = {
    startTime: safeT,
    endTime: releaseStart + 0.065,
    stopAt: (now: number) => {
      if (stopped) return;
      stopped = true;
      const stopNow = Math.max(ctx.currentTime, now);
      try {
        env.gain.cancelScheduledValues(stopNow);
        if (stopNow < safeT) {
          env.gain.setValueAtTime(0.0001, stopNow);
          src.stop(safeT + 0.005);
        } else {
          env.gain.setTargetAtTime(0.0001, stopNow, 0.008);
          src.stop(stopNow + 0.025);
        }
      } catch {
        // already stopped
      }
    },
  };

  src.onended = () => {
    stopped = true;
    src.disconnect();
    env.disconnect();
    panner?.disconnect();
  };

  pool.register(cat, entry, ctx.currentTime);
  src.start(safeT);
  src.stop(releaseStart + 0.065);
}

export function playPitchZoneSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  cat: SampleCategory,
  bus: GainNode,
  zones: readonly PitchZoneBuffer[],
  hz: number,
  t: number,
  amp: number,
  durSec?: number,
  pan = 0,
): void {
  const { buffer, playbackRate } = pickPitchZone(zones, hz);
  playSampledNote(ctx, pool, cat, bus, buffer, playbackRate, t, amp, durSec, pan);
}

// ============================================================================
// FIXED PRE-ALLOCATED SUSTAINED ENSEMBLE POOL (ZERO RUNTIME NODE CHURN)
// ============================================================================

interface OrganChannel {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  mixGain: GainNode;
  lp: BiquadFilterNode;
  env: GainNode;
}

interface StringChannel {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  lp: BiquadFilterNode;
  env: GainNode;
}

interface ChoirChannel {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  sum: GainNode;
  f1: BiquadFilterNode;
  f2: BiquadFilterNode;
  f3: BiquadFilterNode;
  env: GainNode;
}

interface SoloChannel {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  lp: BiquadFilterNode;
  env: GainNode;
  vibratoGain: GainNode;
}

export class SustainedEnsemblePool {
  private readonly ctx: AudioContext;
  private readonly organVoices: OrganChannel[] = [];
  private readonly stringVoices: StringChannel[] = [];
  private readonly choirVoices: ChoirChannel[] = [];
  private readonly leadVoice: SoloChannel;
  private readonly celloVoice: SoloChannel;
  private readonly vibratoLfo: OscillatorNode;
  private disposed = false;

  constructor(
    ctx: AudioContext,
    waveBank: AudioWaveBank,
    busses: {
      organBus: GainNode;
      stringsBus: GainNode;
      brassBus: GainNode;
      choirBus: GainNode;
      leadBus: GainNode;
      celloBus: GainNode;
    },
  ) {
    this.ctx = ctx;

    // Shared gentle vibrato LFO for solo horn/lead & cello
    this.vibratoLfo = ctx.createOscillator();
    this.vibratoLfo.type = "sine";
    this.vibratoLfo.frequency.value = 5.1;
    this.vibratoLfo.start();

    // 4-voice Pipe Organ (zero pitch-glide: crisp church wind-chest articulation)
    const organPans = [-0.28, -0.09, 0.09, 0.28];
    for (let i = 0; i < 4; i++) {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.setPeriodicWave(waveBank.organFoundationWave);
      oscB.setPeriodicWave(waveBank.organMixtureWave);
      oscA.frequency.value = 146.83;
      oscB.frequency.value = 293.66;
      oscA.detune.value = -2.2 + i * 1.4;
      oscB.detune.value = 2.6 - i * 1.2;

      const mixGain = ctx.createGain();
      mixGain.gain.value = 0.28;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1200;
      lp.Q.value = 0.7;

      const env = ctx.createGain();
      env.gain.value = 0.0001;

      const pan = ctx.createStereoPanner();
      pan.pan.value = organPans[i];

      oscA.connect(lp);
      oscB.connect(mixGain);
      mixGain.connect(lp);
      lp.connect(env);
      env.connect(pan);
      pan.connect(busses.organBus);

      oscA.start();
      oscB.start();
      this.organVoices.push({ oscA, oscB, mixGain, lp, env });
    }

    // 4-voice Analog String / CS-80 Brass Ensemble
    const stringPans = [-0.46, -0.16, 0.16, 0.46];
    for (let i = 0; i < 4; i++) {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = "sawtooth";
      oscB.type = "sawtooth";
      oscA.frequency.value = 220;
      oscB.frequency.value = 220;
      oscA.detune.value = -7.5;
      oscB.detune.value = 7.5;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1500;
      lp.Q.value = 0.9;

      const env = ctx.createGain();
      env.gain.value = 0.0001;

      const pan = ctx.createStereoPanner();
      pan.pan.value = stringPans[i];

      oscA.connect(lp);
      oscB.connect(lp);
      lp.connect(env);
      env.connect(pan);
      pan.connect(busses.stringsBus);

      oscA.start();
      oscB.start();
      this.stringVoices.push({ oscA, oscB, lp, env });
    }

    // 2-voice Warm Space Choir (3 parallel vocal formants routed equally to centered bus — never split L/R!)
    const choirPans = [-0.22, 0.22];
    const formantFreqs: readonly [number, number, number] = [560, 1040, 2320];
    const formantQs: readonly [number, number, number] = [4.5, 5.5, 7.0];
    const formantGains: readonly [number, number, number] = [0.62, 0.34, 0.18];

    for (let i = 0; i < 2; i++) {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = "sawtooth";
      oscB.type = "sawtooth";
      oscA.frequency.value = 261.63;
      oscB.frequency.value = 261.63;
      oscA.detune.value = -6;
      oscB.detune.value = 6;

      const sum = ctx.createGain();
      sum.gain.value = 0.55;
      oscA.connect(sum);
      oscB.connect(sum);

      const env = ctx.createGain();
      env.gain.value = 0.0001;

      const f1 = ctx.createBiquadFilter();
      const f2 = ctx.createBiquadFilter();
      const f3 = ctx.createBiquadFilter();
      const filters = [f1, f2, f3];
      for (let k = 0; k < 3; k++) {
        filters[k].type = "bandpass";
        filters[k].frequency.value = formantFreqs[k];
        filters[k].Q.value = formantQs[k];
        const fg = ctx.createGain();
        fg.gain.value = formantGains[k];
        sum.connect(filters[k]);
        filters[k].connect(fg);
        fg.connect(env);
      }

      const pan = ctx.createStereoPanner();
      pan.pan.value = choirPans[i];
      env.connect(pan);
      pan.connect(busses.choirBus);

      oscA.start();
      oscB.start();
      this.choirVoices.push({ oscA, oscB, sum, f1, f2, f3, env });
    }

    // Solo Horn / Singing Lead channel & Solo Cello channel (balanced orchestral stage)
    this.leadVoice = this.createSoloChannel(busses.leadBus, -0.10, 1.0);
    this.celloVoice = this.createSoloChannel(busses.celloBus, 0.18, 0.65);
  }

  private foldHzToRange(hz: number, minHz: number, maxHz: number): number {
    if (!Number.isFinite(hz) || hz <= 0) return minHz;
    let out = hz;
    while (out > maxHz) out *= 0.5;
    while (out < minHz) out *= 2.0;
    return Math.max(minHz, Math.min(maxHz, out));
  }

  private createSoloChannel(
    bus: GainNode,
    panPos: number,
    vibratoScale: number,
  ): SoloChannel {
    const { ctx } = this;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = "sawtooth";
    oscB.type = "triangle";
    oscA.frequency.value = 220;
    oscB.frequency.value = 220;
    oscA.detune.value = -3.2;
    oscB.detune.value = 3.2;

    const vibratoGain = ctx.createGain();
    vibratoGain.gain.value = 0;
    this.vibratoLfo.connect(vibratoGain);
    vibratoGain.connect(oscA.detune);
    vibratoGain.connect(oscB.detune);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    lp.Q.value = 1.1;

    const env = ctx.createGain();
    env.gain.value = 0.0001;

    const pan = ctx.createStereoPanner();
    pan.pan.value = panPos;

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(env);
    env.connect(pan);
    pan.connect(bus);

    oscA.start();
    oscB.start();
    void vibratoScale;
    return { oscA, oscB, lp, env, vibratoGain };
  }

  triggerPipeOrgan(
    chordHz: ReadonlyArray<number>,
    t: number,
    durSec: number,
    amp: number,
    register: "foundation" | "full" | "cathedral" | "muted" = "full",
  ): void {
    if (this.disposed) return;
    const safeT = Math.max(this.ctx.currentTime + 0.014, t);
    const count = Math.min(this.organVoices.length, chordHz.length);
    const perVoiceAmp = safeExpTarget(amp / Math.max(1.5, Math.sqrt(Math.max(1, count))));

    const lpStart =
      register === "cathedral" ? 2800 : register === "full" ? 1850 : register === "muted" ? 680 : 1150;
    const mixAmp =
      register === "cathedral" ? 0.52 : register === "full" ? 0.34 : register === "muted" ? 0.08 : 0.18;

    for (let i = 0; i < this.organVoices.length; i++) {
      const v = this.organVoices[i];
      v.oscA.frequency.cancelScheduledValues(safeT);
      v.oscB.frequency.cancelScheduledValues(safeT);
      v.mixGain.gain.cancelScheduledValues(safeT);
      v.lp.frequency.cancelScheduledValues(safeT);
      v.env.gain.cancelScheduledValues(safeT);

      if (i >= count) {
        v.env.gain.setTargetAtTime(0.0001, safeT, 0.04);
        continue;
      }

      const hz = this.foldHzToRange(chordHz[i], 40, 1800);
      // Discrete step on wind-chest attack (zero pitch-glide siren!)
      v.oscA.frequency.setValueAtTime(hz, safeT);
      v.oscB.frequency.setValueAtTime(hz * 2.0, safeT);
      v.mixGain.gain.setValueAtTime(mixAmp, safeT);

      v.lp.frequency.setValueAtTime(Math.max(240, lpStart * 0.55), safeT);
      v.lp.frequency.exponentialRampToValueAtTime(lpStart, safeT + Math.min(0.45, durSec * 0.35));

      const relAt = safeT + Math.max(0.25, durSec - 0.16);
      const fadeStart = Math.max(this.ctx.currentTime, safeT - 0.012);
      const curEnv = Math.max(0.0001, v.env.gain.value);
      v.env.gain.setValueAtTime(curEnv, fadeStart);
      v.env.gain.linearRampToValueAtTime(0.0001, safeT);
      v.env.gain.linearRampToValueAtTime(perVoiceAmp, safeT + 0.065);
      v.env.gain.linearRampToValueAtTime(perVoiceAmp * 0.9, relAt);
      v.env.gain.exponentialRampToValueAtTime(0.0001, relAt + 0.22);
    }
  }

  triggerStringsAndBrass(
    chordHz: ReadonlyArray<number>,
    t: number,
    durSec: number,
    amp: number,
    cs80BrassAmt = 0.0,
  ): void {
    if (this.disposed) return;
    const safeT = Math.max(this.ctx.currentTime + 0.014, t);
    const count = Math.min(this.stringVoices.length, chordHz.length);
    const perVoiceAmp = safeExpTarget(amp / Math.max(1.5, Math.sqrt(Math.max(1, count))));

    const baseCut = 880 + cs80BrassAmt * 720;
    const peakCut = 1750 + cs80BrassAmt * 1850;
    const qVal = 0.8 + cs80BrassAmt * 1.4;

    for (let i = 0; i < this.stringVoices.length; i++) {
      const v = this.stringVoices[i];
      v.oscA.frequency.cancelScheduledValues(safeT);
      v.oscB.frequency.cancelScheduledValues(safeT);
      v.lp.frequency.cancelScheduledValues(safeT);
      v.env.gain.cancelScheduledValues(safeT);

      if (i >= count) {
        v.env.gain.setTargetAtTime(0.0001, safeT, 0.05);
        continue;
      }

      const hz = this.foldHzToRange(chordHz[i], 55, 1800);
      // CS-80 subtle pitch ribbon grace (2.5% drift settling cleanly in 60ms)
      const ribbonHz = cs80BrassAmt > 0.25 ? hz * 0.985 : hz;
      v.oscA.frequency.setValueAtTime(ribbonHz, safeT);
      v.oscB.frequency.setValueAtTime(ribbonHz, safeT);
      if (cs80BrassAmt > 0.25) {
        v.oscA.frequency.exponentialRampToValueAtTime(hz, safeT + 0.075);
        v.oscB.frequency.exponentialRampToValueAtTime(hz, safeT + 0.075);
      }

      v.lp.Q.setValueAtTime(qVal, safeT);
      v.lp.frequency.setValueAtTime(baseCut, safeT);
      v.lp.frequency.exponentialRampToValueAtTime(peakCut, safeT + Math.min(0.65, durSec * 0.42));
      v.lp.frequency.exponentialRampToValueAtTime(Math.max(420, baseCut * 0.85), safeT + Math.max(0.4, durSec));

      const att = 0.14 + (1 - Math.min(1, cs80BrassAmt)) * 0.18;
      const relAt = safeT + Math.max(att + 0.08, durSec - 0.18);
      const fadeStart = Math.max(this.ctx.currentTime, safeT - 0.012);
      const curEnv = Math.max(0.0001, v.env.gain.value);
      v.env.gain.setValueAtTime(curEnv, fadeStart);
      v.env.gain.linearRampToValueAtTime(0.0001, safeT);
      v.env.gain.linearRampToValueAtTime(perVoiceAmp, safeT + att);
      v.env.gain.linearRampToValueAtTime(perVoiceAmp * 0.86, relAt);
      v.env.gain.exponentialRampToValueAtTime(0.0001, relAt + 0.26);
    }
  }

  triggerChoir(chordHz: ReadonlyArray<number>, t: number, durSec: number, amp: number): void {
    if (this.disposed) return;
    const safeT = Math.max(this.ctx.currentTime + 0.014, t);
    const count = Math.min(this.choirVoices.length, chordHz.length);
    const perVoiceAmp = safeExpTarget(amp / Math.max(1.2, count));

    for (let i = 0; i < this.choirVoices.length; i++) {
      const v = this.choirVoices[i];
      v.oscA.frequency.cancelScheduledValues(safeT);
      v.oscB.frequency.cancelScheduledValues(safeT);
      v.env.gain.cancelScheduledValues(safeT);

      if (i >= count) {
        v.env.gain.setTargetAtTime(0.0001, safeT, 0.05);
        continue;
      }

      const hz = this.foldHzToRange(chordHz[i], 130, 920);
      v.oscA.frequency.setValueAtTime(hz, safeT);
      v.oscB.frequency.setValueAtTime(hz, safeT);

      const relAt = safeT + Math.max(0.28, durSec - 0.2);
      const fadeStart = Math.max(this.ctx.currentTime, safeT - 0.012);
      const curEnv = Math.max(0.0001, v.env.gain.value);
      v.env.gain.setValueAtTime(curEnv, fadeStart);
      v.env.gain.linearRampToValueAtTime(0.0001, safeT);
      v.env.gain.linearRampToValueAtTime(perVoiceAmp, safeT + 0.24);
      v.env.gain.linearRampToValueAtTime(perVoiceAmp * 0.88, relAt);
      v.env.gain.exponentialRampToValueAtTime(0.0001, relAt + 0.28);
    }
  }

  triggerSolo(
    kind: "lead" | "horn" | "cello",
    hz: number,
    fromHz: number,
    t: number,
    durSec: number,
    amp: number,
  ): void {
    if (this.disposed) return;
    const safeT = Math.max(this.ctx.currentTime + 0.014, t);
    const ch = kind === "cello" ? this.celloVoice : this.leadVoice;
    const clampedHz =
      kind === "horn"
        ? this.foldHzToRange(hz, 145, 698) // harmonic octave fold into F3..F5 French horn range
        : kind === "cello"
          ? this.foldHzToRange(hz, 65, 349) // harmonic octave fold into C2..F4 cello range
          : this.foldHzToRange(hz, 196, 1175); // harmonic octave fold into G3..D6

    ch.oscA.frequency.cancelScheduledValues(safeT);
    ch.oscB.frequency.cancelScheduledValues(safeT);
    ch.lp.frequency.cancelScheduledValues(safeT);
    ch.env.gain.cancelScheduledValues(safeT);
    ch.vibratoGain.gain.cancelScheduledValues(safeT);

    const isLegato = fromHz > 20 && Math.abs(fromHz - clampedHz) > 0.5;
    if (isLegato) {
      const startHz =
        kind === "horn"
          ? this.foldHzToRange(fromHz, 145, 698)
          : kind === "cello"
            ? this.foldHzToRange(fromHz, 65, 349)
            : this.foldHzToRange(fromHz, 196, 1175);
      ch.oscA.frequency.setValueAtTime(startHz, safeT);
      ch.oscB.frequency.setValueAtTime(startHz, safeT);
      ch.oscA.frequency.exponentialRampToValueAtTime(clampedHz, safeT + 0.065);
      ch.oscB.frequency.exponentialRampToValueAtTime(clampedHz, safeT + 0.065);
    } else {
      ch.oscA.frequency.setValueAtTime(clampedHz, safeT);
      ch.oscB.frequency.setValueAtTime(clampedHz, safeT);
    }

    const baseCut = kind === "horn" ? 560 : kind === "cello" ? 480 : 1250;
    const peakCut = kind === "horn" ? 2150 : kind === "cello" ? 1320 : 2850;
    ch.lp.Q.setValueAtTime(kind === "horn" ? 1.8 : 1.05, safeT);
    ch.lp.frequency.setValueAtTime(baseCut, safeT);
    ch.lp.frequency.exponentialRampToValueAtTime(peakCut, safeT + Math.min(0.16, durSec * 0.35));
    ch.lp.frequency.exponentialRampToValueAtTime(Math.max(360, baseCut * 1.25), safeT + Math.max(0.24, durSec));

    ch.vibratoGain.gain.setValueAtTime(0, safeT);
    ch.vibratoGain.gain.linearRampToValueAtTime(kind === "horn" ? 5.5 : kind === "cello" ? 5.8 : 8.5, safeT + Math.min(0.28, durSec * 0.45));

    const safeAmp = safeExpTarget(amp);
    const att = kind === "cello" ? 0.075 : 0.045;
    const relAt = safeT + Math.max(att + 0.04, durSec - 0.08);
    if (!isLegato) {
      const fadeStart = Math.max(this.ctx.currentTime, safeT - 0.012);
      const curEnv = Math.max(0.0001, ch.env.gain.value);
      ch.env.gain.setValueAtTime(curEnv, fadeStart);
      ch.env.gain.linearRampToValueAtTime(0.0001, safeT);
    }
    ch.env.gain.linearRampToValueAtTime(safeAmp, safeT + att);
    ch.env.gain.linearRampToValueAtTime(safeAmp * 0.88, relAt);
    ch.env.gain.exponentialRampToValueAtTime(0.0001, relAt + 0.14);
  }

  silenceAll(now: number): void {
    const safeT = Math.max(this.ctx.currentTime, now);
    const envs = [
      ...this.organVoices.map((v) => v.env),
      ...this.stringVoices.map((v) => v.env),
      ...this.choirVoices.map((v) => v.env),
      this.leadVoice.env,
      this.celloVoice.env,
    ];
    for (const env of envs) {
      env.gain.cancelScheduledValues(safeT);
      env.gain.setTargetAtTime(0.0001, safeT, 0.018);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const oscs: OscillatorNode[] = [
      this.vibratoLfo,
      ...this.organVoices.flatMap((v) => [v.oscA, v.oscB]),
      ...this.stringVoices.flatMap((v) => [v.oscA, v.oscB]),
      ...this.choirVoices.flatMap((v) => [v.oscA, v.oscB]),
      this.leadVoice.oscA,
      this.leadVoice.oscB,
      this.celloVoice.oscA,
      this.celloVoice.oscB,
    ];
    for (const o of oscs) {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // already stopped
      }
    }
  }
}

// ============================================================================
// ONE-SHOT SAMPLE WRAPPERS & SPECIAL SFX VOICES
// ============================================================================

export function playFeltPianoSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
  pan = 0,
): void {
  const bank = getAudioSampleBank(ctx);
  playPitchZoneSample(ctx, pool, "piano", bus, bank.pianoZones, hz, t, amp, 1.2, pan);
}

export function playGlassBellSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
  pan = 0,
): void {
  const bank = getAudioSampleBank(ctx);
  playPitchZoneSample(ctx, pool, "bell", bus, bank.bellZones, hz, t, amp, 1.0, pan);
}

export function playChorusGuitarSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
  pan = 0.08,
): void {
  const bank = getAudioSampleBank(ctx);
  playPitchZoneSample(ctx, pool, "guitar", bus, bank.guitarZones, hz, t, amp, 0.95, pan);
}

export function playPickBassSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  const bank = getAudioSampleBank(ctx);
  playPitchZoneSample(ctx, pool, "bass", bus, bank.bassZones, hz, t, amp, 0.52, 0);
}

export function playSpiccatoSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  const bank = getAudioSampleBank(ctx);
  const safeAmp = Math.max(0.015, amp);
  playPitchZoneSample(ctx, pool, "spiccato", bus, bank.guitarZones, hz, t, safeAmp * 0.72, 0.24, -0.14);
}

export function playClockTickSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  t: number,
  amp: number,
): void {
  const bank = getAudioSampleBank(ctx);
  playSampledNote(ctx, pool, "fx", bus, bank.tick, 1.0, t, amp, 0.09, 0);
}

export function playDrumTokenSample(
  ctx: AudioContext,
  pool: CategoryVoicePool,
  bus: GainNode,
  token: DrumToken,
  t: number,
  amp: number,
): void {
  if (token === ".") return;
  const bank = getAudioSampleBank(ctx);
  const safeAmp = Math.max(0.02, amp);
  switch (token) {
    case "K":
      playSampledNote(ctx, pool, "drum", bus, bank.kick, 1.0, t, safeAmp * 0.92, 0.34, 0);
      break;
    case "S":
      playSampledNote(ctx, pool, "drum", bus, bank.snare, 1.0, t, safeAmp * 0.68, 0.32, 0);
      break;
    case "H":
      playSampledNote(ctx, pool, "drum", bus, bank.hatClosed, 1.0, t, safeAmp * 0.28, 0.085, 0.14);
      break;
    case "O":
      playSampledNote(ctx, pool, "drum", bus, bank.hatOpen, 1.0, t, safeAmp * 0.34, 0.36, 0.16);
      break;
    case "T":
      playSampledNote(ctx, pool, "drum", bus, bank.tom, 1.0, t, safeAmp * 0.65, 0.34, -0.2);
      break;
    case "A":
      playSampledNote(ctx, pool, "drum", bus, bank.kick, 1.0, t, safeAmp * 0.95, 0.34, 0);
      playSampledNote(ctx, pool, "drum", bus, bank.crash, 1.0, t, safeAmp * 0.42, 1.15, -0.24);
      break;
  }
}

export function playBraaam(
  host: VoiceHost,
  bus: GainNode,
  rootHz: number,
  t: number,
  amp: number,
): void {
  if (!host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const safeT = Math.max(ctx.currentTime + 0.005, t);
  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const oSub = ctx.createOscillator();
  const shaper = ctx.createWaveShaper();
  const lp = ctx.createBiquadFilter();
  const env = ctx.createGain();

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    try {
      const now = ctx.currentTime;
      env.gain.cancelScheduledValues(now);
      env.gain.setTargetAtTime(0.0001, now, 0.018);
      o1.stop(Math.max(safeT + 0.02, now + 0.05));
      o2.stop(Math.max(safeT + 0.02, now + 0.05));
      oSub.stop(Math.max(safeT + 0.02, now + 0.05));
    } catch {
      // already ended
    }
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    o1.disconnect();
    o2.disconnect();
    oSub.disconnect();
    shaper.disconnect();
    lp.disconnect();
    env.disconnect();
    return;
  }

  o1.type = "sawtooth";
  o2.type = "sawtooth";
  oSub.type = "triangle";
  const baseHz = Math.max(46, Math.min(92, rootHz * 0.5));
  o1.frequency.setValueAtTime(baseHz * 1.008, safeT);
  o1.frequency.exponentialRampToValueAtTime(baseHz, safeT + 0.14);
  // Detuned second brass rank (+4.5 cents) for lush cinematic ensemble weight
  o2.frequency.setValueAtTime(baseHz * 1.0106, safeT);
  o2.frequency.exponentialRampToValueAtTime(baseHz * 1.0026, safeT + 0.14);
  oSub.frequency.setValueAtTime(baseHz * 0.5, safeT);
  shaper.curve = host.waveBank.brassDriveCurve;
  shaper.oversample = "2x";

  lp.type = "lowpass";
  lp.Q.value = 2.1;
  lp.frequency.setValueAtTime(140, safeT);
  lp.frequency.exponentialRampToValueAtTime(1060, safeT + 0.14);
  lp.frequency.exponentialRampToValueAtTime(220, safeT + 2.45);

  const safeAmp = safeExpTarget(amp);
  env.gain.setValueAtTime(0.0001, safeT);
  env.gain.linearRampToValueAtTime(safeAmp, safeT + 0.085);
  env.gain.linearRampToValueAtTime(safeAmp * 0.85, safeT + 0.45);
  env.gain.exponentialRampToValueAtTime(0.0001, safeT + 2.55);

  o1.connect(shaper);
  o2.connect(shaper);
  oSub.connect(lp);
  shaper.connect(lp);
  lp.connect(env);
  env.connect(bus);

  o1.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    o1.disconnect();
    o2.disconnect();
    oSub.disconnect();
    shaper.disconnect();
    lp.disconnect();
    env.disconnect();
  };
  o1.start(safeT);
  o2.start(safeT);
  oSub.start(safeT);
  o1.stop(safeT + 2.6);
  o2.stop(safeT + 2.6);
  oSub.stop(safeT + 2.6);
}
