#!/usr/bin/env python3
"""Council-Ratified Musicology MIR Masterwork Oracle (Gates A1-A5 + Symbolic S1-S3).

Zero heavy neural models, < 10s per track (pure Python + optional numpy + ffmpeg):
  - A1: Macro-Form Chroma Novelty (Foote 2000 checkerboard kernel L=8 @ 2s/block = 16s)
  - A2: Anti-Loop Timbral Development (short-lag 4s minus long-lag >=16s timbre SSM drift)
  - A3: Key/Mode Lock (Krumhansl-Schmuckler) & Chew 3D Spiral Array Tensile Strain Trajectory
  - A4: Physical Spectral Weight (20-65 Hz sub-bass, >4 kHz air diag) & FitzGerald HPSS HPR
  - A5: 4-Act Dynamic Shape (Q1..Q4 RMS arc, quiet opening, EBU LRA) & Side/Mid Stereo Width
  - Optional S1-S3 (--score <file.abc>): pure-Python ABC parser (headers/sections, motif
    recurrence + variation, contrary+oblique voice-leading ratio)
  - Optional Guide Conformance (--guide <guide.wav>): audio-to-guide chroma Pearson r >= 0.65
"""

from __future__ import annotations

import argparse
import array
from concurrent.futures import ProcessPoolExecutor
import json
import math
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any

try:
    import numpy as np  # type: ignore[import-not-found]
except ImportError:
    np = None  # type: ignore[assignment]


ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_CONTRACT = ROOT / "src" / "data" / "music-masterwork-contracts.v1.json"
DEFAULT_TRACKS_DIR = ROOT / "public" / "audio" / "tracks"


def _resolve_ffmpeg() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    local_static = ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    return "ffmpeg"


FFMPEG_BIN = _resolve_ffmpeg()

# Krumhansl & Kessler (1982) / Krumhansl-Schmuckler (1990) tonal key profiles (C=0..B=11)
KS_MAJOR = (6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88)
KS_MINOR = (6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17)
PITCH_NAMES_FLAT = ("C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")
KEY_CANONICAL_ALIASES: dict[str, str] = {
    "C#": "Db",
    "D#": "Eb",
    "Gb": "F#",
    "G#": "Ab",
    "A#": "Bb",
}

# Precompute Chew 3D Spiral Array pitch coordinates (r=1, h=sqrt(2/15), k in [-5..6])
SPIRAL_H = math.sqrt(2.0 / 15.0)
SPIRAL_COORDS: tuple[tuple[float, float, float], ...] = tuple(
    (
        math.sin((((p * 7 + 5) % 12) - 5) * math.pi / 2.0),
        math.cos((((p * 7 + 5) % 12) - 5) * math.pi / 2.0),
        (((p * 7 + 5) % 12) - 5) * SPIRAL_H,
    )
    for p in range(12)
)


def _canonical_key(key_str: str) -> str:
    raw = key_str.strip()
    m = re.match(r"^([A-Ga-g])([#b]?)\s*(maj|major|min|minor|m|dor|phr|lyd|mix)?$", raw, re.I)
    if not m:
        return raw
    tonic = m.group(1).upper() + (m.group(2) or "")
    tonic = KEY_CANONICAL_ALIASES.get(tonic, tonic)
    mode_raw = (m.group(3) or "maj").lower()
    mode = "min" if mode_raw in ("min", "minor", "m", "dor", "phr") else "maj"
    return f"{tonic} {mode}"


def _clean_num(val: float, digits: int = 4) -> float | None:
    return round(val, digits) if math.isfinite(val) else None


def _decode_pcm_f32(path: pathlib.Path, sr: int, channels: int) -> bytes:
    return subprocess.check_output(
        [
            FFMPEG_BIN,
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(path),
            "-ac",
            str(channels),
            "-ar",
            str(sr),
            "-f",
            "f32le",
            "pipe:1",
        ]
    )


