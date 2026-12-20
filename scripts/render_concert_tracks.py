#!/usr/bin/env python3
"""
Offline Concert-Hall Studio Mastering Renderer for Ephemeris (Cycle 12).

Combines genuine CC0 Versilian Studios Chamber Orchestra 2 (VSCO 2 CE) acoustic
multi-samples (cubic Hermite pitch-shifted with phase-coherent sustain loops) with
48 kHz float64 bandlimited film-score synthesis engines:
  - 32'/16'/8' Cathedral Pipe Organ (10-rank harmonic + rank detuning)
  - Vangelis CS-80 Poly-Brass & Swell Pad (pitch-ribbon + 2-stage resonant filter)
  - Formant Space Choir ("Ah" / "Oo" parallel iirpeak vocal resonators, 6-voice ensemble)
  - Kino Post-Punk BBD-Chorused Stratocaster, Picked P-Bass & 80s Gated Snare
  - Strong-Interaction Droplet Metallic Drone & Sub-Braaam

Masters all 9 seamless-loop 48 kHz stereo film cues through 3-band Butterworth
velvet-noise concert-hall convolution IRs, circular FFT tonal mastering, and a
circular pre-rolled peak limiter for zero endpoint seam clicks (< 0.0005).
"""

import math
import os
import re
import subprocess
import urllib.parse
import wave
from pathlib import Path
import numpy as np

try:
    from scipy.signal import butter, iirpeak, lfilter, resample_poly, sosfilt
    HAS_SCIPY = True
except ImportError:
    HAS_SCIPY = False

SR = 48000
CACHE_DIR = Path("/tmp/vsco2_cache")
RAW_BASE = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/"
OUT_WAV_DIR = Path("/tmp/ephemeris_masters")

SAMPLE_MANIFEST = {
    "organ": [
        ("Keys/Organ/Loud/Rode_Man3Open_13.wav", "C3"),
        ("Keys/Organ/Loud/Rode_Man3Open_25.wav", "C4"),
        ("Keys/Organ/Loud/Rode_Man3Open_37.wav", "C5"),
        ("Keys/Organ/Loud/Rode_Man3Open_49.wav", "C6"),
    ],
    "piano": [
        ("Keys/Upright Piano/Player_dyn1_rr1_006.wav", "A1"),
        ("Keys/Upright Piano/Player_dyn1_rr1_012.wav", "A2"),
        ("Keys/Upright Piano/Player_dyn1_rr1_018.wav", "A3"),
        ("Keys/Upright Piano/Player_dyn1_rr1_024.wav", "A4"),
        ("Keys/Upright Piano/Player_dyn1_rr1_030.wav", "A5"),
        ("Keys/Upright Piano/Player_dyn1_rr1_036.wav", "A6"),
    ],
    "cello": [
        ("Strings/Cello Section/susvib/susvib_C1_v3_1.wav", "C2"),
        ("Strings/Cello Section/susvib/susvib_A2_v3_1.wav", "A3"),
        ("Strings/Cello Section/susvib/susvib_C3_v3_1.wav", "C4"),
        ("Strings/Cello Section/susvib/susvib_D4_v3_1.wav", "D5"),
    ],
    "spiccato": [
        ("Strings/Cello Section/spic/spic_A2_v2_RR1.wav", "A3"),
        ("Strings/Cello Section/spic/spic_C3_v2_RR1.wav", "C4"),
        ("Strings/Cello Section/spic/spic_B3_v2_RR1.wav", "B4"),
    ],
    "violin": [
        ("Strings/Violin Section/susVib/VlnEns_susVib_G2_v2.wav", "G4"),
        ("Strings/Violin Section/susVib/VlnEns_susVib_A3_v2.wav", "A4"),
        ("Strings/Violin Section/susVib/VlnEns_susVib_C4_v2.wav", "C5"),
        ("Strings/Violin Section/susVib/VlnEns_susVib_D5_v2.wav", "D6"),
    ],
    "solovln": [
        ("Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C4_f.wav", "C4"),
        ("Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_A4_f.wav", "A4"),
        ("Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_C5_f.wav", "C5"),
    ],
    "horn": [
        ("Brass/F Horn/sus/MOHorn_sus_C1_v3_1.wav", "C2"),
        ("Brass/F Horn/sus/MOHorn_sus_D2_v3_1.wav", "D3"),
        ("Brass/F Horn/sus/MOHorn_sus_C3_v3_1.wav", "C4"),
    ],
    "trombone": [
        ("Brass/Tenor Trombone/sus/tenortbn_sus_A#1_v2_1.wav", "A#2"),
        ("Brass/Tenor Trombone/sus/tenortbn_sus_C3_v2_1.wav", "C4"),
    ],
    "harp": [
        ("Strings/Harp/KSHarp_A2_mf.wav", "A2"),
        ("Strings/Harp/KSHarp_C3_mf.wav", "C3"),
        ("Strings/Harp/KSHarp_D4_mf.wav", "D4"),
        ("Strings/Harp/KSHarp_C5_mf.wav", "C5"),
    ],
    "bdrum": [
        ("Percussion/BDrumNewhit_v5_rr1_Sum.wav", "F1"),
    ],
    "snare": [
        ("Percussion/Snare2-HitSN_v5_rr1_Sum.wav", "D3"),
    ],
    "cymbal": [
        ("Percussion/susCymb1-hit_f_rr1.wav", "C5"),
    ],
    "hat": [
        ("Percussion/susCymb1-hitstick_mp_rr1.wav", "C6"),
    ],
}

NOTE_NAMES = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}


def note_to_midi(name: str) -> int:
    m = re.match(r"^([A-G]#?)(-?\d+)$", name.strip())
    if not m:
        raise ValueError(f"Bad note name: {name}")
    pc, octv = m.group(1), int(m.group(2))
    return (octv + 1) * 12 + NOTE_NAMES[pc]


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def download_sample(rel_path: str) -> Path:
    dest = CACHE_DIR / rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 2000:
        return dest
    encoded = "/".join(urllib.parse.quote(seg) for seg in rel_path.split("/"))
    url = RAW_BASE + encoded
    subprocess.run(
        ["curl", "-fsSL", "--retry", "3", "-o", str(dest), url],
        check=True,
        timeout=60,
    )
    return dest


def read_wav_stereo_48k(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        fs = w.getframerate()
        nf = w.getnframes()
        raw = w.readframes(nf)

    if sw == 2:
        arr = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    elif sw == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        signed = (
            b[:, 0].astype(np.int32)
            | (b[:, 1].astype(np.int32) << 8)
            | (b[:, 2].astype(np.int32) << 16)
        )
        signed = np.where(signed & 0x800000, signed - 0x1000000, signed)
        arr = signed.astype(np.float64) / 8388608.0
    elif sw == 4:
        arr = np.frombuffer(raw, dtype=np.int32).astype(np.float64) / 2147483648.0
    else:
        raise ValueError(f"Unsupported sample width {sw} in {path}")

    arr = arr.reshape(-1, ch)
    if ch == 1:
        arr = np.column_stack([arr[:, 0], arr[:, 0]])
    elif ch > 2:
        arr = arr[:, :2]

    if fs != SR:
        if HAS_SCIPY:
            g = math.gcd(SR, fs)
            arr = resample_poly(arr, SR // g, fs // g, axis=0, window=("kaiser", 9.0), padtype="line")
        else:
            new_len = int(round(arr.shape[0] * SR / fs))
            t_old = np.linspace(0, 1, arr.shape[0], endpoint=False)
            t_new = np.linspace(0, 1, new_len, endpoint=False)
            arr = np.column_stack([
                np.interp(t_new, t_old, arr[:, 0]),
                np.interp(t_new, t_old, arr[:, 1]),
            ])

    mono = np.max(np.abs(arr), axis=1)
    idx = int(np.argmax(mono > 0.0009))
    if idx > 32:
        arr = arr[idx - 16 :]
    return arr


def load_instrument_bank() -> dict:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    bank = {}
    for cat, entries in SAMPLE_MANIFEST.items():
        zones = []
        for rel, hint_note in entries:
            p = download_sample(rel)
            buf = read_wav_stereo_48k(p)
            midi = float(note_to_midi(hint_note))
            rms_z = float(np.sqrt(np.mean(buf ** 2)))
            if rms_z > 1e-4:
                buf = buf * (0.16 / rms_z)
            pk = float(np.max(np.abs(buf)))
            if pk > 0.98:
                buf = buf * (0.98 / pk)
            zones.append({"midi": midi, "buf": buf})
        zones.sort(key=lambda z: z["midi"])
        bank[cat] = zones
    return bank


def cubic_sample_stereo(src: np.ndarray, p_idx: np.ndarray) -> np.ndarray:
    """Catmull-Rom 4-point cubic Hermite interpolation preserving natural high-frequency air & rosin."""
    n = src.shape[0]
    p1 = np.clip(np.floor(p_idx).astype(np.int64), 1, n - 3)
    t = (p_idx - p1)[:, None]
    t = np.clip(t, 0.0, 1.0)
    y0 = src[p1 - 1]
    y1 = src[p1]
    y2 = src[p1 + 1]
    y3 = src[p1 + 2]
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * y1)
        + (-y0 + y2) * t
        + (2.0 * y0 - 5.0 * y1 + 4.0 * y2 - y3) * t2
        + (-y0 + 3.0 * y1 - 3.0 * y2 + y3) * t3
    )


