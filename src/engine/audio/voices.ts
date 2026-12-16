import type { DrumToken } from "./scores";
import {
  createCathedralImpulse,
  createPinkNoiseBuffer,
  createSoftClipCurve,
  type AudioWaveBank,
} from "./waves";

export { createCathedralImpulse, createPinkNoiseBuffer, createSoftClipCurve };

export type VoicePriority = "critical" | "high" | "normal" | "low";

export interface VoiceHost {
  ctx: AudioContext;
  waveBank: AudioWaveBank;
  brassDriveCurve: Float32Array<ArrayBuffer> | null;
  pinkNoiseBuffer: AudioBuffer | null;
  canAcquireVoice: (priority?: VoicePriority) => boolean;
  acquireVoice: (onForceStop?: () => void, priority?: VoicePriority) => boolean;
  releaseVoice: (onForceStop?: () => void) => void;
}

function safeQuickStop(
  ctx: AudioContext,
  scheduledStart: number,
  env: GainNode,
  nodes: ReadonlyArray<AudioScheduledSourceNode | null | undefined>,
  tc = 0.014,
): void {
  const now = ctx.currentTime;
  const stopAt =
    now >= scheduledStart ? now + tc * 3.5 : scheduledStart + 0.005;
  try {
    env.gain.cancelScheduledValues(now);
    if (now >= scheduledStart) {
      env.gain.setTargetAtTime(0.0001, now, tc);
    } else {
      env.gain.setValueAtTime(0.0001, now);
    }
    for (const node of nodes) {
      node?.stop(stopAt);
    }
  } catch {
    // Voice already ended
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
    safeQuickStop(ctx, t, env, [o1, o2, oSub], 0.018);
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
  o1.frequency.setValueAtTime(baseHz * 1.008, t);
  o1.frequency.exponentialRampToValueAtTime(baseHz, t + 0.14);
  o2.frequency.setValueAtTime(baseHz * 1.006, t);
  oSub.frequency.setValueAtTime(baseHz * 0.5, t);
  shaper.curve = host.waveBank.brassDriveCurve;

  lp.type = "lowpass";
  lp.Q.value = 2.4;
  lp.frequency.setValueAtTime(140, t);
  lp.frequency.exponentialRampToValueAtTime(1120, t + 0.14);
  lp.frequency.exponentialRampToValueAtTime(220, t + 2.55);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.085);
  env.gain.setValueAtTime(amp * 0.85, t + 0.48);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 2.75);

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
  o1.start(t);
  o2.start(t);
  oSub.start(t);
  o1.stop(t + 2.8);
  o2.stop(t + 2.8);
  oSub.stop(t + 2.8);
}