def _probe_ebur128(path: pathlib.Path) -> tuple[float, float, float]:
    res = subprocess.run(
        [
            FFMPEG_BIN,
            "-nostdin",
            "-hide_banner",
            "-i",
            str(path),
            "-filter_complex",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    summary = res.stderr.split("Summary:")[-1]
    i_m = re.findall(r"I:\s*(-?\d+(?:\.\d+)?)\s*LUFS", summary)
    lra_m = re.findall(r"LRA:\s*(-?\d+(?:\.\d+)?)\s*LU", summary)
    pk_m = re.findall(r"Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS", summary)
    lufs = float(i_m[-1]) if i_m else float("nan")
    lra = float(lra_m[-1]) if lra_m else float("nan")
    peak = float(pk_m[-1]) if pk_m else float("nan")
    return lufs, lra, peak


def _pure_fft_mag(frame: list[float], reverse: list[int], roots: list[complex]) -> list[float]:
    n = len(frame)
    x = [complex(frame[idx], 0.0) for idx in reverse]
    half = 1
    while half < n:
        step = n // (2 * half)
        twiddles = roots[::step]
        for base in range(0, n, 2 * half):
            for k, w in enumerate(twiddles):
                i = base + k
                a = x[i]
                b = w * x[i + half]
                x[i] = a + b
                x[i + half] = a - b
        half *= 2
    return [abs(x[k]) for k in range(n // 2 + 1)]


def _compute_stft_mag(
    mono_bytes: bytes,
    sr: int = 16000,
    n_fft: int = 4096,
    hop_s: float = 0.5,
) -> tuple[Any, float]:
    """Return magnitude spectrogram shape (n_frames, n_bins) and duration_s."""
    hop = int(round(sr * hop_s))
    if np is not None:
        samples = np.frombuffer(mono_bytes, dtype="<f4")
        n_samples = int(samples.shape[0])
        dur_s = n_samples / float(sr)
        if n_samples < n_fft:
            return np.zeros((1, n_fft // 2 + 1), dtype=np.float64), dur_s
        n_frames = 1 + (n_samples - n_fft) // hop
        win = np.hanning(n_fft).astype(np.float64)
        idx = np.arange(n_fft)[None, :] + (np.arange(n_frames) * hop)[:, None]
        frames = samples[idx].astype(np.float64) * win[None, :]
        spec = np.abs(np.fft.rfft(frames, axis=1))
        return spec, dur_s

    samples_arr = array.array("f")
    samples_arr.frombytes(mono_bytes)
    if sys.byteorder == "big":
        samples_arr.byteswap()
    n_samples = len(samples_arr)
    dur_s = n_samples / float(sr)
    if n_samples < n_fft:
        return [[0.0] * (n_fft // 2 + 1)], dur_s
    n_frames = 1 + (n_samples - n_fft) // hop
    win = [0.5 * (1.0 - math.cos(math.tau * i / (n_fft - 1))) for i in range(n_fft)]
    bits = int(math.log2(n_fft))
    reverse = [int(f"{i:0{bits}b}"[::-1], 2) for i in range(n_fft)]
    roots = [complex(math.cos(math.tau * i / n_fft), -math.sin(math.tau * i / n_fft)) for i in range(n_fft // 2)]
    mags: list[list[float]] = []
    for f_idx in range(n_frames):
        s0 = f_idx * hop
        frame = [samples_arr[s0 + i] * win[i] for i in range(n_fft)]
        mags.append(_pure_fft_mag(frame, reverse, roots))
    return mags, dur_s


def _compute_hpss_hpr_db(mono_bytes: bytes, sr: int = 16000) -> float:
    """FitzGerald (2010) HPSS HPR at musical timescale (n_fft=2048, hop=0.125s, median L=9)."""
    n_fft = 2048
    hop = int(round(sr * 0.125))
    df = sr / float(n_fft)
    k_lo = max(1, int(math.floor(40.0 / df)))
    k_hi = min(n_fft // 2, int(math.ceil(6000.0 / df)))

    if np is not None:
        samples = np.frombuffer(mono_bytes, dtype="<f4")
        n_samples = int(samples.shape[0])
        if n_samples < n_fft:
            return 0.0
        n_frames = 1 + (n_samples - n_fft) // hop
        win = np.hanning(n_fft).astype(np.float64)
        idx = np.arange(n_fft)[None, :] + (np.arange(n_frames) * hop)[:, None]
        frames = samples[idx].astype(np.float64) * win[None, :]
        mag = np.abs(np.fft.rfft(frames, axis=1))[:, k_lo : k_hi + 1]
        t_len, f_len = mag.shape
        if t_len < 9 or f_len < 9:
            return 0.0
        mag_t = np.pad(mag, ((4, 4), (0, 0)), mode="edge")
        h_med = np.median(np.stack([mag_t[o : o + t_len, :] for o in range(9)], axis=0), axis=0)
        mag_f = np.pad(mag, ((0, 0), (4, 4)), mode="edge")
        p_med = np.median(np.stack([mag_f[:, o : o + f_len] for o in range(9)], axis=0), axis=0)
        h_pow = float(np.sum(h_med * h_med))
        p_pow = float(np.sum(p_med * p_med)) + 1e-18
        return 10.0 * math.log10(max(h_pow, 1e-18) / p_pow)

    # Pure-Python fallback: sample 48 evenly-spaced 9-frame windows (1024-pt FFT @ 8 kHz)
    samples_arr = array.array("f")
    samples_arr.frombytes(mono_bytes)
    if sys.byteorder == "big":
        samples_arr.byteswap()
    ds = [0.5 * (samples_arr[i] + samples_arr[i + 1]) for i in range(0, len(samples_arr) - 1, 2)]
    sr_ds = sr // 2
    n_f = 1024
    hop_ds = int(round(sr_ds * 0.125))
    n_total = 1 + max(0, (len(ds) - n_f) // hop_ds)
    if n_total < 9:
        return 0.0
    win = [0.5 * (1.0 - math.cos(math.tau * i / (n_f - 1))) for i in range(n_f)]
    reverse = [int(f"{i:010b}"[::-1], 2) for i in range(n_f)]
    roots = [complex(math.cos(math.tau * i / n_f), -math.sin(math.tau * i / n_f)) for i in range(n_f // 2)]
    b_lo = max(1, int(math.floor(40.0 / (sr_ds / float(n_f)))))
    b_hi = min(n_f // 2, int(math.ceil(3800.0 / (sr_ds / float(n_f)))))
    # Evaluate across 24 stratified centers across the track
    centers = [4 + int(round(i * (n_total - 9) / 23.0)) for i in range(24)] if n_total > 32 else list(range(4, n_total - 4))
    cache: dict[int, list[float]] = {}
    h_pow = 0.0
    p_pow = 1e-18
    for c in centers:
        win_rows: list[list[float]] = []
        for idx in range(c - 4, c + 5):
            if idx not in cache:
                s0 = idx * hop_ds
                fr = [ds[s0 + i] * win[i] for i in range(n_f)]
                cache[idx] = _pure_fft_mag(fr, reverse, roots)[b_lo : b_hi + 1]
            win_rows.append(cache[idx])
        mid_row = win_rows[4]
        f_len = len(mid_row)
        for f in range(0, f_len, 2):
            h_val = sorted(r[f] for r in win_rows)[4]
            p_val = sorted(mid_row[max(0, min(f_len - 1, f + d))] for d in range(-4, 5))[4]
            h_pow += h_val * h_val
            p_pow += p_val * p_val
    return 10.0 * math.log10(max(h_pow, 1e-18) / p_pow)


def _extract_features(spec: Any, mono_bytes: bytes, sr: int = 16000, n_fft: int = 4096) -> dict[str, Any]:
    """Extract frame-level chroma (12), log-band timbre (16), spectral shares, and HPSS HPR."""
    df = sr / float(n_fft)
    n_bins = n_fft // 2 + 1

    # Map bins to pitch classes (55-3520 Hz) and 16 log-spaced bands (31.25 Hz..8000 Hz, half-octave)
    chroma_bins: list[list[int]] = [[] for _ in range(12)]
    band_bins: list[list[int]] = [[] for _ in range(16)]
    sub_bins: list[int] = []
    air_bins: list[int] = []
    total_bins: list[int] = []

    for k in range(1, n_bins):
        freq = k * df
        if 20.0 <= freq <= 8000.0:
            total_bins.append(k)
        if 20.0 <= freq <= 65.0:
            sub_bins.append(k)
        if 4000.0 <= freq <= 8000.0:
            air_bins.append(k)
        if 55.0 <= freq <= 3520.0:
            midi = int(round(69.0 + 12.0 * math.log2(freq / 440.0)))
            chroma_bins[midi % 12].append(k)
        if 31.25 <= freq <= 8000.0:
            b = int(math.floor(2.0 * math.log2(freq / 31.25)))
            b = max(0, min(15, b))
            band_bins[b].append(k)

    hpr_db = _compute_hpss_hpr_db(mono_bytes, sr=sr)

    if np is not None and isinstance(spec, np.ndarray):
        n_frames = int(spec.shape[0])
        power = spec * spec
        sub_e = float(power[:, sub_bins].sum())
        air_e = float(power[:, air_bins].sum())
        tot_e = float(power[:, total_bins].sum()) + 1e-18
        sub_bass_pct = 100.0 * sub_e / tot_e
        upper_air_pct = 100.0 * air_e / tot_e

        chroma = np.zeros((n_frames, 12), dtype=np.float64)
        for p, bins in enumerate(chroma_bins):
            if bins:
                chroma[:, p] = power[:, bins].sum(axis=1)
        chroma_raw = chroma.copy()
        c_norms = np.linalg.norm(chroma, axis=1, keepdims=True) + 1e-12
        chroma_norm = chroma / c_norms

        timbre = np.zeros((n_frames, 16), dtype=np.float64)
        for b, bins in enumerate(band_bins):
            if bins:
                timbre[:, b] = power[:, bins].sum(axis=1)
        t_tot = timbre.sum(axis=1, keepdims=True) + 1e-18
        timbre_log = np.log1p(1000.0 * timbre / t_tot)
        t_norms = np.linalg.norm(timbre_log, axis=1, keepdims=True) + 1e-12
        timbre_norm = timbre_log / t_norms

        return {
            "chroma_raw": chroma_raw.tolist(),
            "chroma": chroma_norm.tolist(),
            "timbre": timbre_norm.tolist(),
            "sub_bass_pct": sub_bass_pct,
            "upper_air_pct": upper_air_pct,
            "hpr_db": hpr_db,
        }

    # Pure Python fallback
    sub_e = 0.0
    air_e = 0.0
    tot_e = 1e-18
    chroma_raw_list: list[list[float]] = []
    chroma_list: list[list[float]] = []
    timbre_list: list[list[float]] = []

    for row in spec:
        p_row = [v * v for v in row]
        sub_e += sum(p_row[k] for k in sub_bins)
        air_e += sum(p_row[k] for k in air_bins)
        tot_e += sum(p_row[k] for k in total_bins)

        c_vec = [sum(p_row[k] for k in bins) for bins in chroma_bins]
        chroma_raw_list.append(c_vec)
        cn = math.sqrt(sum(v * v for v in c_vec)) + 1e-12
        chroma_list.append([v / cn for v in c_vec])

        t_vec = [sum(p_row[k] for k in bins) for bins in band_bins]
        ts = sum(t_vec) + 1e-18
        tl = [math.log1p(1000.0 * v / ts) for v in t_vec]
        tn = math.sqrt(sum(v * v for v in tl)) + 1e-12
        timbre_list.append([v / tn for v in tl])

    sub_bass_pct = 100.0 * sub_e / tot_e
    upper_air_pct = 100.0 * air_e / tot_e

    return {
        "chroma_raw": chroma_raw_list,
        "chroma": chroma_list,
        "timbre": timbre_list,
        "sub_bass_pct": sub_bass_pct,
        "upper_air_pct": upper_air_pct,
        "hpr_db": hpr_db,
    }


def _block_average_normalize(frames: list[list[float]], frames_per_block: int) -> list[list[float]]:
    n_blocks = len(frames) // frames_per_block
    if n_blocks == 0:
        return frames
    dim = len(frames[0])
    blocks: list[list[float]] = []
    for b in range(n_blocks):
        chunk = frames[b * frames_per_block : (b + 1) * frames_per_block]
        avg = [sum(row[d] for row in chunk) / frames_per_block for d in range(dim)]
        norm = math.sqrt(sum(v * v for v in avg)) + 1e-12
        blocks.append([v / norm for v in avg])
    return blocks


def _cosine_ssm(vectors: list[list[float]]) -> list[list[float]]:
    if np is not None:
        mat = np.asarray(vectors, dtype=np.float64)
        norms = np.linalg.norm(mat, axis=1, keepdims=True) + 1e-12
        mat = mat / norms
        return (mat @ mat.T).tolist()
    m = len(vectors)
    ssm = [[0.0] * m for _ in range(m)]
    for i in range(m):
        vi = vectors[i]
        ssm[i][i] = 1.0
        for j in range(i + 1, m):
            vj = vectors[j]
            dot = sum(a * b for a, b in zip(vi, vj))
            ssm[i][j] = dot
            ssm[j][i] = dot
    return ssm


def _foote_novelty(ssm: list[list[float]], half_width: int = 8) -> tuple[float, int, list[float]]:
    """Foote (2000) Gaussian-tapered checkerboard kernel novelty contrast and peak count."""
    m = len(ssm)
    if m < 2 * half_width + 3:
        return 0.0, 0, []
    sigma = half_width / 2.0
    kernel: list[list[float]] = []
    abs_sum = 0.0
    for u in range(-half_width, half_width + 1):
        row: list[float] = []
        for v in range(-half_width, half_width + 1):
            sgn = 0.0 if (u == 0 or v == 0) else (1.0 if (u * v > 0) else -1.0)
            val = sgn * math.exp(-(u * u + v * v) / (2.0 * sigma * sigma))
            row.append(val)
            abs_sum += abs(val)
        kernel.append(row)
    pos_sum = sum(val for row in kernel for val in row if val > 0.0)
    inv = 1.0 / (pos_sum + 1e-18)
    kernel = [[val * inv for val in row] for row in kernel]

    nov: list[float] = []
    for n in range(half_width, m - half_width):
        acc = 0.0
        for ui, u in enumerate(range(-half_width, half_width + 1)):
            s_row = ssm[n + u]
            k_row = kernel[ui]
            for vi, v in enumerate(range(-half_width, half_width + 1)):
                acc += k_row[vi] * s_row[n + v]
        nov.append(acc)

    mean_n = sum(nov) / len(nov)
    var_n = sum((x - mean_n) ** 2 for x in nov) / len(nov)
    std_n = math.sqrt(var_n)
    contrast = max(nov) - mean_n

    # Peak picking with adaptive threshold and minimum spacing of half_width // 2 blocks (8s)
    thresh = mean_n + 0.75 * std_n
    min_gap = max(2, half_width // 2)
    peaks: list[int] = []
    for i in range(1, len(nov) - 1):
        if nov[i] > thresh and nov[i] >= nov[i - 1] and nov[i] >= nov[i + 1]:
            if not peaks or (i - peaks[-1]) >= min_gap:
                peaks.append(i)
            elif nov[i] > nov[peaks[-1]]:
                peaks[-1] = i
    return contrast, len(peaks), nov


def _ssm_lag_metrics(ssm: list[list[float]], short_lag: int = 2, long_lag_min: int = 8) -> tuple[float, float, float]:
    """Compute short-lag (e.g. 4s) and long-lag (>=16s) mean SSM similarity and their drift."""
    m = len(ssm)
    short_vals: list[float] = []
    long_vals: list[float] = []
    for i in range(m):
        for j in range(i + 1, m):
            lag = j - i
            if lag == short_lag:
                short_vals.append(ssm[i][j])
            if lag >= long_lag_min:
                long_vals.append(ssm[i][j])
    short_mean = sum(short_vals) / len(short_vals) if short_vals else 0.0
    long_mean = sum(long_vals) / len(long_vals) if long_vals else 0.0
    return short_mean, long_mean, short_mean - long_mean


def _pearson(a: list[float], b: list[float]) -> float:
    n = len(a)
    if n == 0 or n != len(b):
        return 0.0
    ma = sum(a) / n
    mb = sum(b) / n
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    da = math.sqrt(sum((x - ma) ** 2 for x in a))
    db = math.sqrt(sum((y - mb) ** 2 for y in b))
    if da < 1e-12 or db < 1e-12:
        return 0.0
    return num / (da * db)


def _detect_key_ks(chroma_frames: list[list[float]], allowed_keys: list[str]) -> dict[str, Any]:
    """Krumhansl-Schmuckler 24-key correlation against mean normalized chromagram."""
    n = max(1, len(chroma_frames))
    mean_c = [sum(row[p] for row in chroma_frames) / n for p in range(12)]
    all_scores: dict[str, float] = {}
    for root in range(12):
        rot = [mean_c[(root + p) % 12] for p in range(12)]
        all_scores[f"{PITCH_NAMES_FLAT[root]} maj"] = _pearson(rot, list(KS_MAJOR))
        all_scores[f"{PITCH_NAMES_FLAT[root]} min"] = _pearson(rot, list(KS_MINOR))
    best_key = max(all_scores, key=lambda k: all_scores[k])
    best_corr = all_scores[best_key]
    allowed_canon = [_canonical_key(k) for k in allowed_keys]
    best_allowed_key = max(allowed_canon, key=lambda k: all_scores.get(k, -1.0)) if allowed_canon else best_key
    best_allowed_corr = all_scores.get(best_allowed_key, -1.0)
    return {
        "detected_key": best_key,
        "detected_key_corr": best_corr,
        "key_in_allowed": best_key in allowed_canon,
        "best_allowed_key": best_allowed_key,
        "best_allowed_corr": best_allowed_corr,
    }


def _chew_spiral_strain(chroma_frames: list[list[float]]) -> dict[str, float]:
    """Chew (2000/2014) 3D Spiral Array tensile strain over frame chroma weights."""
    ces: list[tuple[float, float, float]] = []
    for row in chroma_frames:
        s = sum(row) + 1e-12
        w = [v / s for v in row]
        cx = sum(w[p] * SPIRAL_COORDS[p][0] for p in range(12))
        cy = sum(w[p] * SPIRAL_COORDS[p][1] for p in range(12))
        cz = sum(w[p] * SPIRAL_COORDS[p][2] for p in range(12))
        ces.append((cx, cy, cz))
    n = max(1, len(ces))
    gx = sum(c[0] for c in ces) / n
    gy = sum(c[1] for c in ces) / n
    gz = sum(c[2] for c in ces) / n
    strains = [math.sqrt((c[0] - gx) ** 2 + (c[1] - gy) ** 2 + (c[2] - gz) ** 2) for c in ces]
    q = max(1, n // 4)
    q1_mean = sum(strains[:q]) / q
    dev_climax = strains[q:]
    dev_climax_max = max(dev_climax) if dev_climax else 0.0
    dev_climax_p90 = sorted(dev_climax)[int(0.90 * (len(dev_climax) - 1))] if dev_climax else 0.0
    q_means = [
        sum(strains[i * q : (i + 1) * q if i < 3 else n]) / max(1, len(strains[i * q : (i + 1) * q if i < 3 else n]))
        for i in range(4)
    ]
    return {
        "strain_max": max(strains) if strains else 0.0,
        "strain_mean": sum(strains) / n,
        "q1_strain_mean": q1_mean,
        "climax_strain_p90": dev_climax_p90,
        "climax_strain_max": dev_climax_max,
        "q_strain_means": q_means,
    }


def _stereo_and_quarters(stereo_bytes: bytes, sr: int = 48000) -> dict[str, Any]:
    """Compute 4-quarter RMS (dBFS), arc span, quiet opening delta, and Side/Mid stereo width."""
    if np is not None:
        raw = np.frombuffer(stereo_bytes, dtype="<f4")
        n_frames = int(raw.shape[0]) // 2
        if n_frames < 4:
            return {"q_rms_db": [-99.0] * 4, "arc_span_db": 0.0, "side_mid_db": -99.0, "lr_corr": 1.0}
        lr = raw[: n_frames * 2].reshape(n_frames, 2).astype(np.float64)
        q_len = n_frames // 4
        q_rms_db = []
        for qi in range(4):
            seg = lr[qi * q_len : (qi + 1) * q_len if qi < 3 else n_frames]
            rms = math.sqrt(float(np.mean(seg * seg)) + 1e-12)
            q_rms_db.append(20.0 * math.log10(rms))
        mid = 0.5 * (lr[:, 0] + lr[:, 1])
        side = 0.5 * (lr[:, 0] - lr[:, 1])
        sm_db = 10.0 * math.log10((float(np.sum(side * side)) + 1e-18) / (float(np.sum(mid * mid)) + 1e-18))
        l0 = lr[:, 0] - float(np.mean(lr[:, 0]))
        r0 = lr[:, 1] - float(np.mean(lr[:, 1]))
        denom = math.sqrt(float(np.sum(l0 * l0)) * float(np.sum(r0 * r0))) + 1e-18
        lr_corr = float(np.sum(l0 * r0)) / denom
        return {
            "q_rms_db": q_rms_db,
            "arc_span_db": max(q_rms_db) - min(q_rms_db),
            "side_mid_db": sm_db,
            "lr_corr": lr_corr,
        }

    samples = array.array("f")
    samples.frombytes(stereo_bytes)
    if sys.byteorder == "big":
        samples.byteswap()
    n_frames = len(samples) // 2
    if n_frames < 4:
        return {"q_rms_db": [-99.0] * 4, "arc_span_db": 0.0, "side_mid_db": -99.0, "lr_corr": 1.0}
    q_len = n_frames // 4
    q_rms_db = []
    for qi in range(4):
        s0 = qi * q_len * 2
        s1 = ((qi + 1) * q_len if qi < 3 else n_frames) * 2
        seg = samples[s0:s1]
        mean_sq = sum(v * v for v in seg) / max(1, len(seg))
        q_rms_db.append(20.0 * math.log10(math.sqrt(mean_sq + 1e-12)))
    # Stride by 8 samples (6 kHz) for fast Side/Mid + LR correlation in pure Python
    mid_sq = 1e-18
    side_sq = 1e-18
    l_sq = 1e-18
    r_sq = 1e-18
    lr_dot = 0.0
    for i in range(0, n_frames * 2, 16):
        lv = samples[i]
        rv = samples[i + 1]
        m = 0.5 * (lv + rv)
        s = 0.5 * (lv - rv)
        mid_sq += m * m
        side_sq += s * s
        l_sq += lv * lv
        r_sq += rv * rv
        lr_dot += lv * rv
    sm_db = 10.0 * math.log10(side_sq / mid_sq)
    lr_corr = lr_dot / math.sqrt(l_sq * r_sq)
    return {
        "q_rms_db": q_rms_db,
        "arc_span_db": max(q_rms_db) - min(q_rms_db),
        "side_mid_db": sm_db,
        "lr_corr": lr_corr,
    }


# ── Optional Symbolic ABC Layer (S1-S3) & Audio-to-Guide Conformance ──

ABC_NOTE_BASE_MIDI = {
    "C": 60,
    "D": 62,
    "E": 64,
    "F": 65,
    "G": 67,
    "A": 69,
    "B": 71,
    "c": 72,
    "d": 74,
    "e": 76,
    "f": 77,
    "g": 79,
    "a": 81,
    "b": 83,
}
ABC_SHARP_ORDER = ("F", "C", "G", "D", "A", "E", "B")
ABC_FLAT_ORDER = ("B", "E", "A", "D", "G", "C", "F")
ABC_KEY_FIFTHS: dict[str, int] = {
    "C maj": 0, "G maj": 1, "D maj": 2, "A maj": 3, "E maj": 4, "B maj": 5, "F# maj": 6,
    "F maj": -1, "Bb maj": -2, "Eb maj": -3, "Ab maj": -4, "Db maj": -5,
    "A min": 0, "E min": 1, "B min": 2, "F# min": 3, "Db min": 4, "Ab min": 5, "Eb min": 6,
    "D min": -1, "G min": -2, "C min": -3, "F min": -4, "Bb min": -5,
}
ABC_NOTE_RE = re.compile(r"(\^{1,2}|_{1,2}|=)?([A-Ga-g])([,']*)(\d*(?:/\d*)?)")


def _abc_key_accidentals(canon_key: str | None) -> dict[str, int]:
    acc: dict[str, int] = {}
    fifths = ABC_KEY_FIFTHS.get(canon_key or "", 0)
    if fifths > 0:
        for ch in ABC_SHARP_ORDER[:fifths]:
            acc[ch] = 1
    elif fifths < 0:
        for ch in ABC_FLAT_ORDER[:-fifths]:
            acc[ch] = -1
    return acc


def _parse_abc_duration(dur_str: str) -> float:
    if not dur_str:
        return 1.0
    if "/" not in dur_str:
        return float(dur_str)
    num_s, den_s = dur_str.split("/", 1)
    num = float(num_s) if num_s else 1.0
    den = float(den_s) if den_s else 2.0
    return num / max(den, 1e-6)


def audit_abc_score(score_path: pathlib.Path, track_contract: dict[str, Any], defaults: dict[str, Any]) -> dict[str, Any]:
    """Pure-Python ABC notation auditor checking S1 (headers/sections), S2 (motif), S3 (voice-leading)."""
    text = score_path.read_text(encoding="utf-8")
    lines = text.splitlines()

    key_val: str | None = None
    meter_val: str | None = None
    tempo_bpm: float | None = None
    found_sections: set[str] = set()
    voices: dict[str, list[tuple[float, int, float]]] = {}
    cur_voice = "1"
    voice_beats: dict[str, float] = {"1": 0.0}

    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            continue
        for sec in defaults.get("requiredSections", ["Intro", "Build", "Climax", "Coda"]):
            if re.search(rf"\[{re.escape(sec)}\]", line, re.I):
                found_sections.add(sec)
        if line.startswith("%"):
            continue
        if re.match(r"^[A-Za-z]:", line):
            field = line[0].upper()
            val = line[2:].split("%", 1)[0].strip()
            if field == "K":
                key_val = _canonical_key(val.split()[0] if val else "")
            elif field == "M":
                meter_val = val
            elif field == "Q":
                m_q = re.search(r"=\s*(\d+(?:\.\d+)?)", val) or re.search(r"(\d+(?:\.\d+)?)", val)
                if m_q:
                    tempo_bpm = float(m_q.group(1))
            elif field == "V":
                cur_voice = val.split()[0] if val else "1"
                voice_beats.setdefault(cur_voice, 0.0)
            continue

        # Strip inline annotations/chords/comments before note extraction
        body = line.split("%", 1)[0]
        body = re.sub(r'"[^"]*"', " ", body)
        body = re.sub(r"![^!]*!", " ", body)
        body = re.sub(r"\[[A-Za-z]:[^\]]*\]", " ", body)
        voices.setdefault(cur_voice, [])
        t = voice_beats.get(cur_voice, 0.0)
        key_acc = _abc_key_accidentals(key_val)
        for token in re.finditer(r"z(\d*(?:/\d*)?)|" + ABC_NOTE_RE.pattern, body):
            if token.group(1) is not None:
                t += _parse_abc_duration(token.group(1))
                continue
            acc, letter, oct_mod, dur_s = token.group(2), token.group(3), token.group(4), token.group(5)
            midi = ABC_NOTE_BASE_MIDI[letter]
            if acc == "^":
                midi += 1
            elif acc == "^^":
                midi += 2
            elif acc == "_":
                midi -= 1
            elif acc == "__":
                midi -= 2
            elif acc == "=":
                pass
            else:
                midi += key_acc.get(letter.upper(), 0)
            midi += 12 * oct_mod.count("'") - 12 * oct_mod.count(",")
            dur = _parse_abc_duration(dur_s)
            voices[cur_voice].append((t, midi, dur))
            t += dur
        voice_beats[cur_voice] = t

    # S1: Key, meter, tempo, and 4-act section markers
    allowed_canon = [_canonical_key(k) for k in track_contract["allowedKeys"]]
    bpm_lo, bpm_hi = track_contract["bpmRange"]
    req_sections = set(defaults.get("requiredSections", ["Intro", "Build", "Climax", "Coda"]))
    s1_reasons: list[str] = []
    if not key_val or key_val not in allowed_canon:
        s1_reasons.append(f"K:{key_val} not in {allowed_canon}")
    if not meter_val:
        s1_reasons.append("missing M: meter")
    if tempo_bpm is None or not (bpm_lo <= tempo_bpm <= bpm_hi):
        s1_reasons.append(f"Q:{tempo_bpm} outside [{bpm_lo}, {bpm_hi}]")
    missing_sec = sorted(req_sections - found_sections)
    if missing_sec:
        s1_reasons.append(f"missing section markers {missing_sec}")
    s1_ok = len(s1_reasons) == 0

    # S2: Motif recurrence (>= 3) with non-verbatim variation (4-note / 3-interval melodic cells)
    primary_notes = voices.get("1") or (next(iter(voices.values())) if voices else [])
    pitches = [n[1] for n in primary_notes]
    intervals = [pitches[i + 1] - pitches[i] for i in range(len(pitches) - 1)]
    motif_len = 3
    best_motif_count = 0
    best_verbatim_ratio = 1.0
    if len(intervals) >= motif_len:
        counts: dict[tuple[int, ...], list[int]] = {}
        for i in range(len(intervals) - motif_len + 1):
            pat = tuple(intervals[i : i + motif_len])
            if len(set(pat)) == 1 and pat[0] == 0:
                continue
            counts.setdefault(pat, []).append(i)
        for pat, idxs in counts.items():
            # Non-overlapping occurrences
            non_ov: list[int] = []
            for idx in idxs:
                if not non_ov or idx >= non_ov[-1] + motif_len:
                    non_ov.append(idx)
            if len(non_ov) > best_motif_count:
                best_motif_count = len(non_ov)
                # Check how many occurrences are verbatim pitch+rhythm copies vs transposed/varied
                sigs = [
                    tuple((pitches[j], round(primary_notes[j][2], 3)) for j in range(pos, pos + motif_len + 1))
                    for pos in non_ov
                ]
                most_common = max(sigs.count(s) for s in set(sigs))
                best_verbatim_ratio = most_common / float(len(sigs))

    min_recur = int(defaults.get("minMotifRecurrences", 3))
    max_verb = float(defaults.get("maxVerbatimCopyRatio", 0.85))
    s2_reasons: list[str] = []
    if best_motif_count < min_recur:
        s2_reasons.append(f"motif recurrences={best_motif_count} < {min_recur}")
    if best_motif_count >= min_recur and best_verbatim_ratio > max_verb:
        s2_reasons.append(f"verbatim copy ratio={best_verbatim_ratio:.2f} > {max_verb:.2f} (needs variation)")
    s2_ok = len(s2_reasons) == 0

    # S3: Contrary + oblique voice-leading ratio (>= 0.35) when multi-voice polyphony exists
    voice_ids = [vid for vid, notes in voices.items() if len(notes) >= 4]
    contrary_oblique = 0
    motion_steps = 0
    if len(voice_ids) >= 2:
        v1 = voices[voice_ids[0]]
        v2 = voices[voice_ids[1]]
        # Sample simultaneous note changes at v1 onset beats
        def _pitch_at(notes: list[tuple[float, int, float]], beat: float) -> int | None:
            cand = None
            for nt, mp, _ in notes:
                if nt <= beat + 1e-4:
                    cand = mp
                else:
                    break
            return cand

        prev_pair: tuple[int, int] | None = None
        for bt, p1, _ in v1:
            p2 = _pitch_at(v2, bt)
            if p2 is None:
                continue
            if prev_pair is not None:
                d1 = p1 - prev_pair[0]
                d2 = p2 - prev_pair[1]
                if d1 != 0 or d2 != 0:
                    motion_steps += 1
                    if (d1 * d2 < 0) or (d1 == 0) or (d2 == 0):
                        contrary_oblique += 1
            prev_pair = (p1, p2)

    co_ratio = (contrary_oblique / float(motion_steps)) if motion_steps > 0 else None
    min_co = float(defaults.get("minContraryObliqueRatio", 0.35))
    s3_reasons: list[str] = []
    if len(voice_ids) >= 2:
        if co_ratio is None or co_ratio < min_co:
            s3_reasons.append(f"contrary+oblique={co_ratio} < {min_co:.2f}")
    s3_ok = len(s3_reasons) == 0

    return {
        "score": str(score_path),
        "key": key_val,
        "meter": meter_val,
        "tempo_bpm": tempo_bpm,
        "sections_found": sorted(found_sections),
        "voice_count": len(voice_ids),
        "motif_recurrences": best_motif_count,
        "verbatim_copy_ratio": _clean_num(best_verbatim_ratio, 3),
        "contrary_oblique_ratio": _clean_num(co_ratio, 3) if co_ratio is not None else None,
        "s1_ok": s1_ok,
        "s2_ok": s2_ok,
        "s3_ok": s3_ok,
        "reasons": s1_reasons + s2_reasons + s3_reasons,
    }


def _guide_chroma_correlation(target_blocks: list[list[float]], guide_path: pathlib.Path) -> float:
    guide_mono = _decode_pcm_f32(guide_path, sr=16000, channels=1)
    guide_spec, _ = _compute_stft_mag(guide_mono, sr=16000, n_fft=4096, hop_s=0.5)
    guide_feat = _extract_features(guide_spec, guide_mono, sr=16000, n_fft=4096)
    guide_blocks = _block_average_normalize(guide_feat["chroma"], frames_per_block=4)
    n = min(len(target_blocks), len(guide_blocks))
    if n < 2:
        return 0.0
    flat_t = [v for row in target_blocks[:n] for v in row]
    flat_g = [v for row in guide_blocks[:n] for v in row]
    return _pearson(flat_t, flat_g)


def _pct(vals: list[float], p: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals); pos = (len(s) - 1) * (p / 100.0); lo = int(pos)
    return s[lo] + (s[min(len(s) - 1, lo + 1)] - s[lo]) * (pos - lo)


def _compute_anti_beeper_physical(mono_bytes: bytes, sr: int, cfg: dict[str, Any]) -> dict[str, float]:
    """Gate A6 (O3): 1-second frame pure-oscillator / electronic-beeper physical detector."""
    n_fft, df = 1024, sr / 1024.0
    lo_hz, hi_hz = map(float, cfg.get("bandHz", (1000.0, 6000.0)))
    act_db = float(cfg.get("activeFrameMinDbfs", -42.0))
    iso_th, sfm_th, cv_th = float(cfg.get("isoPeakDb", 20.0)), float(cfg.get("isoSfmMax", 0.035)), float(cfg.get("isoSustainCvMax", 0.24))
    pt_db, pt_sfm = float(cfg.get("pureTonePeakDb", 28.0)), float(cfg.get("pureToneSfmMax", 0.012))
    n_bins = n_fft // 2 + 1
    k16 = [k for k in range(1, n_bins) if lo_hz <= k * df <= hi_hz]
    k_all = [k for k in range(1, n_bins) if 80.0 <= k * df <= 6000.0]
    z_all = [13.0 * math.atan(0.00076 * k * df) + 3.5 * math.atan((k * df / 7500.0) ** 2) for k in k_all]
    gz_all = [1.0 if z <= 15.8 else 0.15 * math.exp(0.42 * (z - 15.8)) + 0.85 for z in z_all]
    iso_vals: list[float] = []; sfm_vals: list[float] = []; cv_vals: list[float] = []; sharp_vals: list[float] = []; hits = 0

    def _record(psd: Any, sub_e: Any) -> None:
        nonlocal hits
        if np is not None and isinstance(psd, np.ndarray):
            p16 = psd[k16]; pk = int(np.argmax(p16))
            nbr = np.concatenate([p16[max(0, pk - 16) : max(0, pk - 2)], p16[min(len(p16), pk + 3) : min(len(p16), pk + 17)]])
            iso_db = 10.0 * math.log10(float(p16[pk]) / (float(np.median(nbr)) + 1e-24))
            sfm = float(np.exp(np.mean(np.log(p16))) / np.mean(p16))
            cv = float(np.std(sub_e) / (np.mean(sub_e) + 1e-12))
            ns = psd[k_all] ** 0.23
            sh = 0.11 * float(np.sum(ns * np.asarray(gz_all) * np.asarray(z_all))) / (float(np.sum(ns)) + 1e-12)
        else:
            p16 = [psd[b] for b in k16]; pk = max(range(len(p16)), key=p16.__getitem__)
            nbr = sorted(p16[max(0, pk - 16) : max(0, pk - 2)] + p16[min(len(p16), pk + 3) : min(len(p16), pk + 17)])
            iso_db = 10.0 * math.log10(p16[pk] / ((nbr[len(nbr) // 2] if nbr else 1e-24) + 1e-24))
            sfm = math.exp(sum(math.log(v) for v in p16) / len(p16)) / (sum(p16) / len(p16))
            me = sum(sub_e) / len(sub_e)
            cv = math.sqrt(sum((v - me) ** 2 for v in sub_e) / len(sub_e)) / (me + 1e-12)
            ns = [psd[b] ** 0.23 for b in k_all]
            sh = 0.11 * sum(n * g * z for n, g, z in zip(ns, gz_all, z_all)) / (sum(ns) + 1e-12)
        iso_vals.append(iso_db); sfm_vals.append(sfm); cv_vals.append(cv); sharp_vals.append(sh)
        if (iso_db >= iso_th and sfm <= sfm_th and cv <= cv_th) or (iso_db >= pt_db and sfm <= pt_sfm):
            hits += 1

    if np is not None:
        x = np.frombuffer(mono_bytes, dtype="<f4").astype(np.float64); n_sec = int(x.shape[0]) // sr
        if n_sec >= 1:
            frames = x[: n_sec * sr].reshape(n_sec, sr)
            act = (20.0 * np.log10(np.sqrt(np.mean(frames * frames, axis=1) + 1e-18))) > act_db
            win, sub_idx = np.hanning(n_fft), np.arange(n_fft)[None, :] + (np.arange(16) * ((sr - n_fft) // 15))[:, None]
            for i in range(n_sec):
                if act[i]:
                    pw = np.abs(np.fft.rfft(frames[i][sub_idx] * win[None, :], axis=1)) ** 2 + 1e-24
                    _record(np.mean(pw, axis=0), np.sqrt(np.sum(pw[:, k16], axis=1)))
    else:
        arr = array.array("f"); arr.frombytes(mono_bytes)
        if sys.byteorder == "big":
            arr.byteswap()
        act_secs = [s for s in range(len(arr) // sr) if 20.0 * math.log10(math.sqrt(sum(v * v for v in arr[s * sr : (s + 1) * sr : 4]) / (sr // 4) + 1e-18)) > act_db]
        if len(act_secs) > 36:
            act_secs = [act_secs[int(round(i * (len(act_secs) - 1) / 35.0))] for i in range(36)]
        win_l = [0.5 * (1.0 - math.cos(math.tau * i / (n_fft - 1))) for i in range(n_fft)]
        rev = [int(f"{i:010b}"[::-1], 2) for i in range(n_fft)]
        roots = [complex(math.cos(math.tau * i / n_fft), -math.sin(math.tau * i / n_fft)) for i in range(n_fft // 2)]
        hop = (sr - n_fft) // 7
        for s in act_secs:
            psd, sub_e = [0.0] * n_bins, []
            for ks in range(8):
                o = s * sr + ks * hop
                mag = _pure_fft_mag([arr[o + j] * win_l[j] for j in range(n_fft)], rev, roots)
                for b in range(n_bins):
                    psd[b] += mag[b] * mag[b] + 1e-24
                sub_e.append(math.sqrt(sum(mag[b] * mag[b] for b in k16) + 1e-24))
            _record([v / 8.0 for v in psd], sub_e)

    return {
        "beeper_frame_pct": 100.0 * hits / max(1, len(iso_vals)),
        "iso_peak_p90_db": _pct(iso_vals, 90.0),
        "sfm_1_6k_med": _pct(sfm_vals, 50.0),
        "sustain_cv_med": _pct(cv_vals, 50.0),
        "sharpness_p90": _pct(sharp_vals, 90.0),
    }


def _find_audiobox_python() -> str | None:
    env_py = os.environ.get("AUDIOBOX_PYTHON")
    if env_py and pathlib.Path(env_py).is_file():
        return env_py
    uv_root = pathlib.Path.home() / ".cache" / "uv" / "environments-v2"
    if uv_root.is_dir():
        for cand in sorted(uv_root.glob("*/*/bin/python"), key=lambda p: p.stat().st_mtime, reverse=True):
            sp = cand.parent.parent
            if any(sp.glob("lib/python*/site-packages/audiobox_aesthetics")) and any(sp.glob("lib/python*/site-packages/requests")):
                return str(cand)
    return None


def _run_audiobox_offline(paths: list[pathlib.Path]) -> tuple[dict[str, dict[str, float]] | None, str | None]:
    """Run offline Meta Audiobox Aesthetics (HF_HUB_OFFLINE=1); fail-closed if unavailable."""
    try:
        os.environ["HF_HUB_OFFLINE"] = "1"
        import torch, audiobox_aesthetics.infer as inf  # type: ignore[import-not-found]
        pred, out = inf.initialize_predictor(), {}
        for p in paths:
            raw = _decode_pcm_f32(p, sr=16000, channels=1)
            arr = np.frombuffer(raw, dtype="<f4").copy() if np is not None else array.array("f", raw)
            r = pred.forward([{"path": torch.tensor(arr, dtype=torch.float32).unsqueeze(0), "sample_rate": 16000}])[0]
            out[str(p)] = {k: round(float(r[k]), 3) for k in ("CE", "CU", "PC", "PQ")}
        return out, None
    except Exception:
        pass
    py_bin = _find_audiobox_python()
    if not py_bin:
        return None, "offline Meta Audiobox Aesthetics runtime not found (set AUDIOBOX_PYTHON)"
    helper = (
        "import json,os,subprocess,sys,numpy as np,torch;os.environ['HF_HUB_OFFLINE']='1';"
        "from audiobox_aesthetics.infer import initialize_predictor;ff=sys.argv[1];pr=initialize_predictor();o={}\n"
        "for p in sys.argv[2:]:\n"
        " raw=subprocess.check_output([ff,'-nostdin','-v','error','-i',p,'-ac','1','-ar','16000','-f','f32le','pipe:1'])\n"
        " r=pr.forward([{'path':torch.from_numpy(np.frombuffer(raw,dtype='<f4').copy()).unsqueeze(0),'sample_rate':16000}])[0]\n"
        " o[p]={k:round(float(r[k]),3) for k in ('CE','CU','PC','PQ')}\nprint(json.dumps(o))"
    )
    res = subprocess.run([py_bin, "-c", helper, FFMPEG_BIN, *[str(p) for p in paths]], capture_output=True, text=True, env={**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1"})
    if res.returncode != 0:
        return None, f"offline Audiobox Aesthetics failed (rc={res.returncode})"
    try:
        return json.loads(res.stdout.strip().splitlines()[-1]), None
    except Exception as exc:
        return None, f"offline Audiobox Aesthetics parse error: {exc}"


def _find_ced_model() -> pathlib.Path | None:
    ced_env = os.environ.get("CED_MODEL")
    if ced_env and pathlib.Path(ced_env).is_file():
        return pathlib.Path(ced_env)
    return next(iter(sorted((pathlib.Path.home() / ".cache/audiocpp").glob("*ced*.gguf"))), None)


def _run_ced_audioset(paths: list[pathlib.Path], cfg: dict[str, Any]) -> tuple[dict[str, dict[str, float]] | None, str | None]:
    """Run local CED-Small AudioSet GGUF tagging on the middle/climax window (30..90s)."""
    ced_model, cli_bin = _find_ced_model(), pathlib.Path.home() / ".cache/audiocpp/audiocpp_cli"
    if not ced_model or not cli_bin.is_file():
        return None, "CED AudioSet GGUF model or audiocpp_cli not present on disk"
    start_s, dur_s, top_k = str(cfg.get("windowStartS", 30)), str(cfg.get("windowDurationS", 60)), str(cfg.get("topK", 30))
    out: dict[str, dict[str, float]] = {}
    with tempfile.TemporaryDirectory(prefix="ced-audit-") as td:
        for p in paths:
            wav = pathlib.Path(td) / f"{p.stem}.wav"
            subprocess.run([FFMPEG_BIN, "-y", "-nostdin", "-v", "error", "-ss", start_s, "-t", dur_s, "-i", str(p), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav)], check=True)
            r = subprocess.run([str(cli_bin), "--task", "cls", "--family", "ced", "--model", str(ced_model), "--threads", "8", "--audio", str(wav), "--request-option", f"top_k={top_k}"], capture_output=True, text=True)
            line = next((ln for ln in r.stdout.splitlines() if ln.startswith("custom_schema_output=")), "") if r.returncode == 0 else ""
            if not line:
                return None, f"CED AudioSet failed on {p.name} (rc={r.returncode})"
            out[str(p)] = {x["label"]: round(float(x["score"]), 4) for x in json.loads(line.split("=", 1)[1])["data"]["scores"]}
    return out, None


def audit_track_masterwork(
    path: pathlib.Path,
    track_contract: dict[str, Any],
    sig_params: dict[str, Any],
    sym_defaults: dict[str, Any],
    score_path: pathlib.Path | None = None,
    guide_path: pathlib.Path | None = None,
    anti_beeper_cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    track_id = track_contract["id"]
    gates = track_contract["gates"]
    mono_sr = int(sig_params.get("monoSampleRateHz", 16000))
    stereo_sr = int(sig_params.get("stereoSampleRateHz", 48000))
    n_fft = int(sig_params.get("stftWindowSize", 4096))
    hop_s = float(sig_params.get("stftHopSeconds", 0.5))
    block_s = float(sig_params.get("blockSeconds", 2.0))
    frames_per_block = max(1, int(round(block_s / hop_s)))
    foote_l = int(sig_params.get("footeHalfWidthBlocks", 8))
    short_lag_blocks = max(1, int(round(float(sig_params.get("shortLagSeconds", 4.0)) / block_s)))
    long_lag_blocks = max(2, int(round(float(sig_params.get("longLagMinSeconds", 16.0)) / block_s)))

    lufs, lra_lu, peak_dbfs = _probe_ebur128(path)
    mono_bytes = _decode_pcm_f32(path, sr=mono_sr, channels=1)
    stereo_bytes = _decode_pcm_f32(path, sr=stereo_sr, channels=2)

    spec, dur_s = _compute_stft_mag(mono_bytes, sr=mono_sr, n_fft=n_fft, hop_s=hop_s)
    feat = _extract_features(spec, mono_bytes, sr=mono_sr, n_fft=n_fft)
    stereo = _stereo_and_quarters(stereo_bytes, sr=stereo_sr)

    # A1: Macro-form chroma novelty (Foote L=8 @ 2s/block = 16s kernel)
    chroma_blocks = _block_average_normalize(feat["chroma"], frames_per_block)
    chroma_ssm = _cosine_ssm(chroma_blocks)
    chroma_nov, chroma_bounds, _ = _foote_novelty(chroma_ssm, half_width=foote_l)
    a1_cfg = gates["A1"]
    a1_reasons: list[str] = []
    if chroma_nov < float(a1_cfg["minChromaNovelty"]):
        a1_reasons.append(f"A1 chroma_novelty={chroma_nov:.4f} < {a1_cfg['minChromaNovelty']:.4f}")
    if chroma_bounds < int(a1_cfg["minChromaBounds"]):
        a1_reasons.append(f"A1 chroma_bounds={chroma_bounds} < {a1_cfg['minChromaBounds']}")
    a1_ok = len(a1_reasons) == 0

    # A2: Anti-loop timbral development (short-lag 4s minus long-lag >=16s drift)
    timbre_blocks = _block_average_normalize(feat["timbre"], frames_per_block)
    timbre_ssm = _cosine_ssm(timbre_blocks)
    short_ssm, long_ssm, timbre_drift = _ssm_lag_metrics(
        timbre_ssm, short_lag=short_lag_blocks, long_lag_min=long_lag_blocks
    )
    a2_cfg = gates["A2"]
    a2_reasons: list[str] = []
    if timbre_drift < float(a2_cfg["minTimbreDrift"]):
        a2_reasons.append(f"A2 timbre_drift={timbre_drift:.4f} < {a2_cfg['minTimbreDrift']:.4f}")
    if long_ssm > float(a2_cfg["maxLongLagSsm"]):
        a2_reasons.append(f"A2 long_lag_ssm={long_ssm:.4f} > {a2_cfg['maxLongLagSsm']:.4f}")
    a2_ok = len(a2_reasons) == 0

    # A3: Key/Mode Lock & Chew 3D Spiral Array Strain Trajectory
    key_info = _detect_key_ks(feat["chroma"], track_contract["allowedKeys"])
    strain = _chew_spiral_strain(feat["chroma"])
    a3_cfg = gates["A3"]
    a3_reasons: list[str] = []
    if not key_info["key_in_allowed"]:
        a3_reasons.append(
            f"A3 key={key_info['detected_key']} ({key_info['detected_key_corr']:.3f}) "
            f"not in {track_contract['allowedKeys']}"
        )
    elif key_info["detected_key_corr"] < float(a3_cfg["minKeyCorr"]):
        a3_reasons.append(f"A3 key_corr={key_info['detected_key_corr']:.3f} < {a3_cfg['minKeyCorr']:.2f}")
    if strain["strain_max"] < float(a3_cfg["minStrainMax"]):
        a3_reasons.append(f"A3 strain_max={strain['strain_max']:.3f} < {a3_cfg['minStrainMax']:.2f}")
    if a3_cfg.get("requireClimaxStrainAboveOpening", True):
        if strain["climax_strain_p90"] <= strain["q1_strain_mean"]:
            a3_reasons.append(
                f"A3 climax_strain_p90={strain['climax_strain_p90']:.3f} <= q1_strain={strain['q1_strain_mean']:.3f}"
            )
    a3_ok = len(a3_reasons) == 0

    # A4: Physical Spectral Weight & FitzGerald HPSS HPR
    a4_cfg = gates["A4"]
    a4_reasons: list[str] = []
    if feat["sub_bass_pct"] < float(a4_cfg["minSubBassPct"]):
        a4_reasons.append(f"A4 sub_bass={feat['sub_bass_pct']:.2f}% < {a4_cfg['minSubBassPct']:.1f}%")
    if feat["hpr_db"] < float(a4_cfg["minHprDb"]):
        a4_reasons.append(f"A4 hpr={feat['hpr_db']:+.2f} dB < {a4_cfg['minHprDb']:+.1f} dB")
    a4_ok = len(a4_reasons) == 0

    # A5: 4-Act Dynamic Shape & Stereo Field
    a5_cfg = gates["A5"]
    q_rms = stereo["q_rms_db"]
    arc_span = stereo["arc_span_db"]
    side_mid = stereo["side_mid_db"]
    a5_reasons: list[str] = []
    if arc_span < float(a5_cfg["minArcDb"]):
        a5_reasons.append(f"A5 arc_span={arc_span:.2f} dB < {a5_cfg['minArcDb']:.1f} dB")
    if a5_cfg.get("requireQuietOpening", True):
        margin = float(a5_cfg.get("quietOpeningMarginDb", 3.5))
        peak_late = max(q_rms[2], q_rms[3])
        if q_rms[0] > peak_late - margin:
            a5_reasons.append(
                f"A5 quiet_opening Q1={q_rms[0]:.2f} > max(Q3,Q4)-{margin:.1f} ({peak_late - margin:.2f} dBFS)"
            )
    if not (math.isfinite(lra_lu) and lra_lu >= float(a5_cfg["minLraLu"])):
        a5_reasons.append(f"A5 lra={lra_lu:.2f} LU < {a5_cfg['minLraLu']:.1f} LU")
    if side_mid < float(a5_cfg["minSideMidDb"]):
        a5_reasons.append(f"A5 side_mid={side_mid:.2f} dB < {a5_cfg['minSideMidDb']:.1f} dB")
    a5_ok = len(a5_reasons) == 0

    # A6: Anti-Beeper Physical Gate (O3: 1-6 kHz pure-oscillator, sharpness & stereo coherence)
    phys_cfg = (anti_beeper_cfg or {}).get("physical", {})
    track_class = str(track_contract.get("trackClass", "acoustic"))
    a6_feat = _compute_anti_beeper_physical(mono_bytes, sr=mono_sr, cfg=phys_cfg)
    max_sharp = float(phys_cfg.get("maxSharpnessP90Acoustic", 1.45) if track_class == "acoustic" else phys_cfg.get("maxSharpnessP90Other", 1.65))
    a6_reasons: list[str] = []
    if a6_feat["beeper_frame_pct"] > float(phys_cfg.get("maxBeeperFramePct", 18.0)):
        a6_reasons.append(f"A6 beeper_frames={a6_feat['beeper_frame_pct']:.1f}% > {phys_cfg.get('maxBeeperFramePct', 18.0):.1f}%")
    if a6_feat["sfm_1_6k_med"] < float(phys_cfg.get("minSfm1to6k", 0.008)):
        a6_reasons.append(f"A6 sfm_1_6k={a6_feat['sfm_1_6k_med']:.4f} < {phys_cfg.get('minSfm1to6k', 0.008):.4f}")
    if a6_feat["sharpness_p90"] > max_sharp:
        a6_reasons.append(f"A6 sharpness_p90={a6_feat['sharpness_p90']:.3f} > {max_sharp:.2f} ({track_class})")
    if stereo["lr_corr"] < float(phys_cfg.get("minLrCorr", 0.25)) or side_mid > float(phys_cfg.get("maxSideMidDb", -2.0)):
        a6_reasons.append(f"A6 stereo_coherence lr_corr={stereo['lr_corr']:+.3f} S/M={side_mid:+.2f} dB")
    a6_ok = len(a6_reasons) == 0

    sym_report = None
    sym_ok = True
    if score_path is not None:
        sym_report = audit_abc_score(score_path, track_contract, sym_defaults)
        sym_ok = sym_report["s1_ok"] and sym_report["s2_ok"] and sym_report["s3_ok"]

    guide_corr = None
    guide_ok = True
    guide_reasons: list[str] = []
    if guide_path is not None:
        guide_corr = _guide_chroma_correlation(chroma_blocks, guide_path)
        min_g = float(sym_defaults.get("minGuideChromaCorr", 0.65))
        if guide_corr < min_g:
            guide_ok = False
            guide_reasons.append(f"guide_chroma_corr={guide_corr:.3f} < {min_g:.2f}")

    all_ok = a1_ok and a2_ok and a3_ok and a4_ok and a5_ok and a6_ok and sym_ok and guide_ok
    reasons = a1_reasons + a2_reasons + a3_reasons + a4_reasons + a5_reasons + a6_reasons + guide_reasons
    if sym_report:
        reasons.extend(sym_report["reasons"])

    return {
        "id": track_id,
        "trackClass": track_class,
        "track": path.name,
        "dur_s": _clean_num(dur_s, 1),
        "lufs": _clean_num(lufs, 2),
        "lra_lu": _clean_num(lra_lu, 2),
        "peak_dbfs": _clean_num(peak_dbfs, 2),
        "chroma_novelty": _clean_num(chroma_nov, 4),
        "chroma_bounds": chroma_bounds,
        "timbre_short_ssm": _clean_num(short_ssm, 4),
        "timbre_long_ssm": _clean_num(long_ssm, 4),
        "timbre_drift": _clean_num(timbre_drift, 4),
        "detected_key": key_info["detected_key"],
        "detected_key_corr": _clean_num(key_info["detected_key_corr"], 3),
        "key_in_allowed": key_info["key_in_allowed"],
        "allowed_keys": track_contract["allowedKeys"],
        "strain_max": _clean_num(strain["strain_max"], 3),
        "strain_mean": _clean_num(strain["strain_mean"], 3),
        "q1_strain_mean": _clean_num(strain["q1_strain_mean"], 3),
        "climax_strain_p90": _clean_num(strain["climax_strain_p90"], 3),
        "sub_bass_pct": _clean_num(feat["sub_bass_pct"], 2),
        "upper_air_pct": _clean_num(feat["upper_air_pct"], 2),
        "hpr_db": _clean_num(feat["hpr_db"], 2),
        "q_rms_db": [_clean_num(v, 2) for v in q_rms],
        "arc_span_db": _clean_num(arc_span, 2),
        "side_mid_db": _clean_num(side_mid, 2),
        "lr_corr": _clean_num(stereo["lr_corr"], 3),
        "anti_beeper": {k: _clean_num(v, 4) for k, v in a6_feat.items()},
        "a1_ok": a1_ok,
        "a2_ok": a2_ok,
        "a3_ok": a3_ok,
        "a4_ok": a4_ok,
        "a5_ok": a5_ok,
        "a6_ok": a6_ok,
        "symbolic": sym_report,
        "guide_chroma_corr": _clean_num(guide_corr, 3) if guide_corr is not None else None,
        "guide_ok": guide_ok,
        "ok": all_ok,
        "reasons": reasons,
    }


def _worker_audit(args_tuple: tuple[Any, ...]) -> dict[str, Any]:
    return audit_track_masterwork(*args_tuple)


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Council-Ratified Musicology MIR Masterwork Oracle (A1-A5 + optional Symbolic S1-S3)."
    )
    ap.add_argument("--dir", default=str(DEFAULT_TRACKS_DIR), help="Directory containing .ogg concert tracks")
    ap.add_argument("--track", default="", help="Optional single track file or track ID to audit")
    ap.add_argument("--contract", default=str(DEFAULT_CONTRACT), help="Path to music-masterwork-contracts.v1.json")
    ap.add_argument("--score", default="", help="Optional ABC score file to audit (S1-S3; requires single --track)")
    ap.add_argument("--guide", default="", help="Optional guide WAV/OGG file for chroma conformance (requires --track)")
    ap.add_argument("--strict", action="store_true", help="Exit non-zero if any audited track fails A1-A6/O1/S1-S3")
    ap.add_argument("--with-neural", action="store_true", help="Run offline Meta Audiobox Aesthetics gate O1 (fail-closed UNVERIFIED if unavailable)")
    ap.add_argument("--with-audioset", action="store_true", help="Run local CED AudioSet GGUF tagging if present on disk (fail-closed UNVERIFIED if missing)")
    ap.add_argument("--json", action="store_true", help="Emit strict RFC 8259 JSON report")
    args = ap.parse_args()

    t0 = time.monotonic()
    contract_data = json.loads(pathlib.Path(args.contract).read_text(encoding="utf-8"))
    sig_params = contract_data["signalParams"]
    sym_defaults = contract_data["symbolicDefaults"]
    ab_cfg = contract_data.get("antiBeeperGate", {})
    tracks_map: dict[str, dict[str, Any]] = contract_data["tracks"]

    tracks_dir = pathlib.Path(args.dir)
    score_path = pathlib.Path(args.score) if args.score else None
    guide_path = pathlib.Path(args.guide) if args.guide else None

    jobs: list[tuple[Any, ...]] = []
    if args.track:
        p = pathlib.Path(args.track)
        if not p.is_file():
            tid = args.track.removesuffix(".ogg")
            p = tracks_dir / f"{tid}.ogg"
        else:
            tid = p.stem
        if tid not in tracks_map:
            print(f"[audit-music-masterwork] Unknown track ID {tid!r} in contract", file=sys.stderr)
            return 2
        if not p.is_file():
            print(f"[audit-music-masterwork] Track file not found: {p}", file=sys.stderr)
            return 2
        jobs.append((p, tracks_map[tid], sig_params, sym_defaults, score_path, guide_path, ab_cfg))
    else:
        for tid in sorted(tracks_map.keys()):
            tc = tracks_map[tid]
            p = tracks_dir / tc["filename"]
            if not p.is_file():
                print(f"[audit-music-masterwork] Missing track file: {p}", file=sys.stderr)
                return 2
            jobs.append((p, tc, sig_params, sym_defaults, None, None, ab_cfg))

    if len(jobs) > 1:
        max_workers = min(len(jobs), 9)
        with ProcessPoolExecutor(max_workers=max_workers) as pool:
            rows = list(pool.map(_worker_audit, jobs))
    else:
        rows = [_worker_audit(jobs[0])]

    if args.with_neural:
        ab_scores, ab_err = _run_audiobox_offline([j[0] for j in jobs])
        o1_cfg = ab_cfg.get("audiobox", {})
        min_pc, min_pq = float(o1_cfg.get("minPC", 4.95)), float(o1_cfg.get("minPQ_sanity", 7.3))
        for j, r in zip(jobs, rows):
            if ab_scores is None:
                r.update({"neural_status": "UNVERIFIED", "audiobox": None, "o1_ok": False, "ok": False})
                r["reasons"].append(f"O1 UNVERIFIED: {ab_err}")
                continue
            sc = ab_scores[str(j[0])]
            min_ce = float(o1_cfg.get("minCE_acoustic", 7.1) if r["trackClass"] == "acoustic" else o1_cfg.get("minCE_other", 6.95))
            o1_r = ([f"O1 PC={sc['PC']:.3f} < {min_pc:.2f}"] if sc["PC"] < min_pc else []) + ([f"O1 CE={sc['CE']:.3f} < {min_ce:.2f}"] if sc["CE"] < min_ce else [])
            r.update({"neural_status": "VERIFIED", "audiobox": {**sc, "pq_sanity_ok": sc["PQ"] >= min_pq}, "o1_ok": not o1_r, "ok": r["ok"] and not o1_r})
            r["reasons"].extend(o1_r)

    run_ced = bool(args.with_audioset) or (bool(args.with_neural) and _find_ced_model() is not None)
    if run_ced:
        as_cfg = ab_cfg.get("audioset", {})
        ced_out, ced_err = _run_ced_audioset([j[0] for j in jobs], as_cfg)
        veto_set = set(as_cfg.get("vetoLabels", ("Electronic organ", "Hammond organ", "Chiptune", "Music box", "Video game music")))
        pos_map = as_cfg.get("positiveLabelsByClass", {})
        max_vsum, max_v1, min_ev = float(as_cfg.get("maxVetoSum", 0.06)), float(as_cfg.get("maxSingleVeto", 0.04)), float(as_cfg.get("minClassEvidence", 0.04))
        for j, r in zip(jobs, rows):
            if ced_out is None:
                r.update({"audioset_status": "UNVERIFIED", "audioset": None, "o2_ok": False, "ok": False})
                r["reasons"].append(f"O2 UNVERIFIED: {ced_err}")
                continue
            sc = ced_out[str(j[0])]
            vhits = {k: sc[k] for k in veto_set if k in sc}
            vsum, vmax = round(sum(vhits.values()), 4), round(max(vhits.values(), default=0.0), 4)
            pos_sum = round(sum(v for k, v in sc.items() if k in set(pos_map.get(r["trackClass"], ()))), 4)
            o2_r = ([f"O2 veto_sum={vsum:.3f} > {max_vsum:.2f}"] if vsum > max_vsum else []) + ([f"O2 max_veto={vmax:.3f} > {max_v1:.2f}"] if vmax > max_v1 else []) + ([f"O2 class_ev={pos_sum - vsum:+.3f} < {min_ev:.2f}"] if pos_sum - vsum < min_ev else [])
            r.update({"audioset_status": "VERIFIED", "audioset": {"veto_sum": vsum, "veto_hits": vhits, "class_evidence": pos_sum, "top5": list(sc.items())[:5]}, "o2_ok": not o2_r, "ok": r["ok"] and not o2_r})
            r["reasons"].extend(o2_r)

    elapsed = round(time.monotonic() - t0, 2)
    passed = sum(1 for r in rows if r["ok"])
    all_ok = passed == len(rows)

    report = {
        "schemaVersion": contract_data.get("schemaVersion", "1.0.0"),
        "antiBeeperGateVersion": ab_cfg.get("version", "music-gate-1"),
        "backend": "numpy" if np is not None else "pure-python",
        "with_neural": bool(args.with_neural),
        "with_audioset": run_ced,
        "elapsed_s": elapsed,
        "passed": passed,
        "total": len(rows),
        "ok": all_ok,
        "tracks": rows,
    }

    if args.json:
        print(json.dumps(report, indent=2, allow_nan=False))
    else:
        n_hdr = ("  PC    CE    PQ  O1" if args.with_neural else "") + ("  Veto  O2" if run_ced else "")
        hdr = (
            f"{'Track':20s} {'Key':7s} {'rKS':>5s} {'NovC':>6s} {'Bnd':>3s} "
            f"{'Drift':>6s} {'LngS':>5s} {'Sub%':>5s} {'HPR':>6s} "
            f"{'Arc':>5s} {'S/M':>6s} {'Beep%':>5s} {'Shp90':>5s} "
            f"{'A1':>2s} {'A2':>2s} {'A3':>2s} {'A4':>2s} {'A5':>2s} {'A6':>2s}{n_hdr} {'ALL':>4s}"
        )
        print(hdr)
        print("-" * len(hdr))
        for r in rows:
            pf = lambda ok: "OK" if ok else "NO"
            verdict = "PASS" if r["ok"] else "FAIL"
            ab = r["anti_beeper"]
            n_col = ""
            if args.with_neural:
                sc = r.get("audiobox")
                n_col += f" {sc['PC']:4.2f} {sc['CE']:5.2f} {sc['PQ']:5.2f} {pf(r['o1_ok']):>2s}" if sc else "  n/a   n/a   n/a UN"
            if run_ced:
                ac = r.get("audioset")
                n_col += f" {ac['veto_sum']:5.3f}  {pf(r['o2_ok']):>2s}" if ac else "   n/a  UN"
            print(
                f"{r['track']:20s} {r['detected_key']:7s} {r['detected_key_corr']:5.3f} "
                f"{r['chroma_novelty']:6.4f} {r['chroma_bounds']:3d} "
                f"{r['timbre_drift']:+6.3f} {r['timbre_long_ssm']:5.3f} "
                f"{r['sub_bass_pct']:5.1f} {r['hpr_db']:+6.2f} "
                f"{r['arc_span_db']:5.2f} {r['side_mid_db']:6.2f} "
                f"{ab['beeper_frame_pct']:5.1f} {ab['sharpness_p90']:5.2f} "
                f"{pf(r['a1_ok']):>2s} {pf(r['a2_ok']):>2s} {pf(r['a3_ok']):>2s} "
                f"{pf(r['a4_ok']):>2s} {pf(r['a5_ok']):>2s} {pf(r['a6_ok']):>2s}{n_col} {verdict:>4s}"
            )
        print("-" * len(hdr))
        print(
            f"[audit-music-masterwork] {passed}/{len(rows)} PASS | "
            f"gate={report['antiBeeperGateVersion']} | backend={report['backend']} | elapsed={elapsed:.2f}s"
        )
        for r in rows:
            if not r["ok"]:
                print(f"  FAIL {r['track']}: {'; '.join(r['reasons'])}", file=sys.stderr)

    return 0 if (all_ok or not args.strict) else 1


if __name__ == "__main__":
    raise SystemExit(main())