def render_note(
    zones: list,
    midi: float,
    dur_s: float,
    vel: float,
    sustain_loop: bool = False,
    attack_s: float = 0.01,
    release_s: float = 0.18,
    cutoff_hz: float = 0.0,
    expressive_bow: bool = False,
    cuivre: bool = False,
) -> np.ndarray:
    """Renders a cubic-interpolated multisample note with phase-coherent looping, expressive bow vibrato & brass cuivre."""
    z = min(zones, key=lambda item: abs(item["midi"] - midi))
    ratio = 2.0 ** ((midi - z["midi"]) / 12.0)
    src = z["buf"]

    total_s = dur_s + release_s
    out_n = max(64, int(round(total_s * SR)))
    t_arr = np.arange(out_n, dtype=np.float64) / SR

    # Optional delayed expressive vibrato (blooms smoothly after 0.20s like a real soloist!)
    if expressive_bow and dur_s > 0.35:
        vib_depth = np.clip((t_arr - 0.18) / 0.34, 0.0, 1.0) * (10.0 / 1200.0)
        vib_ratio = 2.0 ** (vib_depth * np.sin(2.0 * np.pi * 5.35 * t_arr))
        idx_f = np.cumsum(np.full(out_n, ratio, dtype=np.float64) * vib_ratio) - ratio
    else:
        idx_f = np.arange(out_n, dtype=np.float64) * ratio

    if sustain_loop and src.shape[0] > int(0.8 * SR):
        ls = int(src.shape[0] * 0.28)
        le = int(src.shape[0] * 0.74)
        period_samp = SR / max(24.0, midi_to_hz(z["midi"]))
        raw_span = max(int(0.35 * SR), le - ls)
        n_cycles = max(4, int(round(raw_span / period_samp)))
        span = max(int(0.25 * SR), min(raw_span, int(round(n_cycles * period_samp))))

        idx_direct = np.clip(idx_f, 1.0, src.shape[0] - 3.001)
        loop_pos = ls + np.mod(np.maximum(0.0, idx_f - ls), span)
        phase = np.mod(np.maximum(0.0, idx_f - ls), span) / span
        loop_pos_b = ls + np.mod(phase + 0.5, 1.0) * span
        in_loop = np.clip((idx_f - ls) / (0.14 * SR), 0.0, 1.0)

        s_direct = cubic_sample_stereo(src, idx_direct)
        s_a = cubic_sample_stereo(src, loop_pos)
        s_b = cubic_sample_stereo(src, loop_pos_b)
        tri = 1.0 - np.abs(phase * 2.0 - 1.0)
        g_a = np.sin(tri * np.pi * 0.5)[:, None]
        g_b = np.cos(tri * np.pi * 0.5)[:, None]
        s_loop = s_a * g_a + s_b * g_b
        out = s_direct * (1.0 - in_loop[:, None]) + s_loop * in_loop[:, None]
    else:
        max_i = src.shape[0] - 3.001
        valid = idx_f < max_i
        idx_cl = np.clip(idx_f, 1.0, max_i)
        out = cubic_sample_stereo(src, idx_cl)
        out[~valid] = 0.0

    # Brass cuivre harmonic flare on fortissimo horn/trombone peaks
    if cuivre and vel > 0.36:
        drive = 1.0 + 1.15 * min(1.0, (vel - 0.32) * 1.6)
        swell_c = np.sin(np.clip(t_arr / max(dur_s, 0.2), 0.0, 1.0) * np.pi)[:, None]
        brassy = np.tanh(out * (drive * 1.45)) / (drive * 1.25)
        out = out * (1.0 - 0.36 * swell_c) + brassy * (0.36 * swell_c)

    if cutoff_hz > 200.0 and cutoff_hz < 19500.0 and HAS_SCIPY:
        b, a = butter(2, cutoff_hz / (SR * 0.5), btype="low")
        out = lfilter(b, a, out, axis=0)

    env = np.ones(out_n, dtype=np.float64)
    # Expressive messa di voce dynamic bow-pressure arc on sustained solo lines
    if expressive_bow and dur_s > 0.35:
        phrase_pos = np.clip(t_arr / max(dur_s, 0.1), 0.0, 1.0)
        env *= 0.80 + 0.28 * np.sin(phrase_pos * np.pi)
    a_samp = min(out_n, max(16, int(round(attack_s * SR))))
    env[:a_samp] *= np.sin(np.linspace(0, np.pi * 0.5, a_samp)) ** 1.35
    r_samp = min(out_n, max(32, int(round(release_s * SR))))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.55
    return out * env[:, None] * vel


# ==============================================================================
# 48 kHz FLOAT64 FILM-SCORE SYNTHESIS ENGINES (Cathedral Organ, CS-80, Choir, Kino)
# ==============================================================================

def synth_cathedral_organ(
    midi: float,
    dur_s: float,
    vel: float,
    use_32ft: bool = False,
    bright: float = 0.85,
) -> np.ndarray:
    """10-rank Hans Zimmer Royal Albert Hall pipe organ with independent ±3-cent rank detuning & wind swell."""
    f = midi_to_hz(midi)
    rel_s = 0.52
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    ranks = [
        (0.25, 0.34 if use_32ft else 0.0, -2.6, -0.10),
        (0.50, 0.82, 1.8, 0.12),
        (1.00, 1.00, 0.0, 0.00),
        (2.00, 0.44 * bright, -2.1, -0.22),
        (3.00, 0.24 * bright, 2.7, 0.24),
        (4.00, 0.20 * bright, -1.7, -0.32),
        (6.00, 0.11 * bright, 2.4, 0.34),
        (8.00, 0.085 * bright, -2.9, -0.38),
        (12.0, 0.052 * bright, 1.9, 0.40),
        (16.0, 0.032 * bright, -2.2, -0.42),
    ]
    left = np.zeros(n, dtype=np.float64)
    right = np.zeros(n, dtype=np.float64)
    for ratio, amp, cents, pan in ranks:
        if amp <= 0.0:
            continue
        fr = f * ratio * (2.0 ** (cents / 1200.0))
        if fr > 19500.0 or fr < 24.0:
            continue
        sig = amp * np.sin(2.0 * np.pi * fr * t + cents * 0.4)
        gl = math.cos((pan + 1.0) * math.pi * 0.25)
        gr = math.sin((pan + 1.0) * math.pi * 0.25)
        left += sig * gl
        right += sig * gr
    # Subtle pipe wind-chest breath
    rng = np.random.default_rng(int(midi * 137 + dur_s * 19))
    breath = rng.standard_normal(n) * 0.012
    if HAS_SCIPY:
        bb, ba = butter(2, [900.0 / (SR * 0.5), 6500.0 / (SR * 0.5)], btype="band")
        breath = lfilter(bb, ba, breath)
    left += breath
    right -= breath * 0.7

    env = 1.0 - np.exp(-t / 0.11)
    r_samp = min(n, int(round(rel_s * SR)))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.5
    out = np.column_stack([left, right]) * env[:, None] * (vel * 0.22)
    return out


def synth_cs80_brass(
    midi: float,
    dur_s: float,
    vel: float,
    pad_mode: bool = False,
) -> np.ndarray:
    """Vangelis CS-80 dual-oscillator pitch-ribbon poly-brass / luminous swell pad."""
    f = midi_to_hz(midi)
    rel_s = 0.85 if pad_mode else 0.55
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    vib = 6.0 * np.sin(2.0 * np.pi * 5.2 * t) * np.clip((t - 0.22) / 0.45, 0.0, 1.0)
    ribbon = -48.0 * np.exp(-t / 0.105) if not pad_mode else -18.0 * np.exp(-t / 0.28)

    stereo = np.zeros((n, 2), dtype=np.float64)
    for ch_idx, det_cents in enumerate((-6.5, 6.5)):
        inst_f = f * (2.0 ** ((det_cents + ribbon + vib) / 1200.0))
        phase = 2.0 * np.pi * np.cumsum(inst_f) / SR
        max_k = min(26, int(19000.0 / max(28.0, f)))
        sig = np.zeros(n, dtype=np.float64)
        for k in range(1, max_k + 1):
            sig += np.sin(k * phase) / k
        stereo[:, ch_idx] = sig

    # Expressive dynamic lowpass brightness sweep (block-processed Butterworth for speed & clarity)
    if HAS_SCIPY:
        fc_lo = 520.0 if pad_mode else 780.0
        fc_hi = 3400.0 if pad_mode else 6200.0
        env_f = (1.0 - np.exp(-t / (0.36 if pad_mode else 0.065))) * np.exp(-t / (1.8 if pad_mode else 0.82))
        b_lo, a_lo = butter(3, fc_lo / (SR * 0.5), btype="low")
        b_hi, a_hi = butter(3, min(14000.0, fc_hi) / (SR * 0.5), btype="low")
        s_lo = lfilter(b_lo, a_lo, stereo, axis=0)
        s_hi = lfilter(b_hi, a_hi, stereo, axis=0)
        mix_hi = np.clip(env_f * (0.72 + 0.35 * vel), 0.0, 1.0)[:, None]
        stereo = s_lo * (1.0 - mix_hi) + s_hi * mix_hi

    att_s = 0.38 if pad_mode else 0.048
    env = np.ones(n, dtype=np.float64)
    a_samp = min(n, max(32, int(round(att_s * SR))))
    env[:a_samp] = np.sin(np.linspace(0, np.pi * 0.5, a_samp)) ** 1.4
    r_samp = min(n, max(32, int(round(rel_s * SR))))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.5
    return stereo * env[:, None] * (vel * 0.24)


def synth_space_choir(
    midi: float,
    dur_s: float,
    vel: float,
    vowel: str = "ah",
) -> np.ndarray:
    """6-voice detuned concert choir through parallel vocal formant resonators (Ah / Oo)."""
    f = midi_to_hz(midi)
    rel_s = 0.85
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(int(midi * 211 + (17 if vowel == "ah" else 53)))

    voice_cents = (-9.0, -5.2, -1.8, 2.1, 5.5, 9.2)
    voice_pans = (-0.65, -0.35, -0.10, 0.12, 0.38, 0.66)
    max_k = min(22, int(14000.0 / max(55.0, f)))
    raw = np.zeros((n, 2), dtype=np.float64)
    for vi, (cents, pan) in enumerate(zip(voice_cents, voice_pans)):
        vib_rate = 4.6 + 0.22 * vi
        inst_f = f * (2.0 ** ((cents + 7.5 * np.sin(2.0 * np.pi * vib_rate * t + vi)) / 1200.0))
        ph = 2.0 * np.pi * np.cumsum(inst_f) / SR
        v_sig = np.zeros(n, dtype=np.float64)
        for k in range(1, max_k + 1):
            v_sig += np.sin(k * ph) / (k ** 1.15)
        gl = math.cos((pan + 1.0) * math.pi * 0.25)
        gr = math.sin((pan + 1.0) * math.pi * 0.25)
        raw[:, 0] += v_sig * gl
        raw[:, 1] += v_sig * gr
    raw /= len(voice_cents)
    raw += rng.standard_normal((n, 2)) * 0.018

    if HAS_SCIPY:
        formants = (
            [(780.0, 110.0, 1.0), (1180.0, 120.0, 0.68), (2850.0, 190.0, 0.36)]
            if vowel == "ah"
            else [(360.0, 75.0, 1.0), (820.0, 95.0, 0.64), (2350.0, 175.0, 0.30)]
        )
        shaped = np.zeros_like(raw)
        for fc, bw, g in formants:
            b, a = iirpeak(fc, fc / bw, fs=SR)
            shaped += lfilter(b, a, raw, axis=0) * g
        raw = shaped * 0.55

    env = np.ones(n, dtype=np.float64)
    a_samp = min(n, int(round(0.42 * SR)))
    env[:a_samp] = np.sin(np.linspace(0, np.pi * 0.5, a_samp)) ** 1.5
    r_samp = min(n, int(round(rel_s * SR)))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.5
    return raw * env[:, None] * (vel * 0.30)