export function playPipeOrganChord(
  host: VoiceHost,
  bus: GainNode,
  chordHz: ReadonlyArray<number>,
  t: number,
  durSec: number,
  amp: number,
  register: "foundation" | "full" | "cathedral" | "muted" = "full",
): void {
  if (amp <= 0.015 || chordHz.length === 0 || !host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx, waveBank } = host;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  const cutoff =
    register === "cathedral"
      ? 3600
      : register === "full"
        ? 2350
        : register === "foundation"
          ? 1450
          : 820;
  lp.frequency.setValueAtTime(cutoff * 0.72, t);
  lp.frequency.linearRampToValueAtTime(cutoff, t + 0.18);
  lp.Q.value = 0.7;

  const env = ctx.createGain();
  const rel = Math.max(0.65, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.065);
  env.gain.setValueAtTime(amp * 0.88, Math.max(t + 0.12, t + rel * 0.72));
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  const oscs: OscillatorNode[] = [];
  const pans: StereoPannerNode[] = [];
  let chiffSrc: AudioBufferSourceNode | null = null;
  let chiffBp: BiquadFilterNode | null = null;
  let chiffGain: GainNode | null = null;

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [...oscs, chiffSrc], 0.02);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    lp.disconnect();
    env.disconnect();
    return;
  }

  const useMixture = register === "cathedral" || register === "full";
  const wave = useMixture ? waveBank.organMixtureWave : waveBank.organFoundationWave;

  for (let i = 0; i < chordHz.length; i++) {
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave);
    o.frequency.setValueAtTime(chordHz[i], t);
    o.detune.value = (i - (chordHz.length - 1) * 0.5) * 3.8;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.55, Math.min(0.55, (i - (chordHz.length - 1) * 0.5) * 0.24));
    o.connect(p);
    p.connect(lp);
    oscs.push(o);
    pans.push(p);
  }

  // Pneumatic pipe-organ air chiff at transient onset
  if (waveBank.pinkNoiseBuffer && register !== "muted") {
    chiffSrc = ctx.createBufferSource();
    chiffSrc.buffer = waveBank.pinkNoiseBuffer;
    chiffBp = ctx.createBiquadFilter();
    chiffBp.type = "bandpass";
    chiffBp.frequency.value = Math.min(2600, chordHz[0] * 3.2);
    chiffBp.Q.value = 1.6;
    chiffGain = ctx.createGain();
    chiffGain.gain.setValueAtTime(amp * 0.18, t);
    chiffGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    chiffSrc.connect(chiffBp);
    chiffBp.connect(chiffGain);
    chiffGain.connect(bus);
    chiffSrc.start(t, 0, 0.09);
  }

  lp.connect(env);
  env.connect(bus);

  oscs[0].onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    for (const o of oscs) o.disconnect();
    for (const p of pans) p.disconnect();
    lp.disconnect();
    env.disconnect();
    chiffSrc?.disconnect();
    chiffBp?.disconnect();
    chiffGain?.disconnect();
  };
  for (const o of oscs) {
    o.start(t);
    o.stop(t + rel + 0.05);
  }
}

export function playSpaceChoir(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  durSec: number,
  amp: number,
): void {
  if (amp <= 0.015 || !host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;

  const f1 = ctx.createBiquadFilter();
  f1.type = "bandpass";
  f1.frequency.setValueAtTime(720, t); // "Ah" -> "Oo" vowel sweep
  f1.frequency.exponentialRampToValueAtTime(380, t + Math.max(0.8, durSec * 0.75));
  f1.Q.value = 2.6;

  const f2 = ctx.createBiquadFilter();
  f2.type = "bandpass";
  f2.frequency.setValueAtTime(1240, t);
  f2.frequency.exponentialRampToValueAtTime(790, t + Math.max(0.8, durSec * 0.75));
  f2.Q.value = 3.2;

  const env = ctx.createGain();
  const rel = Math.max(1.2, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp * 0.72, t + 0.36);
  env.gain.setValueAtTime(amp * 0.65, t + rel * 0.68);
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  const panL = ctx.createStereoPanner();
  const panR = ctx.createStereoPanner();
  panL.pan.value = -0.34;
  panR.pan.value = 0.34;

  const oscs: OscillatorNode[] = [];
  const vib = ctx.createOscillator();
  const vibG = ctx.createGain();

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [...oscs, vib], 0.02);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    f1.disconnect();
    f2.disconnect();
    env.disconnect();
    panL.disconnect();
    panR.disconnect();
    vib.disconnect();
    vibG.disconnect();
    return;
  }

  vib.frequency.value = 4.9;
  vibG.gain.setValueAtTime(0, t);
  vibG.gain.linearRampToValueAtTime(7.5, t + 0.35);
  vib.connect(vibG);

  const detunes = [-8, 0, 8, -5];
  const mults = [1.0, 1.0, 1.0, 1.5];
  for (let i = 0; i < detunes.length; i++) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(hz * mults[i], t);
    o.detune.value = detunes[i];
    vibG.connect(o.detune);
    o.connect(f1);
    o.connect(f2);
    oscs.push(o);
  }

  f1.connect(panL);
  f2.connect(panR);
  panL.connect(env);
  panR.connect(env);
  env.connect(bus);

  oscs[0].onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    for (const o of oscs) o.disconnect();
    vib.disconnect();
    vibG.disconnect();
    f1.disconnect();
    f2.disconnect();
    panL.disconnect();
    panR.disconnect();
    env.disconnect();
  };
  vib.start(t);
  vib.stop(t + rel + 0.05);
  for (const o of oscs) {
    o.start(t);
    o.stop(t + rel + 0.05);
  }
}

