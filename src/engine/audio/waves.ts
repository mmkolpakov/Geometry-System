export interface AudioWaveBank {
  organFoundationWave: PeriodicWave;
  organMixtureWave: PeriodicWave;
  feltPianoWave: PeriodicWave;
  bassPickWave: PeriodicWave;
  cleanGuitarWave: PeriodicWave;
  metallicHatWave: PeriodicWave;
  cathedralImpulse: AudioBuffer;
  roomImpulse: AudioBuffer;
  pinkNoiseBuffer: AudioBuffer;
  warmDriveCurve: Float32Array<ArrayBuffer>;
  brassDriveCurve: Float32Array<ArrayBuffer>;
}

const bankCache = new WeakMap<AudioContext, AudioWaveBank>();

function buildPeriodicWave(
  ctx: AudioContext,
  harmonics: ReadonlyArray<number>,
  normalize = true,
): PeriodicWave {
  const real = new Float32Array(harmonics.length + 1);
  const imag = new Float32Array(harmonics.length + 1);
  for (let i = 0; i < harmonics.length; i++) {
    imag[i + 1] = harmonics[i];
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: !normalize });
}

export function createSoftClipCurve(drive = 1.3): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const denom = Math.tanh(drive) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    // Strictly odd-symmetric soft saturation (zero DC bias, no even-harmonic rattle)
    curve[i] = Math.tanh(x * drive) / denom;
  }
  return curve;
}

export function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 0.8): AudioBuffer {
  const length = Math.max(1024, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let seed = 0x51a7b00d;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = pink * 0.095;
  }
  return buffer;
}

export function createCathedralImpulse(ctx: AudioContext, durationSec = 2.6): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(4096, Math.floor(sr * durationSec));
  const impulse = ctx.createBuffer(2, length, sr);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  // Early reflections inspired by Royal Albert Hall / Temple Church stone nave (asymmetric stereo image)
  const earlyTaps = [
    { ms: 11, gainL: 0.34, gainR: 0.11 },
    { ms: 17, gainL: 0.12, gainR: 0.33 },
    { ms: 24, gainL: 0.27, gainR: 0.18 },
    { ms: 33, gainL: 0.16, gainR: 0.25 },
    { ms: 44, gainL: 0.22, gainR: 0.15 },
    { ms: 57, gainL: 0.13, gainR: 0.21 },
    { ms: 71, gainL: 0.16, gainR: 0.12 },
    { ms: 89, gainL: 0.11, gainR: 0.14 },
    { ms: 109, gainL: 0.09, gainR: 0.08 },
    { ms: 132, gainL: 0.07, gainR: 0.09 },
  ];
  for (const tap of earlyTaps) {
    const idx = Math.floor((tap.ms / 1000) * sr);
    if (idx < length) {
      left[idx] += tap.gainL;
      right[idx] += tap.gainR;
    }
  }

  // Late stereo diffuse tail with 24 ms pre-delay and progressive air absorption
  const preDelaySamples = Math.floor(0.024 * sr);
  let seedL = 19791214;
  let seedR = 20261216;
  let lpL = 0;
  let lpR = 0;

  for (let i = preDelaySamples; i < length; i++) {
    const tailIdx = i - preDelaySamples;
    const tailLen = Math.max(1, length - preDelaySamples);
    const tNorm = tailIdx / tailLen;
    const fadeIn = Math.min(1, tailIdx / (sr * 0.032));
    const decay = Math.pow(1 - tNorm, 2.55) * Math.exp(-tNorm * 1.55);
    const hfCoeff = 0.32 - 0.24 * tNorm;

    seedL = (seedL * 1664525 + 1013904223) >>> 0;
    seedR = (seedR * 1664525 + 1013904223) >>> 0;
    const nL = (seedL / 0xffffffff) * 2 - 1;
    const nR = (seedR / 0xffffffff) * 2 - 1;

    lpL = lpL + hfCoeff * (nL - lpL);
    lpR = lpR + hfCoeff * (nR - lpR);

    left[i] += lpL * decay * fadeIn * 0.38;
    right[i] += lpR * decay * fadeIn * 0.38;
  }

  return impulse;
}

export function createRoomImpulse(ctx: AudioContext, durationSec = 0.42): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1024, Math.floor(sr * durationSec));
  const impulse = ctx.createBuffer(2, length, sr);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  // Tight 1980s rock/post-punk studio live room (hard gated release)
  let seed = 88442211;
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < length; i++) {
    const tNorm = i / length;
    const gate = tNorm < 0.65 ? 1.0 - tNorm * 0.35 : Math.pow(Math.max(0, 1 - (tNorm - 0.65) / 0.35), 2.2);
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w1 = (seed / 0xffffffff) * 2 - 1;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w2 = (seed / 0xffffffff) * 2 - 1;
    lpL = lpL * 0.55 + w1 * 0.45;
    lpR = lpR * 0.55 + w2 * 0.45;
    left[i] = lpL * gate * 0.38;
    right[i] = lpR * gate * 0.38;
  }
  return impulse;
}

export function getAudioWaveBank(ctx: AudioContext): AudioWaveBank {
  const cached = bankCache.get(ctx);
  if (cached) return cached;

  const bank: AudioWaveBank = {
    // 16' + 8' + 4' Principal pipe organ ranks (warm resonant body)
    organFoundationWave: buildPeriodicWave(ctx, [
      1.0, 0.72, 0.38, 0.52, 0.14, 0.24, 0.08, 0.16, 0.05, 0.09, 0.03, 0.06,
    ]),
    // Bright Cathedral Mixture IV (adds shimmer & fifth/octave articulation)
    organMixtureWave: buildPeriodicWave(ctx, [
      0.75, 0.92, 0.66, 0.78, 0.22, 0.55, 0.14, 0.44, 0.11, 0.28, 0.08, 0.21, 0.04, 0.14,
    ]),
    // Warm felt piano hammer string harmonic decay
    feltPianoWave: buildPeriodicWave(ctx, [1.0, 0.46, 0.22, 0.11, 0.055, 0.025, 0.012]),
    // Punchy pick bass (strong fundamental + crisp 2nd/3rd/4th fretbite)
    bassPickWave: buildPeriodicWave(ctx, [1.0, 0.68, 0.44, 0.28, 0.16, 0.1, 0.05]),
    // Neck-pickup Strat clean guitar (even-harmonic hollow shimmer)
    cleanGuitarWave: buildPeriodicWave(ctx, [0.95, 0.62, 0.34, 0.38, 0.19, 0.22, 0.09, 0.11]),
    // Metallic drum hi-hat partial complex
    metallicHatWave: buildPeriodicWave(ctx, [0.2, 0.4, 0.15, 0.85, 0.3, 0.95, 0.45, 0.75, 0.6, 0.5]),
    cathedralImpulse: createCathedralImpulse(ctx, 2.6),
    roomImpulse: createRoomImpulse(ctx, 0.18),
    pinkNoiseBuffer: createPinkNoiseBuffer(ctx, 0.6),
    warmDriveCurve: createSoftClipCurve(1.18),
    brassDriveCurve: createSoftClipCurve(2.05),
  };

  bankCache.set(ctx, bank);
  return bank;
}