def synth_kino_guitar(midi: float, dur_s: float, vel: float, palm_mute: bool = False) -> np.ndarray:
    """Post-punk Viktor Tsoi / Yuri Kasparyan Stratocaster with pickup comb + warm drive + BBD stereo chorus."""
    f = midi_to_hz(midi)
    rel_s = 0.16 if palm_mute else 0.36
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    max_k = min(24, int(16000.0 / max(60.0, f)))
    damp = 5.5 if palm_mute else 1.8
    hdamp = 0.95 if palm_mute else 0.42
    g = np.zeros(n, dtype=np.float64)
    for k in range(1, max_k + 1):
        # Strat bridge/neck pickup comb position (0.23 of string length)
        amp = math.sin(0.23 * k * math.pi) / (k ** 0.95)
        g += amp * np.sin(2.0 * np.pi * f * k * t) * np.exp(-t * (damp + hdamp * k))
    # Pick transient click
    rng = np.random.default_rng(int(midi * 59 + dur_s * 31))
    pick_n = min(n, int(0.007 * SR))
    g[:pick_n] += rng.standard_normal(pick_n) * np.exp(-t[:pick_n] / 0.002) * 0.25
    # Warm tube amp saturation
    g = np.tanh(1.85 * g)
    # Modulated BBD stereo chorus (14 ms ± 3 ms @ 0.7 Hz L/R anti-phase)
    idx = np.arange(n, dtype=np.float64)
    d_l = (0.013 + 0.0028 * np.sin(2.0 * np.pi * 0.72 * t)) * SR
    d_r = (0.016 - 0.0028 * np.sin(2.0 * np.pi * 0.72 * t)) * SR
    wet_l = np.interp(np.clip(idx - d_l, 0, n - 1), idx, g)
    wet_r = np.interp(np.clip(idx - d_r, 0, n - 1), idx, g)
    if HAS_SCIPY:
        b, a = butter(2, 5200.0 / (SR * 0.5), btype="low")
        wet_l = lfilter(b, a, wet_l)
        wet_r = lfilter(b, a, wet_r)
    stereo = np.column_stack([g * 0.70 + wet_l * 0.42, g * 0.70 + wet_r * 0.42])
    r_samp = min(n, int(round(rel_s * SR)))
    stereo[-r_samp:] *= (np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.4)[:, None]
    return stereo * (vel * 0.26)