export function playFrenchHornLead(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  prevHz: number,
  t: number,
  durSec: number,
  amp: number,
  panVal = -0.14,
): void {
  if (amp <= 0.015 || !host.canAcquireVoice("critical")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;

  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const bellFormant = ctx.createBiquadFilter();
  bellFormant.type = "peaking";
  bellFormant.frequency.value = 540;
  bellFormant.Q.value = 1.4;
  bellFormant.gain.value = 4.5;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 1.5;

  const env = ctx.createGain();
  const vib = ctx.createOscillator();
  const vibG = ctx.createGain();
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.65, Math.min(0.65, panVal));

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [o1, o2, vib], 0.016);
  };

  if (!host.acquireVoice(stopQuick, "critical")) {
    o1.disconnect();
    o2.disconnect();
    bellFormant.disconnect();
    lp.disconnect();
    env.disconnect();
    vib.disconnect();
    vibG.disconnect();
    pan.disconnect();
    return;
  }

  const startHz = prevHz > 30 ? prevHz : hz * 0.972;
  const glideEnd = t + (prevHz > 30 ? 0.06 : 0.045);
  o1.type = "sawtooth";
  o2.type = "sawtooth";
  o1.frequency.setValueAtTime(startHz, t);
  o1.frequency.exponentialRampToValueAtTime(hz, glideEnd);
  o2.frequency.setValueAtTime(startHz * 1.0035, t);
  o2.frequency.exponentialRampToValueAtTime(hz * 1.0035, glideEnd);

  lp.frequency.setValueAtTime(Math.max(360, hz * 1.3), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(2650, hz * 4.2), t + 0.14);
  lp.frequency.exponentialRampToValueAtTime(Math.max(480, hz * 2.1), t + Math.max(0.35, durSec));

  vib.frequency.value = 4.6;
  vibG.gain.setValueAtTime(0, t);
  vibG.gain.linearRampToValueAtTime(6.0, t + Math.min(0.35, durSec * 0.45));
  vib.connect(vibG);
  vibG.connect(o1.detune);
  vibG.connect(o2.detune);

  const rel = Math.max(0.45, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.075);
  env.gain.setValueAtTime(amp * 0.86, t + rel * 0.72);
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  o1.connect(bellFormant);
  o2.connect(bellFormant);
  bellFormant.connect(lp);
  lp.connect(env);
  env.connect(pan);
  pan.connect(bus);

  o1.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    o1.disconnect();
    o2.disconnect();
    bellFormant.disconnect();
    lp.disconnect();
    env.disconnect();
    vib.disconnect();
    vibG.disconnect();
    pan.disconnect();
  };
  vib.start(t);
  o1.start(t);
  o2.start(t);
  vib.stop(t + rel + 0.05);
  o1.stop(t + rel + 0.05);
  o2.stop(t + rel + 0.05);
}

export function playCelloCounter(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  prevHz: number,
  t: number,
  durSec: number,
  amp: number,
  panVal = -0.26,
): void {
  if (amp <= 0.015 || !host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;

  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const body = ctx.createBiquadFilter();
  body.type = "peaking";
  body.frequency.value = 260;
  body.Q.value = 1.5;
  body.gain.value = 4.2;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(2400, hz * 5.2), t);
  lp.Q.value = 1.1;

  const env = ctx.createGain();
  const vib = ctx.createOscillator();
  const vibG = ctx.createGain();
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.7, Math.min(0.7, panVal));

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [o1, o2, vib], 0.016);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    o1.disconnect();
    o2.disconnect();
    body.disconnect();
    lp.disconnect();
    env.disconnect();
    vib.disconnect();
    vibG.disconnect();
    pan.disconnect();
    return;
  }

  const startHz = prevHz > 30 ? prevHz : hz * 0.988;
  o1.type = "sawtooth";
  o2.type = "triangle";
  o1.frequency.setValueAtTime(startHz, t);
  o1.frequency.exponentialRampToValueAtTime(hz, t + 0.065);
  o2.frequency.setValueAtTime(startHz, t);
  o2.frequency.exponentialRampToValueAtTime(hz, t + 0.065);
  o2.detune.value = 5.5;

  vib.frequency.value = 5.2;
  vibG.gain.setValueAtTime(0, t);
  vibG.gain.linearRampToValueAtTime(9.5, t + Math.min(0.32, durSec * 0.45));
  vib.connect(vibG);
  vibG.connect(o1.detune);
  vibG.connect(o2.detune);

  const rel = Math.max(0.5, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.11);
  env.gain.setValueAtTime(amp * 0.84, t + rel * 0.72);
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  o1.connect(body);
  o2.connect(body);
  body.connect(lp);
  lp.connect(env);
  env.connect(pan);
  pan.connect(bus);

  o1.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    o1.disconnect();
    o2.disconnect();
    body.disconnect();
    lp.disconnect();
    env.disconnect();
    vib.disconnect();
    vibG.disconnect();
    pan.disconnect();
  };
  vib.start(t);
  o1.start(t);
  o2.start(t);
  vib.stop(t + rel + 0.05);
  o1.stop(t + rel + 0.05);
  o2.stop(t + rel + 0.05);
}

