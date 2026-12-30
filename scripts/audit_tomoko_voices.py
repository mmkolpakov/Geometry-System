#!/usr/bin/env python3
"""Deterministic CI Voice Quality & Prosody Oracle (Gates V1 + V2 + V3) for Tomoko's 30 clips.

Default / `--strict` (Gate V1, container & mastering hygiene):
  - 30 canonical .ogg clips ({ru,en,zh-CN} x 10 acts), 0 leftover .mp3, 0 extra files
  - Valid OggS magic header, Opus codec, 48000 Hz, mono (1 ch)
  - Duration in [4.0, 20.0] s, LUFS in [-18.0, -14.5], True Peak <= -1.0 dBFS
  - Edge silence: first 25 ms <= -40.0 dBFS, last 50 ms <= -40.0 dBFS
  - Total voice footprint <= 1,850,000 bytes (40 kbps fullband mono Opus)

`--strict-prosody` (Zero-ML Gates V2 + V3 + V1, < 3s for all 30 clips):
  - V2 (Natural 1.0x Human Cadence, Burst Cap & Pause Hierarchy):
      * Global speech rate (RU [2.80, 6.00] syl/s, EN [2.20, 4.20] syl/s, ZH-CN [2.50, 4.60] char/s)
      * Articulation rate (RU <= 7.20, EN <= 5.30, ZH-CN <= 5.40)
      * Max uninterrupted active-speech burst (without >= 150 ms pause) <= 5.8 s
      * Pause ratio >= 11%
      * Period-boundary pause hierarchy (clips with >= 2 sentences):
        period_pause >= 480 ms AND period_pause >= 0.85 * max_non_period_pause
  - V3 (Warm Female Curator Register & Cross-Act Speaker Identity):
      * F0_med in natural female curator band (RU [195, 265] Hz, EN [195, 265] Hz, ZH-CN [195, 265] Hz)
      * Cross-act F0 consistency per locale: std(F0_med) <= 16.0 Hz, |F0_med - locale_med| <= 30.0 Hz
      * 13-dim log-mel cepstral (MFCC) cosine similarity to locale centroid >= 0.880
"""

from __future__ import annotations

import argparse
import array
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import json
import math
import pathlib
import re
import shutil
import statistics
import subprocess
import sys
import time
from typing import Any

try:
    import numpy as np  # type: ignore[import-not-found]
except ImportError:
    np = None  # type: ignore[assignment]


ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_LEXICON = ROOT / "src" / "data" / "tomoko-stress-lexicon.v1.json"


def _resolve_ffmpeg() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    local_static = ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    return "ffmpeg"


FFMPEG_BIN = _resolve_ffmpeg()
FFPROBE_BIN = shutil.which("ffprobe")

VOICE_LOCALES: tuple[str, ...] = ("ru", "en", "zh-CN")
VOICE_ACTS: tuple[str, ...] = (
    "red-coast",
    "three-suns",
    "surface-sky",
    "droplet-qcd",
    "dark-forest",
    "photoid-time",
    "geometry-cosmos",
    "dimensions",
    "pocket-universe",
    "redemption-time",
)

EXPECTED_CLIP_COUNT = len(VOICE_LOCALES) * len(VOICE_ACTS)
REQUIRED_SAMPLE_RATE = 48000
REQUIRED_CHANNELS = 1
DUR_MIN_S = 4.0
DUR_MAX_S = 20.0
LUFS_MIN = -18.0
LUFS_MAX = -14.5
PEAK_MAX_DBFS = -1.0
LEAD_WINDOW_MS = 25
TAIL_WINDOW_MS = 50
EDGE_RMS_MAX_DBFS = -40.0
MAX_TOTAL_BYTES = 1_850_000

ACTIVE_FRAME_DBFS = -34.0
MIN_PAUSE_MS = 100.0
MIN_BURST_BREAK_MS = 150.0
F0_MIN_SEARCH_HZ = 75.0
F0_MAX_SEARCH_HZ = 380.0
F0_MIN_CORR = 0.45

DEFAULT_PROSODY_THRESHOLDS: dict[str, dict[str, float]] = {
    "ru": {
        "speechRateMin": 2.80,
        "speechRateMax": 6.00,
        "articRateMax": 7.20,
        "maxBurstS": 5.8,
        "minPauseRatio": 0.11,
        "minPeriodPauseMs": 480.0,
        "minPeriodToNonPeriodRatio": 0.85,
        "f0MinHz": 195.0,
        "f0MaxHz": 265.0,
        "f0StdMaxHz": 16.0,
        "f0MaxMedianDevHz": 30.0,
        "minCentroidCosine": 0.880,
    },
    "en": {
        "speechRateMin": 2.20,
        "speechRateMax": 4.20,
        "articRateMax": 5.30,
        "maxBurstS": 5.8,
        "minPauseRatio": 0.11,
        "minPeriodPauseMs": 480.0,
        "minPeriodToNonPeriodRatio": 0.85,
        "f0MinHz": 195.0,
        "f0MaxHz": 265.0,
        "f0StdMaxHz": 16.0,
        "f0MaxMedianDevHz": 30.0,
        "minCentroidCosine": 0.880,
    },
    "zh-CN": {
        "speechRateMin": 2.50,
        "speechRateMax": 4.60,
        "articRateMax": 5.40,
        "maxBurstS": 5.8,
        "minPauseRatio": 0.11,
        "minPeriodPauseMs": 480.0,
        "minPeriodToNonPeriodRatio": 0.85,
        "f0MinHz": 195.0,
        "f0MaxHz": 265.0,
        "f0StdMaxHz": 16.0,
        "f0MaxMedianDevHz": 30.0,
        "minCentroidCosine": 0.880,
    },
}


def _clean_num(val: float | None, digits: int) -> float | None:
    if val is None:
        return None
    return round(val, digits) if math.isfinite(val) else None


def _rms_dbfs(samples: array.array) -> float:
    if not samples:
        return float("nan")
    mean_sq = sum(v * v for v in samples) / len(samples)
    return 20.0 * math.log10(math.sqrt(mean_sq) + 1e-12)


