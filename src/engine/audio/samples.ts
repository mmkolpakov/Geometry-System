/**
 * Pre-rendered procedural multisample buffers for low-CPU, warm-timbre Web Audio playback.
 * Uses Karplus-Strong physical waveguide strings, additive felt piano, celesta/glass chime,
 * pick bass, relativistic clock tick, and 80s gated drums so runtime voices need only 2 nodes/note.
 * Total PCM memory footprint is kept strictly < 3 MB per AudioContext.
 */

export interface PitchZoneBuffer {
  baseHz: number;
  buffer: AudioBuffer;
}

export interface AudioSampleBank {
  sampleRate: number;
  pianoZones: PitchZoneBuffer[];
  bellZones: PitchZoneBuffer[];
  guitarZones: PitchZoneBuffer[];
  bassZones: PitchZoneBuffer[];
  kick: AudioBuffer;
  snare: AudioBuffer;
  hatClosed: AudioBuffer;
  hatOpen: AudioBuffer;
  tom: AudioBuffer;
  crash: AudioBuffer;
  tick: AudioBuffer;
}

const sampleCache = new WeakMap<AudioContext, AudioSampleBank>();

function midiHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function normalizePeak(data: Float32Array, targetPeak = 0.88): void {
  let max = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > max) max = a;
  }
  if (max > 1e-6) {
    const scale = targetPeak / max;
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
}

function renderFeltPianoZone(ctx: AudioContext, baseHz: number, sr: number): AudioBuffer {
  const dur = 1.25;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  // Stiff piano string partials with mild inharmonicity & progressive HF damping + felt hammer thump
  const weights = [1.0, 0.44, 0.21, 0.10, 0.048, 0.022, 0.01];
  const B = 0.00018;
  let seed = (Math.round(baseHz * 100) + 7711) >>> 0;
  let feltLp = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const attack = Math.min(1, t / 0.009);
    const bodyDecay = Math.exp(-t * 2.25);

    let s = 0;
    for (let p = 0; p < weights.length; p++) {
      const n = p + 1;
      const inharm = Math.sqrt(1 + B * n * n);
      const f = baseHz * n * inharm;
      if (f >= sr * 0.44) break;
      const pDecay = Math.exp(-t * (1.7 + n * 0.95));
      const detune = n <= 3 ? Math.sin(2 * Math.PI * (f + (n - 1) * 0.42) * t) * 0.35 : 0;
      s += weights[p] * pDecay * (Math.sin(2 * Math.PI * f * t + p * 0.21) + detune);
    }

    // Soft felt hammer transient (0..24 ms)
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 0xffffffff) * 2 - 1;
    feltLp = feltLp * 0.86 + noise * 0.14;
    const hammer = t < 0.024 ? feltLp * Math.exp(-t / 0.0055) * 0.42 : 0;

    // Gentle wooden soundboard thump
    const thump = t < 0.045 ? Math.sin(2 * Math.PI * 105 * t) * Math.exp(-t / 0.012) * 0.16 : 0;

    const fadeOut = Math.min(1, (len - i) / Math.max(1, sr * 0.06));
    out[i] = (s * attack * bodyDecay * 0.45 + hammer + thump) * fadeOut;
  }

  normalizePeak(out, 0.86);
  return buf;
}

function renderGlassBellZone(ctx: AudioContext, baseHz: number, sr: number): AudioBuffer {
  const dur = 1.05;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  // Crystal celesta / glass marimba partials
  const partials: readonly [number, number, number][] = [
    [1.0, 1.0, 2.3],
    [2.0, 0.36, 3.1],
    [3.0, 0.16, 4.4],
    [4.04, 0.09, 5.8],
    [5.92, 0.04, 7.6],
  ];

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const att = Math.min(1, t / 0.004);
    let s = 0;
    for (let k = 0; k < partials.length; k++) {
      const [ratio, amp, damp] = partials[k];
      const f = baseHz * ratio;
      if (f >= sr * 0.45) break;
      s += amp * Math.exp(-t * damp) * Math.sin(2 * Math.PI * f * t);
    }
    const fadeOut = Math.min(1, (len - i) / Math.max(1, sr * 0.05));
    out[i] = s * att * 0.55 * fadeOut;
  }

  normalizePeak(out, 0.82);
  return buf;
}