export function playStringsChord(
  host: VoiceHost,
  bus: GainNode,
  rootHz: number,
  thirdRatio: number,
  tension01: number,
  t: number,
  amp: number,
  durSec = 3.4,
): void {
  if (!host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const ratios = [1.0, thirdRatio, 1.5, 2.0];
  const formant = ctx.createBiquadFilter();
  formant.type = "peaking";
  formant.frequency.value = 1120;
  formant.Q.value = 1.4;
  formant.gain.value = 3.2;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2850 + tension01 * 1250;

  const env = ctx.createGain();
  const vibLfo = ctx.createOscillator();
  const vibGain = ctx.createGain();
  const oscs: OscillatorNode[] = [];
  const pans: StereoPannerNode[] = [];

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [vibLfo, ...oscs], 0.016);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    formant.disconnect();
    lp.disconnect();
    env.disconnect();
    vibLfo.disconnect();
    vibGain.disconnect();
    return;
  }

  const rel = Math.max(1.2, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + Math.min(0.45, rel * 0.25));
  env.gain.setValueAtTime(amp * 0.86, t + rel * 0.65);
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  vibLfo.frequency.value = 5.1;
  vibGain.gain.setValueAtTime(0, t);
  vibGain.gain.linearRampToValueAtTime(6.5, t + 0.42);
  vibLfo.connect(vibGain);

  for (let i = 0; i < ratios.length; i++) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(rootHz * ratios[i], t);
    o.detune.value = (i - 1.5) * 4.8;
    const p = ctx.createStereoPanner();
    p.pan.value = (i % 2 === 0 ? -1 : 1) * (0.24 + i * 0.1);
    vibGain.connect(o.detune);
    o.connect(p);
    p.connect(formant);
    oscs.push(o);
    pans.push(p);
  }
  formant.connect(lp);
  lp.connect(env);
  env.connect(bus);

  oscs[0].onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    for (const o of oscs) o.disconnect();
    for (const p of pans) p.disconnect();
    vibLfo.disconnect();
    vibGain.disconnect();
    formant.disconnect();
    lp.disconnect();
    env.disconnect();
  };
  vibLfo.start(t);
  vibLfo.stop(t + rel + 0.05);
  for (const o of oscs) {
    o.start(t);
    o.stop(t + rel + 0.05);
  }
}