def synth_kino_bass(midi: float, dur_s: float, vel: float) -> np.ndarray:
    """Picked post-punk P-Bass with tight sub body & crisp 2.5 kHz string pick attack."""
    f = midi_to_hz(midi)
    rel_s = 0.14
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    max_k = min(14, int(9000.0 / max(30.0, f)))
    sig = np.zeros(n, dtype=np.float64)
    for k in range(1, max_k + 1):
        sig += (np.sin(2.0 * np.pi * f * k * t) / (k ** 1.15)) * np.exp(-t * (1.2 + 0.32 * k))
    rng = np.random.default_rng(int(midi * 43 + dur_s * 17))
    pn = min(n, int(0.009 * SR))
    sig[:pn] += rng.standard_normal(pn) * np.exp(-t[:pn] / 0.0025) * 0.22
    sig = np.tanh(1.4 * sig)
    r_samp = min(n, int(round(rel_s * SR)))
    sig[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.4
    return np.column_stack([sig, sig]) * (vel * 0.34)


def synth_gated_snare(vel: float, seed: int = 1) -> np.ndarray:
    """Punchy 1980s Kino gated room snare (190 Hz shell snap + bright stereo room gated at 210 ms)."""
    n = int(0.28 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(2026 + seed)
    shell = np.sin(2.0 * np.pi * (195.0 - 40.0 * np.exp(-t / 0.015)) * t) * np.exp(-t / 0.075)
    wire_l = rng.standard_normal(n) * np.exp(-t / 0.11)
    wire_r = rng.standard_normal(n) * np.exp(-t / 0.11)
    if HAS_SCIPY:
        b, a = butter(2, [900.0 / (SR * 0.5), 11500.0 / (SR * 0.5)], btype="band")
        wire_l = lfilter(b, a, wire_l)
        wire_r = lfilter(b, a, wire_r)
    # Hard 80s studio gate closing cleanly at 205 ms with 18 ms fade
    gate = np.ones(n, dtype=np.float64)
    g0 = int(0.195 * SR)
    g1 = int(0.215 * SR)
    gate[g0:g1] = np.cos(np.linspace(0, np.pi * 0.5, g1 - g0)) ** 1.5
    gate[g1:] = 0.0
    stereo = np.column_stack([shell * 0.55 + wire_l * 0.82, shell * 0.55 + wire_r * 0.82]) * gate[:, None]
    return stereo * (vel * 0.36)


def synth_droplet_braaam(midi: float, dur_s: float, vel: float) -> np.ndarray:
    """Strong-interaction sub-brass braaam + icy inharmonic crystalline overtone."""
    f = midi_to_hz(midi)
    rel_s = 0.72
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    # Sub-brass saw stack
    sig_l = np.zeros(n, dtype=np.float64)
    sig_r = np.zeros(n, dtype=np.float64)
    for det, ch in ((-5.0, 0), (5.0, 1)):
        fd = f * (2.0 ** (det / 1200.0))
        acc = np.zeros(n, dtype=np.float64)
        for k in range(1, min(18, int(9000.0 / max(28.0, fd)))):
            acc += np.sin(2.0 * np.pi * fd * k * t) / (k ** 0.9)
        acc = np.tanh(1.65 * acc)
        if ch == 0:
            sig_l += acc
        else:
            sig_r += acc
    # Icy strong-force glass harmonic shimmer (2.756x + 5.404x metallic bar partials)
    glass = 0.14 * np.sin(2.0 * np.pi * f * 4.0 * t) + 0.08 * np.sin(2.0 * np.pi * f * 6.98 * t)
    sig_l += glass * np.exp(-t / 1.4)
    sig_r -= glass * np.exp(-t / 1.4)
    if HAS_SCIPY:
        b, a = butter(2, 2600.0 / (SR * 0.5), btype="low")
        sig_l = lfilter(b, a, sig_l)
        sig_r = lfilter(b, a, sig_r)
    env = np.ones(n, dtype=np.float64)
    a_s = min(n, int(0.08 * SR))
    env[:a_s] = np.sin(np.linspace(0, np.pi * 0.5, a_s)) ** 1.2
    r_s = min(n, int(rel_s * SR))
    env[-r_s:] *= np.cos(np.linspace(0, np.pi * 0.5, r_s)) ** 1.5
    return np.column_stack([sig_l, sig_r]) * env[:, None] * (vel * 0.24)


def mix_stereo(
    bus: np.ndarray,
    clip: np.ndarray,
    start_s: float,
    pan: float = 0.0,
    gain: float = 1.0,
) -> None:
    """Adds clip cleanly into circular wrap-around bus buffer with natural acoustic ITD micro-delay."""
    n = bus.shape[0]
    p_cl = max(-1.0, min(1.0, pan))
    # Acoustic Interaural Time Difference (up to +/-0.30 ms) for authentic concert-stage localization
    itd_samp = int(round(abs(p_cl) * 0.00030 * SR))
    i0_l = (int(round(start_s * SR)) + (itd_samp if p_cl > 0.0 else 0)) % n
    i0_r = (int(round(start_s * SR)) + (itd_samp if p_cl < 0.0 else 0)) % n
    m = min(clip.shape[0], n)
    theta = (p_cl + 1.0) * (np.pi * 0.25)
    gl = math.cos(theta) * gain
    gr = math.sin(theta) * gain
    l_sig = clip[:m, 0] * gl
    r_sig = clip[:m, 1] * gr

    for ch_idx, (i0, sig) in enumerate(((i0_l, l_sig), (i0_r, r_sig))):
        end = i0 + m
        if end <= n:
            bus[i0:end, ch_idx] += sig
        else:
            first = n - i0
            bus[i0:, ch_idx] += sig[:first]
            bus[: m - first, ch_idx] += sig[first:]


def build_concert_hall_ir(rt60_mid: float = 2.8, predelay_ms: float = 28.0) -> np.ndarray:
    """3-band Butterworth concert-hall stereo IR (shoebox early reflections + frequency-damped velvet tail)."""
    rt60_lo = rt60_mid * 1.28
    rt60_hi = rt60_mid * 0.56
    ir_len = int(round((rt60_lo + 0.35) * SR))
    ir = np.zeros((ir_len, 2), dtype=np.float64)
    rng = np.random.default_rng(int(20261220 + rt60_mid * 100))

    # 12 directional shoebox concert-hall early reflections (ms)
    early_taps = [
        (0.011, 0.28, 0.14), (0.016, 0.13, 0.27), (0.022, 0.24, 0.16),
        (0.029, 0.15, 0.23), (0.036, 0.20, 0.12), (0.044, 0.11, 0.19),
        (0.052, 0.16, 0.13), (0.061, 0.12, 0.16), (0.071, 0.13, 0.09),
        (0.082, 0.09, 0.12), (0.094, 0.08, 0.08), (0.108, 0.07, 0.07),
    ]
    for dt_s, amp_l, amp_r in early_taps:
        idx = int(round(dt_s * SR))
        if idx < ir_len:
            ir[idx, 0] += amp_l
            ir[idx, 1] += amp_r

    t = np.arange(ir_len, dtype=np.float64) / SR
    pd_s = predelay_ms / 1000.0
    onset = np.clip((t - pd_s) / 0.045, 0.0, 1.0)
    t_rel = np.maximum(0.0, t - pd_s)
    dec_lo = (10.0 ** (-3.0 * t_rel / rt60_lo)) * onset
    dec_mid = (10.0 ** (-3.0 * t_rel / rt60_mid)) * onset
    dec_hi = (10.0 ** (-3.0 * t_rel / rt60_hi)) * onset

    for ch in range(2):
        n_raw = rng.standard_normal(ir_len)
        if HAS_SCIPY:
            sos_lo = butter(4, [45.0 / (SR * 0.5), 250.0 / (SR * 0.5)], btype="band", output="sos")
            sos_mid = butter(4, [250.0 / (SR * 0.5), 4000.0 / (SR * 0.5)], btype="band", output="sos")
            sos_hi = butter(4, [4000.0 / (SR * 0.5), 17500.0 / (SR * 0.5)], btype="band", output="sos")
            b_lo = sosfilt(sos_lo, n_raw) * dec_lo * 0.052
            b_mid = sosfilt(sos_mid, n_raw) * dec_mid * 0.068
            b_hi = sosfilt(sos_hi, n_raw) * dec_hi * 0.046
            ir[:, ch] += b_lo + b_mid + b_hi
        else:
            ir[:, ch] += n_raw * dec_mid * 0.06

    # Natural concert-hall diffuse L/R cross-bleed so panned soloists bloom organically across the hall
    ir_l = ir[:, 0] * 0.89 + ir[:, 1] * 0.22
    ir_r = ir[:, 1] * 0.89 + ir[:, 0] * 0.22
    ir[:, 0], ir[:, 1] = ir_l, ir_r
    ir -= np.mean(ir, axis=0, keepdims=True)
    for ch in range(2):
        energy = float(np.sqrt(np.sum(ir[:, ch] ** 2)))
        ir[:, ch] /= max(energy, 1e-6)
    return ir


def convolve_circular(audio: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Exact linear convolution folded modulo loop length so loops remain 100% seamless."""
    n_sig = audio.shape[0]
    n_ir = ir.shape[0]
    n_fft = 1 << int(math.ceil(math.log2(n_sig + n_ir)))
    out = np.zeros_like(audio)
    for ch in range(2):
        conv = np.fft.irfft(
            np.fft.rfft(audio[:, ch], n=n_fft) * np.fft.rfft(ir[:, ch], n=n_fft),
            n=n_fft,
        )
        out[:, ch] += conv[:n_sig]
        tail = conv[n_sig : n_sig + n_ir]
        m = min(len(tail), n_sig)
        out[:m, ch] += tail[:m]
    return out


def widen_stereo(audio: np.ndarray, width: float = 1.06) -> np.ndarray:
    """Phase-coherent Mid/Side stereo stage scaling (mono-compatible, zero comb filtering)."""
    mid = 0.5 * (audio[:, 0] + audio[:, 1])
    side = 0.5 * (audio[:, 0] - audio[:, 1])
    return np.column_stack([mid + side * width, mid - side * width])


def add_sub_foundation(bus: np.ndarray, midi: float, start_s: float, dur_s: float, gain: float = 0.14) -> None:
    """Warm analog sub-bass fundamental supporting orchestral brass/cello/organ roots."""
    freq = midi_to_hz(midi)
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    sig = np.sin(2.0 * np.pi * freq * t) + 0.24 * np.sin(4.0 * np.pi * freq * t)
    env = np.ones(n, dtype=np.float64)
    a = min(n // 3, int(0.16 * SR))
    r = min(n // 2, int(0.32 * SR))
    env[:a] = np.sin(np.linspace(0, np.pi * 0.5, a))
    env[-r:] *= np.cos(np.linspace(0, np.pi * 0.5, r))
    clip = np.column_stack([sig * env, sig * env])
    mix_stereo(bus, clip, start_s, pan=0.0, gain=gain)


def analog_color(audio: np.ndarray, theme: str) -> np.ndarray:
    """Loop-exact integer-cycle concert hall breathing & subtle tape sheen (zero seam step!)."""
    n = audio.shape[0]
    total_s = n / SR
    t = np.arange(n, dtype=np.float64) / SR
    if theme in ("interstellar", "arrival-eternity"):
        cycles = max(1, int(round(0.08 * total_s)))
        swell = 1.0 + 0.045 * np.sin(2.0 * np.pi * (cycles / total_s) * t)
        return audio * swell[:, None]
    if theme == "solaris-80s":
        cycles = max(1, int(round(0.35 * total_s)))
        lfo = 0.5 + 0.5 * np.sin(2.0 * np.pi * (cycles / total_s) * t)
        d1 = int(0.0028 * SR)
        d2 = int(0.0044 * SR)
        wet = np.column_stack([np.roll(audio[:, 0], d1), np.roll(audio[:, 1], d2)]) * (0.045 + 0.035 * lfo[:, None])
        return audio * 0.94 + wet
    if theme in ("kino-pulse", "droplet-menace", "vangelis-cosmos", "bunker-requiem"):
        if float(np.max(np.abs(audio))) <= 0.62:
            return audio - 0.028 * (audio ** 3)
    return audio


def circular_mastering_eq(audio: np.ndarray, theme: str) -> np.ndarray:
    """Exact circular FFT cinema EQ (zero start transient -> zero loop click) + calibrated spectral balance."""
    n = audio.shape[0]
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    f_safe = np.maximum(freqs, 1.0)

    # Smooth 4th-order-like 32 Hz subsonic protection (exact zero at DC)
    hp = (f_safe ** 4) / (f_safe ** 4 + 32.0 ** 4)
    hp[0] = 0.0

    # Gentle cinema sub-foundation lift (50–85 Hz) except bunker-requiem which tames sub mud
    sub_db = -2.2 if theme == "bunker-requiem" else (2.4 if theme in ("interstellar", "vangelis-cosmos", "kino-pulse") else 1.0)
    sub_bump = 10.0 ** ((sub_db / 20.0) * np.exp(-((np.log2(f_safe / 64.0)) ** 2) / 0.65))

    # Clean 270 Hz boxy-mud dip (-1.8 dB)
    mud_dip = 10.0 ** ((-1.8 / 20.0) * np.exp(-((np.log2(f_safe / 270.0)) ** 2) / 0.55))

    # Concert-hall presence lift (+2.2 dB @ 3.4 kHz for string rosin, brass bite & choir intelligibility)
    pres_db = 3.0 if theme == "bunker-requiem" else 2.2
    presence = 10.0 ** ((pres_db / 20.0) * np.exp(-((np.log2(f_safe / 3400.0)) ** 2) / 0.95))

    # Silky concert air shelf (+2.6 dB above 8.2 kHz)
    air_shelf = 10.0 ** ((2.6 / 20.0) * (1.0 / (1.0 + (8200.0 / f_safe) ** 2)))

    curve = hp * sub_bump * mud_dip * presence * air_shelf
    return np.column_stack([
        np.fft.irfft(np.fft.rfft(audio[:, 0]) * curve, n=n),
        np.fft.irfft(np.fft.rfft(audio[:, 1]) * curve, n=n),
    ])


def circular_peak_limiter(audio: np.ndarray, threshold: float = 0.76) -> np.ndarray:
    """Circular pre-rolled envelope peak limiter (zero gain discontinuity at loop wrap sample N-1 -> 0)."""
    n = audio.shape[0]
    pre_n = min(n, int(0.60 * SR))
    peak_env = np.maximum(np.abs(audio[:, 0]), np.abs(audio[:, 1]))
    # Prepend last 0.60s so limiter state at sample 0 matches sample N-1 identically!
    extended = np.concatenate([peak_env[-pre_n:], peak_env])
    block = 32
    m = len(extended)
    n_blocks = (m + block - 1) // block
    padded = np.pad(extended, (0, n_blocks * block - m))
    b_max = padded.reshape(n_blocks, block).max(axis=1)
    att_coeff = math.exp(-block / (0.004 * SR))
    rel_coeff = math.exp(-block / (0.085 * SR))
    smooth_b = np.empty(n_blocks, dtype=np.float64)
    cur = 0.0
    for i in range(n_blocks):
        v = b_max[i]
        coeff = att_coeff if v > cur else rel_coeff
        cur = coeff * cur + (1.0 - coeff) * v
        smooth_b[i] = max(cur, v * 0.995)
    env_ext = np.interp(np.arange(m), np.arange(n_blocks) * block, smooth_b)
    env = env_ext[pre_n:]
    gain = np.where(
        env > threshold,
        (threshold + 0.08 * np.tanh((env - threshold) / 0.16)) / np.maximum(env, 1e-9),
        1.0,
    )
    return audio * gain[:, None]


def render_cue(name: str, bpm: float, beats_per_bar: float, bars: int, builder_fn, bank: dict, ir: np.ndarray) -> Path:
    step_s = (60.0 / bpm) * 0.5  # eighth note
    total_s = bars * beats_per_bar * (60.0 / bpm)
    n_samp = int(round(total_s * SR))
    dry_close = np.zeros((n_samp, 2), dtype=np.float64)
    stage_mid = np.zeros((n_samp, 2), dtype=np.float64)
    hall_deep = np.zeros((n_samp, 2), dtype=np.float64)

    builder_fn(bank, step_s, beats_per_bar, bars, dry_close, stage_mid, hall_deep)

    hall_in = dry_close * 0.12 + stage_mid * 0.36 + hall_deep * 0.60
    wet = convolve_circular(hall_in, ir)
    master = dry_close * 0.92 + stage_mid * 0.80 + hall_deep * 0.64 + wet * 0.36
    master -= np.mean(master, axis=0, keepdims=True)
    master = circular_mastering_eq(master, name)
    master = widen_stereo(master, 1.08)

    pk_pre = float(np.max(np.abs(master)))
    if pk_pre > 1e-6:
        master *= (0.56 / pk_pre)
    master = analog_color(master, name)
    master -= np.mean(master, axis=0, keepdims=True)

    rms = float(np.sqrt(np.mean(master ** 2)))
    pk_cur = float(np.max(np.abs(master)))
    if rms > 1e-6 and pk_cur > 1e-6:
        target_scale = min(0.118 / rms, 1.12 / pk_cur)
        master *= target_scale
    master = circular_peak_limiter(master, threshold=0.75)
    pk = float(np.max(np.abs(master)))
    if pk > 0.84:
        master *= (0.84 / pk)

    # 8ms circular seam polish guaranteeing sample N-1 -> 0 jump < 0.0005
    seam_n = min(384, n_samp // 16)
    diff = master[-1] - master[0]
    if np.max(np.abs(diff)) > 1e-5:
        ramp = np.linspace(1.0, 0.0, seam_n)[:, None]
        master[:seam_n] += diff[None, :] * (0.5 * ramp)
        master[-seam_n:] -= diff[None, :] * (0.5 * ramp[::-1])

    final_rms = float(np.sqrt(np.mean(master ** 2)))
    final_pk = float(np.max(np.abs(master)))
    crest = final_pk / max(final_rms, 1e-9)
    seam_jump = float(np.max(np.abs(master[-1] - master[0])))

    pcm = np.clip(master * 32767.0, -32767, 32767).astype(np.int16)
    OUT_WAV_DIR.mkdir(parents=True, exist_ok=True)
    out_wav = OUT_WAV_DIR / f"{name}.wav"
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"[render] {name}.wav: {total_s:.2f}s @ {bpm} BPM (RMS={final_rms:.3f}, pk={final_pk:.3f}, crest={crest:.2f}, seam={seam_jump:.5f})")
    return out_wav


def rubato_offset(bar: int, beat_frac: float) -> float:
    """Loop-exact 8-bar conductor rubato curve (phrase peak push + graceful cadence breath)."""
    phase = ((bar % 8) + beat_frac * 0.125) / 8.0
    conductor_breath = math.sin(phase * math.tau) * 0.014 - math.sin(phase * math.tau * 2.0) * 0.004
    rng = np.random.default_rng(bar * 97 + int(beat_frac * 100))
    return conductor_breath + float(rng.uniform(-0.003, 0.003))


# ==============================================================================
# 9 CONCERT-HALL FILM-SCORE COMPOSITIONS
# ==============================================================================

def compose_interstellar(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Hans Zimmer / Gargantua Cathedral Organ + Felt Piano E5 Pendulum + Space Choir (3/4 E minor)."""
    prog_a = [
        {"bass": 40, "organ": [40, 52, 59, 67], "arp": [64, 76, 71, 76, 67, 76], "strings": [55, 67, 79], "horn": 64, "mel": 76},
        {"bass": 36, "organ": [36, 48, 55, 64], "arp": [60, 76, 67, 76, 64, 76], "strings": [55, 64, 76], "horn": 67, "mel": 79},
        {"bass": 43, "organ": [43, 55, 62, 71], "arp": [59, 76, 67, 74, 71, 76], "strings": [59, 71, 83], "horn": 71, "mel": 83},
        {"bass": 35, "organ": [35, 47, 54, 66], "arp": [66, 76, 71, 78, 71, 76], "strings": [54, 66, 78], "horn": 66, "mel": 78},
    ]
    prog_b = [
        {"bass": 33, "organ": [33, 45, 52, 60], "arp": [60, 76, 69, 76, 72, 76], "strings": [57, 69, 81], "horn": 69, "mel": 81},
        {"bass": 41, "organ": [41, 53, 60, 64], "arp": [60, 76, 65, 76, 69, 76], "strings": [53, 65, 76], "horn": 65, "mel": 79},
        {"bass": 36, "organ": [36, 48, 55, 64], "arp": [64, 76, 67, 76, 72, 76], "strings": [55, 67, 79], "horn": 72, "mel": 84},
        {"bass": 35, "organ": [35, 47, 54, 63], "arp": [63, 76, 66, 75, 71, 76], "strings": [54, 66, 75], "horn": 66, "mel": 78},
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        act = bar // 8
        is_breakdown = bar in (22, 23)
        prog = prog_b if act == 2 else prog_a
        p = prog[(bar // 2) % len(prog)]
        arc = 0.34 if is_breakdown else ([0.48, 0.74, 0.96, 1.0 if bar < 28 else 0.62][act])
        t_bar = bar * bar_s

        # 1. Cathedral 32'/16'/8' Pipe Organ + acoustic VSCO organ blend
        if bar % 2 == 0 and not is_breakdown:
            dur = bar_s * 1.96
            org_synth = synth_cathedral_organ(p["bass"], dur, 0.72 * arc, use_32ft=(act >= 2), bright=0.75 + 0.3 * arc)
            mix_stereo(hall_deep, org_synth, t_bar, pan=0.0, gain=0.88)
            for i, note in enumerate(p["organ"]):
                clip = render_note(bank["organ"], note, dur, (0.30 if i == 0 else 0.22) * arc, sustain_loop=True, attack_s=0.32, release_s=0.70, cutoff_hz=11000)
                mix_stereo(hall_deep, clip, t_bar, pan=(i - 1.5) * 0.26, gain=0.58)
            if act >= 1:
                choir = synth_space_choir(p["organ"][2], dur, 0.45 * arc, vowel="oo" if act == 1 else "ah")
                mix_stereo(hall_deep, choir, t_bar + step_s, pan=0.0, gain=0.78)

        # 2. Iconic E5 common-tone felt-piano pendulum ostinato with resonant sustain pedal
        arp = p["arp"]
        for step in range(int(bpb * 2)):
            note = arp[step % len(arp)] + (12 if (act >= 2 and not is_breakdown and step in (3, 5)) else 0)
            vel = (0.48 if step == 0 else 0.34) * (0.72 + 0.32 * arc)
            clip = render_note(bank["piano"], note, step_s * 2.8, vel, attack_s=0.007, release_s=0.62, cutoff_hz=5400 + 6200 * arc)
            mix_stereo(stage_mid, clip, t_bar + step * step_s + rubato_offset(bar, step), pan=-0.18, gain=0.80)

        if is_breakdown:
            continue

        # 3. Warm Cello section & singing Violins / Expressive Solo Violin
        if act >= 1 and bar % 2 == 0:
            clip = render_note(bank["cello"], p["organ"][1], bar_s * 1.9, 0.48 * arc, sustain_loop=True, attack_s=0.34, release_s=0.65, expressive_bow=True)
            mix_stereo(hall_deep, clip, t_bar, pan=0.32, gain=0.86)
        if act >= 2 and bar % 2 == 0:
            for j, sn in enumerate(p["strings"][1:]):
                clip = render_note(bank["violin"], sn, bar_s * 1.9, 0.42 * arc, sustain_loop=True, attack_s=0.42, release_s=0.75, expressive_bow=True)
                mix_stereo(hall_deep, clip, t_bar, pan=-0.46 + j * 0.22, gain=0.76)
            sv = render_note(bank["solovln"], p["mel"], bar_s * 1.35, 0.48 * arc, sustain_loop=True, attack_s=0.18, release_s=0.55, expressive_bow=True)
            mix_stereo(stage_mid, sv, t_bar + step_s, pan=-0.24, gain=0.78)

        # 4. French Horn counter-melody with authentic fortissimo cuivre swell
        if (act in (1, 2) or (act == 3 and bar < 28)) and bar % 2 == 0:
            h_note = p["horn"]
            clip = render_note(bank["horn"], h_note, bar_s * 1.45, 0.54 * arc, sustain_loop=True, attack_s=0.20, release_s=0.55, cuivre=True)
            mix_stereo(hall_deep, clip, t_bar + step_s * 2, pan=0.22, gain=0.84)
            h_ans = h_note + (3 if act == 2 else (2 if bar % 4 == 0 else -2))
            clip2 = render_note(bank["horn"], h_ans, bar_s * 0.85, 0.44 * arc, sustain_loop=True, attack_s=0.16, release_s=0.50, cuivre=True)
            mix_stereo(hall_deep, clip2, t_bar + bar_s * 1.25, pan=0.24, gain=0.78)

        # 5. Deep Concert Bass Drum (true F1 = MIDI 29!) & Suspended Cymbal transition swells
        if act >= 1:
            kick_v = 0.52 if (act == 2 or (act == 3 and bar < 28)) else 0.28
            kd = render_note(bank["bdrum"], 29, 0.72, kick_v, attack_s=0.004, release_s=0.55)
            mix_stereo(dry_close, kd, t_bar, pan=0.0, gain=0.82)
        if bar in (8, 16, 24):
            cym = render_note(bank["cymbal"], 72, 3.4, 0.42, attack_s=0.018, release_s=2.4)
            mix_stereo(hall_deep, cym, t_bar, pan=-0.14, gain=0.72)


def compose_kino_pulse(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Viktor Tsoi / Kino post-punk concert anthem: BBD-chorused Strat, picked P-bass, 80s gated snare & strings."""
    prog_a = [
        {"bass": 33, "guitar": [57, 64, 69, 64, 60, 64, 69, 64], "lead": 72, "strings": [60, 69]},
        {"bass": 29, "guitar": [53, 60, 65, 60, 57, 60, 65, 60], "lead": 69, "strings": [57, 65]},
        {"bass": 38, "guitar": [50, 57, 62, 57, 53, 57, 62, 57], "lead": 69, "strings": [53, 62]},
        {"bass": 40, "guitar": [52, 59, 64, 59, 56, 59, 64, 59], "lead": 71, "strings": [56, 64]},
    ]
    prog_b = [
        {"bass": 36, "guitar": [60, 64, 67, 72, 67, 64, 67, 64], "lead": 76, "strings": [64, 72]},
        {"bass": 43, "guitar": [59, 62, 67, 71, 67, 62, 67, 62], "lead": 74, "strings": [62, 71]},
        {"bass": 33, "guitar": [57, 60, 64, 69, 64, 60, 64, 60], "lead": 72, "strings": [60, 69]},
        {"bass": 29, "guitar": [53, 57, 60, 65, 60, 57, 64, 57], "lead": 71, "strings": [57, 65]},
    ]
    bar_s = bpb * 2 * step_s
    mel_offsets = [(0, 0, 1.8), (3, -2, 1.5), (5, 0, 2.5)]
    for bar in range(bars):
        act = bar // 8
        prog = prog_b if act == 2 else prog_a
        p = prog[(bar // 2) % len(prog)]
        t_bar = bar * bar_s
        energy = [0.70, 0.86, 1.0, 0.90 if bar < 28 else 0.72][act]
        is_fill = bar in (7, 15, 23, 31)

        # 1. Driving Picked P-Bass 8ths (true sub weight + octave pop on bar 2 beat 3!)
        for st in range(8):
            b_note = p["bass"] + (12 if (st == 4 and bar % 2 == 1) else 0)
            bv = (0.72 if st % 2 == 0 else 0.54) * energy
            pb = synth_kino_bass(b_note, step_s * 0.92, bv)
            mix_stereo(dry_close, pb, t_bar + st * step_s, pan=0.0, gain=0.92)

        # 2. Iconic Viktor Tsoi / Kasparyan BBD-Chorused Stratocaster 8th figure
        for st in range(8):
            gn = p["guitar"][st]
            mute = (st in (1, 5)) and act < 2
            gt = synth_kino_guitar(gn, step_s * (0.85 if mute else 1.55), 0.62 * energy, palm_mute=mute)
            mix_stereo(stage_mid, gt, t_bar + st * step_s, pan=-0.34 if st % 2 == 0 else 0.30, gain=0.84)

        # 3. Punchy Post-Punk Kit: true F1 Kick (MIDI 29) + 80s Gated Snare + Crisp Hi-Hat
        for st in range(8):
            if st in (0, 3, 4) or (act == 2 and st == 6):
                kc = render_note(bank["bdrum"], 29, 0.36, 0.56 * energy, attack_s=0.003, release_s=0.22)
                mix_stereo(dry_close, kc, t_bar + st * step_s, pan=0.0, gain=0.90)
            if st in (2, 6) or (is_fill and st in (5, 7)):
                sn_vel = (0.58 if is_fill and st >= 5 else 0.68) * energy
                sn = synth_gated_snare(sn_vel, seed=bar * 8 + st)
                mix_stereo(dry_close, sn, t_bar + st * step_s, pan=0.04, gain=0.88)
            if act >= 1 or st % 2 == 0:
                ht = render_note(bank["hat"], 84, 0.22, (0.34 if st % 2 == 0 else 0.20) * energy, attack_s=0.002, release_s=0.14)
                mix_stereo(dry_close, ht, t_bar + st * step_s, pan=-0.24, gain=0.62)
        if bar in (8, 16, 24):
            cym = render_note(bank["cymbal"], 72, 2.8, 0.42, attack_s=0.015, release_s=2.0)
            mix_stereo(hall_deep, cym, t_bar, pan=0.18, gain=0.66)

        # 4. Cold Leningrad Synth-Strings & Vocal-Register Solo Violin answering hook
        if act >= 1 and bar % 2 == 0:
            for j, sn in enumerate(p["strings"]):
                sv = render_note(bank["violin"], sn + 12, bar_s * 1.9, 0.40 * energy, sustain_loop=True, attack_s=0.22, release_s=0.50)
                mix_stereo(hall_deep, sv, t_bar, pan=-0.42 + j * 0.80, gain=0.74)
            if act == 2:
                pad = synth_cs80_brass(p["strings"][0], bar_s * 1.9, 0.38 * energy, pad_mode=True)
                mix_stereo(hall_deep, pad, t_bar, pan=0.0, gain=0.65)
        if act in (1, 2) or (act == 3 and bar < 28):
            for beat_st, interval, d_st in mel_offsets:
                mc = render_note(bank["solovln"], p["lead"] + interval, step_s * d_st, 0.48 * energy, sustain_loop=True, attack_s=0.07, release_s=0.35)
                mix_stereo(stage_mid, mc, t_bar + beat_st * step_s + rubato_offset(bar, beat_st), pan=0.14, gain=0.78)


def compose_solaris_80s(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Eduard Artemyev Solaris nostalgia: Bach pipe organ + warm CS-80 analog pad + ethereal choir + solo violin."""
    prog_a = [
        {"bass": 38, "organ": [38, 50, 57, 65], "cello": 50, "solo": [69, 70, 69, 65]},
        {"bass": 34, "organ": [34, 46, 53, 62], "cello": 46, "solo": [65, 69, 74, 70]},
        {"bass": 43, "organ": [43, 55, 58, 67], "cello": 55, "solo": [67, 70, 74, 72]},
        {"bass": 33, "organ": [33, 45, 52, 64], "cello": 45, "solo": [64, 67, 69, 67]},
    ]
    prog_b = [
        {"bass": 41, "organ": [41, 53, 60, 64], "cello": 53, "solo": [72, 74, 76, 72]},
        {"bass": 36, "organ": [36, 48, 55, 64], "cello": 48, "solo": [72, 71, 69, 67]},
        {"bass": 43, "organ": [43, 55, 58, 62], "cello": 55, "solo": [70, 72, 74, 70]},
        {"bass": 33, "organ": [33, 45, 52, 61], "cello": 45, "solo": [69, 70, 69, 64]},
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        act = bar // 8
        prog = prog_b if act == 2 else prog_a
        p = prog[(bar // 2) % len(prog)]
        t_bar = bar * bar_s
        arc = [0.54, 0.78, 1.0, 0.74 if bar < 28 else 0.55][act]

        if bar % 2 == 0:
            org_p = synth_cathedral_organ(p["bass"], bar_s * 1.95, 0.48 * arc, use_32ft=False, bright=0.68)
            mix_stereo(hall_deep, org_p, t_bar, pan=0.0, gain=0.72)
            for i, on in enumerate(p["organ"]):
                oc = render_note(bank["organ"], on, bar_s * 1.95, (0.30 if i == 0 else 0.22) * arc, sustain_loop=True, attack_s=0.40, release_s=0.90, cutoff_hz=9500)
                mix_stereo(hall_deep, oc, t_bar, pan=(i - 1.5) * 0.26, gain=0.64)
            # Artemyev warm analog pad + ethereal female-formant choir halo
            pad = synth_cs80_brass(p["organ"][1], bar_s * 1.95, 0.42 * arc, pad_mode=True)
            mix_stereo(hall_deep, pad, t_bar, pan=-0.12, gain=0.72)
            if act >= 1:
                ch = synth_space_choir(p["organ"][3], bar_s * 1.92, 0.48 * arc, vowel="oo")
                mix_stereo(hall_deep, ch, t_bar + step_s, pan=0.14, gain=0.78)

        for st in range(8):
            if st % 2 == 0 or act >= 1:
                hn = p["organ"][1 + (st % 3)] + (24 if (act == 2 and st == 4) else 12)
                hc = render_note(bank["harp"], hn, step_s * 2.4, 0.36 * arc, attack_s=0.008, release_s=0.78)
                mix_stereo(stage_mid, hc, t_bar + st * step_s + rubato_offset(bar, st), pan=0.30 * math.sin(st), gain=0.70)

        if bar % 2 == 0:
            for m_i, mn in enumerate(p["solo"]):
                t_note = t_bar + m_i * (bar_s * 0.48)
                vc = render_note(bank["solovln"], mn, bar_s * 0.46, 0.58 * arc, sustain_loop=True, attack_s=0.12, release_s=0.42)
                mix_stereo(stage_mid, vc, t_note, pan=-0.16, gain=0.88)
            cc = render_note(bank["cello"], p["cello"], bar_s * 1.9, 0.50 * arc, sustain_loop=True, attack_s=0.38, release_s=0.72)
            mix_stereo(hall_deep, cc, t_bar, pan=0.35, gain=0.82 if act >= 1 else 0.58)
        if act >= 2 and bar % 2 == 0:
            vc2 = render_note(bank["violin"], p["solo"][0] + 12, bar_s * 1.9, 0.38 * arc, sustain_loop=True, attack_s=0.45, release_s=0.80)
            mix_stereo(hall_deep, vc2, t_bar, pan=-0.42, gain=0.74)
            hn_c = render_note(bank["horn"], p["organ"][2], bar_s * 1.35, 0.38 * arc, sustain_loop=True, attack_s=0.24, release_s=0.65)
            mix_stereo(hall_deep, hn_c, t_bar + step_s * 2, pan=0.22, gain=0.70)


def compose_vangelis_cosmos(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Vangelis CS-80 Poly-Brass + Choir + Symphonic Horizon in F Lydian."""
    prog_a = [
        {"bass": 41, "chord": [41, 53, 60, 69], "brass": 65, "ans": 67},
        {"bass": 41, "chord": [41, 55, 62, 71], "brass": 67, "ans": 69},
        {"bass": 40, "chord": [40, 52, 59, 67], "brass": 64, "ans": 62},
        {"bass": 36, "chord": [36, 48, 55, 64], "brass": 60, "ans": 65},
    ]
    prog_b = [
        {"bass": 38, "chord": [38, 50, 57, 65], "brass": 69, "ans": 72},
        {"bass": 34, "chord": [34, 46, 53, 62], "brass": 70, "ans": 69},
        {"bass": 43, "chord": [43, 55, 58, 67], "brass": 67, "ans": 70},
        {"bass": 36, "chord": [36, 48, 55, 60], "brass": 72, "ans": 67},
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        act = bar // 8
        prog = prog_b if act == 2 else prog_a
        p = prog[(bar // 2) % len(prog)]
        t_bar = bar * bar_s
        arc = [0.54, 0.80, 1.0, 0.80 if bar < 28 else 0.62][act]

        if bar % 2 == 0:
            # Deep F1/C1 cosmic foundation + shimmering CS-80 swell pad & choir halo
            add_sub_foundation(dry_close, p["bass"] - 12 if p["bass"] >= 36 else p["bass"], t_bar, bar_s * 1.96, gain=0.14 * arc)
            cs_pad = synth_cs80_brass(p["chord"][1], bar_s * 1.94, 0.52 * arc, pad_mode=True)
            mix_stereo(hall_deep, cs_pad, t_bar, pan=0.0, gain=0.82)
            ch = synth_space_choir(p["chord"][3], bar_s * 1.90, 0.44 * arc, vowel="ah")
            mix_stereo(hall_deep, ch, t_bar + step_s, pan=0.15, gain=0.76)

            for i, cn in enumerate(p["chord"]):
                vc = render_note(bank["violin" if i >= 2 else "cello"], cn, bar_s * 1.92, 0.36 * arc, sustain_loop=True, attack_s=0.42, release_s=0.82)
                mix_stereo(hall_deep, vc, t_bar, pan=(i - 1.5) * 0.28, gain=0.76)

            # Signature Blade Runner / Cosmos CS-80 brass lead answered by French Horn
            cs_lead = synth_cs80_brass(p["brass"], bar_s * 1.25, 0.64 * arc, pad_mode=False)
            mix_stereo(stage_mid, cs_lead, t_bar + step_s * 0.8, pan=-0.18, gain=0.86)
            tc = render_note(bank["trombone"], p["bass"] + 12, bar_s * 1.75, (0.38 if act < 2 else 0.56) * arc, sustain_loop=True, attack_s=0.24, release_s=0.65)
            mix_stereo(hall_deep, tc, t_bar, pan=0.22, gain=0.80)
            if act >= 1:
                hc2 = render_note(bank["horn"], p["ans"], bar_s * 0.92, 0.50 * arc, sustain_loop=True, attack_s=0.16, release_s=0.55)
                mix_stereo(hall_deep, hc2, t_bar + bar_s * 1.15, pan=0.20, gain=0.82)
            if act == 2:
                cs_hi = synth_cs80_brass(p["ans"] + 12, bar_s * 1.4, 0.46 * arc, pad_mode=False)
                mix_stereo(stage_mid, cs_hi, t_bar + step_s * 2, pan=0.24, gain=0.76)

        if bar % 2 == 1:
            for k, hn in enumerate([p["chord"][1], p["chord"][2], p["chord"][3], p["chord"][2] + 12]):
                gl = render_note(bank["harp"], hn, 1.4, 0.38 * arc, attack_s=0.008, release_s=0.95)
                mix_stereo(stage_mid, gl, t_bar + bar_s * 0.5 + k * 0.14, pan=-0.32 + k * 0.22, gain=0.76)

        if act >= 1 and bar % 2 == 0:
            bd = render_note(bank["bdrum"], 29, 0.9, 0.52 * arc, attack_s=0.005, release_s=0.75)
            mix_stereo(hall_deep, bd, t_bar, pan=0.0, gain=0.86)
        if act == 2 and bar in (16, 20):
            cy = render_note(bank["cymbal"], 72, 3.6, 0.42, attack_s=0.02, release_s=2.8)
            mix_stereo(hall_deep, cy, t_bar, pan=0.14, gain=0.72)


def compose_glass_minimal(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Philip Glass 3+3+2 interlocking concert piano, harp, spiccato & chromatic mediant orchestra."""
    prog_a = [
        {"bass": 36, "cell": [60, 63, 67, 72, 67, 63, 72, 67], "strings": [60, 72], "horn": 67},
        {"bass": 32, "cell": [56, 60, 63, 68, 63, 60, 68, 63], "strings": [56, 68], "horn": 63},
        {"bass": 40, "cell": [59, 64, 67, 71, 67, 64, 71, 67], "strings": [59, 71], "horn": 71},
        {"bass": 43, "cell": [59, 62, 67, 74, 67, 62, 74, 67], "strings": [62, 74], "horn": 67},
    ]
    prog_b = [
        {"bass": 39, "cell": [63, 67, 70, 75, 70, 67, 75, 70], "strings": [63, 75], "horn": 70},
        {"bass": 41, "cell": [60, 65, 68, 72, 68, 65, 72, 68], "strings": [60, 72], "horn": 68},
        {"bass": 34, "cell": [58, 62, 65, 70, 65, 62, 70, 65], "strings": [58, 70], "horn": 65},
        {"bass": 43, "cell": [59, 62, 67, 74, 67, 62, 71, 67], "strings": [62, 74], "horn": 71},
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        act = bar // 8
        prog = prog_b if act == 2 else prog_a
        p = prog[(bar // 2) % len(prog)]
        t_bar = bar * bar_s
        arc = [0.56, 0.78, 1.0, 0.84 if bar < 28 else 0.64][act]

        for st in range(8):
            accent = 1.24 if st in (0, 3, 6) else 0.82
            pn = p["cell"][st]
            pc = render_note(bank["piano"], pn, step_s * 1.4, 0.40 * accent * arc, attack_s=0.004, release_s=0.22, cutoff_hz=7200 + 5500 * arc)
            mix_stereo(stage_mid, pc, t_bar + st * step_s, pan=-0.28, gain=0.84)

            if act >= 1:
                hc = render_note(bank["harp"], pn + (12 if st in (0, 6) else 0), step_s * 1.55, 0.34 * accent * arc, attack_s=0.004, release_s=0.34)
                mix_stereo(stage_mid, hc, t_bar + st * step_s, pan=0.30, gain=0.76)

            if act >= 1 and st in (0, 3, 6):
                sp = render_note(bank["spiccato"], p["bass"] + 12, step_s * 1.1, 0.46 * accent * arc, attack_s=0.004, release_s=0.14)
                mix_stereo(dry_close, sp, t_bar + st * step_s, pan=0.16, gain=0.88)

        if bar % 2 == 0:
            c0 = render_note(bank["cello"], p["strings"][0] - 12, bar_s * 1.9, (0.36 if act == 0 else 0.50) * arc, sustain_loop=True, attack_s=0.32, release_s=0.60)
            mix_stereo(hall_deep, c0, t_bar, pan=0.36, gain=0.86)
            add_sub_foundation(dry_close, p["bass"] - 12 if p["bass"] >= 36 else p["bass"], t_bar, bar_s * 1.95, gain=0.10 * arc)
        if act >= 2 and bar % 2 == 0:
            v0 = render_note(bank["violin"], p["strings"][1] + 12, bar_s * 1.9, 0.46 * arc, sustain_loop=True, attack_s=0.36, release_s=0.70)
            mix_stereo(hall_deep, v0, t_bar, pan=-0.40, gain=0.80)
            hn = render_note(bank["horn"], p["horn"], bar_s * 1.35, 0.38 * arc, sustain_loop=True, attack_s=0.20, release_s=0.55)
            mix_stereo(hall_deep, hn, t_bar, pan=0.18, gain=0.70)
            ch = synth_space_choir(p["strings"][1], bar_s * 1.85, 0.34 * arc, vowel="ah")
            mix_stereo(hall_deep, ch, t_bar + step_s * 2, pan=0.0, gain=0.72)


def compose_red_coast_elegy(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Red Coast Elegy (24 bars A-B-A'): D Dorian solo cello answered by solo violin, felt piano, harp & choir."""
    prog_a = [
        {"bass": 38, "piano": [50, 57, 62, 65], "cello": [62, 69, 65, 64], "vln": [74, 72, 69, 74]},
        {"bass": 34, "piano": [46, 53, 57, 62], "cello": [62, 58, 57, 62], "vln": [74, 77, 76, 74]},
        {"bass": 41, "piano": [48, 53, 60, 64], "cello": [64, 65, 67, 64], "vln": [76, 77, 79, 76]},
        {"bass": 33, "piano": [45, 52, 57, 60], "cello": [64, 62, 57, 62], "vln": [76, 74, 72, 69]},
    ]
    prog_b = [
        {"bass": 41, "piano": [53, 57, 60, 64], "cello": [65, 69, 72, 69], "vln": [77, 81, 79, 76]},
        {"bass": 36, "piano": [48, 55, 60, 64], "cello": [67, 64, 62, 60], "vln": [79, 76, 74, 72]},
        {"bass": 43, "piano": [50, 55, 58, 62], "cello": [62, 65, 67, 65], "vln": [74, 77, 79, 77]},
        {"bass": 33, "piano": [45, 52, 57, 61], "cello": [64, 62, 61, 57], "vln": [76, 74, 73, 69]},
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        act = bar // 8  # 0: A (intimate cello), 1: B (luminous violin+choir lift), 2: A' (elegiac return)
        prog = prog_b if act == 1 else prog_a
        p = prog[(bar // 2) % len(prog)]
        arc = [0.62, 0.96, 0.76 if bar < 20 else 0.56][act]
        t_bar = bar * bar_s

        if bar % 2 == 0:
            add_sub_foundation(dry_close, p["bass"], t_bar, bar_s * 1.95, gain=0.09 * arc)
            for j, n in enumerate(p["piano"][2:]):
                vn = render_note(bank["violin"], n, bar_s * 1.95, 0.28 * arc, sustain_loop=True, attack_s=0.45, release_s=0.85)
                mix_stereo(hall_deep, vn, t_bar, pan=-0.40 + j * 0.80, gain=0.74)
            if act >= 1:
                ch = synth_space_choir(p["piano"][3], bar_s * 1.92, 0.36 * arc, vowel="oo")
                mix_stereo(hall_deep, ch, t_bar, pan=0.0, gain=0.72)

        for st in range(8):
            if st in (0, 2, 3, 5, 6):
                pn = p["piano"][st % len(p["piano"])] + (12 if st == 6 and act >= 1 else 0)
                pc = render_note(bank["piano"], pn, step_s * 3.0, 0.38 * arc, attack_s=0.008, release_s=0.70, cutoff_hz=6800 + 3500 * arc)
                mix_stereo(stage_mid, pc, t_bar + st * step_s + rubato_offset(bar, st), pan=-0.20, gain=0.80)

        if bar % 2 == 0:
            for m_i, cn in enumerate(p["cello"]):
                cc = render_note(bank["cello"], cn, bar_s * 0.50, 0.54 * arc, sustain_loop=True, attack_s=0.14, release_s=0.48, expressive_bow=True)
                mix_stereo(stage_mid, cc, t_bar + m_i * bar_s * 0.5 + rubato_offset(bar, m_i * 2), pan=0.22, gain=0.90)
            if act >= 1:
                for m_i, vn_m in enumerate(p["vln"]):
                    sv = render_note(bank["solovln"], vn_m, bar_s * 0.48, 0.42 * arc, sustain_loop=True, attack_s=0.16, release_s=0.48, expressive_bow=True)
                    mix_stereo(stage_mid, sv, t_bar + m_i * bar_s * 0.5 + step_s * 0.5 + rubato_offset(bar, m_i * 2), pan=-0.24, gain=0.82)

        if bar % 4 in (1, 3):
            hp = render_note(bank["harp"], 81 if bar % 4 == 1 else 74, step_s * 3.0, 0.32 * arc, attack_s=0.005, release_s=1.15)
            mix_stereo(hall_deep, hp, t_bar + step_s * 5, pan=0.42, gain=0.76)


def compose_droplet_menace(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Strong-Interaction Droplet Menace (C#m 3/4): Morse ostinato, metallic braaam & bar 22-23 annihilation void."""
    prog_a = [
        {"bass": 37, "chord": [49, 56, 61, 64], "brass": 49},
        {"bass": 33, "chord": [45, 52, 57, 61], "brass": 45},
        {"bass": 40, "chord": [52, 59, 64, 68], "brass": 52},
        {"bass": 32, "chord": [44, 51, 56, 59], "brass": 44},
    ]
    prog_b = [
        {"bass": 37, "chord": [49, 56, 61, 68], "brass": 49},
        {"bass": 30, "chord": [42, 49, 54, 61], "brass": 42},
        {"bass": 33, "chord": [45, 52, 57, 64], "brass": 45},
        {"bass": 32, "chord": [44, 50, 56, 63], "brass": 44},
    ]
    steps_per_bar = int(bpb * 2)
    morse = (0, 2, 3, 5)
    bar_s = steps_per_bar * step_s
    for bar in range(bars):
        act = min(3, bar // 8)
        is_void = bar in (22, 23)  # Droplet annihilates fleet into a single icy high harmonic!
        prog = prog_b if act == 2 else prog_a
        p = prog[(bar // 4) % len(prog)]
        arc = [0.66, 0.85, 1.0, 0.88][act]
        t_bar = bar * bar_s

        if is_void:
            if bar == 22:
                icy = render_note(bank["solovln"], 85, bar_s * 1.95, 0.42, sustain_loop=True, attack_s=0.06, release_s=0.45)
                mix_stereo(hall_deep, icy, t_bar, pan=0.0, gain=0.88)
                add_sub_foundation(dry_close, 25, t_bar, bar_s * 1.95, gain=0.14)
            continue

        if bar % 2 == 0:
            add_sub_foundation(dry_close, p["bass"], t_bar, bar_s * 1.95, gain=0.10 * arc)
            co = render_note(bank["cello"], p["bass"] + 12, bar_s * 1.95, 0.44 * arc, sustain_loop=True, attack_s=0.16, release_s=0.45)
            mix_stereo(hall_deep, co, t_bar, pan=0.25, gain=0.82)

        for st in range(steps_per_bar):
            if st in morse:
                acc = 1.25 if st == 0 else 0.86
                sp = render_note(bank["spiccato"], p["chord"][st % 3], step_s * 0.9, 0.46 * acc * arc, attack_s=0.003, release_s=0.12)
                mix_stereo(dry_close, sp, t_bar + st * step_s, pan=0.26, gain=0.88)
            if st == 0 and (bar % 2 == 0 or act >= 1):
                bd = render_note(bank["bdrum"], 29, 0.65, 0.48 * arc, attack_s=0.003, release_s=0.45)
                mix_stereo(dry_close, bd, t_bar, pan=0.0, gain=0.86)
            if act >= 1 and st == 3:
                sn = render_note(bank["snare"], 50, 0.25, 0.38 * arc, attack_s=0.002, release_s=0.18)
                mix_stereo(dry_close, sn, t_bar + st * step_s, pan=0.12, gain=0.64)

        if bar % 4 == 0 and act >= 1:
            br = synth_droplet_braaam(p["bass"], bar_s * 2.2, 0.56 * arc)
            mix_stereo(hall_deep, br, t_bar, pan=0.0, gain=0.84)
            tb = render_note(bank["trombone"], p["brass"], bar_s * 2.2, 0.52 * arc, sustain_loop=True, attack_s=0.08, release_s=0.72, cuivre=True)
            hn = render_note(bank["horn"], p["brass"] + 7, bar_s * 2.2, 0.46 * arc, sustain_loop=True, attack_s=0.10, release_s=0.72, cuivre=True)
            mix_stereo(hall_deep, tb, t_bar, pan=-0.22, gain=0.86)
            mix_stereo(hall_deep, hn, t_bar, pan=0.22, gain=0.80)
        if act >= 2 and bar % 2 == 0:
            vl = render_note(bank["solovln"], p["chord"][3] + 12, bar_s * 1.4, 0.42 * arc, sustain_loop=True, attack_s=0.10, release_s=0.40, expressive_bow=True)
            mix_stereo(stage_mid, vl, t_bar + step_s, pan=-0.24, gain=0.78)


def compose_bunker_requiem(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Dark Bunker Era Requiem in true 7/8 (2+2+3 = 7 eighth notes per bar!), Eb minor with B-section & choir."""
    prog_a = [
        {"bass": 39, "organ": [39, 51, 58, 63], "horn": 63, "vln": 75},
        {"bass": 35, "organ": [35, 47, 54, 63], "horn": 61, "vln": 73},
        {"bass": 34, "organ": [34, 46, 53, 58], "horn": 58, "vln": 70},
        {"bass": 32, "organ": [32, 44, 51, 60], "horn": 60, "vln": 72},
    ]
    prog_b = [
        {"bass": 42, "organ": [42, 54, 61, 66], "horn": 66, "vln": 78},
        {"bass": 37, "organ": [37, 49, 56, 65], "horn": 65, "vln": 77},
        {"bass": 41, "organ": [41, 53, 60, 68], "horn": 68, "vln": 80},
        {"bass": 34, "organ": [34, 46, 53, 62], "horn": 65, "vln": 77},
    ]
    # True 7/8 bar = 7 eighth notes (bpb=3.5 -> 7 * step_s), grouped 2+2+3 (beats at eighths 0, 2, 4)
    bar_s = 7.0 * step_s
    for bar in range(bars):
        act = min(2, bar // 8)
        prog = prog_b if act == 1 else prog_a
        p = prog[(bar // 2) % len(prog)]
        arc = [0.56, 1.0, 0.78 if bar < 20 else 0.52][act]
        t_bar = bar * bar_s

        if bar % 2 == 0:
            org = synth_cathedral_organ(p["bass"], bar_s * 1.94, 0.44 * arc, use_32ft=False, bright=0.95)
            mix_stereo(hall_deep, org, t_bar, pan=0.0, gain=0.72)
            for i, on in enumerate(p["organ"]):
                oc = render_note(bank["organ"], on, bar_s * 1.94, (0.30 if i == 0 else 0.24) * arc, sustain_loop=True, attack_s=0.34, release_s=0.80, cutoff_hz=12000)
                mix_stereo(hall_deep, oc, t_bar, pan=(i - 1.5) * 0.28, gain=0.68)
            ch = synth_space_choir(p["organ"][3], bar_s * 1.90, 0.46 * arc, vowel="ah" if act == 1 else "oo")
            mix_stereo(hall_deep, ch, t_bar + step_s, pan=0.0, gain=0.80)

        # True 7/8 asymmetrical 2+2+3 pulse (eighth indices 0, 2, 4 — strictly inside the 7-eighth bar!)
        for q_i in (0, 2, 4):
            bd = render_note(bank["bdrum"], 29, 0.55, (0.44 if q_i == 0 else 0.26) * arc, attack_s=0.004, release_s=0.42)
            mix_stereo(dry_close, bd, t_bar + q_i * step_s, pan=0.0, gain=0.72)
            sp = render_note(bank["spiccato"], p["bass"] + 12, step_s * 1.5, 0.42 * arc, attack_s=0.005, release_s=0.14)
            mix_stereo(stage_mid, sp, t_bar + q_i * step_s, pan=0.26, gain=0.84)

        if bar % 2 == 0:
            hn = render_note(bank["horn"], p["horn"], bar_s * 1.65, 0.56 * arc, sustain_loop=True, attack_s=0.20, release_s=0.65, cuivre=True)
            mix_stereo(hall_deep, hn, t_bar + step_s, pan=0.22, gain=0.88)
        if act >= 1 and bar % 2 == 0:
            tb = render_note(bank["trombone"], p["bass"] + 12, bar_s * 1.7, 0.44 * arc, sustain_loop=True, attack_s=0.22, release_s=0.62, cuivre=True)
            mix_stereo(hall_deep, tb, t_bar, pan=-0.24, gain=0.78)
            vl = render_note(bank["violin"], p["vln"], bar_s * 1.85, 0.42 * arc, sustain_loop=True, attack_s=0.35, release_s=0.75, expressive_bow=True)
            mix_stereo(hall_deep, vl, t_bar, pan=-0.42, gain=0.80)


def compose_arrival_eternity(bank, step_s, bpb, bars, dry_close, stage_mid, hall_deep):
    """Johann Johannsson / Arrival cosmic resolution (24 bars): A minor drones -> radiant A major climax bars 16-21."""
    prog_minor = [
        {"bass": 33, "chord": [45, 52, 57, 60], "mel": [69, 72, 71, 69]},
        {"bass": 41, "chord": [41, 48, 53, 60], "mel": [69, 67, 65, 64]},
        {"bass": 36, "chord": [48, 55, 60, 64], "mel": [67, 72, 71, 67]},
        {"bass": 40, "chord": [40, 47, 52, 56], "mel": [68, 69, 71, 72]},
    ]
    prog_dawn = [
        {"bass": 33, "chord": [45, 52, 57, 61], "mel": [73, 76, 73, 69]},  # Radiant A major Picardy dawn!
        {"bass": 38, "chord": [50, 54, 57, 62], "mel": [74, 78, 76, 73]},  # D major lift
        {"bass": 40, "chord": [40, 47, 52, 56], "mel": [76, 73, 71, 68]},  # E major luminous suspension
        {"bass": 33, "chord": [45, 52, 57, 60], "mel": [69, 71, 72, 69]},  # Gentle return to A minor coda
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        act = bar // 8  # 0: whispered Am, 1: soaring Am+choir, 2: radiant A-major Picardy dawn & coda
        prog = prog_dawn if act == 2 else prog_minor
        p = prog[(bar // 2) % len(prog)]
        arc = [0.56, 0.82, 1.0 if bar < 22 else 0.58][act]
        t_bar = bar * bar_s

        if bar % 2 == 0:
            add_sub_foundation(dry_close, p["bass"], t_bar, bar_s * 1.98, gain=0.10 * arc)
            cs = synth_cs80_brass(p["chord"][1], bar_s * 1.95, 0.44 * arc, pad_mode=True)
            mix_stereo(hall_deep, cs, t_bar, pan=0.0, gain=0.76)
            ch = synth_space_choir(p["chord"][3] + 12, bar_s * 1.92, 0.46 * arc, vowel="ah" if act == 2 else "oo")
            mix_stereo(hall_deep, ch, t_bar + step_s, pan=0.0, gain=0.80)
            for j, n in enumerate(p["chord"]):
                pad = render_note(bank["violin"] if j >= 2 else bank["cello"], n + (12 if j >= 2 else 0), bar_s * 1.95, 0.38 * arc, sustain_loop=True, attack_s=0.55, release_s=1.05)
                mix_stereo(hall_deep, pad, t_bar, pan=-0.44 + j * 0.29, gain=0.78)
            for m_i, mn in enumerate(p["mel"]):
                vl = render_note(bank["solovln"], mn, bar_s * 0.50, 0.50 * arc, sustain_loop=True, attack_s=0.18, release_s=0.58, expressive_bow=True)
                mix_stereo(stage_mid, vl, t_bar + m_i * bar_s * 0.5 + rubato_offset(bar, m_i * 2), pan=-0.24, gain=0.86)

        for st in (0, 3, 6):
            hp = render_note(bank["harp"], p["chord"][st % len(p["chord"])] + 24, step_s * 3.0, 0.34 * arc, attack_s=0.008, release_s=1.2)
            mix_stereo(hall_deep, hp, t_bar + st * step_s, pan=0.36, gain=0.70)
        if act >= 1 and bar % 2 == 0:
            hn = render_note(bank["horn"], p["chord"][2], bar_s * 1.85, 0.46 * arc, sustain_loop=True, attack_s=0.38, release_s=0.90, cuivre=True)
            mix_stereo(hall_deep, hn, t_bar, pan=0.20, gain=0.82)
        if bar == 16:
            cym = render_note(bank["cymbal"], 72, 3.6, 0.36, attack_s=0.02, release_s=2.8)
            mix_stereo(hall_deep, cym, t_bar, pan=0.0, gain=0.68)


def main():
    print("[concert-master] Loading CC0 VSCO 2 CE acoustic multi-samples...")
    bank = load_instrument_bank()
    for k, zones in bank.items():
        print(f"  {k}: {len(zones)} zones -> midis {[round(z['midi']) for z in zones]}")
    irs = {
        "cathedral": build_concert_hall_ir(3.0, 30.0),
        "bunker": build_concert_hall_ir(1.65, 18.0),
        "vacuum": build_concert_hall_ir(3.8, 34.0),
    }

    cues = [
        ("interstellar", 92.0, 3, 32, compose_interstellar, "cathedral"),
        ("kino-pulse", 124.0, 4, 32, compose_kino_pulse, "bunker"),
        ("solaris-80s", 82.0, 4, 32, compose_solaris_80s, "cathedral"),
        ("vangelis-cosmos", 71.0, 4, 32, compose_vangelis_cosmos, "vacuum"),
        ("glass-minimal", 144.0, 4, 32, compose_glass_minimal, "cathedral"),
        ("red-coast-elegy", 66.0, 4, 24, compose_red_coast_elegy, "vacuum"),
        ("droplet-menace", 128.0, 3, 32, compose_droplet_menace, "bunker"),
        ("bunker-requiem", 92.0, 3.5, 24, compose_bunker_requiem, "bunker"),
        ("arrival-eternity", 74.0, 4, 24, compose_arrival_eternity, "vacuum"),
    ]
    for name, bpm, bpb, bars, fn, room in cues:
        render_cue(name, bpm, bpb, bars, fn, bank, irs[room])
    print(f"[concert-master] All {len(cues)} WAV masters ready.")


if __name__ == "__main__":
    main()