function renderKarplusGuitarZone(ctx: AudioContext, baseHz: number, sr: number): AudioBuffer {
  const dur = 1.05;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  const period = Math.max(8, Math.round(sr / baseHz));
  const ring = new Float32Array(period);
  const pickPos = Math.max(1, Math.floor(period * 0.23));
  let seed = (Math.round(baseHz * 37) + 4129) >>> 0;
  let excLp = 0;

  // Exciter with pick-position comb notch + neck-pickup warmth
  for (let i = 0; i < period; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w = (seed / 0xffffffff) * 2 - 1;
    excLp = excLp * 0.48 + w * 0.52;
    ring[i] = excLp;
  }
  for (let i = period - 1; i >= pickPos; i--) {
    ring[i] -= ring[i - pickPos] * 0.45;
  }

  let ptr = 0;
  let prev = 0;
  let lpOut = 0;
  const decay = 0.9942;

  for (let i = 0; i < len; i++) {
    const cur = ring[ptr];
    const nextPtr = (ptr + 1) % period;
    const avg = 0.5 * (cur + ring[nextPtr]) * decay;
    ring[ptr] = avg;
    ptr = nextPtr;

    // Gentle body high-pass + pick warmth
    lpOut = lpOut * 0.24 + (cur - prev * 0.12) * 0.76;
    prev = cur;
    const t = i / sr;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 1.45);
    const fadeOut = Math.min(1, (len - i) / Math.max(1, sr * 0.06));
    out[i] = lpOut * env * fadeOut;
  }

  normalizePeak(out, 0.85);
  return buf;
}

function renderPickBassZone(ctx: AudioContext, baseHz: number, sr: number): AudioBuffer {
  const dur = 0.68;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  const weights = [1.0, 0.62, 0.36, 0.18, 0.08];
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const att = Math.min(1, t / 0.005);
    const body = Math.exp(-t * 3.1);
    let s = 0;
    for (let k = 0; k < weights.length; k++) {
      const n = k + 1;
      const f = baseHz * n;
      if (f >= sr * 0.45) break;
      const bright = Math.exp(-t * (2.6 + n * 2.2));
      s += weights[k] * bright * Math.sin(2 * Math.PI * f * t);
    }
    const fretClick = t < 0.012 ? Math.sin(2 * Math.PI * (baseHz * 5.5) * t) * Math.exp(-t / 0.003) * 0.22 : 0;
    const fadeOut = Math.min(1, (len - i) / Math.max(1, sr * 0.04));
    out[i] = (s * att * body * 0.55 + fretClick) * fadeOut;
  }

  normalizePeak(out, 0.88);
  return buf;
}

function renderKick(ctx: AudioContext, sr: number): AudioBuffer {
  const dur = 0.34;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const freq = 44 + 98 * Math.exp(-t / 0.028);
    phase += (2 * Math.PI * freq) / sr;
    const sub = Math.sin(phase) * Math.exp(-t * 8.2);
    const click = t < 0.009 ? Math.sin(2 * Math.PI * 1650 * t) * Math.exp(-t / 0.0022) * 0.28 : 0;
    const fade = Math.min(1, (len - i) / Math.max(1, sr * 0.03));
    out[i] = Math.tanh((sub * 1.35 + click) * 1.25) * fade;
  }
  normalizePeak(out, 0.9);
  return buf;
}

function renderGatedSnare(ctx: AudioContext, sr: number): AudioBuffer {
  // Shell body + crisp snares + baked 1980s gated studio room tail (replaces separate room ConvolverNode)
  const dur = 0.32;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  let seed = 91827364;
  let hpPrev = 0;
  let hpOut = 0;
  let roomLp = 0;
  let phase1 = 0;
  let phase2 = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const tNorm = i / len;
    const f1 = 186 + 65 * Math.exp(-t / 0.016);
    phase1 += (2 * Math.PI * f1) / sr;
    phase2 += (2 * Math.PI * (f1 * 1.48)) / sr;
    const body = (Math.sin(phase1) + 0.42 * Math.sin(phase2)) * Math.exp(-t * 17.5);

    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w = (seed / 0xffffffff) * 2 - 1;
    hpOut = 0.88 * (hpOut + w - hpPrev);
    hpPrev = w;
    const wire = hpOut * Math.exp(-t * 11.5);

    // Gated room reflections baked directly in sample
    roomLp = roomLp * 0.58 + w * 0.42;
    const gate = tNorm < 0.58 ? 1.0 - tNorm * 0.35 : Math.pow(Math.max(0, 1 - (tNorm - 0.58) / 0.42), 2.4);
    const room = t > 0.012 ? roomLp * gate * 0.36 * Math.exp(-(t - 0.012) * 3.8) : 0;

    out[i] = body * 0.65 + wire * 0.72 + room;
  }
  normalizePeak(out, 0.88);
  return buf;
}