export function playCs80BrassPad(
  host: VoiceHost,
  bus: GainNode,
  rootHz: number,
  thirdRatio: number,
  t: number,
  amp: number,
  durSec = 3.45,
): void {
  if (!host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 2.6;
  lp.frequency.setValueAtTime(220, t);
  lp.frequency.exponentialRampToValueAtTime(1780, t + 0.68);
  lp.frequency.exponentialRampToValueAtTime(520, t + Math.max(1.2, durSec - 0.25));

  const env = ctx.createGain();
  const vibLfo = ctx.createOscillator();
  const vibDepth = ctx.createGain();
  const panL = ctx.createStereoPanner();
  const panR = ctx.createStereoPanner();
  panL.pan.value = -0.28;
  panR.pan.value = 0.28;
  const oscs: OscillatorNode[] = [];

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [vibLfo, ...oscs], 0.016);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    lp.disconnect();
    env.disconnect();
    vibLfo.disconnect();
    vibDepth.disconnect();
    panL.disconnect();
    panR.disconnect();
    return;
  }

  const rel = Math.max(1.2, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.42);
  env.gain.setValueAtTime(amp * 0.84, t + rel * 0.62);
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  vibLfo.frequency.value = 4.8;
  vibDepth.gain.setValueAtTime(0, t);
  vibDepth.gain.linearRampToValueAtTime(8.5, t + 0.55);
  vibLfo.connect(vibDepth);

  const ratios = [1.0, thirdRatio, 1.5, 2.0];
  for (let i = 0; i < ratios.length; i++) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    const f = rootHz * ratios[i];
    o.frequency.setValueAtTime(f * 0.986, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.16);
    o.detune.value = (i - 1.5) * 7.2;
    vibDepth.connect(o.detune);
    o.connect(i % 2 === 0 ? panL : panR);
    oscs.push(o);
  }
  panL.connect(lp);
  panR.connect(lp);
  lp.connect(env);
  env.connect(bus);

  oscs[0].onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    for (const o of oscs) o.disconnect();
    vibLfo.disconnect();
    vibDepth.disconnect();
    panL.disconnect();
    panR.disconnect();
    lp.disconnect();
    env.disconnect();
  };
  vibLfo.start(t);
  vibLfo.stop(t + rel + 0.05);
  for (const o of oscs) {
    o.start(t);
    o.stop(t + rel + 0.05);
  }
}

export function playFeltPiano(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
  panVal: number,
): void {
  if (!host.canAcquireVoice("normal")) return;
  let cleaned = false;
  let released = false;
  const { ctx, waveBank } = host;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const oscUnison = ctx.createOscillator();
  const env = ctx.createGain();
  const h2 = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.8, Math.min(0.8, panVal));

  let hammerSrc: AudioBufferSourceNode | null = null;
  let hammerLp: BiquadFilterNode | null = null;
  let hammerGain: GainNode | null = null;

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [osc1, oscUnison, osc2, hammerSrc], 0.012);
  };

  if (!host.acquireVoice(stopQuick, "normal")) {
    osc1.disconnect();
    oscUnison.disconnect();
    osc2.disconnect();
    env.disconnect();
    h2.disconnect();
    lp.disconnect();
    pan.disconnect();
    return;
  }

  osc1.setPeriodicWave(waveBank.feltPianoWave);
  osc1.frequency.setValueAtTime(hz, t);
  oscUnison.type = "triangle";
  oscUnison.frequency.setValueAtTime(hz, t);
  oscUnison.detune.value = 2.6;

  osc2.type = "sine";
  osc2.frequency.setValueAtTime(hz * 2.0, t);
  h2.gain.setValueAtTime(0.26, t);
  h2.gain.exponentialRampToValueAtTime(0.032, t + 0.58);

  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(3900, hz * 4.8), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(380, hz * 1.55), t + 1.2);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.014);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);

  osc1.connect(lp);
  oscUnison.connect(lp);
  osc2.connect(h2);
  h2.connect(lp);
  lp.connect(env);
  env.connect(pan);
  pan.connect(bus);

  if (waveBank.pinkNoiseBuffer) {
    hammerSrc = ctx.createBufferSource();
    hammerSrc.buffer = waveBank.pinkNoiseBuffer;
    hammerLp = ctx.createBiquadFilter();
    hammerLp.type = "lowpass";
    hammerLp.frequency.setValueAtTime(1450, t);
    hammerGain = ctx.createGain();
    hammerGain.gain.setValueAtTime(amp * 0.14, t);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    hammerSrc.connect(hammerLp);
    hammerLp.connect(hammerGain);
    hammerGain.connect(pan);
    hammerSrc.start(t, 0, 0.03);
  }

  osc1.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    osc1.disconnect();
    oscUnison.disconnect();
    osc2.disconnect();
    h2.disconnect();
    lp.disconnect();
    env.disconnect();
    pan.disconnect();
    hammerSrc?.disconnect();
    hammerLp?.disconnect();
    hammerGain?.disconnect();
  };
  osc1.start(t);
  oscUnison.start(t);
  osc2.start(t);
  osc1.stop(t + 1.85);
  oscUnison.stop(t + 1.85);
  osc2.stop(t + 1.85);
}