def _load_lexicon_meta(lexicon_path: pathlib.Path) -> tuple[dict[tuple[str, str], dict[str, Any]], dict[str, dict[str, float]]]:
    data = json.loads(lexicon_path.read_text(encoding="utf-8"))
    thresholds = data.get("prosodyThresholds", DEFAULT_PROSODY_THRESHOLDS)
    act_meta: dict[tuple[str, str], dict[str, Any]] = {}
    for act, info in data["acts"].items():
        act_meta[("ru", act)] = {
            "units": int(info["syllableCount"]),
            "sentenceCount": int(info["sentenceCount"]),
            "sentenceUnits": [int(x) for x in info["sentenceSyllables"]],
        }
        for loc, oinfo in (info.get("otherLocales") or {}).items():
            act_meta[(loc, act)] = {
                "units": int(oinfo["units"]),
                "sentenceCount": int(oinfo["sentenceCount"]),
                "sentenceUnits": [int(x) for x in oinfo["sentenceUnits"]],
            }
    return act_meta, thresholds


def _probe_stream(path: pathlib.Path) -> tuple[str | None, int | None, int | None, float | None, str | None]:
    if FFPROBE_BIN:
        try:
            res = subprocess.run(
                [
                    FFPROBE_BIN,
                    "-v",
                    "error",
                    "-select_streams",
                    "a:0",
                    "-show_entries",
                    "stream=codec_name,sample_rate,channels",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "json",
                    str(path),
                ],
                capture_output=True,
                text=True,
                check=True,
            )
            data = json.loads(res.stdout)
            streams = data.get("streams") or []
            if not streams:
                return None, None, None, None, "no audio stream found"
            st = streams[0]
            codec = str(st.get("codec_name") or "").lower()
            sr = int(st["sample_rate"]) if st.get("sample_rate") is not None else None
            ch = int(st["channels"]) if st.get("channels") is not None else None
            dur_raw = (data.get("format") or {}).get("duration")
            dur = float(dur_raw) if dur_raw is not None else None
            return codec, sr, ch, dur, None
        except (subprocess.CalledProcessError, OSError, ValueError, KeyError) as exc:
            return None, None, None, None, f"ffprobe failed: {exc}"

    try:
        res = subprocess.run(
            [FFMPEG_BIN, "-nostdin", "-hide_banner", "-i", str(path)],
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as exc:
        return None, None, None, None, f"ffmpeg probe failed: {exc}"
    info = res.stderr
    m = re.search(r"Audio:\s*([a-z0-9_]+).*?(\d+)\s*Hz,\s*(mono|stereo|\d+\s*channels)", info, re.IGNORECASE)
    if not m:
        return None, None, None, None, "unable to parse audio stream metadata"
    codec = m.group(1).lower()
    sr = int(m.group(2))
    ch_str = m.group(3).lower()
    ch = 1 if ch_str == "mono" else (2 if ch_str == "stereo" else int(ch_str.split()[0]))
    dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", info)
    dur = (
        int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3))
        if dur_m
        else None
    )
    return codec, sr, ch, dur, None


def _hz_to_mel(hz: float) -> float:
    return 2595.0 * math.log10(1.0 + hz / 700.0)


def _mel_to_hz(mel: float) -> float:
    return 700.0 * (10.0 ** (mel / 2595.0) - 1.0)


def _mel_filterbank(n_fft: int, sr: int, n_mels: int = 26, fmin: float = 80.0, fmax: float = 3800.0) -> list[list[tuple[int, float]]]:
    n_bins = n_fft // 2 + 1
    m_lo = _hz_to_mel(fmin)
    m_hi = _hz_to_mel(fmax)
    m_pts = [m_lo + (m_hi - m_lo) * i / (n_mels + 1) for i in range(n_mels + 2)]
    hz_pts = [_mel_to_hz(m) for m in m_pts]
    bin_pts = [int(math.floor((n_fft + 1) * hz / sr)) for hz in hz_pts]
    filters: list[list[tuple[int, float]]] = []
    for m in range(1, n_mels + 1):
        left, center, right = bin_pts[m - 1], bin_pts[m], bin_pts[m + 1]
        weights: list[tuple[int, float]] = []
        for k in range(max(0, left), min(n_bins, right + 1)):
            if left <= k < center and center > left:
                w = (k - left) / float(center - left)
            elif center <= k <= right and right > center:
                w = (right - k) / float(right - center)
            else:
                w = 0.0
            if w > 0.0:
                weights.append((k, w))
        filters.append(weights)
    return filters


