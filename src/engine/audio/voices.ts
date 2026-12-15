/**
 * Procedural Web Audio synthesis voices & impulse builders for Ephemeris v6.0.
 * Shared buffers and curves prevent per-note allocations and keep GC paused-free.
 */

import { xorshiftNoise } from "../../domain/random";

export function createCathedralImpulse(ctx: AudioContext, durationSec = 4.2): AudioBuffer {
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

export function createOrganWave(ctx: AudioContext): PeriodicWave {
  const real = new Float32Array(10);
  const imag = new Float32Array([0, 1.0, 0.54, 0.28, 0.34, 0.1, 0.18, 0.05, 0.09, 0.04]);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

export function createSoftClipCurve(drive = 1.45, samples = 1024): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

export function createPinkNoiseBuffer(ctx: AudioContext, seconds = 0.5): AudioBuffer {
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

export interface VoiceHost {
  ctx: AudioContext;
  acquireVoice(): boolean;
  releaseVoice(): void;
  pinkNoiseBuffer: AudioBuffer | null;
  brassDriveCurve: Float32Array<ArrayBuffer> | null;
}

export function playBraaam(
  host: VoiceHost,
  bus: GainNode,
  rootHz: number,
  t: number,
  amp: number,
): void {
  if (!host.brassDriveCurve || !host.acquireVoice()) return;
  const { ctx } = host;
  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const oSub = ctx.createOscillator();
  const shaper = ctx.createWaveShaper();
  const lp = ctx.createBiquadFilter();
  const env = ctx.createGain();

  o1.type = "sawtooth";
  o2.type = "sawtooth";
  oSub.type = "triangle";
  const baseHz = Math.max(46, Math.min(92, rootHz * 0.5));
  o1.frequency.setValueAtTime(baseHz, t);
  o2.frequency.setValueAtTime(baseHz * 1.006, t);
  oSub.frequency.setValueAtTime(baseHz * 0.5, t);
  shaper.curve = host.brassDriveCurve;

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
  env.connect(bus);

  o1.onended = () => {
    host.releaseVoice();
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

export function playStringsChord(
  host: VoiceHost,
  bus: GainNode,
  rootHz: number,
  thirdRatio: number,
  tension01: number,
  t: number,
  amp: number,
): void {
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const ratios = [1.0, thirdRatio, 1.5];
  const formant = ctx.createBiquadFilter();
  formant.type = "peaking";
  formant.frequency.value = 1120;
  formant.Q.value = 1.4;
  formant.gain.value = 3.2;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2850 + tension01 * 1100;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.65);
  env.gain.setValueAtTime(amp * 0.86, t + 2.1);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);

  const vibLfo = ctx.createOscillator();
  vibLfo.frequency.value = 5.1;
  const vibGain = ctx.createGain();
  vibGain.gain.setValueAtTime(0, t);
  vibGain.gain.linearRampToValueAtTime(6.0, t + 0.45);
  vibLfo.connect(vibGain);

  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < ratios.length; i++) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(rootHz * ratios[i], t);
    o.detune.value = (i - 1) * 4.5;
    vibGain.connect(o.detune);
    o.connect(formant);
    oscs.push(o);
  }
  formant.connect(lp);
  lp.connect(env);
  env.connect(bus);

  oscs[0].onended = () => {
    host.releaseVoice();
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

export function playCs80BrassPad(
  host: VoiceHost,
  bus: GainNode,
  rootHz: number,
  thirdRatio: number,
  t: number,
  amp: number,
): void {
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 2.8;
  lp.frequency.setValueAtTime(240, t);
  lp.frequency.exponentialRampToValueAtTime(1650, t + 0.72);
  lp.frequency.exponentialRampToValueAtTime(520, t + 3.2);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.48);
  env.gain.setValueAtTime(amp * 0.82, t + 2.0);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 3.45);

  const ratios = [1.0, thirdRatio, 1.5, 2.0];
  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < ratios.length; i++) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    const f = rootHz * ratios[i];
    // Classic Vangelis CS-80 expressive pitch glide up into pitch
    o.frequency.setValueAtTime(f * 0.988, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.16);
    o.detune.value = (i - 1.5) * 6.5;
    o.connect(lp);
    oscs.push(o);
  }
  lp.connect(env);
  env.connect(bus);

  oscs[0].onended = () => {
    host.releaseVoice();
    for (const o of oscs) o.disconnect();
    lp.disconnect();
    env.disconnect();
  };
  for (const o of oscs) {
    o.start(t);
    o.stop(t + 3.5);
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
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const oscUnison = ctx.createOscillator();
  const env = ctx.createGain();
  const h2 = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  const pan = ctx.createStereoPanner();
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
  pan.connect(bus);

  let hammerSrc: AudioBufferSourceNode | null = null;
  let hammerGain: GainNode | null = null;
  if (host.pinkNoiseBuffer) {
    hammerSrc = ctx.createBufferSource();
    hammerSrc.buffer = host.pinkNoiseBuffer;
    hammerGain = ctx.createGain();
    hammerGain.gain.setValueAtTime(amp * 0.16, t);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    hammerSrc.connect(hammerGain);
    hammerGain.connect(pan);
    hammerSrc.start(t, 0, 0.03);
  }

  osc1.onended = () => {
    host.releaseVoice();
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

export function playGlassBellArp(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
  panVal: number,
): void {
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  // FM crystalline glass bell with gentle Soviet-era tape drift
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const carrier = ctx.createOscillator();
  const env = ctx.createGain();
  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.8, Math.min(0.8, panVal));

  carrier.type = "sine";
  carrier.frequency.setValueAtTime(hz, t);
  carrier.detune.setValueAtTime(-3, t);
  carrier.detune.linearRampToValueAtTime(4, t + 0.65);

  mod.type = "sine";
  mod.frequency.setValueAtTime(hz * 2.005, t);
  modGain.gain.setValueAtTime(hz * 0.55, t);
  modGain.gain.exponentialRampToValueAtTime(1.0, t + 0.45);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(amp, t + 0.014);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(env);
  env.connect(pan);
  pan.connect(bus);

  carrier.onended = () => {
    host.releaseVoice();
    mod.disconnect();
    modGain.disconnect();
    carrier.disconnect();
    env.disconnect();
    pan.disconnect();
  };
  mod.start(t);
  carrier.start(t);
  mod.stop(t + 1.4);
  carrier.stop(t + 1.4);
}

export function playSpiccato(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const o1 = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const env = ctx.createGain();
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
    host.releaseVoice();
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
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const oL = ctx.createOscillator();
  const oR = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const env = ctx.createGain();
  const pan = ctx.createStereoPanner();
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
  pan.connect(bus);
  oL.onended = () => {
    host.releaseVoice();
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

export function playBassPulse(
  host: VoiceHost,
  bus: GainNode,
  hz: number,
  t: number,
  amp: number,
): void {
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const osc = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const env = ctx.createGain();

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
  env.connect(bus);
  osc.onended = () => {
    host.releaseVoice();
    osc.disconnect();
    lp.disconnect();
    env.disconnect();
  };
  osc.start(t);
  osc.stop(t + 0.26);
}

export function playAnalogDrumStep(
  host: VoiceHost,
  bus: GainNode,
  stepInBar: number,
  t: number,
  amp: number,
): void {
  const { ctx } = host;
  // Kick on 0, 4
  if ((stepInBar === 0 || stepInBar === 4) && host.acquireVoice()) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp * 0.42, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(g);
    g.connect(bus);
    osc.onended = () => {
      host.releaseVoice();
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + 0.22);
  }
  // Post-punk tight snare/hat on 2, 6 + light 8th hat
  if (host.pinkNoiseBuffer && host.acquireVoice()) {
    const isSnare = stepInBar === 2 || stepInBar === 6;
    const src = ctx.createBufferSource();
    src.buffer = host.pinkNoiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = isSnare ? "bandpass" : "highpass";
    filt.frequency.value = isSnare ? 1450 : 6200;
    filt.Q.value = isSnare ? 1.2 : 0.7;
    const g = ctx.createGain();
    const level = isSnare ? amp * 0.22 : amp * 0.085;
    const dur = isSnare ? 0.14 : 0.045;
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(bus);
    src.onended = () => {
      host.releaseVoice();
      src.disconnect();
      filt.disconnect();
      g.disconnect();
    };
    src.start(t, 0, dur + 0.01);
  }
}

export function playClockTick(
  host: VoiceHost,
  bus: GainNode,
  t: number,
): void {
  if (!host.acquireVoice()) return;
  const { ctx } = host;
  const oscBody = ctx.createOscillator();
  const oscSub = ctx.createOscillator();
  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();

  oscBody.type = "triangle";
  oscBody.frequency.setValueAtTime(640, t);
  oscBody.frequency.exponentialRampToValueAtTime(185, t + 0.045);
  bp.type = "bandpass";
  bp.frequency.value = 560;
  bp.Q.value = 3.0;

  oscSub.type = "sine";
  oscSub.frequency.setValueAtTime(98, t);
  oscSub.frequency.exponentialRampToValueAtTime(44, t + 0.08);
  const subGain = ctx.createGain();
  subGain.gain.value = 0.55;

  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.28, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

  oscBody.connect(bp);
  bp.connect(g);
  oscSub.connect(subGain);
  subGain.connect(g);
  g.connect(bus);

  let clickSrc: AudioBufferSourceNode | null = null;
  let clickHp: BiquadFilterNode | null = null;
  let clickGain: GainNode | null = null;
  if (host.pinkNoiseBuffer) {
    clickSrc = ctx.createBufferSource();
    clickSrc.buffer = host.pinkNoiseBuffer;
    clickHp = ctx.createBiquadFilter();
    clickHp.type = "bandpass";
    clickHp.frequency.value = 1850;
    clickHp.Q.value = 2.4;
    clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.14, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    clickSrc.connect(clickHp);
    clickHp.connect(clickGain);
    clickGain.connect(bus);
    clickSrc.start(t, 0, 0.025);
  }

  oscBody.onended = () => {
    host.releaseVoice();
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