export function playGlassBellArp(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
  panVal: number,
): void {
  if (!host.canAcquireVoice("normal")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const carrier = ctx.createOscillator();
  const env = ctx.createGain();
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.8, Math.min(0.8, panVal));

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [mod, carrier], 0.012);
  };

  if (!host.acquireVoice(stopQuick, "normal")) {
    mod.disconnect();
    modGain.disconnect();
    carrier.disconnect();
    env.disconnect();
    pan.disconnect();
    return;
  }

  carrier.type = "sine";
  carrier.frequency.setValueAtTime(hz, t);
  carrier.detune.setValueAtTime(-3, t);
  carrier.detune.linearRampToValueAtTime(4, t + 0.65);

  mod.type = "sine";
  mod.frequency.setValueAtTime(hz * 2.756, t);
  modGain.gain.setValueAtTime(hz * 0.82, t);
  modGain.gain.exponentialRampToValueAtTime(1.5, t + 0.5);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 1.48);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(env);
  env.connect(pan);
  pan.connect(bus);

  carrier.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    mod.disconnect();
    modGain.disconnect();
    carrier.disconnect();
    env.disconnect();
    pan.disconnect();
  };
  mod.start(t);
  carrier.start(t);
  mod.stop(t + 1.52);
  carrier.stop(t + 1.52);
}

export function playSingingLead(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  prevHz: number,
  t: number,
  durSec: number,
  amp: number,
  panVal: number,
): void {
  if (!host.canAcquireVoice("critical")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const env = ctx.createGain();
  const vibLfo = ctx.createOscillator();
  const vibGain = ctx.createGain();
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.7, Math.min(0.7, panVal));

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [o1, o2, vibLfo], 0.015);
  };

  if (!host.acquireVoice(stopQuick, "critical")) {
    o1.disconnect();
    o2.disconnect();
    lp.disconnect();
    env.disconnect();
    vibLfo.disconnect();
    vibGain.disconnect();
    pan.disconnect();
    return;
  }

  const glideFrom = prevHz > 30 ? prevHz : hz * 0.98;
  o1.type = "triangle";
  o2.type = "sawtooth";
  o1.frequency.setValueAtTime(glideFrom, t);
  o1.frequency.exponentialRampToValueAtTime(hz, t + 0.055);
  o2.frequency.setValueAtTime(glideFrom * 1.003, t);
  o2.frequency.exponentialRampToValueAtTime(hz * 1.003, t + 0.055);

  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(3400, hz * 3.8), t);
  lp.Q.value = 1.6;

  vibLfo.frequency.value = 5.4;
  vibGain.gain.setValueAtTime(0, t);
  vibGain.gain.linearRampToValueAtTime(9.5, t + Math.min(0.28, durSec * 0.4));
  vibLfo.connect(vibGain);
  vibGain.connect(o1.detune);
  vibGain.connect(o2.detune);

  const rel = Math.max(0.28, durSec);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.04);
  env.gain.setValueAtTime(amp * 0.82, t + rel * 0.65);
  env.gain.exponentialRampToValueAtTime(0.0001, t + rel);

  o1.connect(lp);
  o2.connect(lp);
  lp.connect(env);
  env.connect(pan);
  pan.connect(bus);

  o1.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    o1.disconnect();
    o2.disconnect();
    lp.disconnect();
    env.disconnect();
    vibLfo.disconnect();
    vibGain.disconnect();
    pan.disconnect();
  };
  vibLfo.start(t);
  o1.start(t);
  o2.start(t);
  vibLfo.stop(t + rel + 0.05);
  o1.stop(t + rel + 0.05);
  o2.stop(t + rel + 0.05);
}

export function playSpiccato(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  if (!host.canAcquireVoice("low")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const o1 = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const env = ctx.createGain();

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [o1], 0.01);
  };

  if (!host.acquireVoice(stopQuick, "low")) {
    o1.disconnect();
    bp.disconnect();
    env.disconnect();
    return;
  }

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
  env.connect(bus);
  o1.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    o1.disconnect();
    bp.disconnect();
    env.disconnect();
  };
  o1.start(t);
  o1.stop(t + 0.18);
}