def _pure_fft_pow(frame: list[float], reverse: list[int], roots: list[complex]) -> list[float]:
    n = len(frame)
    x = [complex(frame[i], 0.0) for i in reverse]
    half = 1
    while half < n:
        step = n // (2 * half)
        twiddles = roots[::step]
        for base in range(0, n, 2 * half):
            for k, w in enumerate(twiddles):
                idx = base + k
                a = x[idx]
                b = w * x[idx + half]
                x[idx] = a + b
                x[idx + half] = a - b
        half *= 2
    return [abs(x[k]) ** 2 for k in range(n // 2 + 1)]


def _extract_prosody_features(
    samples_48k: Any,
    n_samples_48k: int,
    units: int,
    sentence_count: int,
    sentence_units: list[int],
) -> dict[str, Any]:
    """Zero-ML prosody extraction: pacing, pauses, bursts, F0 median/IQR, and 13-dim MFCC."""
    # Downsample 48 kHz -> 8 kHz (6-sample boxcar) for fast F0, pause, and MFCC extraction
    sr_8k = 8000
    n_8k = n_samples_48k // 6
    if n_8k < 320:
        return {
            "active_span_s": 0.0,
            "speech_rate": 0.0,
            "artic_rate": 0.0,
            "pause_ratio": 0.0,
            "max_burst_s": 0.0,
            "period_pause_ms": None,
            "max_non_period_pause_ms": 0.0,
            "f0_med_hz": None,
            "f0_p25_hz": None,
            "f0_p75_hz": None,
            "f0_p90_hz": None,
            "mfcc_13": [0.0] * 13,
        }

    if np is not None and isinstance(samples_48k, np.ndarray):
        sig_8k = samples_48k[: n_8k * 6].reshape(n_8k, 6).mean(axis=1).astype(np.float64)
        # 10 ms hop, 20 ms window RMS envelope at 8 kHz (win=160, hop=80)
        win_e = 160
        hop_e = 80
        n_ef = 1 + (n_8k - win_e) // hop_e
        e_idx = np.arange(win_e)[None, :] + (np.arange(n_ef) * hop_e)[:, None]
        e_frames = sig_8k[e_idx]
        rms_db = (20.0 * np.log10(np.sqrt(np.mean(e_frames * e_frames, axis=1) + 1e-12))).tolist()

        # Autocorrelation F0 at 8 kHz: 40 ms window (320 samples), 20 ms hop (160 samples)
        f0_vals: list[float] = []
        win_f = 320
        hop_f = 160
        lag_lo = int(sr_8k / F0_MAX_SEARCH_HZ)  # 21
        lag_hi = int(sr_8k / F0_MIN_SEARCH_HZ)  # 106
        n_ff = 1 + (n_8k - win_f) // hop_f
        f_idx = np.arange(win_f)[None, :] + (np.arange(n_ff) * hop_f)[:, None]
        f_mat = sig_8k[f_idx]
        f_mat = f_mat - f_mat.mean(axis=1, keepdims=True)
        f_rms = 20.0 * np.log10(np.sqrt(np.mean(f_mat * f_mat, axis=1) + 1e-12))
        n_pad = 1024
        spec_ac = np.fft.rfft(f_mat, n=n_pad, axis=1)
        ac = np.fft.irfft(spec_ac * np.conj(spec_ac), n=n_pad, axis=1)
        ac0 = ac[:, 0] + 1e-12
        ac_norm = ac[:, : lag_hi + 2] / ac0[:, None]
        for fi in range(n_ff):
            if f_rms[fi] < ACTIVE_FRAME_DBFS:
                continue
            seg = ac_norm[fi, lag_lo : lag_hi + 1]
            best_rel = int(np.argmax(seg))
            best_lag = lag_lo + best_rel
            best_r = float(seg[best_rel])
            if best_r >= F0_MIN_CORR:
                # Parabolic refinement
                y0 = float(ac_norm[fi, best_lag - 1])
                y1 = best_r
                y2 = float(ac_norm[fi, best_lag + 1])
                denom = (y0 - 2.0 * y1 + y2)
                delta = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-9 else 0.0
                delta = max(-0.5, min(0.5, delta))
                f0_vals.append(sr_8k / (best_lag + delta))

        # 13-dim log-mel cepstrum (MFCC) over active 8 kHz frames (256-pt FFT, hop 160)
        n_fft_m = 256
        n_mf = 1 + (n_8k - n_fft_m) // 160
        m_idx = np.arange(n_fft_m)[None, :] + (np.arange(n_mf) * 160)[:, None]
        m_frames = sig_8k[m_idx]
        m_rms = 20.0 * np.log10(np.sqrt(np.mean(m_frames * m_frames, axis=1) + 1e-12))
        active_mask = m_rms >= ACTIVE_FRAME_DBFS
        if np.any(active_mask):
            m_act = m_frames[active_mask] * np.hanning(n_fft_m)[None, :]
            pow_spec = np.mean(np.abs(np.fft.rfft(m_act, axis=1)) ** 2, axis=0).tolist()
        else:
            pow_spec = [1e-12] * (n_fft_m // 2 + 1)
    else:
        # Pure Python fast path: 8 kHz boxcar average via slicing
        s = samples_48k
        sig_8k_list = [
            (s[i] + s[i + 1] + s[i + 2] + s[i + 3] + s[i + 4] + s[i + 5]) * (1.0 / 6.0)
            for i in range(0, n_8k * 6, 6)
        ]
        win_e = 160
        hop_e = 80
        n_ef = 1 + (n_8k - win_e) // hop_e
        rms_db = []
        for fi in range(n_ef):
            s0 = fi * hop_e
            seg = sig_8k_list[s0 : s0 + win_e]
            ms = sum(v * v for v in seg) / win_e
            rms_db.append(20.0 * math.log10(math.sqrt(ms + 1e-12)))

        # Decimate 8 kHz -> 4 kHz for ultra-fast pure-Python F0 (<25 ms/clip)
        sr_4k = 4000
        n_4k = n_8k // 2
        sig_4k = [0.5 * (sig_8k_list[2 * i] + sig_8k_list[2 * i + 1]) for i in range(n_4k)]
        win_f = 160  # 40 ms
        hop_f = 100  # 25 ms
        lag_lo = int(sr_4k / F0_MAX_SEARCH_HZ)  # 10
        lag_hi = int(sr_4k / F0_MIN_SEARCH_HZ)  # 53
        n_ff = 1 + max(0, (n_4k - win_f) // hop_f)
        f0_vals = []
        for fi in range(n_ff):
            s0 = fi * hop_f
            seg = sig_4k[s0 : s0 + win_f]
            mean_v = sum(seg) / win_f
            c = [v - mean_v for v in seg]
            e0 = sum(v * v for v in c)
            if 20.0 * math.log10(math.sqrt(e0 / win_f + 1e-12)) < ACTIVE_FRAME_DBFS:
                continue
            inv_e0 = 1.0 / (e0 + 1e-12)
            ac_vals: list[float] = [0.0] * (lag_hi + 2)
            best_lag = lag_lo
            best_r = -1.0
            for lag in range(lag_lo - 1, lag_hi + 2):
                lim = win_f - lag
                r = sum(c[j] * c[j + lag] for j in range(lim)) * inv_e0
                ac_vals[lag] = r
                if lag_lo <= lag <= lag_hi and r > best_r:
                    best_r = r
                    best_lag = lag
            if best_r >= F0_MIN_CORR:
                y0 = ac_vals[best_lag - 1]
                y1 = best_r
                y2 = ac_vals[best_lag + 1]
                denom = y0 - 2.0 * y1 + y2
                delta = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-9 else 0.0
                delta = max(-0.5, min(0.5, delta))
                f0_vals.append(sr_4k / (best_lag + delta))

        # 256-pt radix-2 FFT at 8 kHz over active frames (stride 320 = 40 ms) for 13-dim MFCC
        n_fft_m = 256
        win_m = [0.5 * (1.0 - math.cos(math.tau * i / (n_fft_m - 1))) for i in range(n_fft_m)]
        reverse_m = [int(f"{i:08b}"[::-1], 2) for i in range(n_fft_m)]
        roots_m = [complex(math.cos(math.tau * i / n_fft_m), -math.sin(math.tau * i / n_fft_m)) for i in range(n_fft_m // 2)]
        pow_acc = [0.0] * (n_fft_m // 2 + 1)
        act_cnt = 0
        for s0 in range(0, n_8k - n_fft_m + 1, 320):
            seg = sig_8k_list[s0 : s0 + n_fft_m]
            ms = sum(v * v for v in seg) / n_fft_m
            if 20.0 * math.log10(math.sqrt(ms + 1e-12)) < ACTIVE_FRAME_DBFS:
                continue
            fr = [seg[i] * win_m[i] for i in range(n_fft_m)]
            ps = _pure_fft_pow(fr, reverse_m, roots_m)
            for k in range(len(pow_acc)):
                pow_acc[k] += ps[k]
            act_cnt += 1
        pow_spec = [v / max(1, act_cnt) for v in pow_acc]

    # Compute 26-band log-mel -> 13-dim DCT-II cepstrum (MFCC)
    fb = _mel_filterbank(256, sr_8k, n_mels=26, fmin=80.0, fmax=3800.0)
    log_mels = [
        math.log(sum(pow_spec[k] * w for k, w in filt) + 1e-12)
        for filt in fb
    ]
    n_mels = len(log_mels)
    mfcc_13 = [
        sum(log_mels[m] * math.cos(math.pi * c * (m + 0.5) / n_mels) for m in range(n_mels))
        for c in range(13)
    ]

    # Active speech span & pause segmentation (10 ms frame step)
    frame_step_s = 0.010
    active_flags = [db >= ACTIVE_FRAME_DBFS for db in rms_db]
    active_indices = [i for i, flag in enumerate(active_flags) if flag]
    if not active_indices:
        return {
            "active_span_s": 0.0,
            "speech_rate": 0.0,
            "artic_rate": 0.0,
            "pause_ratio": 0.0,
            "max_burst_s": 0.0,
            "period_pause_ms": None,
            "max_non_period_pause_ms": 0.0,
            "f0_med_hz": None,
            "f0_p25_hz": None,
            "f0_p75_hz": None,
            "f0_p90_hz": None,
            "mfcc_13": mfcc_13,
        }

    first_idx = active_indices[0]
    last_idx = active_indices[-1]
    span_frames = last_idx - first_idx + 1
    active_span_s = span_frames * frame_step_s

    # Extract all internal silence runs inside [first_idx, last_idx]
    pauses: list[tuple[int, int, float]] = []  # (start_rel_frame, end_rel_frame, dur_ms)
    i = first_idx
    while i <= last_idx:
        if not active_flags[i]:
            j = i
            while j <= last_idx and not active_flags[j]:
                j += 1
            dur_ms = (j - i) * frame_step_s * 1000.0
            if dur_ms >= MIN_PAUSE_MS:
                pauses.append((i - first_idx, j - first_idx, dur_ms))
            i = j
        else:
            i += 1

    internal_sil_s = sum(p[2] for p in pauses) / 1000.0
    pause_ratio = internal_sil_s / max(active_span_s, 1e-6)
    speech_rate = units / max(active_span_s, 1e-6)
    voiced_s = max(0.25, active_span_s - internal_sil_s)
    artic_rate = units / voiced_s

    # Max uninterrupted active-speech burst (split only by pauses >= MIN_BURST_BREAK_MS)
    breaks = [(s, e) for s, e, d in pauses if d >= MIN_BURST_BREAK_MS]
    cursor = 0
    max_burst_frames = 0
    for s, e in breaks:
        if s - cursor > max_burst_frames:
            max_burst_frames = s - cursor
        cursor = e
    if span_frames - cursor > max_burst_frames:
        max_burst_frames = span_frames - cursor
    max_burst_s = max_burst_frames * frame_step_s

    # Period-boundary pause hierarchy for clips with >= 2 sentences
    period_pause_ms: float | None = None
    max_non_period_pause_ms = 0.0
    if sentence_count >= 2 and len(sentence_units) >= 2:
        total_u = max(1, sum(sentence_units))
        expected_split = sentence_units[0] / float(total_u)
        # Search for period pause near expected sentence split (+/- 16% of active span)
        period_cands: list[tuple[int, int, float]] = []
        non_period_cands: list[tuple[int, int, float]] = []
        for p in pauses:
            mid_frac = 0.5 * (p[0] + p[1]) / float(max(1, span_frames))
            if abs(mid_frac - expected_split) <= 0.16:
                period_cands.append(p)
            else:
                non_period_cands.append(p)
        if period_cands:
            best_p = max(period_cands, key=lambda x: x[2])
            period_pause_ms = best_p[2]
            # Remaining smaller pauses in the window count as non-period only if separated;
            # compare primary period pause against pauses outside the sentence boundary window.
        else:
            period_pause_ms = 0.0
        max_non_period_pause_ms = max((p[2] for p in non_period_cands), default=0.0)
    else:
        max_non_period_pause_ms = max((p[2] for p in pauses), default=0.0)

    f0_med = f0_p25 = f0_p75 = f0_p90 = None
    if f0_vals:
        f0_sorted = sorted(f0_vals)
        n_f = len(f0_sorted)
        f0_med = statistics.median(f0_sorted)
        f0_p25 = f0_sorted[int(0.25 * (n_f - 1))]
        f0_p75 = f0_sorted[int(0.75 * (n_f - 1))]
        f0_p90 = f0_sorted[int(0.90 * (n_f - 1))]

    return {
        "active_span_s": active_span_s,
        "speech_rate": speech_rate,
        "artic_rate": artic_rate,
        "pause_ratio": pause_ratio,
        "max_burst_s": max_burst_s,
        "period_pause_ms": period_pause_ms,
        "max_non_period_pause_ms": max_non_period_pause_ms,
        "f0_med_hz": f0_med,
        "f0_p25_hz": f0_p25,
        "f0_p75_hz": f0_p75,
        "f0_p90_hz": f0_p90,
        "mfcc_13": mfcc_13,
    }


def _cosine_sim(a: list[float], b: list[float]) -> float:
    na = math.sqrt(sum(v * v for v in a))
    nb = math.sqrt(sum(v * v for v in b))
    if na < 1e-12 or nb < 1e-12:
        return 0.0
    return sum(x * y for x, y in zip(a, b)) / (na * nb)


def audit_clip(
    base_dir: pathlib.Path,
    locale: str,
    act: str,
    compute_prosody: bool = False,
    script_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    rel = f"{locale}/{act}.ogg"
    path = base_dir / locale / f"{act}.ogg"

    def fail_row(err_msg: str, size_bytes: int = 0) -> dict[str, Any]:
        row: dict[str, Any] = {
            "clip": rel,
            "locale": locale,
            "act": act,
            "bytes": size_bytes,
            "kb": round(size_bytes / 1024.0, 2),
            "magic_ok": False,
            "codec": None,
            "sample_rate": None,
            "channels": None,
            "dur_s": None,
            "lufs": None,
            "lra_lu": None,
            "peak_dbfs": None,
            "lead_25ms_rms_dbfs": None,
            "tail_50ms_rms_dbfs": None,
            "v1_ok": False,
            "reasons": [err_msg],
        }
        if compute_prosody:
            row.update(
                {
                    "v2_ok": False,
                    "v3_ok": False,
                    "v2_reasons": [err_msg],
                    "v3_reasons": [err_msg],
                    "prosody": None,
                }
            )
        return row

    if not path.is_file():
        return fail_row("missing file")

    try:
        size_bytes = path.stat().st_size
        with path.open("rb") as fh:
            magic_ok = fh.read(4) == b"OggS"
    except OSError as exc:
        return fail_row(f"file read failed: {exc}")

    codec, sample_rate, channels, probe_dur, probe_err = _probe_stream(path)
    if probe_err:
        return fail_row(probe_err, size_bytes)

    try:
        ebur = subprocess.run(
            [
                FFMPEG_BIN,
                "-nostdin",
                "-hide_banner",
                "-i",
                str(path),
                "-af",
                "ebur128=peak=true",
                "-f",
                "null",
                "-",
            ],
            capture_output=True,
            text=True,
            check=True,
        )
    except (subprocess.CalledProcessError, OSError) as exc:
        return fail_row(f"ebur128 probe failed: {exc}", size_bytes)

    summary = ebur.stderr.split("Summary:")[-1]
    i_m = re.findall(r"I:\s*(-?\d+(?:\.\d+)?)\s*LUFS", summary)
    lra_m = re.findall(r"LRA:\s*(-?\d+(?:\.\d+)?)\s*LU", summary)
    pk_m = re.findall(r"Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS", summary)
    lufs = float(i_m[-1]) if i_m else float("nan")
    lra = float(lra_m[-1]) if lra_m else float("nan")
    peak = float(pk_m[-1]) if pk_m else float("nan")

    try:
        raw = subprocess.run(
            [
                FFMPEG_BIN,
                "-nostdin",
                "-v",
                "error",
                "-i",
                str(path),
                "-ac",
                "1",
                "-ar",
                str(REQUIRED_SAMPLE_RATE),
                "-f",
                "f32le",
                "pipe:1",
            ],
            capture_output=True,
            check=True,
        ).stdout
    except (subprocess.CalledProcessError, OSError) as exc:
        return fail_row(f"PCM decode failed: {exc}", size_bytes)

    if len(raw) < 4 or (len(raw) % 4) != 0:
        return fail_row(f"malformed mono f32le payload ({len(raw)} bytes)", size_bytes)

    if np is not None:
        samples_obj: Any = np.frombuffer(raw, dtype="<f4")
        n_samples = int(samples_obj.shape[0])
        lead_n = int(REQUIRED_SAMPLE_RATE * LEAD_WINDOW_MS / 1000)
        tail_n = int(REQUIRED_SAMPLE_RATE * TAIL_WINDOW_MS / 1000)
        lead_rms = (
            float(20.0 * math.log10(math.sqrt(float(np.mean(samples_obj[:lead_n] ** 2)) + 1e-12)))
            if n_samples >= lead_n
            else float("nan")
        )
        tail_rms = (
            float(20.0 * math.log10(math.sqrt(float(np.mean(samples_obj[-tail_n:] ** 2)) + 1e-12)))
            if n_samples >= tail_n
            else float("nan")
        )
    else:
        samples_arr = array.array("f")
        samples_arr.frombytes(raw)
        if sys.byteorder == "big":
            samples_arr.byteswap()
        samples_obj = samples_arr
        n_samples = len(samples_arr)
        lead_n = int(REQUIRED_SAMPLE_RATE * LEAD_WINDOW_MS / 1000)
        tail_n = int(REQUIRED_SAMPLE_RATE * TAIL_WINDOW_MS / 1000)
        lead_rms = _rms_dbfs(samples_arr[:lead_n]) if n_samples >= lead_n else float("nan")
        tail_rms = _rms_dbfs(samples_arr[-tail_n:]) if n_samples >= tail_n else float("nan")
    del raw

    dur_s = n_samples / float(REQUIRED_SAMPLE_RATE)
    if probe_dur is not None and math.isfinite(probe_dur) and abs(probe_dur - dur_s) > 0.25:
        dur_s = probe_dur

    reasons: list[str] = []
    if not magic_ok:
        reasons.append("invalid OggS header")
    if codec != "opus":
        reasons.append(f"codec={codec!r} != 'opus'")
    if sample_rate != REQUIRED_SAMPLE_RATE:
        reasons.append(f"sample_rate={sample_rate} != {REQUIRED_SAMPLE_RATE}")
    if channels != REQUIRED_CHANNELS:
        reasons.append(f"channels={channels} != {REQUIRED_CHANNELS}")
    if not (math.isfinite(dur_s) and DUR_MIN_S <= dur_s <= DUR_MAX_S):
        reasons.append(f"dur_s={dur_s:.2f} outside [{DUR_MIN_S}, {DUR_MAX_S}]")
    if not (math.isfinite(lufs) and LUFS_MIN <= lufs <= LUFS_MAX):
        reasons.append(f"lufs={lufs:.2f} outside [{LUFS_MIN}, {LUFS_MAX}]")
    if not (math.isfinite(peak) and peak <= PEAK_MAX_DBFS):
        reasons.append(f"peak={peak:.2f} > {PEAK_MAX_DBFS}")
    if not (math.isfinite(lead_rms) and lead_rms <= EDGE_RMS_MAX_DBFS):
        reasons.append(f"lead_25ms_rms={lead_rms:.1f} > {EDGE_RMS_MAX_DBFS}")
    if not (math.isfinite(tail_rms) and tail_rms <= EDGE_RMS_MAX_DBFS):
        reasons.append(f"tail_50ms_rms={tail_rms:.1f} > {EDGE_RMS_MAX_DBFS}")

    row = {
        "clip": rel,
        "locale": locale,
        "act": act,
        "bytes": size_bytes,
        "kb": round(size_bytes / 1024.0, 2),
        "magic_ok": magic_ok,
        "codec": codec,
        "sample_rate": sample_rate,
        "channels": channels,
        "dur_s": _clean_num(dur_s, 2),
        "lufs": _clean_num(lufs, 2),
        "lra_lu": _clean_num(lra, 2),
        "peak_dbfs": _clean_num(peak, 2),
        "lead_25ms_rms_dbfs": _clean_num(lead_rms, 1),
        "tail_50ms_rms_dbfs": _clean_num(tail_rms, 1),
        "v1_ok": len(reasons) == 0,
        "reasons": reasons,
    }

    if compute_prosody and script_meta is not None:
        pros = _extract_prosody_features(
            samples_obj,
            n_samples,
            units=script_meta["units"],
            sentence_count=script_meta["sentenceCount"],
            sentence_units=script_meta["sentenceUnits"],
        )
        row["prosody"] = {
            "units": script_meta["units"],
            "sentence_count": script_meta["sentenceCount"],
            "active_span_s": _clean_num(pros["active_span_s"], 2),
            "speech_rate": _clean_num(pros["speech_rate"], 2),
            "artic_rate": _clean_num(pros["artic_rate"], 2),
            "pause_ratio_pct": _clean_num(pros["pause_ratio"] * 100.0, 1),
            "max_burst_s": _clean_num(pros["max_burst_s"], 2),
            "period_pause_ms": _clean_num(pros["period_pause_ms"], 0) if pros["period_pause_ms"] is not None else None,
            "max_non_period_pause_ms": _clean_num(pros["max_non_period_pause_ms"], 0),
            "f0_med_hz": _clean_num(pros["f0_med_hz"], 1),
            "f0_p25_hz": _clean_num(pros["f0_p25_hz"], 1),
            "f0_p75_hz": _clean_num(pros["f0_p75_hz"], 1),
            "f0_p90_hz": _clean_num(pros["f0_p90_hz"], 1),
            "mfcc_13": pros["mfcc_13"],
        }
    return row


def _worker_audit_clip(args_tuple: tuple[Any, ...]) -> dict[str, Any]:
    return audit_clip(*args_tuple)


def _evaluate_v2_v3(rows: list[dict[str, Any]], thresholds: dict[str, dict[str, float]]) -> dict[str, Any]:
    """Evaluate Council-ratified V2 (pacing/burst/pause hierarchy) and V3 (register & identity)."""
    locale_summary: dict[str, Any] = {}
    for locale in VOICE_LOCALES:
        th = thresholds.get(locale, DEFAULT_PROSODY_THRESHOLDS[locale])
        loc_rows = [r for r in rows if r["locale"] == locale and r.get("prosody")]
        f0s = [float(r["prosody"]["f0_med_hz"]) for r in loc_rows if r["prosody"]["f0_med_hz"] is not None]
        f0_med_locale = statistics.median(f0s) if f0s else float("nan")
        f0_std_locale = statistics.pstdev(f0s) if len(f0s) >= 2 else 0.0

        # Compute L2-normalized locale MFCC centroid
        unit_mfccs: list[list[float]] = []
        for r in loc_rows:
            vec = r["prosody"]["mfcc_13"]
            norm = math.sqrt(sum(v * v for v in vec)) + 1e-12
            unit_mfccs.append([v / norm for v in vec])
        if unit_mfccs:
            centroid = [sum(v[d] for v in unit_mfccs) / len(unit_mfccs) for d in range(13)]
            cn = math.sqrt(sum(v * v for v in centroid)) + 1e-12
            centroid = [v / cn for v in centroid]
        else:
            centroid = [0.0] * 13

        locale_f0_std_ok = math.isfinite(f0_std_locale) and f0_std_locale <= float(th["f0StdMaxHz"])

        for r in loc_rows:
            p = r["prosody"]
            v2_reasons: list[str] = []
            sr = p["speech_rate"]
            ar = p["artic_rate"]
            pr = p["pause_ratio_pct"] / 100.0
            mb = p["max_burst_s"]
            pp = p["period_pause_ms"]
            np_max = p["max_non_period_pause_ms"]

            if not (float(th["speechRateMin"]) <= sr <= float(th["speechRateMax"])):
                v2_reasons.append(f"speech_rate={sr:.2f} outside [{th['speechRateMin']:.2f}, {th['speechRateMax']:.2f}]")
            if ar > float(th["articRateMax"]):
                v2_reasons.append(f"artic_rate={ar:.2f} > {th['articRateMax']:.2f}")
            if mb > float(th["maxBurstS"]):
                v2_reasons.append(f"max_burst={mb:.2f}s > {th['maxBurstS']:.1f}s")
            if pr < float(th["minPauseRatio"]):
                v2_reasons.append(f"pause_ratio={pr * 100.0:.1f}% < {th['minPauseRatio'] * 100.0:.0f}%")
            if p["sentence_count"] >= 2:
                if pp is None or pp < float(th["minPeriodPauseMs"]):
                    v2_reasons.append(f"period_pause={pp}ms < {th['minPeriodPauseMs']:.0f}ms")
                req_ratio = float(th["minPeriodToNonPeriodRatio"])
                if pp is not None and np_max > 0 and pp < req_ratio * np_max:
                    v2_reasons.append(
                        f"inverted_pause period={pp:.0f}ms < {req_ratio:.2f}*non_period({np_max:.0f}ms)"
                    )

            v3_reasons: list[str] = []
            f0_m = p["f0_med_hz"]
            if f0_m is None or not (float(th["f0MinHz"]) <= f0_m <= float(th["f0MaxHz"])):
                v3_reasons.append(f"f0_med={f0_m} Hz outside [{th['f0MinHz']:.0f}, {th['f0MaxHz']:.0f}] Hz")
            if f0_m is not None and math.isfinite(f0_med_locale):
                dev = abs(f0_m - f0_med_locale)
                p["f0_locale_dev_hz"] = _clean_num(dev, 1)
                if dev > float(th["f0MaxMedianDevHz"]):
                    v3_reasons.append(
                        f"|f0-locale_med|={dev:.1f} Hz > {th['f0MaxMedianDevHz']:.1f} Hz"
                    )
            else:
                p["f0_locale_dev_hz"] = None
            if not locale_f0_std_ok:
                v3_reasons.append(f"locale_f0_std={f0_std_locale:.1f} Hz > {th['f0StdMaxHz']:.1f} Hz")

            cos_sim = _cosine_sim(p["mfcc_13"], centroid)
            p["centroid_cos_sim"] = _clean_num(cos_sim, 4)
            if cos_sim < float(th["minCentroidCosine"]):
                v3_reasons.append(f"mfcc_centroid_cos={cos_sim:.4f} < {th['minCentroidCosine']:.3f}")

            # Strip raw 13-float array from JSON output to keep report concise
            p.pop("mfcc_13", None)
            r["v2_ok"] = len(v2_reasons) == 0
            r["v3_ok"] = len(v3_reasons) == 0
            r["v2_reasons"] = v2_reasons
            r["v3_reasons"] = v3_reasons

        locale_summary[locale] = {
            "f0_med_hz": _clean_num(f0_med_locale, 1),
            "f0_std_hz": _clean_num(f0_std_locale, 2),
            "f0_std_ok": locale_f0_std_ok,
            "v2_passed": sum(1 for r in loc_rows if r.get("v2_ok")),
            "v3_passed": sum(1 for r in loc_rows if r.get("v3_ok")),
            "total": len(loc_rows),
        }
    return locale_summary


def main() -> int:
    ap = argparse.ArgumentParser(description="Deterministic CI Gate V1 (+ optional V2/V3 prosody) audit for Tomoko voices.")
    ap.add_argument("--dir", default="public/audio/voice", help="Root voice directory containing {ru,en,zh-CN}")
    ap.add_argument("--lexicon", default=str(DEFAULT_LEXICON), help="Path to tomoko-stress-lexicon.v1.json")
    ap.add_argument("--strict", action="store_true", help="Exit non-zero if any clip or budget check fails V1")
    ap.add_argument(
        "--strict-prosody",
        action="store_true",
        help="Enforce Council-ratified zero-ML V2 (pacing/burst/pause) + V3 (contralto/speaker identity) + V1",
    )
    ap.add_argument("--json", action="store_true", help="Emit strict RFC 8259 JSON report")
    args = ap.parse_args()

    t0 = time.monotonic()
    base_dir = pathlib.Path(args.dir)
    if not base_dir.is_dir():
        print(f"[audit-tomoko-voices] Voice directory not found: {base_dir}", file=sys.stderr)
        return 1

    canonical_rels = {f"{locale}/{act}.ogg" for locale in VOICE_LOCALES for act in VOICE_ACTS}
    all_files = sorted(p for p in base_dir.rglob("*") if p.is_file())
    leftover_mp3s = [
        p.relative_to(base_dir).as_posix()
        for p in all_files
        if p.suffix.lower() == ".mp3"
    ]
    extra_files = [
        p.relative_to(base_dir).as_posix()
        for p in all_files
        if p.suffix.lower() != ".mp3" and p.relative_to(base_dir).as_posix() not in canonical_rels
    ]

    act_meta: dict[tuple[str, str], dict[str, Any]] = {}
    thresholds = DEFAULT_PROSODY_THRESHOLDS
    if args.strict_prosody:
        act_meta, thresholds = _load_lexicon_meta(pathlib.Path(args.lexicon))

    tasks = [
        (base_dir, locale, act, args.strict_prosody, act_meta.get((locale, act)))
        for locale in VOICE_LOCALES
        for act in VOICE_ACTS
    ]
    if args.strict_prosody and np is None:
        with ProcessPoolExecutor(max_workers=12) as pool:
            rows = list(pool.map(_worker_audit_clip, tasks))
    else:
        with ThreadPoolExecutor(max_workers=10) as pool:
            rows = list(pool.map(_worker_audit_clip, tasks))

    locale_summary = None
    if args.strict_prosody:
        locale_summary = _evaluate_v2_v3(rows, thresholds)

    total_bytes = sum(p.stat().st_size for p in all_files)
    passed_v1 = sum(1 for r in rows if r["v1_ok"])
    passed_v2 = sum(1 for r in rows if r.get("v2_ok")) if args.strict_prosody else None
    passed_v3 = sum(1 for r in rows if r.get("v3_ok")) if args.strict_prosody else None
    footprint_ok = total_bytes <= MAX_TOTAL_BYTES
    no_mp3_ok = len(leftover_mp3s) == 0
    no_extra_ok = len(extra_files) == 0
    v1_all_ok = (passed_v1 == EXPECTED_CLIP_COUNT) and footprint_ok and no_mp3_ok and no_extra_ok
    prosody_all_ok = (
        (passed_v2 == EXPECTED_CLIP_COUNT and passed_v3 == EXPECTED_CLIP_COUNT)
        if args.strict_prosody
        else True
    )
    all_ok = v1_all_ok and prosody_all_ok
    elapsed = round(time.monotonic() - t0, 2)

    report: dict[str, Any] = {
        "gate": "V1+V2+V3" if args.strict_prosody else "V1",
        "dir": str(base_dir),
        "backend": "numpy" if np is not None else "pure-python",
        "elapsed_s": elapsed,
        "expected_clips": EXPECTED_CLIP_COUNT,
        "passed_clips": passed_v1,
        "total_bytes": total_bytes,
        "total_kb": round(total_bytes / 1024.0, 2),
        "max_total_bytes": MAX_TOTAL_BYTES,
        "footprint_ok": footprint_ok,
        "leftover_mp3s": leftover_mp3s,
        "extra_files": extra_files,
        "ok": all_ok,
        "clips": rows,
    }
    if args.strict_prosody:
        report["passed_v2"] = passed_v2
        report["passed_v3"] = passed_v3
        report["locale_summary"] = locale_summary

    if args.json:
        print(json.dumps(report, indent=2, allow_nan=False))
    elif args.strict_prosody:
        hdr = (
            f"{'Clip':24s} {'Dur':>5s} {'Rate':>5s} {'Artic':>5s} {'Pau%':>5s} "
            f"{'Brst':>5s} {'PerMs':>5s} {'NonP':>5s} {'F0Hz':>5s} {'Cos':>6s} "
            f"{'V1':>3s} {'V2':>3s} {'V3':>3s}"
        )
        print(hdr)
        print("-" * len(hdr))
        for r in rows:
            p = r.get("prosody") or {}
            dur_s = f"{r['dur_s']:5.2f}" if r["dur_s"] is not None else "  NaN"
            sr_s = f"{p.get('speech_rate', 0.0):5.2f}"
            ar_s = f"{p.get('artic_rate', 0.0):5.2f}"
            pr_s = f"{p.get('pause_ratio_pct', 0.0):4.1f}%"
            br_s = f"{p.get('max_burst_s', 0.0):4.2f}s"
            pp_v = p.get("period_pause_ms")
            pp_s = f"{pp_v:5.0f}" if pp_v is not None else "  n/a"
            np_s = f"{p.get('max_non_period_pause_ms', 0.0):5.0f}"
            f0_v = p.get("f0_med_hz")
            f0_s = f"{f0_v:5.1f}" if f0_v is not None else "  NaN"
            cs_v = p.get("centroid_cos_sim")
            cs_s = f"{cs_v:6.4f}" if cs_v is not None else "   NaN"
            s1 = "OK" if r["v1_ok"] else "NO"
            s2 = "OK" if r.get("v2_ok") else "NO"
            s3 = "OK" if r.get("v3_ok") else "NO"
            print(
                f"{r['clip']:24s} {dur_s} {sr_s} {ar_s} {pr_s} {br_s} {pp_s} {np_s} {f0_s} {cs_s} "
                f"{s1:>3s} {s2:>3s} {s3:>3s}"
            )
        print("-" * len(hdr))
        for loc, ls in (locale_summary or {}).items():
            print(
                f"  Locale {loc:5s}: F0_med={ls['f0_med_hz']} Hz | F0_std={ls['f0_std_hz']} Hz "
                f"| V2={ls['v2_passed']}/{ls['total']} | V3={ls['v3_passed']}/{ls['total']}"
            )
        print(
            f"[audit-tomoko-voices] V1={passed_v1}/{EXPECTED_CLIP_COUNT} | "
            f"V2={passed_v2}/{EXPECTED_CLIP_COUNT} | V3={passed_v3}/{EXPECTED_CLIP_COUNT} | "
            f"backend={report['backend']} | elapsed={elapsed:.2f}s"
        )
    else:
        hdr = (
            f"{'Clip':28s} {'KB':>6s} {'Dur':>5s} {'LUFS':>6s} {'LRA':>5s} "
            f"{'Peak':>6s} {'Lead25':>7s} {'Tail50':>7s} {'V1':>4s}"
        )
        print(hdr)
        print("-" * len(hdr))
        for r in rows:
            dur_s = f"{r['dur_s']:5.2f}" if r["dur_s"] is not None else "  NaN"
            lufs_s = f"{r['lufs']:6.2f}" if r["lufs"] is not None else "   NaN"
            lra_s = f"{r['lra_lu']:5.2f}" if r["lra_lu"] is not None else "  NaN"
            pk_s = f"{r['peak_dbfs']:6.2f}" if r["peak_dbfs"] is not None else "   NaN"
            ld_s = f"{r['lead_25ms_rms_dbfs']:7.1f}" if r["lead_25ms_rms_dbfs"] is not None else "    NaN"
            tl_s = f"{r['tail_50ms_rms_dbfs']:7.1f}" if r["tail_50ms_rms_dbfs"] is not None else "    NaN"
            status = "PASS" if r["v1_ok"] else "FAIL"
            print(f"{r['clip']:28s} {r['kb']:6.2f} {dur_s} {lufs_s} {lra_s} {pk_s} {ld_s} {tl_s} {status:>4s}")
        print("-" * len(hdr))
        print(
            f"[audit-tomoko-voices] V1: {passed_v1}/{EXPECTED_CLIP_COUNT} clips PASS | "
            f"total={total_bytes:,} B ({total_bytes / 1024.0:.2f} KiB <= {MAX_TOTAL_BYTES:,} B) | "
            f"leftover_mp3s={len(leftover_mp3s)} | extra_files={len(extra_files)}"
        )

    if not no_mp3_ok:
        print(f"[audit-tomoko-voices] FAIL: leftover legacy .mp3 files: {', '.join(leftover_mp3s)}", file=sys.stderr)
    if not no_extra_ok:
        print(f"[audit-tomoko-voices] FAIL: unexpected non-canonical files: {', '.join(extra_files)}", file=sys.stderr)
    if not footprint_ok:
        print(
            f"[audit-tomoko-voices] FAIL: total footprint {total_bytes} B exceeds {MAX_TOTAL_BYTES} B",
            file=sys.stderr,
        )
    for r in rows:
        if not r["v1_ok"]:
            print(f"[audit-tomoko-voices] V1 FAIL {r['clip']}: {'; '.join(r['reasons'])}", file=sys.stderr)
        if args.strict_prosody:
            if not r.get("v2_ok"):
                print(f"[audit-tomoko-voices] V2 FAIL {r['clip']}: {'; '.join(r.get('v2_reasons', []))}", file=sys.stderr)
            if not r.get("v3_ok"):
                print(f"[audit-tomoko-voices] V3 FAIL {r['clip']}: {'; '.join(r.get('v3_reasons', []))}", file=sys.stderr)

    if args.strict_prosody:
        return 0 if all_ok else 1
    return 0 if (v1_all_ok or not args.strict) else 1


if __name__ == "__main__":
    raise SystemExit(main())
