#!/usr/bin/env python3
"""Deterministic CC0 multi-sample & polyphonic CS-80 composer renderer for Ephemeris Observatory.

Renders instrumental concert tracks into `public/audio/tracks/` (48 kHz stereo Ogg Opus,
equal-power circular loop crossfade, EBU R128 -14.5 LUFS, true peak <= -1.5 dBFS):
  - `vangelis-cosmos.ogg`: Polyphonic dual-channel CS-80 analog brass/pad synthesizer score
    in C minor (62 BPM) with resonant lowpass brass swells, sub-octave foundation, and
    expressive ribbon-glide lead phrasing through a concert-hall convolution IR.
  - `droplet-menace.ogg`: Glacial deep-space orchestral/organ score in C minor (64 BPM) using
    CC0 VSCO-2-CE strings, horns, trombones, tuba, timpani, bass drum, and CC0 VCSL 32-foot
    cathedral pipe organ pedals.
  - `kino-pulse.ogg`: 1980s Leningrad post-punk ballad in E minor (100 BPM) using CC0 Karoryfer
    clean electric guitar DI (with stereo BBD chorus and tape echo), picked electric bass DI,
    and CC0 VCSL kick/snare shaped as a dry 1980s drum machine.
  - `bunker-requiem.ogg`: Chamber string & 32-ft cathedral organ cosmic requiem in D minor
    (72 BPM, 3/4) using CC0 VSCO-2-CE solo cello, contrabass, viola, and violin ensembles with
    CC0 VCSL 32-foot quiet/loud cathedral pipe organ pedals and soft flute manuals (0% brass/drums).
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

try:
    import numpy as np  # noqa: F401
    import soundfile as sf  # noqa: F401
    from scipy import signal  # noqa: F401
except ModuleNotFoundError:
    _venv_py = Path.home() / ".local/share/music-lab-venv/bin/python3"
    if _venv_py.is_file() and Path(sys.executable).resolve() != _venv_py.resolve():
        os.execv(str(_venv_py), [str(_venv_py), *sys.argv])
    raise

import argparse
import json
import math
import re
import shutil
import subprocess
import tempfile
from typing import Callable

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
TRACKS_DIR = ROOT / "public" / "audio" / "tracks"
LAB_DIR = Path(os.environ.get("MUSIC_LAB_DIR", "/tmp/opencode/music-lab"))
SR = 48000

NOTE_SEMI = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
    "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}
NOTE_RE = re.compile(r"_([A-G]#?b?)(\d)(?:_|\.)")
KARO_RE = re.compile(r"_([a-g](?:b|#)?)(-?\d)_(?:f|mf|mp|p|ff)_rr\d+\.wav$")


def _resolve_ffmpeg() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    local_static = ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    return "ffmpeg"


FFMPEG_BIN = _resolve_ffmpeg()


def note_to_midi(name: str) -> int:
    m = re.match(r"^([A-G]#?b?)(-?\d)$", name)
    if not m:
        raise ValueError(f"Invalid note name: {name}")
    return 12 * (int(m.group(2)) + 1) + NOTE_SEMI[m.group(1)]


def rms_db(x: np.ndarray) -> float:
    return float(20.0 * np.log10(np.sqrt(np.mean(x**2) + 1e-12)))


def normalize_stem(x: np.ndarray, target_db: float) -> np.ndarray:
    cur = rms_db(x)
    if cur < -90.0:
        return x.astype(np.float32)
    return (x * (10.0 ** ((target_db - cur) / 20.0))).astype(np.float32)


def _resample_to_sr(data: np.ndarray, sr: int) -> np.ndarray:
    if data.ndim == 1:
        data = data[:, None]
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    elif data.shape[1] > 2:
        data = data[:, :2]
    if sr != SR:
        g = math.gcd(SR, sr)
        data = signal.resample_poly(data, SR // g, sr // g, axis=0).astype(np.float32)
    pk = float(np.max(np.abs(data)) + 1e-6)
    return (data / max(pk, 0.25)).astype(np.float32)


def load_vcsl_bank(folder: Path, octave_shift: int = 0, prefer_tags: tuple[str, ...] = ("_v2_", "_vl3_", "_vl4_")) -> dict[int, np.ndarray]:
    bank: dict[int, np.ndarray] = {}
    if not folder.is_dir():
        raise FileNotFoundError(f"Missing CC0 sample folder: {folder}")
    for p in sorted(folder.glob("*.wav")):
        m = NOTE_RE.search(p.name)
        if not m:
            continue
        midi = 12 * (int(m.group(2)) + 1) + NOTE_SEMI[m.group(1)] + octave_shift
        if midi in bank and not any(tag in p.name for tag in prefer_tags):
            continue
        data, sr = sf.read(str(p), dtype="float32", always_2d=True)
        bank[midi] = _resample_to_sr(data, sr)
    if not bank:
        raise RuntimeError(f"No pitched WAV samples found in {folder}")
    return bank


def load_karoryfer_bank(folder: Path, octave_shift: int = 0, prefer_dyn: str = "_mf_") -> dict[int, np.ndarray]:
    bank: dict[int, np.ndarray] = {}
    if not folder.is_dir():
        raise FileNotFoundError(f"Missing CC0 Karoryfer folder: {folder}")
    for p in sorted(folder.glob("*.wav")):
        m = KARO_RE.search(p.name.lower())
        if not m:
            continue
        pc = m.group(1)[0].upper() + m.group(1)[1:]
        midi = 12 * (int(m.group(2)) + 1) + NOTE_SEMI[pc] + octave_shift
        if midi in bank and prefer_dyn not in p.name:
            continue
        data, sr = sf.read(str(p), dtype="float32", always_2d=True)
        bank[midi] = _resample_to_sr(data, sr)
    if not bank:
        raise RuntimeError(f"No Karoryfer WAV samples found in {folder}")
    return bank


def load_hits(folder: Path) -> list[np.ndarray]:
    if not folder.is_dir():
        raise FileNotFoundError(f"Missing CC0 percussion folder: {folder}")
    hits: list[np.ndarray] = []
    for p in sorted(folder.glob("*.wav")):
        data, sr = sf.read(str(p), dtype="float32", always_2d=True)
        hits.append(_resample_to_sr(data, sr))
    if not hits:
        raise RuntimeError(f"No percussion WAVs found in {folder}")
    return hits


def get_sample(bank: dict[int, np.ndarray], midi: int, cache: dict[tuple[int, int], np.ndarray], bank_id: int) -> np.ndarray:
    key = (bank_id, midi)
    if key in cache:
        return cache[key]
    nearest = min(bank.keys(), key=lambda k: abs(k - midi))
    wav = bank[nearest]
    semi = midi - nearest
    if semi != 0:
        ratio = 2.0 ** (semi / 12.0)
        n_new = max(64, int(round(len(wav) / ratio)))
        idx = np.linspace(0, len(wav) - 1, n_new, dtype=np.float32)
        lo = np.floor(idx).astype(np.int32)
        hi = np.minimum(lo + 1, len(wav) - 1)
        frac = (idx - lo)[:, None]
        wav = (wav[lo] * (1.0 - frac) + wav[hi] * frac).astype(np.float32)
    cache[key] = wav
    return wav


def place_note(
    buf: np.ndarray,
    smp: np.ndarray,
    start_s: float,
    dur_s: float,
    gain: float,
    attack_s: float = 0.01,
    release_s: float = 0.35,
    pan: float = 0.0,
    loop_extend: bool = True,
) -> None:
    i0 = int(round(start_s * SR))
    if i0 < 0 or i0 >= len(buf):
        return
    need = int(round((dur_s + release_s) * SR))
    if len(smp) < need:
        if loop_extend and len(smp) > int(0.8 * SR):
            s_a = int(len(smp) * 0.32)
            s_b = int(len(smp) * 0.72)
            seg = smp[s_a:s_b]
            xf = min(int(0.08 * SR), len(seg) // 4)
            out = [smp[:s_b]]
            cur_len = s_b
            while cur_len < need:
                piece = seg.copy()
                if xf > 1:
                    t = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
                    out[-1][-xf:] = out[-1][-xf:] * (1.0 - t) + piece[:xf] * t
                    out.append(piece[xf:])
                    cur_len += len(piece) - xf
                else:
                    out.append(piece)
                    cur_len += len(piece)
            wav = np.vstack(out)[:need]
        else:
            wav = smp.copy()
    else:
        wav = smp[:need].copy()

    n = len(wav)
    env = np.ones(n, dtype=np.float32)
    a_n = min(int(attack_s * SR), n // 2)
    r_n = min(int(release_s * SR), n // 2)
    if a_n > 1:
        env[:a_n] = np.linspace(0.0, 1.0, a_n, dtype=np.float32) ** 1.3
    if r_n > 1:
        env[-r_n:] = np.linspace(1.0, 0.0, r_n, dtype=np.float32) ** 1.5
    wav *= (env * gain)[:, None]
    lg = math.cos((pan + 1.0) * math.pi * 0.25) * 1.4142
    rg = math.sin((pan + 1.0) * math.pi * 0.25) * 1.4142
    wav[:, 0] *= lg
    wav[:, 1] *= rg
    i1 = min(len(buf), i0 + n)
    buf[i0:i1] += wav[: i1 - i0]


def make_hall_ir(rt60_s: float = 3.2, seed: int = 2026, low_fc: float = 2200.0, high_fc: float = 5200.0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(rt60_s * SR)
    t = np.arange(n, dtype=np.float32) / SR
    ir = rng.standard_normal((n, 2)).astype(np.float32)
    b_lo, a_lo = signal.butter(2, low_fc / (SR * 0.5), btype="low")
    b_hi, a_hi = signal.butter(2, high_fc / (SR * 0.5), btype="low")
    ir_lo = signal.lfilter(b_lo, a_lo, ir, axis=0)
    ir_hi = signal.lfilter(b_hi, a_hi, ir, axis=0)
    env_lo = np.exp(-6.91 * t / rt60_s)[:, None]
    env_hi = np.exp(-6.91 * t / (rt60_s * 0.45))[:, None]
    pre = int(0.022 * SR)
    wet = np.zeros_like(ir)
    wet[pre:] = ir_lo[:-pre] * env_lo[:-pre] * 0.65 + ir_hi[:-pre] * env_hi[:-pre] * 0.35
    for delay_ms, amp, side in [(12, 0.20, 0), (17, 0.18, 1), (27, 0.14, 0), (34, 0.13, 1)]:
        wet[int(delay_ms * 0.001 * SR), side] += amp
    wet /= np.sqrt(np.sum(wet**2, axis=0) + 1e-9) * 1.25
    return wet.astype(np.float32)


def convolve_stereo(buf: np.ndarray, ir: np.ndarray) -> np.ndarray:
    n = len(buf)
    return np.stack([signal.fftconvolve(buf[:, ch], ir[:, ch], mode="full")[:n] for ch in (0, 1)], axis=1).astype(np.float32)


def stereo_bbd_chorus(buf: np.ndarray, rate_l: float = 0.52, rate_r: float = 0.68, depth_ms: float = 3.2, base_ms: float = 11.5, mix: float = 0.48) -> np.ndarray:
    """Authentic 1980s dual-BBD stereo chorus for clean electric guitar."""
    n = len(buf)
    idx = np.arange(n, dtype=np.float64)
    t = idx / SR
    out = np.empty_like(buf)
    for ch, rate, ph0 in ((0, rate_l, 0.0), (1, rate_r, math.pi * 0.5)):
        delay_samp = (base_ms + depth_ms * np.sin(2.0 * math.pi * rate * t + ph0)) * (SR / 1000.0)
        pos = np.clip(idx - delay_samp, 0.0, n - 1.001)
        i0 = pos.astype(np.int64)
        frac = (pos - i0).astype(np.float32)
        delayed = buf[i0, ch] * (1.0 - frac) + buf[i0 + 1, ch] * frac
        out[:, ch] = buf[:, ch] * (1.0 - mix * 0.5) + delayed * mix
    return out


# =============================================================================
# 1. VANGELIS COSMOS (Yamaha CS-80 Polyphonic Analog Synthesizer Score)
# =============================================================================

def _polyblep_saw(phase: np.ndarray, dt: np.ndarray) -> np.ndarray:
    y = 2.0 * phase - 1.0
    m1 = phase < dt
    t1 = phase[m1] / np.maximum(dt[m1], 1e-9)
    y[m1] -= t1 + t1 - t1 * t1 - 1.0
    m2 = phase > (1.0 - dt)
    t2 = (phase[m2] - 1.0) / np.maximum(dt[m2], 1e-9)
    y[m2] -= t2 * t2 + t2 + t2 + 1.0
    return y


def _cs80_voice(
    midi_start: float,
    midi_end: float,
    dur_s: float,
    glide_s: float = 0.0,
    attack_s: float = 0.42,
    release_s: float = 1.25,
    f_low: float = 280.0,
    f_peak: float = 2200.0,
    f_peak_t: float = 0.85,
    vibrato_hz: float = 4.9,
    vibrato_cents: float = 5.5,
    detune_cents: float = 7.5,
    sub_amp: float = 0.32,
    gain: float = 0.25,
) -> np.ndarray:
    total_s = dur_s + release_s
    n = int(round(total_s * SR))
    t = np.arange(n, dtype=np.float32) / SR

    midi_curve = np.full(n, midi_end, dtype=np.float32)
    if glide_s > 0.005 and abs(midi_end - midi_start) > 1e-3:
        g_n = min(n, int(round(glide_s * SR)))
        u = np.linspace(0.0, 1.0, g_n, dtype=np.float32)
        midi_curve[:g_n] = midi_start + (midi_end - midi_start) * (u * u * (3.0 - 2.0 * u))
    vib_env = np.clip((t - 0.65) / 0.95, 0.0, 1.0)
    midi_curve += (vibrato_cents / 100.0) * vib_env * np.sin(2.0 * math.pi * vibrato_hz * t)

    stereo = np.zeros((n, 2), dtype=np.float32)
    for ch, d_cents in enumerate((-detune_cents * 0.5, +detune_cents * 0.5)):
        freq = 440.0 * (2.0 ** ((midi_curve + d_cents / 100.0 - 69.0) / 12.0))
        dt = (freq / SR).astype(np.float32)
        ph = np.cumsum(dt, dtype=np.float64) % 1.0
        saw = _polyblep_saw(ph.astype(np.float32), dt)
        ph_sub = np.cumsum(dt * 0.5, dtype=np.float64) % 1.0
        sub = np.sin(2.0 * math.pi * ph_sub).astype(np.float32) * sub_amp
        raw = saw * 0.76 + sub

        blk = 256
        out = np.empty(n, dtype=np.float32)
        zi = np.zeros(2, dtype=np.float64)
        for i0 in range(0, n, blk):
            i1 = min(n, i0 + blk)
            tm = float(t[i0])
            if tm < f_peak_t:
                u = tm / max(f_peak_t, 1e-4)
                fc = f_low + (f_peak - f_low) * (u ** 1.25)
            elif tm < dur_s:
                u = (tm - f_peak_t) / max(dur_s - f_peak_t, 1e-4)
                fc = f_peak - (f_peak - f_low * 1.8) * (0.40 * u)
            else:
                u = min(1.0, (tm - dur_s) / max(release_s, 1e-4))
                fc = f_low * (1.8 - 0.9 * u)
            fc = float(np.clip(fc, 95.0, 8000.0))
            b, a = signal.butter(2, fc / (SR * 0.5), btype="low")
            seg, zi = signal.lfilter(b, a, raw[i0:i1], zi=zi)
            out[i0:i1] = seg.astype(np.float32)
        stereo[:, ch] = out

    env = np.ones(n, dtype=np.float32)
    a_n = min(int(round(attack_s * SR)), n // 2)
    r_n = min(int(round(release_s * SR)), n // 2)
    if a_n > 1:
        env[:a_n] = np.linspace(0.0, 1.0, a_n, dtype=np.float32) ** 1.35
    if r_n > 1:
        env[-r_n:] = np.linspace(1.0, 0.0, r_n, dtype=np.float32) ** 1.8
    return stereo * (env * gain)[:, None]


def _add_stereo(buf: np.ndarray, wav: np.ndarray, start_s: float, pan: float = 0.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 < 0 or i0 >= len(buf):
        return
    i1 = min(len(buf), i0 + len(wav))
    lg = math.cos((pan + 1.0) * math.pi * 0.25) * 1.4142
    rg = math.sin((pan + 1.0) * math.pi * 0.25) * 1.4142
    seg = wav[: i1 - i0]
    buf[i0:i1, 0] += seg[:, 0] * lg
    buf[i0:i1, 1] += seg[:, 1] * rg


def render_vangelis_cosmos() -> np.ndarray:
    """Vast C-minor Yamaha CS-80 brass & deep-space analog synthesizer suite (62 BPM)."""
    bpm = 62.0
    beat_s = 60.0 / bpm
    bar_s = 4.0 * beat_s     # 3.871 s; 32 bars = 123.87 s
    n_bars = 32
    n_samp = int((n_bars * bar_s + 2.5) * SR)

    pad_bus = np.zeros((n_samp, 2), dtype=np.float32)
    bass_bus = np.zeros((n_samp, 2), dtype=np.float32)
    lead_bus = np.zeros((n_samp, 2), dtype=np.float32)
    pulse_bus = np.zeros((n_samp, 2), dtype=np.float32)

    # Pure C-minor -> Abmaj7 -> Bb -> Cm -> Fm -> Eb -> Bb -> Gm7 noble cosmic cycle
    # (Clean diatonic harmony, warm open fifths/triads, zero atonal jumps!)
    prog_a = [
        ("C1",  ["C3", "G3", "C4", "Eb4"], [(0.5, 3.3, 67, 72, 0.18)]),
        ("Ab1", ["Ab2", "Eb3", "Ab3", "C4"], [(0.0, 2.0, 72, 70, 0.12), (2.0, 1.8, 70, 67, 0.14)]),
        ("Bb1", ["Bb2", "F3", "Bb3", "D4"], [(0.5, 3.2, 67, 70, 0.16)]),
        ("C1",  ["C3", "G3", "C4", "Eb4"], [(0.0, 3.6, 70, 67, 0.16)]),
        ("F1",  ["F2", "C3", "F3", "Ab3"], [(0.5, 2.2, 72, 75, 0.18), (2.7, 1.2, 75, 74, 0.12)]),
        ("Eb1", ["Eb2", "Bb2", "Eb3", "G3"], [(0.0, 2.2, 74, 72, 0.12), (2.2, 1.6, 72, 70, 0.14)]),
        ("Ab1", ["Ab2", "Eb3", "Ab3", "C4"], [(0.5, 3.2, 70, 72, 0.16)]),
        ("G1",  ["G2", "D3", "G3", "Bb3"], [(0.0, 3.6, 72, 67, 0.18)]),
    ]
    # Climax chapter (bars 16-23): modulation to F minor / Db / Eb / C minor for rich harmonic arc
    prog_b = [
        ("F1",  ["F2", "C3", "F3", "Ab3"], [(0.5, 3.2, 72, 77, 0.18)]),
        ("Db1", ["Db2", "Ab2", "Db3", "F3"], [(0.0, 2.2, 77, 75, 0.14), (2.2, 1.6, 75, 72, 0.14)]),
        ("Eb1", ["Eb2", "Bb2", "Eb3", "G3"], [(0.5, 3.2, 72, 74, 0.16)]),
        ("F1",  ["F2", "C3", "F3", "Ab3"], [(0.0, 3.5, 74, 72, 0.16)]),
        ("Bb1", ["Bb2", "F3", "Bb3", "D4"], [(0.5, 2.2, 74, 77, 0.18), (2.7, 1.2, 77, 75, 0.12)]),
        ("Ab1", ["Ab2", "Eb3", "Ab3", "C4"], [(0.0, 3.6, 75, 72, 0.16)]),
        ("G1",  ["G2", "D3", "G3", "B3"], [(0.5, 3.2, 72, 74, 0.16)]),
        ("C1",  ["C3", "G3", "C4", "Eb4"], [(0.0, 3.6, 74, 72, 0.18)]),
    ]

    for bar in range(n_bars):
        t0 = bar * bar_s
        p_list = prog_b if (16 <= bar < 24) else prog_a
        root, chord, lead_notes = p_list[bar % 8]

        # Deep warm CS-80 sub-bass pedal (strong 35-80 Hz analog foundation)
        bm = note_to_midi(root)
        b_wav = _cs80_voice(
            bm, bm, bar_s * 0.98, attack_s=0.45, release_s=1.3,
            f_low=90.0, f_peak=320.0, f_peak_t=1.4,
            vibrato_cents=1.5, detune_cents=4.5, sub_amp=0.65, gain=0.46,
        )
        _add_stereo(bass_bus, b_wav, t0, pan=0.0)

        # Sweeping CS-80 polyphonic analog brass chords (broad resonant filter bloom)
        bright = 1.0 + (0.55 if 10 <= bar < 25 else 0.0)
        for ci, cn in enumerate(chord):
            cm = note_to_midi(cn)
            pan = -0.52 + 1.04 * (ci / max(1, len(chord) - 1))
            pw = _cs80_voice(
                cm, cm, bar_s * 0.98, attack_s=0.72, release_s=1.65,
            f_low=360.0, f_peak=2200.0 * bright, f_peak_t=1.35,
                vibrato_cents=4.0, detune_cents=8.0, sub_amp=0.22, gain=0.24,
            )
            _add_stereo(pad_bus, pw, t0, pan=pan)

        # Expressive CS-80 brass horn lead melody (bars 4..27)
        if 4 <= bar < 28:
            for b_off, b_dur, ms, me, gl in lead_notes:
                lw = _cs80_voice(
                    ms, me, b_dur * beat_s, glide_s=gl, attack_s=0.30, release_s=1.45,
                f_low=520.0, f_peak=3200.0 * (1.15 if 12 <= bar < 24 else 0.92), f_peak_t=0.52,
                    vibrato_hz=4.8, vibrato_cents=6.0, detune_cents=7.5, sub_amp=0.16, gain=0.42,
                )
                _add_stereo(lead_bus, lw, t0 + b_off * beat_s, pan=0.06)

        # Slow pulsing analog bass/pad quarter-note breath (gives steady 62 BPM cosmic pulse without dance beat!)
        for beat in range(4):
            pm = note_to_midi(chord[beat % 2])
            pw = _cs80_voice(
                pm, pm, beat_s * 0.85, attack_s=0.14, release_s=0.65,
                f_low=260.0, f_peak=780.0, f_peak_t=0.28,
                vibrato_cents=2.0, detune_cents=5.0, sub_amp=0.25, gain=0.16,
            )
            _add_stereo(pulse_bus, pw, t0 + beat * beat_s, pan=-0.22 if beat % 2 == 0 else 0.22)

    pad_n = normalize_stem(pad_bus, -13.5)
    bass_n = normalize_stem(bass_bus, -16.0)
    lead_n = normalize_stem(lead_bus, -13.5)
    pulse_n = normalize_stem(pulse_bus, -20.0)

    t_ax = np.arange(n_samp, dtype=np.float32) / SR
    pad_db = np.interp(t_ax, [0, 14, 42, 74, 102, 118, 126], [-5.5, -1.5, +1.5, +3.8, +1.0, -3.5, -5.5])
    lead_db = np.interp(t_ax, [0, 14, 24, 52, 82, 106, 118, 126], [-40.0, -14.0, +0.0, +2.8, +3.2, -5.0, -28.0, -40.0])

    sos_vsub = signal.butter(2, 85.0, btype="lowpass", fs=SR, output="sos")
    bass_sub = signal.sosfilt(sos_vsub, bass_n, axis=0).astype(np.float32)
    bright_pad = np.tanh(pad_n * 1.65).astype(np.float32)
    bright_lead = np.tanh(lead_n * 1.85).astype(np.float32)
    dry = (
        bright_pad * (10.0 ** (pad_db / 20.0))[:, None] * 0.86
        + bass_n * (10.0 ** (pad_db / 20.0))[:, None] * 0.56
        + bass_sub * (10.0 ** (pad_db / 20.0))[:, None] * 0.62
        + bright_lead * (10.0 ** (lead_db / 20.0))[:, None] * 0.86
        + pulse_n * (10.0 ** (pad_db / 20.0))[:, None] * 0.30
    )
    ir = make_hall_ir(rt60_s=3.2, seed=1982, low_fc=2600.0, high_fc=7000.0)
    wet = convolve_stereo(dry, ir)
    mix = dry * 0.80 + wet * 0.30
    return mix.astype(np.float32)


# =============================================================================
# 2. DROPLET MENACE (Sicario Glissando Contrabasses, 32-ft Organ & Low Brass)
# =============================================================================

def _make_sub_drone_note(midi: float, dur_s: float, attack_s: float = 0.25, release_s: float = 0.85, gain: float = 0.22) -> np.ndarray:
    n = int(round((dur_s + release_s) * SR))
    t = np.arange(n, dtype=np.float32) / SR
    f = 440.0 * (2.0 ** ((midi - 69.0) / 12.0))
    w = 0.78 * np.sin(2.0 * math.pi * f * t) + 0.22 * np.sin(4.0 * math.pi * f * t)
    env = np.ones(n, dtype=np.float32)
    an = min(int(attack_s * SR), n // 2)
    rn = min(int(release_s * SR), n // 2)
    if an > 1:
        env[:an] = np.linspace(0.0, 1.0, an, dtype=np.float32) ** 1.4
    if rn > 1:
        env[-rn:] = np.linspace(1.0, 0.0, rn, dtype=np.float32) ** 1.6
    w *= env * gain
    return np.stack([w, w], axis=1).astype(np.float32)


def _glissando_sample(
    bank: dict[int, np.ndarray],
    midi_start: float,
    midi_end: float,
    dur_s: float,
    hold_frac: float = 0.40,
) -> np.ndarray:
    """Render a sustained bowed sample with a smoothstep pitch glide from midi_start to midi_end."""
    nearest = min(bank.keys(), key=lambda k: abs(k - midi_start))
    wav = bank[nearest]
    n_out = int(round(dur_s * SR))
    if len(wav) < int(n_out * 1.3):
        s_a = int(len(wav) * 0.30)
        s_b = int(len(wav) * 0.72)
        seg = wav[s_a:s_b].copy()
        xf = min(int(0.08 * SR), len(seg) // 4)
        out_l = [wav[:s_b].copy()]
        cur = s_b
        while cur < int(n_out * 1.4):
            piece = seg.copy()
            if xf > 1:
                t = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
                out_l[-1][-xf:] = out_l[-1][-xf:] * (1.0 - t) + piece[:xf] * t
                out_l.append(piece[xf:])
                cur += len(piece) - xf
            else:
                out_l.append(piece)
                cur += len(piece)
        wav = np.vstack(out_l)
    t_norm = np.linspace(0.0, 1.0, n_out, dtype=np.float64)
    u = np.clip((t_norm - hold_frac) / max(1e-4, 1.0 - hold_frac), 0.0, 1.0)
    midi_curve = midi_start + (midi_end - midi_start) * (u * u * (3.0 - 2.0 * u))
    pos = np.cumsum(2.0 ** ((midi_curve - nearest) / 12.0))
    pos = np.clip(pos, 0.0, len(wav) - 1.001)
    lo = pos.astype(np.int32)
    frac = (pos - lo)[:, None].astype(np.float32)
    return (wav[lo] * (1.0 - frac) + wav[lo + 1] * frac).astype(np.float32)


def render_droplet_menace() -> np.ndarray:
    """Glacial deep-space C-minor unison glissando contrabasses, 32-ft organ, low brass & CS-80 dread score (64 BPM)."""
    vsco = LAB_DIR / "vsco_cc0"
    vcsl = LAB_DIR / "vcsl_cc0"

    # Verified VSCO-2-CE octave convention: C3=60 -> +12 shift to scientific C4=60
    contrabass = load_vcsl_bank(vsco / "contrabass_sus", octave_shift=12)
    cello = load_vcsl_bank(vsco / "cello_sus", octave_shift=12)
    horn = load_vcsl_bank(vsco / "horn_sus", octave_shift=12)
    trombone = load_vcsl_bank(vsco / "trombone_sus", octave_shift=12)
    tuba = load_vcsl_bank(vsco / "tuba_sus", octave_shift=12)
    org_lp = load_vcsl_bank(vcsl / "organ_loud_pedal", octave_shift=0)
    bdrum = load_hits(vsco / "bdrum")
    timpani_hits = load_hits(vsco / "timpani")
    cache: dict[tuple[int, int], np.ndarray] = {}

    bpm = 64.0
    beat_s = 60.0 / bpm      # 0.9375s
    bar_s = 4.0 * beat_s     # 3.75s
    n_bars = 33              # 123.75s
    n_samp = int((n_bars * bar_s + 2.5) * SR)

    org_bus = np.zeros((n_samp, 2), dtype=np.float32)
    gliss_bus = np.zeros((n_samp, 2), dtype=np.float32)
    brass_bus = np.zeros((n_samp, 2), dtype=np.float32)
    horn_bus = np.zeros((n_samp, 2), dtype=np.float32)
    dread_bus = np.zeros((n_samp, 2), dtype=np.float32)
    perc_bus = np.zeros((n_samp, 2), dtype=np.float32)

    # 4-act C natural minor chapters with microtonal descending contrabass glissando anchors
    PROG_Q1 = [
        ("C1", "C2", ["C2", "G2"], -3.0),
        ("C1", "C2", ["C2", "G2"], -2.0),
        ("G1", "G1", ["G1", "D2"], -2.0),
        ("C1", "C2", ["C2", "G2"], -1.0),
    ]
    PROG_Q2 = [
        ("Ab1", "Ab1", ["Ab1", "Eb2"], -2.0),
        ("F1",  "F1",  ["F1",  "C2"],  -1.0),
        ("C1",  "C2",  ["C2",  "G2"],  -3.0),
        ("G1",  "G1",  ["G1",  "D2"],  -2.0),
    ]
    PROG_Q3 = [
        ("F1",  "F1",  ["F1",  "C2"],  -2.0),
        ("Eb1", "Eb1", ["Eb1", "Bb1"], -2.0),
        ("Ab1", "Ab1", ["Ab1", "Eb2"], -3.0),
        ("G1",  "G1",  ["G1",  "D2"],  -2.0),
    ]
    PROG_Q4 = [
        ("Ab1", "Ab1", ["Ab1", "Eb2"], -2.0),
        ("G1",  "G1",  ["G1",  "D2"],  -1.0),
        ("C1",  "C2",  ["C2",  "G2"],  -2.0),
        ("C1",  "C2",  ["C2",  "G2"],   0.0),
    ]

    for bar in range(n_bars):
        t0 = bar * bar_s
        if bar < 8:
            prog = PROG_Q1
            fc_peak = 340.0
        elif bar < 16:
            prog = PROG_Q2
            fc_peak = 520.0
        elif bar < 26:
            prog = PROG_Q3
            fc_peak = 700.0
        else:
            prog = PROG_Q4
            fc_peak = 340.0
        p_note, root_str, dyad, semi_glide = prog[bar % 4]
        pm = note_to_midi(p_note)
        rm = note_to_midi(root_str)

        # 1. 32-ft Cathedral Organ Pedal Wall
        place_note(org_bus, get_sample(org_lp, pm, cache, 10), t0, bar_s * 0.98, 0.54, attack_s=0.18, release_s=0.65, pan=0.0)

        # 2. Unison Contrabass + Low-Register Cello (C2-G2) Descending Microtonal Glissando
        do_cb = ((bar % 2 == 0) and (bar < 16 or bar >= 26)) or (bar in (18, 20, 22, 24))
        if do_cb:
            phr_s = bar_s * 1.96
            for det_c, pan in ((-0.07, -0.35), (0.0, 0.0), (+0.07, +0.35)):
                g_cb = _glissando_sample(contrabass, rm + det_c, rm + semi_glide + det_c, phr_s + 0.85, hold_frac=0.40)
                place_note(gliss_bus, g_cb, t0, phr_s, 0.45, attack_s=0.30, release_s=0.85, pan=pan, loop_extend=False)
            if 10 <= bar < 16:
                g_cel = _glissando_sample(cello, rm, rm + semi_glide, phr_s + 0.85, hold_frac=0.42)
                place_note(gliss_bus, g_cel, t0, phr_s, 0.05, attack_s=0.38, release_s=0.85, pan=0.0, loop_extend=False)

        # 3. Low Brass Swells (Tuba + Tenor Trombone + French Horn)
        if 6 <= bar < 27:
            place_note(brass_bus, get_sample(tuba, pm + 12, cache, 7), t0, bar_s * 0.96, 0.42, attack_s=0.25, release_s=0.70, pan=0.0)
        if 13 <= bar < 26:
            for ci, cn in enumerate(dyad):
                cm = note_to_midi(cn)
                pan = -0.32 + 0.64 * ci
                place_note(brass_bus, get_sample(trombone, cm, cache, 6), t0, bar_s * 0.94, 0.25, attack_s=0.32, release_s=0.72, pan=pan)
                place_note(horn_bus, get_sample(horn, cm + 12, cache, 5), t0, bar_s * 0.94, 0.26, attack_s=0.36, release_s=0.75, pan=-pan * 0.70)

        # 4. Supporting CS-80 Analog Sub-Braaam
        for m_br in (pm, pm + 12, pm + 19):
            sw = _cs80_voice(
                m_br, m_br, bar_s * 0.94, attack_s=0.42, release_s=1.10,
                f_low=65.0, f_peak=fc_peak, f_peak_t=1.25,
                vibrato_cents=0.2, detune_cents=5.0, sub_amp=0.82, gain=0.28,
            )
            _add_stereo(dread_bus, sw, t0, pan=0.0)

        # 5. Tectonic Percussion on Strong Beats (Bass Drum + Timpani)
        if (bar % 2 == 0) or (8 <= bar < 26):
            place_note(perc_bus, bdrum[-1], t0, 1.8, 0.76, attack_s=0.002, release_s=0.55, pan=0.0, loop_extend=False)
            if bar >= 8:
                place_note(perc_bus, timpani_hits[0], t0, 1.8, 0.50, attack_s=0.002, release_s=0.55, pan=-0.12, loop_extend=False)
        if 8 <= bar < 26:
            place_note(perc_bus, bdrum[min(2, len(bdrum) - 1)], t0 + 2.0 * beat_s, 1.4, 0.36, attack_s=0.002, release_s=0.45, pan=0.0, loop_extend=False)

    org_n = normalize_stem(org_bus, -14.8)
    gl_n = normalize_stem(gliss_bus, -13.2)
    br_n = normalize_stem(brass_bus, -14.8)
    hr_n = normalize_stem(horn_bus, -15.0)
    dr_n = np.tanh(normalize_stem(dread_bus, -14.5) * 1.15).astype(np.float32)
    pc_n = normalize_stem(perc_bus, -15.2)

    t_ax = np.arange(n_samp, dtype=np.float32) / SR
    sub_db = np.interp(t_ax, [0, 16, 42, 72, 98, 114, 126], [-3.5, -1.2, +1.2, +3.8, +1.2, -2.8, -3.5])
    gl_db = np.interp(t_ax, [0, 18, 44, 72, 98, 114, 126], [-1.8, -0.8, +1.2, +3.2, +1.2, -1.5, -1.8])
    orc_db = np.interp(t_ax, [0, 22, 44, 72, 98, 114, 126], [-10.0, -4.5, +1.0, +1.2, +1.0, -7.0, -10.0])
    dr_db = np.interp(t_ax, [0, 20, 44, 72, 98, 114, 126], [-3.0, -1.0, +1.2, +4.4, +1.2, -2.5, -3.0])
    pc_db = np.interp(t_ax, [0, 20, 48, 72, 96, 114, 126], [-6.5, -3.0, +0.5, +3.5, -0.5, -5.5, -6.5])

    dry = (
        org_n * (10.0 ** (sub_db / 20.0))[:, None] * 0.58
        + gl_n * (10.0 ** (gl_db / 20.0))[:, None] * 0.86
        + br_n * (10.0 ** (orc_db / 20.0))[:, None] * 0.42
        + hr_n * (10.0 ** (orc_db / 20.0))[:, None] * 0.40
        + dr_n * (10.0 ** (dr_db / 20.0))[:, None] * 0.60
        + pc_n * (10.0 ** (pc_db / 20.0))[:, None] * 0.54
    )
    ir = make_hall_ir(rt60_s=3.4, seed=2008, low_fc=2400.0, high_fc=6000.0)
    wet = convolve_stereo(dry, ir)
    mix = dry * 0.72 + wet * 0.38
    return mix.astype(np.float32)


# =============================================================================
# 3. KINO PULSE (1980s Leningrad Post-Punk Ballad, CC0 Guitar + Bass + Drums)
# =============================================================================

def _make_80s_hat(rng: np.random.Generator) -> np.ndarray:
    n = int(0.055 * SR)
    noise = rng.standard_normal((n, 2)).astype(np.float32)
    sos = signal.butter(4, [6200, 13500], btype="bandpass", fs=SR, output="sos")
    h = signal.sosfilt(sos, noise, axis=0)
    t = np.arange(n, dtype=np.float32) / SR
    env = np.exp(-t / 0.014)[:, None]
    return (h * env * 0.25).astype(np.float32)


def _shape_80s_drum(wav: np.ndarray, kind: str) -> np.ndarray:
    if kind == "kick":
        sos = signal.butter(2, [42, 2400], btype="bandpass", fs=SR, output="sos")
        out = signal.sosfilt(sos, wav, axis=0)
        n = min(len(out), int(0.28 * SR))
        t = np.arange(n, dtype=np.float32) / SR
        out = out[:n] * np.exp(-t / 0.11)[:, None]
        return out.astype(np.float32)
    sos = signal.butter(2, [190, 6800], btype="bandpass", fs=SR, output="sos")
    out = signal.sosfilt(sos, wav, axis=0)
    n = min(len(out), int(0.24 * SR))
    t = np.arange(n, dtype=np.float32) / SR
    out = out[:n] * np.exp(-t / 0.085)[:, None]
    return out.astype(np.float32)


def _guitar_amp_tone(buf: np.ndarray) -> np.ndarray:
    """Clean 1980s solid-state Jazz-Chorus style guitar DI shaping + subtle tape delay."""
    sos_hp = signal.butter(2, 115.0, btype="highpass", fs=SR, output="sos")
    sos_lp = signal.butter(2, 4100.0, btype="lowpass", fs=SR, output="sos")
    shaped = signal.sosfilt(sos_lp, signal.sosfilt(sos_hp, buf, axis=0), axis=0)
    chorused = stereo_bbd_chorus(shaped, rate_l=0.55, rate_r=0.71, depth_ms=3.2, base_ms=11.0, mix=0.48)
    # Subtle 80s dotted-8th stereo tape echo (at 100 BPM: 0.45 s)
    d1 = int(0.45 * SR)
    d2 = int(0.90 * SR)
    out = chorused.copy()
    if d1 < len(out):
        out[d1:, 0] += chorused[:-d1, 1] * 0.22
        out[d1:, 1] += chorused[:-d1, 0] * 0.20
    if d2 < len(out):
        out[d2:] += chorused[:-d2] * 0.10
    return out.astype(np.float32)


def _bass_amp_tone(buf: np.ndarray) -> np.ndarray:
    sos_hp = signal.butter(2, 34.0, btype="highpass", fs=SR, output="sos")
    sos_lp = signal.butter(2, 1500.0, btype="lowpass", fs=SR, output="sos")
    shaped = signal.sosfilt(sos_lp, signal.sosfilt(sos_hp, buf, axis=0), axis=0)
    # Gentle warm analog tube-style saturation
    return np.tanh(shaped * 1.35).astype(np.float32) * 0.85


def render_kino_pulse() -> np.ndarray:
    """1980s Leningrad E-minor post-punk ballad (100 BPM, CC0 guitar DI + bass DI + dry drums)."""
    gt_dir = LAB_DIR / "guitar_di"
    bs_dir = LAB_DIR / "bass_di"
    vcsl = LAB_DIR / "vcsl_cc0"

    # Karoryfer guitar and bass filenames use written octave (e3 -> E2=40, e2 -> E1=28), so -12 aligns to sounding MIDI
    guitar = load_karoryfer_bank(gt_dir, octave_shift=-12, prefer_dyn="_mf_")
    bass = load_karoryfer_bank(bs_dir, octave_shift=-12, prefer_dyn="_f_")
    kicks = load_hits(vcsl / "kick")
    snares = load_hits(vcsl / "snare")
    cache: dict[tuple[int, int], np.ndarray] = {}

    rng = np.random.default_rng(1988)
    kick_hit = _shape_80s_drum(kicks[min(4, len(kicks) - 1)], "kick")
    snare_hit = _shape_80s_drum(snares[min(3, len(snares) - 1)], "snare")
    hat_hit = _make_80s_hat(rng)

    bpm = 100.0
    beat_s = 60.0 / bpm      # 0.600s
    bar_s = 4.0 * beat_s     # 2.400s
    n_bars = 52              # 124.8s
    n_samp = int((n_bars * bar_s + 2.5) * SR)

    bass_bus = np.zeros((n_samp, 2), dtype=np.float32)
    rhy_gtr = np.zeros((n_samp, 2), dtype=np.float32)
    lead_gtr = np.zeros((n_samp, 2), dtype=np.float32)
    drum_bus = np.zeros((n_samp, 2), dtype=np.float32)

    # Pure E-minor Leningrad post-punk ballad chords (Em -> C -> G -> D | Em -> Am -> C -> Bm)
    # Bass sits in authentic 4-string electric bass register (E1=41.2Hz .. A2=110Hz).
    VERSE_PROG = [
        ("E1", "B1", ["E3", "B3", "E4", "G4"], [("B4", 0.0, 1.5), ("G4", 1.5, 1.0), ("F#4", 2.5, 1.5)]),
        ("C2", "G2", ["C3", "G3", "C4", "E4"], [("G4", 0.0, 1.5), ("E4", 1.5, 1.0), ("D4", 2.5, 1.5)]),
        ("G1", "D2", ["G3", "D4", "G4", "B4"], [("B4", 0.0, 1.5), ("A4", 1.5, 1.0), ("G4", 2.5, 1.5)]),
        ("D2", "A2", ["D3", "A3", "D4", "F#4"], [("F#4", 0.0, 2.0), ("E4", 2.0, 1.0), ("D4", 3.0, 1.0)]),
    ]
    CHORUS_PROG = [
        ("E1", "B1", ["E3", "B3", "E4", "G4"], [("E5", 0.0, 1.5), ("D5", 1.5, 1.0), ("B4", 2.5, 1.5)]),
        ("A1", "E2", ["A3", "E4", "A4", "C5"], [("C5", 0.0, 1.5), ("B4", 1.5, 1.0), ("A4", 2.5, 1.5)]),
        ("C2", "G2", ["C3", "G3", "C4", "E4"], [("G4", 0.0, 1.5), ("A4", 1.5, 1.0), ("B4", 2.5, 1.5)]),
        ("B1", "F#2", ["B3", "F#4", "B4", "D5"], [("B4", 0.0, 2.0), ("A4", 2.0, 1.0), ("F#4", 3.0, 1.0)]),
    ]

    eighth = beat_s * 0.5
    for bar in range(n_bars):
        t0 = bar * bar_s
        is_chorus = (16 <= bar < 24) or (32 <= bar < 44)
        prog = CHORUS_PROG if is_chorus else VERSE_PROG
        b_root, b_fifth, strum_notes, mel_phrases = prog[bar % 4]

        # 1. Driving 8th-note picked post-punk electric bass (root-root-root-fifth pulse)
        rm = note_to_midi(b_root)
        fm = note_to_midi(b_fifth)
        for st in range(8):
            st_t = t0 + st * eighth
            bm = fm if st in (5, 7) else rm
            acc = 1.18 if st % 2 == 0 else 0.88
            place_note(bass_bus, get_sample(bass, bm, cache, 20), st_t, eighth * 0.95, 0.45 * acc, attack_s=0.004, release_s=0.06, pan=0.0, loop_extend=False)

        # 2. Clean chorused rhythm guitar arpeggio / strummed minor ballad chords (enters bar 6)
        if bar >= 6:
            # Beat 1 & Beat 3 clean downstroke chord arpeggiation + 8th-note post-punk shimmer
            for b_hit in (0.0, 2.0) if not is_chorus else (0.0, 1.5, 2.5):
                for si, sn in enumerate(strum_notes):
                    st_t = t0 + b_hit * beat_s + si * 0.014
                    gm = note_to_midi(sn)
                    place_note(rhy_gtr, get_sample(guitar, gm, cache, 21), st_t, beat_s * 1.6, 0.25, attack_s=0.004, release_s=0.22, pan=-0.28, loop_extend=False)
            # Clean picked arpeggio pattern on offbeats (classic post-punk cold-wave warmth)
            for st in range(8):
                sn = strum_notes[st % len(strum_notes)]
                gm = note_to_midi(sn)
                place_note(rhy_gtr, get_sample(guitar, gm, cache, 21), t0 + st * eighth, eighth * 1.4, 0.16, attack_s=0.004, release_s=0.18, pan=0.24, loop_extend=False)

        # 3. Iconic Yuri Kasparyan-style clean chorused lead guitar melody (enters bar 12, drops out in bridge 24-27)
        if (12 <= bar < 24) or (28 <= bar < 44):
            for mn_name, off_b, dur_b in mel_phrases:
                lm = note_to_midi(mn_name)
                place_note(lead_gtr, get_sample(guitar, lm, cache, 21), t0 + off_b * beat_s, dur_b * beat_s, 0.34, attack_s=0.006, release_s=0.35, pan=0.08, loop_extend=False)

        # 4. Austere 1980s Drum Machine (enters bar 2: understated dry post-punk pulse, keeps club_index low!)
        if 2 <= bar < 48:
            # Kick on 1 & 3 (plus post-punk "and-of-2" pickup on 1.5 in chorus)
            k_beats = (0.0, 1.5, 2.0) if is_chorus else (0.0, 2.0)
            for kb in k_beats:
                place_note(drum_bus, kick_hit, t0 + kb * beat_s, 0.28, 0.56, attack_s=0.002, release_s=0.05, pan=0.0, loop_extend=False)
            # Crisp 80s snare on 2 & 4
            if bar >= 4:
                for sb in (1.0, 3.0):
                    place_note(drum_bus, snare_hit, t0 + sb * beat_s, 0.24, 0.48, attack_s=0.002, release_s=0.05, pan=0.0, loop_extend=False)
            # Dry closed hi-hat 8th notes
            for st in range(8):
                place_note(drum_bus, hat_hit, t0 + st * eighth, 0.05, 0.24 if st % 2 == 0 else 0.14, attack_s=0.001, release_s=0.02, pan=0.14, loop_extend=False)

    bass_proc = normalize_stem(_bass_amp_tone(bass_bus), -17.5)
    rhy_proc = normalize_stem(_guitar_amp_tone(rhy_gtr), -15.5)
    lead_proc = normalize_stem(_guitar_amp_tone(lead_gtr), -15.0)
    drum_proc = normalize_stem(drum_bus, -21.0)

    t_ax = np.arange(n_samp, dtype=np.float32) / SR
    # 4-act ballad dynamic arc (Intro bass+hat -> Verse guitar -> Chorus soaring lead -> Bridge drop -> Final Chorus -> Outro)
    bass_db = np.interp(t_ax, [0, 14, 34, 60, 86, 108, 126], [+0.5, +0.5, +0.0, -0.5, +0.5, -1.0, -2.5])
    gtr_db = np.interp(t_ax, [0, 14, 26, 40, 56, 66, 80, 102, 114, 126], [-24.0, -6.0, +0.0, +3.6, -5.5, -2.5, +4.2, +1.0, -7.5, -16.0])
    lead_db = np.interp(t_ax, [0, 26, 32, 42, 56, 66, 80, 102, 114, 126], [-40.0, -18.0, +0.5, +3.8, -32.0, -12.0, +4.4, +0.5, -26.0, -40.0])
    drum_db = np.interp(t_ax, [0, 6, 16, 40, 56, 66, 80, 106, 118, 126], [-20.0, -5.0, -1.0, +2.4, -4.5, -1.0, +2.8, -1.5, -10.0, -20.0])

    gtr_mix = (
        rhy_proc * (10.0 ** (gtr_db / 20.0))[:, None] * 0.76
        + lead_proc * (10.0 ** (lead_db / 20.0))[:, None] * 0.84
    )
    ir = make_hall_ir(rt60_s=1.85, seed=1989, low_fc=2400.0, high_fc=5400.0)
    gtr_wet = convolve_stereo(gtr_mix, ir)
    drum_wet = convolve_stereo(drum_proc * (10.0 ** (drum_db / 20.0))[:, None], ir)

    mix = (
        bass_proc * (10.0 ** (bass_db / 20.0))[:, None] * 0.56
        + gtr_mix * 0.84
        + gtr_wet * 0.36
        + drum_proc * (10.0 ** (drum_db / 20.0))[:, None] * 0.56
        + drum_wet * 0.16
    )
    return mix.astype(np.float32)


# =============================================================================
# 4. BUNKER REQUIEM (Chamber Strings & 32-ft Cathedral Organ Cosmic Requiem)
# =============================================================================

def render_bunker_requiem() -> np.ndarray:
    """D-minor chamber string & 32-ft cathedral pipe organ requiem (72 BPM, 3/4, 0% brass/drums)."""
    vsco = LAB_DIR / "vsco_cc0"
    vcsl = LAB_DIR / "vcsl_cc0"

    contrabass = load_vcsl_bank(vsco / "contrabass_sus", octave_shift=12)
    cello = load_vcsl_bank(vsco / "cello_sus", octave_shift=12)
    viola = load_vcsl_bank(vsco / "viola_sus", octave_shift=12)
    violin = load_vcsl_bank(vsco / "violin_sus", octave_shift=12)
    org_qp = load_vcsl_bank(vcsl / "organ_quiet_pedal", octave_shift=12)
    org_qm = load_vcsl_bank(vcsl / "organ_quiet", octave_shift=12)
    org_lp = load_vcsl_bank(vcsl / "organ_loud_pedal", octave_shift=0)
    cache: dict[tuple[int, int], np.ndarray] = {}

    bpm = 72.0
    beat_s = 60.0 / bpm      # 0.83333 s (outside 112-136 BPM club band)
    bar_s = 3.0 * beat_s     # 2.500 s (3/4 solemn sarabande)
    n_bars = 49              # 122.5 s -> trims to 118.0 s seamless loop
    n_samp = int((n_bars * bar_s + 2.8) * SR)

    sub_bus = np.zeros((n_samp, 2), dtype=np.float32)       # 32-ft organ pedal + deep sub-fundamental
    organ_bus = np.zeros((n_samp, 2), dtype=np.float32)     # quiet cathedral flute manuals
    cb_bus = np.zeros((n_samp, 2), dtype=np.float32)        # bowed contrabass foundation
    solo_cello = np.zeros((n_samp, 2), dtype=np.float32)    # expressive solo cello lament
    viola_bus = np.zeros((n_samp, 2), dtype=np.float32)     # Arvo Part tintinnabuli violas & inner cello
    violin_bus = np.zeros((n_samp, 2), dtype=np.float32)    # soaring upper strings in climax

    # 4-Act D-minor Requiem progression (100% diatonic / harmonic minor & tragic Phrygian-mediant turn):
    # Each entry: (pedal_32ft, cb_bass, inner_triad, solo_cello_phrase, high_violin_phrase)
    ACT1_PROG = [
        ("D1",  "D2", ["D3", "A3", "D4"],  [("A3", 0.0, 2.0), ("G3", 2.0, 1.0)], [("D4", 0.0, 3.0)]),
        ("Bb0", "Bb1", ["Bb2", "F3", "D4"], [("F3", 0.0, 2.0), ("G3", 2.0, 1.0)], [("D4", 0.0, 3.0)]),
        ("G1",  "G1", ["G2", "D3", "Bb3"], [("A3", 0.0, 1.5), ("Bb3", 1.5, 1.5)], [("D4", 0.0, 3.0)]),
        ("A1",  "A1", ["A2", "E3", "C#4"], [("A3", 0.0, 2.0), ("E3", 2.0, 1.0)], [("E4", 0.0, 3.0)]),
        ("D1",  "D2", ["D3", "F3", "A3"],  [("F3", 0.0, 1.5), ("G3", 1.5, 1.5)], [("F4", 0.0, 3.0)]),
        ("C1",  "C2", ["C3", "G3", "E4"],  [("A3", 0.0, 2.0), ("G3", 2.0, 1.0)], [("E4", 0.0, 3.0)]),
        ("Bb0", "Bb1", ["Bb2", "F3", "D4"], [("F3", 0.0, 2.0), ("E3", 2.0, 1.0)], [("D4", 0.0, 3.0)]),
        ("A1",  "A1", ["A2", "E3", "A3"],  [("D3", 0.0, 3.0)], [("A3", 0.0, 3.0)]),
    ]
    ACT2_PROG = [
        ("F1",  "F1", ["F3", "C4", "A4"],  [("A3", 0.0, 2.0), ("Bb3", 2.0, 1.0)], [("F4", 0.0, 3.0)]),
        ("C1",  "C2", ["E3", "G3", "C4"],  [("C4", 0.0, 2.0), ("Bb3", 2.0, 1.0)], [("G4", 0.0, 3.0)]),
        ("D1",  "D2", ["D3", "F3", "A3"],  [("A3", 0.0, 1.5), ("G3", 1.5, 1.5)], [("A4", 0.0, 3.0)]),
        ("Bb0", "Bb1", ["Bb2", "D3", "F3"], [("F3", 0.0, 2.0), ("D3", 2.0, 1.0)], [("Bb4", 0.0, 3.0)]),
        ("G1",  "G1", ["G3", "Bb3", "D4"], [("G3", 0.0, 1.5), ("A3", 1.5, 1.5)], [("Bb4", 0.0, 3.0)]),
        ("F1",  "F1", ["F3", "A3", "D4"],  [("Bb3", 0.0, 2.0), ("A3", 2.0, 1.0)], [("A4", 0.0, 3.0)]),
        ("Eb1", "Eb2", ["Eb3", "G3", "Bb3"], [("G3", 0.0, 2.0), ("F3", 2.0, 1.0)], [("G4", 0.0, 3.0)]),
        ("A1",  "A1", ["A2", "E3", "C#4"], [("E3", 0.0, 2.0), ("A3", 2.0, 1.0)], [("A4", 0.0, 3.0)]),
    ]
    # Climax chapter (G minor -> Eb -> Cm -> D -> Bb -> Gm -> A7 -> Dm): monumental Johannsson gravity
    ACT3_PROG = [
        ("G1",  "G1", ["G3", "Bb3", "D4"], [("D4", 0.0, 2.0), ("C4", 2.0, 1.0)], [("G4", 0.0, 2.0), ("Bb4", 2.0, 1.0)]),
        ("Eb1", "Eb2", ["Eb3", "G3", "Bb3"], [("Bb3", 0.0, 2.0), ("G3", 2.0, 1.0)], [("Eb5", 0.0, 2.0), ("D5", 2.0, 1.0)]),
        ("C1",  "C2", ["C3", "Eb3", "G3"], [("G3", 0.0, 1.5), ("Ab3", 1.5, 1.5)], [("C5", 0.0, 2.0), ("Bb4", 2.0, 1.0)]),
        ("D1",  "D2", ["D3", "F#3", "A3"], [("A3", 0.0, 2.0), ("D4", 2.0, 1.0)], [("A4", 0.0, 3.0)]),
        ("Bb0", "Bb1", ["Bb2", "D3", "F3"], [("F4", 0.0, 2.0), ("Eb4", 2.0, 1.0)], [("D5", 0.0, 2.0), ("F5", 2.0, 1.0)]),
        ("G1",  "G1", ["G3", "Bb3", "D4"], [("D4", 0.0, 2.0), ("Bb3", 2.0, 1.0)], [("E5", 0.0, 1.5), ("D5", 1.5, 1.5)]),
        ("A1",  "A1", ["A2", "E3", "C#4"], [("A3", 0.0, 2.0), ("G3", 2.0, 1.0)], [("C#5", 0.0, 2.0), ("A4", 2.0, 1.0)]),
        ("D1",  "D2", ["D3", "F3", "A3"],  [("F3", 0.0, 2.0), ("E3", 2.0, 1.0)], [("D5", 0.0, 3.0)]),
    ]
    ACT4_PROG = [
        ("D1",  "D2", ["D3", "A3", "D4"],  [("A3", 0.0, 2.0), ("G3", 2.0, 1.0)], [("A4", 0.0, 3.0)]),
        ("Bb0", "Bb1", ["Bb2", "F3", "D4"], [("F3", 0.0, 2.0), ("E3", 2.0, 1.0)], [("F4", 0.0, 3.0)]),
        ("G1",  "G1", ["G2", "D3", "Bb3"], [("D3", 0.0, 2.0), ("E3", 2.0, 1.0)], [("D4", 0.0, 3.0)]),
        ("D1",  "D2", ["D3", "F3", "A3"],  [("F3", 0.0, 1.5), ("E3", 1.5, 1.5)], [("D4", 0.0, 3.0)]),
    ]

    for bar in range(n_bars):
        t0 = bar * bar_s
        if bar < 12:
            ped_n, cb_n, triad, cello_mel, vln_mel = ACT1_PROG[bar % len(ACT1_PROG)]
            act = 1
        elif bar < 22:
            ped_n, cb_n, triad, cello_mel, vln_mel = ACT2_PROG[(bar - 12) % len(ACT2_PROG)]
            act = 2
        elif bar < 36:
            ped_n, cb_n, triad, cello_mel, vln_mel = ACT3_PROG[(bar - 22) % len(ACT3_PROG)]
            act = 3
        else:
            ped_n, cb_n, triad, cello_mel, vln_mel = ACT4_PROG[(bar - 36) % len(ACT4_PROG)]
            act = 4

        pm32 = note_to_midi(ped_n)
        cbm = note_to_midi(cb_n)

        # 1. Noble 32-ft Cathedral Pipe Organ Pedals (quiet 16-ft + 32-ft sub-bass foundation)
        place_note(sub_bus, get_sample(org_lp, pm32, cache, 30), t0, bar_s * 0.98, 0.56, attack_s=0.16, release_s=0.65, pan=0.0)
        place_note(sub_bus, get_sample(org_qp, pm32 + 12, cache, 31), t0, bar_s * 0.98, 0.38, attack_s=0.18, release_s=0.65, pan=0.0)
        _add_stereo(sub_bus, _make_sub_drone_note(pm32, bar_s * 0.96, attack_s=0.22, release_s=0.75, gain=0.24 if act == 3 else 0.14), t0, pan=0.0)

        # Quiet Cathedral Organ Flute Manuals (adds warm liturgical sustain from Act II onward)
        if bar >= 6:
            for ci, cn in enumerate(triad):
                cm = note_to_midi(cn)
                pan_o = -0.32 + 0.64 * (ci / max(1, len(triad) - 1))
                place_note(organ_bus, get_sample(org_qm, cm, cache, 32), t0, bar_s * 0.98, 0.24, attack_s=0.28, release_s=0.75, pan=pan_o)
            if act == 3:
                place_note(organ_bus, get_sample(org_qm, note_to_midi(triad[0]) + 12, cache, 32), t0, bar_s * 0.98, 0.18, attack_s=0.30, release_s=0.80, pan=0.0)

        # 2. Bowed Contrabass Foundation (solemn 3/4 heartbeat pulse on beats 1, 2, 3 -> clean 72 BPM periodicity)
        for beat in range(3):
            acc = 1.32 if beat == 0 else (0.76 if beat == 1 else 0.88)
            place_note(cb_bus, get_sample(contrabass, cbm, cache, 33), t0 + beat * beat_s, beat_s * 1.15, 0.42 * acc, attack_s=0.075, release_s=0.34, pan=-0.12)

        # 3. Expressive Solo Cello Lament (long singing Arvo Part / Johannsson cantabile melody)
        for mn, off_b, dur_b in cello_mel:
            cm = note_to_midi(mn)
            place_note(solo_cello, get_sample(cello, cm, cache, 34), t0 + off_b * beat_s, dur_b * beat_s * 0.96, 0.44, attack_s=0.11, release_s=0.55, pan=-0.05)
            if act == 3:
                # Reinforce cello section octave below for symphonic weight in climax
                place_note(solo_cello, get_sample(cello, cm - 12, cache, 34), t0 + off_b * beat_s, dur_b * beat_s * 0.94, 0.26, attack_s=0.16, release_s=0.55, pan=0.08)

        # 4. Arvo Part Tintinnabuli Viola Ensemble (gentle 3/4 triad oscillation)
        if bar >= 4:
            for beat in range(3):
                vn = triad[beat % len(triad)]
                vm = note_to_midi(vn)
                acc = 1.24 if beat == 0 else 0.78
                pan_v = -0.34 + 0.34 * beat
                place_note(viola_bus, get_sample(viola, vm, cache, 35), t0 + beat * beat_s, beat_s * 1.45, 0.24 * acc, attack_s=0.11, release_s=0.50, pan=pan_v)
            # Warm sustained fifth pad in viola/cello inner voices during build & climax
            if act in (2, 3):
                for ci, cn in enumerate((triad[0], triad[-1])):
                    place_note(viola_bus, get_sample(viola, note_to_midi(cn), cache, 35), t0, bar_s * 0.96, 0.18, attack_s=0.32, release_s=0.75, pan=-0.28 + 0.56 * ci)

        # 5. Soaring Violin Ensemble (enters softly in Act II bar 16, peaks in Act III, fades in Act IV bar 42)
        if 16 <= bar < 43:
            for mn, off_b, dur_b in vln_mel:
                vm = note_to_midi(mn)
                place_note(violin_bus, get_sample(violin, vm, cache, 36), t0 + off_b * beat_s, dur_b * beat_s * 0.98, 0.32, attack_s=0.20, release_s=0.72, pan=0.16)
                if act == 3:
                    place_note(violin_bus, get_sample(violin, vm - 12, cache, 36), t0 + off_b * beat_s, dur_b * beat_s * 0.96, 0.18, attack_s=0.24, release_s=0.72, pan=-0.18)

    # Clean frequency separation: keep 32-ft sub-pedal warm & deep (< 240 Hz), organ manuals soft (< 1150 Hz)
    sos_sub = signal.butter(2, 240.0, btype="lowpass", fs=SR, output="sos")
    sub_clean = signal.sosfilt(sos_sub, sub_bus, axis=0).astype(np.float32)
    sos_org = signal.butter(2, 1150.0, btype="lowpass", fs=SR, output="sos")
    org_clean = signal.sosfilt(sos_org, organ_bus, axis=0).astype(np.float32)

    sub_n = normalize_stem(sub_clean, -14.5)
    org_n = normalize_stem(org_clean, -16.5)
    cb_n = normalize_stem(cb_bus, -15.5)
    cel_n = normalize_stem(solo_cello, -14.0)
    vla_n = normalize_stem(viola_bus, -15.5)
    vln_n = normalize_stem(violin_bus, -15.5)

    # Pronounced 4-act concert dynamic arc (solitary pp vigil -> gathering strings -> monumental requiem -> stillness)
    t_ax = np.arange(n_samp, dtype=np.float32) / SR
    sub_db = np.interp(t_ax, [0, 18, 34, 56, 74, 92, 108, 124], [-8.5, -5.0, -1.5, +3.6, +4.2, -1.5, -6.5, -8.5])
    org_db = np.interp(t_ax, [0, 16, 32, 56, 74, 92, 108, 124], [-18.0, -9.0, -2.5, +2.4, +3.2, -3.0, -10.0, -16.0])
    cb_db = np.interp(t_ax, [0, 18, 36, 58, 76, 94, 110, 124], [-6.0, -3.5, -0.5, +3.0, +3.4, -1.5, -5.0, -6.0])
    cel_db = np.interp(t_ax, [0, 14, 34, 56, 74, 94, 110, 124], [-3.0, -1.0, +0.8, +3.2, +3.4, +0.0, -2.5, -3.0])
    vla_db = np.interp(t_ax, [0, 12, 30, 56, 74, 92, 108, 124], [-22.0, -7.5, -1.0, +3.0, +3.5, -2.5, -9.0, -18.0])
    vln_db = np.interp(t_ax, [0, 38, 48, 62, 78, 94, 106, 124], [-42.0, -22.0, -4.5, +3.2, +3.8, -6.0, -24.0, -42.0])

    dry = (
        sub_n * (10.0 ** (sub_db / 20.0))[:, None] * 0.72
        + org_n * (10.0 ** (org_db / 20.0))[:, None] * 0.56
        + cb_n * (10.0 ** (cb_db / 20.0))[:, None] * 0.66
        + cel_n * (10.0 ** (cel_db / 20.0))[:, None] * 0.80
        + vla_n * (10.0 ** (vla_db / 20.0))[:, None] * 0.64
        + vln_n * (10.0 ** (vln_db / 20.0))[:, None] * 0.62
    )
    ir = make_hall_ir(rt60_s=3.8, seed=1977, low_fc=1750.0, high_fc=3900.0)
    wet = convolve_stereo(dry, ir)
    mix = dry * 0.66 + wet * 0.48
    return mix.astype(np.float32)


# =============================================================================
# MASTERING PIPELINE (Seamless Equal-Power Loop + EBU R128 + Ogg Opus)
# =============================================================================

def _trim_and_loop(arr: np.ndarray, xfade_s: float = 2.5, target_s: float = 118.0) -> np.ndarray:
    blk = int(0.1 * SR)
    n_blk = len(arr) // blk
    rms = np.sqrt(np.mean(arr[: n_blk * blk].reshape(n_blk, blk, 2) ** 2, axis=(1, 2)) + 1e-12)
    db = 20.0 * np.log10(rms)
    active = np.where(db > -42.0)[0]
    if len(active) > 0:
        start_i = max(0, int(active[0]) * blk - int(0.35 * SR))
        end_i = min(len(arr), (int(active[-1]) + 1) * blk + int(0.35 * SR))
        if (end_i - start_i) >= int((target_s + xfade_s) * SR * 0.96):
            arr = arr[start_i:end_i]

    xf = int(xfade_s * SR)
    min_frames = int(116.5 * SR) + xf
    if len(arr) < min_frames:
        pad_n = min_frames - len(arr)
        tail = arr[-pad_n:][::-1] * np.linspace(0.35, 0.0, pad_n, dtype=np.float32)[:, None]
        arr = np.vstack([arr, tail])

    max_frames = int(target_s * SR) + xf
    if len(arr) > max_frames:
        arr = arr[:max_frames]

    body_len = len(arr) - xf
    t = np.linspace(0.0, 0.5 * math.pi, xf, dtype=np.float32)[:, None]
    looped = arr[:body_len].copy()
    looped[:xf] = arr[:xf] * np.sin(t) + arr[body_len:] * np.cos(t)

    edge = int(0.008 * SR)
    ramp = np.linspace(0.0, 1.0, edge, dtype=np.float32)[:, None]
    looped[:edge] *= ramp
    looped[-edge:] *= ramp[::-1]
    return looped


def master_to_ogg(arr: np.ndarray, dst_ogg: Path, bitrate: str = "50k", target_lufs: float = -14.5) -> None:
    pk = float(np.max(np.abs(arr)) + 1e-9)
    arr = (arr / pk * 0.88).astype(np.float32)

    sys.path.insert(0, str(ROOT / "scripts"))
    import audit_concert_tracks as act

    last_row: dict[str, object] | None = None
    for boost in (0, 1, 2):
        if boost == 0:
            shaped = arr
        else:
            x = np.linspace(0.0, 1.0, len(arr), dtype=np.float32)
            kx = np.array([0.0, 0.14, 0.35, 0.65, 0.80, 0.94, 1.0], dtype=np.float32)
            kdb = (
                np.array([-5.0, -4.6, -1.2, 2.5, 1.8, -2.5, -3.5], dtype=np.float32)
                if boost == 1
                else np.array([-8.0, -7.2, -1.8, 3.2, 2.4, -3.5, -5.0], dtype=np.float32)
            )
            shaped = arr * (10.0 ** (np.interp(x, kx, kdb) / 20.0)).astype(np.float32)[:, None]

        proc = _trim_and_loop(shaped)
        dur_s = len(proc) / SR
        fade_out_st = max(0.0, dur_s - 0.06)
        with tempfile.TemporaryDirectory() as td:
            tmp_wav = Path(td) / "looped.wav"
            sf.write(str(tmp_wav), proc, SR, subtype="FLOAT")
            pre = "highpass=f=24,lowshelf=f=52:g=1.2:w=0.7"
            p1 = subprocess.run(
                [
                    FFMPEG_BIN, "-nostdin", "-v", "info", "-y", "-i", str(tmp_wav),
                    "-af", f"{pre},loudnorm=I={target_lufs}:TP=-2.2:LRA=11:print_format=json",
                    "-f", "null", "-",
                ],
                capture_output=True, text=True, check=True,
            )
            idx = p1.stderr.rfind("{")
            st = json.loads(p1.stderr[idx : p1.stderr.rfind("}") + 1])
            ln = (
                f"loudnorm=I={target_lufs}:TP=-2.2:LRA=11:linear=true:"
                f"measured_I={st['input_i']}:measured_LRA={st['input_lra']}:"
                f"measured_TP={st['input_tp']}:measured_thresh={st['input_thresh']}:"
                f"offset={st['target_offset']},alimiter=limit=0.68:attack=2:release=45:level=false,"
                f"afade=t=in:st=0:d=0.045,afade=t=out:st={fade_out_st:.3f}:d=0.06"
            )
            dst_ogg.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(
                [
                    FFMPEG_BIN, "-nostdin", "-v", "error", "-y", "-i", str(tmp_wav),
                    "-af", f"{pre},{ln}",
                    "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on", "-application", "audio", "-compression_level", "10",
                    str(dst_ogg),
                ],
                check=True,
            )
        row = act.audit_track(dst_ogg)
        last_row = row
        if row["p11_ok"] and row["p12_ok"] and row["p13_ok"] and row["p14_ok"]:
            return
    raise RuntimeError(f"Mastering P11-P14 failed for {dst_ogg.name}: {last_row}")


RENDERERS: dict[str, tuple[Callable[[], np.ndarray], str]] = {
    "vangelis-cosmos": (render_vangelis_cosmos, "50k"),
    "droplet-menace": (render_droplet_menace, "50k"),
    "kino-pulse": (render_kino_pulse, "50k"),
    "bunker-requiem": (render_bunker_requiem, "50k"),
}


def main() -> int:
    ap = argparse.ArgumentParser(description="Render CC0 multi-sampled & CS-80 composer tracks.")
    ap.add_argument("--track", choices=sorted(RENDERERS.keys()), action="append", help="Specific track(s) to render.")
    ap.add_argument("--all", action="store_true", help="Render all composer tracks.")
    ap.add_argument("--out-dir", type=Path, default=TRACKS_DIR, help="Output directory for .ogg masters.")
    args = ap.parse_args()

    targets = sorted(RENDERERS.keys()) if (args.all or not args.track) else args.track
    for tid in targets:
        fn, bitrate = RENDERERS[tid]
        print(f"[composer] Rendering {tid}...", flush=True)
        audio = fn()
        dst = args.out_dir / f"{tid}.ogg"
        master_to_ogg(audio, dst, bitrate=bitrate)
        kb = dst.stat().st_size / 1024.0
        print(f"[composer] Mastered {dst} ({kb:.1f} KB)", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