export function playChorusGuitar(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  if (!host.canAcquireVoice("normal")) return;
  let cleaned = false;
  let released = false;
  const { ctx, waveBank } = host;
  const oL = ctx.createOscillator();
  const oR = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const env = ctx.createGain();
  const pan = ctx.createStereoPanner();
  pan.pan.value = 0.22;

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [oL, oR], 0.012);
  };

  if (!host.acquireVoice(stopQuick, "normal")) {
    oL.disconnect();
    oR.disconnect();
    bp.disconnect();
    env.disconnect();
    pan.disconnect();
    return;
  }

  oL.setPeriodicWave(waveBank.cleanGuitarWave);
  oR.type = "triangle";
  oL.frequency.setValueAtTime(hz, t);
  oR.frequency.setValueAtTime(hz * 1.0042, t);

  bp.type = "bandpass";
  bp.frequency.setValueAtTime(Math.min(3600, hz * 3.9), t);
  bp.Q.value = 1.05;

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.009);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);

  oL.connect(bp);
  oR.connect(bp);
  bp.connect(env);
  env.connect(pan);
  pan.connect(bus);
  oL.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    oL.disconnect();
    oR.disconnect();
    bp.disconnect();
    env.disconnect();
    pan.disconnect();
  };
  oL.start(t);
  oR.start(t);
  oL.stop(t + 0.56);
  oR.stop(t + 0.56);
}

export function playBassPulse(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  if (!host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx, waveBank } = host;
  const osc = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const env = ctx.createGain();

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, env, [osc], 0.01);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    osc.disconnect();
    lp.disconnect();
    env.disconnect();
    return;
  }

  osc.setPeriodicWave(waveBank.bassPickWave);
  osc.frequency.setValueAtTime(hz, t);
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(520, t);
  lp.frequency.exponentialRampToValueAtTime(165, t + 0.21);
  lp.Q.value = 2.0;

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

  osc.connect(lp);
  lp.connect(env);
  env.connect(bus);
  osc.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    osc.disconnect();
    lp.disconnect();
    env.disconnect();
  };
  osc.start(t);
  osc.stop(t + 0.28);
}

function triggerKick(
  host: VoiceHost,
  bus: GainNode,
  t: number,
  amp: number,
  punchFreq = 128,
): void {
  if (!host.canAcquireVoice("normal")) return;
  let cleaned = false;
  let released = false;
  const { ctx } = host;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, g, [osc], 0.01);
  };
  if (!host.acquireVoice(stopQuick, "normal")) {
    osc.disconnect();
    g.disconnect();
    return;
  }
  osc.type = "sine";
  osc.frequency.setValueAtTime(punchFreq, t);
  osc.frequency.exponentialRampToValueAtTime(44, t + 0.085);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(amp, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(g);
  g.connect(bus);
  osc.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    osc.disconnect();
    g.disconnect();
  };
  osc.start(t);
  osc.stop(t + 0.22);
}

function triggerNoiseDrum(
  host: VoiceHost,
  bus: GainNode,
  t: number,
  amp: number,
  kind: "snare" | "hat" | "openhat",
): void {
  if (!host.waveBank.pinkNoiseBuffer || !host.canAcquireVoice("low")) return;
  let cleaned = false;
  let released = false;
  const { ctx, waveBank } = host;
  const src = ctx.createBufferSource();
  src.buffer = waveBank.pinkNoiseBuffer;
  const filt = ctx.createBiquadFilter();
  filt.type = kind === "snare" ? "bandpass" : "highpass";
  filt.frequency.value = kind === "snare" ? 1480 : kind === "openhat" ? 5200 : 6800;
  filt.Q.value = kind === "snare" ? 1.2 : 0.7;
  const g = ctx.createGain();
  const dur = kind === "snare" ? 0.145 : kind === "openhat" ? 0.16 : 0.042;
  const level = kind === "snare" ? amp * 0.24 : kind === "openhat" ? amp * 0.13 : amp * 0.085;
  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, g, [src], 0.01);
  };
  if (!host.acquireVoice(stopQuick, "low")) {
    src.disconnect();
    filt.disconnect();
    g.disconnect();
    return;
  }
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt);
  filt.connect(g);
  g.connect(bus);
  src.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
    src.disconnect();
    filt.disconnect();
    g.disconnect();
  };
  src.start(t, 0, dur + 0.01);
}