function renderMetallicHat(ctx: AudioContext, sr: number, open: boolean): AudioBuffer {
  const dur = open ? 0.38 : 0.085;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const ratios = [312, 468, 594, 811, 1084, 1492];
  let seed = open ? 55443321 : 11223344;
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let metal = 0;
    for (let r = 0; r < ratios.length; r++) {
      metal += Math.sign(Math.sin(2 * Math.PI * ratios[r] * t));
    }
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 0xffffffff) * 2 - 1;
    const mixRaw = (metal / ratios.length) * 0.55 + noise * 0.45;
    hpOut = 0.72 * (hpOut + mixRaw - hpPrev);
    hpPrev = mixRaw;
    const env = Math.exp(-t * (open ? 8.2 : 44.0));
    const fade = Math.min(1, (len - i) / Math.max(1, sr * 0.012));
    out[i] = hpOut * env * fade;
  }
  normalizePeak(out, 0.76);
  return buf;
}

function renderTom(ctx: AudioContext, sr: number): AudioBuffer {
  const dur = 0.34;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = 82 + 64 * Math.exp(-t / 0.04);
    phase += (2 * Math.PI * f) / sr;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 8.4);
    const fade = Math.min(1, (len - i) / Math.max(1, sr * 0.03));
    out[i] = (Math.sin(phase) + 0.25 * Math.sin(phase * 1.52)) * env * fade;
  }
  normalizePeak(out, 0.84);
  return buf;
}

function renderCrash(ctx: AudioContext, sr: number): AudioBuffer {
  const dur = 1.15;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const partials = [287, 421, 563, 751, 983, 1327, 1789];
  let seed = 77665544;
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let metal = 0;
    for (let r = 0; r < partials.length; r++) {
      metal += Math.sin(2 * Math.PI * partials[r] * t);
    }
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 0xffffffff) * 2 - 1;
    const raw = (metal / partials.length) * 0.35 + noise * 0.65;
    hpOut = 0.82 * (hpOut + raw - hpPrev);
    hpPrev = raw;
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.35);
    const fade = Math.min(1, (len - i) / Math.max(1, sr * 0.1));
    out[i] = hpOut * env * fade;
  }
  normalizePeak(out, 0.72);
  return buf;
}

function renderClockTick(ctx: AudioContext, sr: number): AudioBuffer {
  const dur = 0.09;
  const len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  let seed = 424242;
  let bpLp = 0;

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 0xffffffff) * 2 - 1;
    bpLp = bpLp * 0.65 + noise * 0.35;
    const click = bpLp * Math.exp(-t / 0.0045) * 0.9;
    const wood = Math.sin(2 * Math.PI * 240 * t) * Math.exp(-t / 0.011) * 0.45;
    const ping = Math.sin(2 * Math.PI * 2200 * t) * Math.exp(-t / 0.003) * 0.3;
    out[i] = click + wood + ping;
  }
  normalizePeak(out, 0.85);
  return buf;
}

export function getAudioSampleBank(ctx: AudioContext): AudioSampleBank {
  const existing = sampleCache.get(ctx);
  if (existing) return existing;

  // Use a modest synthesis sampleRate (capped at 32kHz for compact PCM RAM < 2.2 MB total; Web Audio resamples smoothly)
  const sr = Math.min(32000, ctx.sampleRate);

  const bank: AudioSampleBank = {
    sampleRate: sr,
    pianoZones: [48, 60, 72].map((m) => {
      const hz = midiHz(m);
      return { baseHz: hz, buffer: renderFeltPianoZone(ctx, hz, sr) };
    }),
    bellZones: [72, 84].map((m) => {
      const hz = midiHz(m);
      return { baseHz: hz, buffer: renderGlassBellZone(ctx, hz, sr) };
    }),
    guitarZones: [52, 60, 67].map((m) => {
      const hz = midiHz(m);
      return { baseHz: hz, buffer: renderKarplusGuitarZone(ctx, hz, sr) };
    }),
    bassZones: [28, 40].map((m) => {
      const hz = midiHz(m);
      return { baseHz: hz, buffer: renderPickBassZone(ctx, hz, sr) };
    }),
    kick: renderKick(ctx, sr),
    snare: renderGatedSnare(ctx, sr),
    hatClosed: renderMetallicHat(ctx, sr, false),
    hatOpen: renderMetallicHat(ctx, sr, true),
    tom: renderTom(ctx, sr),
    crash: renderCrash(ctx, sr),
    tick: renderClockTick(ctx, sr),
  };

  sampleCache.set(ctx, bank);
  return bank;
}

export function pickPitchZone(
  zones: readonly PitchZoneBuffer[],
  targetHz: number,
): { buffer: AudioBuffer; playbackRate: number } {
  let best = zones[0];
  let bestRatio = Math.abs(Math.log2(Math.max(20, targetHz) / best.baseHz));
  for (let i = 1; i < zones.length; i++) {
    const r = Math.abs(Math.log2(Math.max(20, targetHz) / zones[i].baseHz));
    if (r < bestRatio) {
      bestRatio = r;
      best = zones[i];
    }
  }
  const playbackRate = Math.max(0.25, Math.min(4.0, targetHz / best.baseHz));
  return { buffer: best.buffer, playbackRate };
}