export function playAnalogDrumStep(
  host: VoiceHost,
  bus: GainNode,
  stepInBar: number,
  t: number,
  amp: number,
  style: "postpunk" | "tight" | "none" = "postpunk",
  token?: DrumToken,
): void {
  if (style === "none" || amp <= 0.02) return;

  if (token) {
    if (token === ".") return;
    if (token === "K") {
      triggerKick(host, bus, t, amp * (style === "tight" ? 0.3 : 0.44), style === "tight" ? 110 : 128);
      return;
    }
    if (token === "S") {
      triggerNoiseDrum(host, bus, t, amp, "snare");
      return;
    }
    if (token === "H") {
      triggerNoiseDrum(host, bus, t, amp, "hat");
      return;
    }
    if (token === "O") {
      triggerNoiseDrum(host, bus, t, amp, "openhat");
      return;
    }
    if (token === "A") {
      triggerKick(host, bus, t, amp * 0.46, 134);
      triggerNoiseDrum(host, bus, t, amp * 0.78, "openhat");
      return;
    }
  }

  if (style === "tight") {
    if (stepInBar === 0 || stepInBar === 3) {
      triggerKick(host, bus, t, amp * 0.28, 108);
    }
    return;
  }

  if (stepInBar === 0 || stepInBar === 4) {
    triggerKick(host, bus, t, amp * 0.44, 125);
  }
  const kind = stepInBar === 2 || stepInBar === 6 ? "snare" : "hat";
  triggerNoiseDrum(host, bus, t, amp, kind);
}

export function playClockTick(
  host: VoiceHost,
  bus: GainNode,
  t: number,
  amp = 0.26,
): void {
  if (!host.canAcquireVoice("high")) return;
  let cleaned = false;
  let released = false;
  const { ctx, waveBank } = host;
  const oscBody = ctx.createOscillator();
  const oscSub = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  const subGain = ctx.createGain();

  let clickSrc: AudioBufferSourceNode | null = null;
  let clickHp: BiquadFilterNode | null = null;
  let clickGain: GainNode | null = null;

  const stopQuick = () => {
    if (released) return;
    released = true;
    host.releaseVoice(stopQuick);
    safeQuickStop(ctx, t, g, [oscBody, oscSub, clickSrc], 0.01);
  };

  if (!host.acquireVoice(stopQuick, "high")) {
    oscBody.disconnect();
    oscSub.disconnect();
    bp.disconnect();
    g.disconnect();
    subGain.disconnect();
    return;
  }

  oscBody.type = "triangle";
  oscBody.frequency.setValueAtTime(640, t);
  oscBody.frequency.exponentialRampToValueAtTime(185, t + 0.045);
  bp.type = "bandpass";
  bp.frequency.value = 560;
  bp.Q.value = 3.0;

  oscSub.type = "sine";
  oscSub.frequency.setValueAtTime(98, t);
  oscSub.frequency.exponentialRampToValueAtTime(44, t + 0.08);
  subGain.gain.value = 0.55;

  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(amp, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

  oscBody.connect(bp);
  bp.connect(g);
  oscSub.connect(subGain);
  subGain.connect(g);
  g.connect(bus);

  if (waveBank.pinkNoiseBuffer) {
    clickSrc = ctx.createBufferSource();
    clickSrc.buffer = waveBank.pinkNoiseBuffer;
    clickHp = ctx.createBiquadFilter();
    clickHp.type = "bandpass";
    clickHp.frequency.value = 1850;
    clickHp.Q.value = 2.4;
    clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(amp * 0.52, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    clickSrc.connect(clickHp);
    clickHp.connect(clickGain);
    clickGain.connect(bus);
    clickSrc.start(t, 0, 0.025);
  }

  oscBody.onended = () => {
    if (cleaned) return;
    cleaned = true;
    if (!released) {
      released = true;
      host.releaseVoice(stopQuick);
    }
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
