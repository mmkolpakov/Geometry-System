#!/usr/bin/env python3
"""Multi-vector music verification oracle for Ephemeris Observatory.

Replaces synthetic negative controls with 9 real musical hard-negative decoys
across 3 classes (3 variants each, 120 s Ogg Opus mastered to pass P11-P14):
  Class A: Disco / EDM / Funk-Pop club beats with explicit percussive dance rhythm
  Class B: Solo Steinway B piano without pipe organ / orchestra / cosmic synth
           (evaluated against organ / cosmic-synth track contracts)
  Class C: Shuffled chromatic notes / pitch-scrambled real track slices /
           bitonal broken harmony & erratic tempo

Evaluates all 9 shipped tracks and all 9 hard-negative decoys through the EXACT
SAME 4-vector pipeline and enforces a strict FPR@TPR=0.95 separation gate:
  Vector 1: Harmonic Coherence & Tonal Progression (chroma CQT, diatonic key fit,
            0.5 s triad consonance, harmonic continuity, tonal focus, evolution)
  Vector 2: Spectral Richness, Sustain & Instrumentation Contract (Welch octave
            bands, spectral flatness, climax sub-bass, local RMS sustain ratio)
  Vector 3: Rhythmic Periodicity, Anti-Club-Beat, 3/4 Meter & Concert P11-P14
  Vector 4: Contrastive CLAP Semantic Alignment (`laion/larger_clap_music_and_speech`)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

try:
    import librosa  # noqa: F401
    import torch  # noqa: F401
    from transformers import ClapModel, ClapProcessor  # noqa: F401
except ModuleNotFoundError:
    _venv_py = Path.home() / ".local/share/music-lab-venv/bin/python3"
    if _venv_py.is_file() and Path(sys.executable).resolve() != _venv_py.resolve():
        os.execv(str(_venv_py), [str(_venv_py), *sys.argv])
    raise

import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import math
import re
import shutil
import subprocess
import time
from typing import Any

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
TRACKS_DIR = ROOT / "public/audio/tracks"
SR = 22050
SR_GEN = 48000
CLAP_MODEL_ID = "laion/larger_clap_music_and_speech"
DECOY_MANIFEST_VERSION = "real_decoys_v6"

sys.path.insert(0, str(ROOT / "scripts"))
import audit_concert_tracks as act  # noqa: E402


def _resolve_ffmpeg() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    local_static = ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    return "ffmpeg"


FFMPEG_BIN = _resolve_ffmpeg()

# Explicit per-track structural & semantic contracts (derived from musical scores, zero post-hoc fitting)
TRACK_CONTRACTS: dict[str, dict[str, Any]] = {
    "interstellar": {
        "require_3_4_bpm": 102.0,
        "require_subbass_min": 0.06,
        "require_sustain_min": 0.60,
        "positive": "monumental Hans Zimmer cathedral 32-foot pipe organ deep space cosmos time dilation awe",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "intimate solo acoustic piano salon nocturne or waltz without pipe organ or orchestra",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "solaris-80s": {
        "require_subbass_min": 0.045,
        "require_sustain_min": 0.60,
        "positive": "Bach pipe organ chorale prelude with ethereal 1970s Soviet cosmic analog synthesizer Solaris",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "intimate solo acoustic piano salon nocturne or waltz without pipe organ or orchestra",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "vangelis-cosmos": {
        "require_subbass_min": 0.06,
        "require_sustain_min": 0.60,
        "positive": "vast cosmic analog synthesizer CS-80 brass swells Blade Runner deep space expanse",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "intimate solo acoustic piano salon nocturne or waltz without pipe organ or orchestra",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "bunker-requiem": {
        "require_subbass_min": 0.05,
        "require_sustain_min": 0.58,
        "positive": "monumental symphonic cosmic requiem orchestral brass low choir deep sub-bass cathedral gravity",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "intimate solo acoustic piano salon nocturne without orchestra",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "arrival-eternity": {
        "require_sustain_min": 0.58,
        "positive": "haunting zero-percussion bowed strings lament chaconne ethereal choral swell Arrival cosmic grief",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "heavy metal distorted guitar aggressive percussion",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "droplet-menace": {
        "require_subbass_min": 0.12,
        "positive": "ominous dark sci-fi dread sub-bass tectonic horror Sicario Dune minor key tension",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "intimate solo acoustic piano salon nocturne or waltz without pipe organ or orchestra",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "glass-minimal": {
        "positive": "Philip Glass Koyaanisqatsi hypnotic minimalist repeating piano arpeggios low organ brass ostinato",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "ambient beatless noise drone without melody",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "red-coast-elegy": {
        "positive": "melancholic Chinese erhu and solo cello pentatonic chamber elegy winter radio stillness Three-Body",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "upbeat rock band guitar drums",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
    "kino-pulse": {
        "positive": "1980s Leningrad Russian post-punk cold-wave clean chorused electric guitar melancholic minor bass drum machine Kino",
        "decoys": [
            "cheerful upbeat major key disco pop dance club four on the floor beat",
            "upbeat major key disco piano pop dance beat",
            "electronic dance techno house club beat party music",
            "smooth jazz saxophone quartet lounge",
            "classical baroque cathedral pipe organ choir",
            "chaotic random atonal shuffled notes broken dissonant rhythm",
        ],
    },
}

DECOY_SPECS: list[dict[str, Any]] = [
    {"id": "DEC_A1_DISCO_CLUB", "class": "A_DISCO_POP_BEAT", "target_contract": None},
    {"id": "DEC_A2_EDM_POP", "class": "A_DISCO_POP_BEAT", "target_contract": None},
    {"id": "DEC_A3_FUNK_POP", "class": "A_DISCO_POP_BEAT", "target_contract": None},
    {"id": "DEC_B1_SOLO_PIANO_WALTZ", "class": "B_SOLO_PIANO_NO_ORGAN", "target_contract": "interstellar"},
    {"id": "DEC_B2_SOLO_PIANO_NOCTURNE", "class": "B_SOLO_PIANO_NO_ORGAN", "target_contract": "vangelis-cosmos"},
    {"id": "DEC_B3_SOLO_PIANO_CHORALE", "class": "B_SOLO_PIANO_NO_ORGAN", "target_contract": "solaris-80s"},
    {"id": "DEC_C1_SHUFFLED_NOTES_VCSL", "class": "C_SHUFFLED_BROKEN", "target_contract": None},
    {"id": "DEC_C2_SCRAMBLED_TRACK_SLICES", "class": "C_SHUFFLED_BROKEN", "target_contract": None},
    {"id": "DEC_C3_BROKEN_HARMONY_TEMPO", "class": "C_SHUFFLED_BROKEN", "target_contract": None},
]


# --- Precomputed Harmonic Templates (24 Triads, 36 Diatonic/Harmonic Scales) --

def _build_templates() -> tuple[np.ndarray, np.ndarray]:
    triads = []
    for r in range(12):
        maj = np.zeros(12, dtype=np.float32)
        maj[[r, (r + 4) % 12, (r + 7) % 12]] = 1.0
        triads.append(maj / np.linalg.norm(maj))
        min_t = np.zeros(12, dtype=np.float32)
        min_t[[r, (r + 3) % 12, (r + 7) % 12]] = 1.0
        triads.append(min_t / np.linalg.norm(min_t))

    scales = []
    for r in range(12):
        for ivs in ((0, 2, 4, 5, 7, 9, 11), (0, 2, 3, 5, 7, 8, 10), (0, 2, 3, 5, 7, 8, 11)):
            sc = np.zeros(12, dtype=np.float32)
            sc[[(r + x) % 12 for x in ivs]] = 1.0
            scales.append(sc / np.linalg.norm(sc))
    return np.stack(triads, axis=1), np.stack(scales, axis=1)


TRIAD_M, SCALE_M = _build_templates()


# --- Audio Decoding -----------------------------------------------------------

def decode_mono(path: Path, sr: int = SR) -> np.ndarray:
    raw = subprocess.check_output(
        [FFMPEG_BIN, "-nostdin", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(sr), "pipe:1"]
    )
    return np.frombuffer(raw, dtype=np.float32).copy()


# --- Reproducible Hard-Negative Decoy Generator -------------------------------

_NOTE_SEMI = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
    "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}
_NOTE_RE = re.compile(r"_([A-G]#?b?)(\d)(?:_|\.)")


def _note_to_midi(name: str) -> int:
    m = re.match(r"^([A-G]#?b?)(-?\d)$", name)
    assert m, f"Bad note: {name}"
    return 12 * (int(m.group(2)) + 1) + _NOTE_SEMI[m.group(1)]


def _synth_piano_bank() -> dict[int, np.ndarray]:
    bank: dict[int, np.ndarray] = {}
    dur = 2.6
    t = np.arange(int(dur * SR_GEN), dtype=np.float32) / SR_GEN
    for midi in range(36, 97, 3):
        f = 440.0 * (2.0 ** ((midi - 69) / 12.0))
        w = np.zeros_like(t)
        for h, amp in ((1, 1.0), (2, 0.52), (3, 0.25), (4, 0.14), (5, 0.07)):
            if f * h < SR_GEN * 0.45:
                w += amp * np.sin(2.0 * np.pi * f * h * t) * np.exp(-t * (0.7 + 0.35 * h))
        env = np.minimum(1.0, t / 0.004)
        st = np.stack([w * env, w * env], axis=1).astype(np.float32)
        bank[midi] = st / (float(np.max(np.abs(st))) + 1e-6)
    return bank


def _synth_organ_bank() -> dict[int, np.ndarray]:
    bank: dict[int, np.ndarray] = {}
    dur = 3.0
    t = np.arange(int(dur * SR_GEN), dtype=np.float32) / SR_GEN
    for midi in range(36, 85, 4):
        f = 440.0 * (2.0 ** ((midi - 69) / 12.0))
        w = sum((1.0 / h) * np.sin(2.0 * np.pi * f * h * t) for h in (1, 2, 3, 4, 6) if f * h < SR_GEN * 0.45)
        st = np.stack([w, w], axis=1).astype(np.float32)
        bank[midi] = st / (float(np.max(np.abs(st))) + 1e-6)
    return bank


def _synth_drum_hits(kind: str) -> list[np.ndarray]:
    t_k = np.arange(int(0.32 * SR_GEN), dtype=np.float32) / SR_GEN
    if kind == "kick":
        f_env = 52.0 + 115.0 * np.exp(-t_k / 0.032)
        ph = np.cumsum(f_env / SR_GEN) * 2.0 * np.pi
        w = np.sin(ph) * np.exp(-t_k / 0.095)
        return [np.stack([w, w], axis=1).astype(np.float32)]
    rng = np.random.default_rng(77)
    n = int(0.24 * SR_GEN)
    noise = rng.standard_normal((n, 2)).astype(np.float32)
    sos = signal.butter(3, [400, 4800], btype="bandpass", fs=SR_GEN, output="sos")
    s = signal.sosfilt(sos, noise, axis=0)
    t_s = np.arange(n, dtype=np.float32) / SR_GEN
    body = np.sin(2.0 * np.pi * 185.0 * t_s)[:, None] * np.exp(-t_s / 0.04)[:, None] * 0.45
    return [(s * np.exp(-t_s / 0.065)[:, None] + body).astype(np.float32)]


def _load_vcsl_bank(folder: Path, fallback_fn: Any) -> tuple[dict[int, np.ndarray], str]:
    if folder.is_dir():
        bank: dict[int, np.ndarray] = {}
        for p in sorted(folder.glob("*.wav")):
            m = _NOTE_RE.search(p.name)
            if not m:
                continue
            midi = 12 * (int(m.group(2)) + 1) + _NOTE_SEMI[m.group(1)]
            if midi in bank and "_vl3_" not in p.name:
                continue
            data, sr = sf.read(p, dtype="float32", always_2d=True)
            if data.shape[1] == 1:
                data = np.repeat(data, 2, axis=1)
            elif data.shape[1] > 2:
                data = data[:, :2]
            if sr != SR_GEN:
                data = signal.resample_poly(data, SR_GEN, sr, axis=0).astype(np.float32)
            pk = float(np.max(np.abs(data)) + 1e-6)
            bank[midi] = (data / max(pk, 0.25)).astype(np.float32)
        if bank:
            return bank, f"VCSL_CC0:{folder.name}"
    return fallback_fn(), f"SYNTH_FALLBACK:{folder.name}"


def _load_vcsl_drums(folder: Path, kind: str) -> tuple[list[np.ndarray], str]:
    if folder.is_dir():
        hits = []
        for p in sorted(folder.glob("*.wav")):
            data, sr = sf.read(p, dtype="float32", always_2d=True)
            if data.shape[1] == 1:
                data = np.repeat(data, 2, axis=1)
            elif data.shape[1] > 2:
                data = data[:, :2]
            if sr != SR_GEN:
                data = signal.resample_poly(data, SR_GEN, sr, axis=0).astype(np.float32)
            pk = float(np.max(np.abs(data)) + 1e-6)
            hits.append((data / pk).astype(np.float32))
        if hits:
            return hits, f"VCSL_CC0:{folder.name}"
    return _synth_drum_hits(kind), f"SYNTH_FALLBACK:{kind}"


def _get_pitched(bank: dict[int, np.ndarray], midi: int, cache: dict[tuple[int, int], np.ndarray]) -> np.ndarray:
    key = (id(bank), midi)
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


def _place(buf: np.ndarray, smp: np.ndarray, t_s: float, dur_s: float, gain: float, atk: float = 0.004, rel: float = 0.18, pan: float = 0.0) -> None:
    i0 = int(round(t_s * SR_GEN))
    if i0 < 0 or i0 >= len(buf):
        return
    need = min(len(smp), int(round((dur_s + rel) * SR_GEN)))
    wav = smp[:need].copy()
    n = len(wav)
    env = np.ones(n, dtype=np.float32)
    an = min(int(atk * SR_GEN), n // 2)
    rn = min(int(rel * SR_GEN), n // 2)
    if an > 1:
        env[:an] = np.linspace(0.0, 1.0, an, dtype=np.float32)
    if rn > 1:
        env[-rn:] = np.linspace(1.0, 0.0, rn, dtype=np.float32)
    wav *= (env * gain)[:, None]
    lg = math.cos((pan + 1.0) * math.pi * 0.25) * 1.4142
    rg = math.sin((pan + 1.0) * math.pi * 0.25) * 1.4142
    wav[:, 0] *= lg
    wav[:, 1] *= rg
    i1 = min(len(buf), i0 + n)
    buf[i0:i1] += wav[: i1 - i0]


def _hihat(open_hat: bool, rng: np.random.Generator) -> np.ndarray:
    n = int((0.26 if open_hat else 0.055) * SR_GEN)
    noise = rng.standard_normal((n, 2)).astype(np.float32)
    sos = signal.butter(4, 6500, btype="highpass", fs=SR_GEN, output="sos")
    h = signal.sosfilt(sos, noise, axis=0)
    t = np.arange(n, dtype=np.float32) / SR_GEN
    env = np.exp(-t / (0.085 if open_hat else 0.018))[:, None]
    return (h * env * 0.35).astype(np.float32)


def _clap(rng: np.random.Generator) -> np.ndarray:
    n = int(0.16 * SR_GEN)
    noise = rng.standard_normal((n, 2)).astype(np.float32)
    sos = signal.butter(3, [900, 3800], btype="bandpass", fs=SR_GEN, output="sos")
    c = signal.sosfilt(sos, noise, axis=0)
    t = np.arange(n, dtype=np.float32) / SR_GEN
    env = (np.exp(-t / 0.035) * (1.0 + 0.6 * np.sin(2.0 * np.pi * 90.0 * t) ** 2))[:, None]
    return (c * env * 0.6).astype(np.float32)


def _pop_stab(midi: int, dur_s: float, bright: float = 1.0) -> np.ndarray:
    n = int((dur_s + 0.12) * SR_GEN)
    t = np.arange(n, dtype=np.float32) / SR_GEN
    f = 440.0 * (2.0 ** ((midi - 69) / 12.0))
    w = (
        0.6 * np.sin(2.0 * np.pi * f * t)
        + 0.35 * np.sin(4.0 * np.pi * f * t)
        + 0.2 * bright * np.sin(6.0 * np.pi * f * t)
        + 0.12 * bright * np.sin(8.0 * np.pi * f * t)
    )
    env = np.minimum(1.0, t / 0.008) * np.exp(-t / max(0.12, dur_s * 0.6))
    return np.stack([w * env, w * env], axis=1).astype(np.float32)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _probe_ebur128(path: Path) -> tuple[float, float, float]:
    probe = subprocess.run(
        [FFMPEG_BIN, "-nostdin", "-hide_banner", "-i", str(path), "-filter_complex", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    lufs = float(re.findall(r"I:\s+(-?\d+\.\d+)\s+LUFS", probe.stderr)[-1])
    lra = float(re.findall(r"LRA:\s+(\d+\.\d+)\s+LU", probe.stderr)[-1])
    peak = float(re.findall(r"Peak:\s+(-?\d+\.\d+)\s+dBFS", probe.stderr)[-1])
    return lufs, lra, peak


def _master_decoy(mix: np.ndarray, out_ogg: Path) -> None:
    """Master to 120.0 s seamless loop passing strict P11-P14 (LRA>=6.0, dyn>=6.5, LUFS in [-15.5,-13.2], peak<=-1.2dBFS)."""
    n_target = 120 * SR_GEN
    xf = int(1.5 * SR_GEN)
    if len(mix) < n_target + xf:
        mix = np.vstack([mix, np.zeros((n_target + xf - len(mix), 2), dtype=np.float32)])
    body = mix[:n_target].copy()
    tail = mix[n_target : n_target + xf]
    w = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
    body[:xf] = body[:xf] * np.sin(w * np.pi * 0.5) + tail * np.cos(w * np.pi * 0.5)

    # Pronounced 4-act concert dynamic arc (intro -> build -> climax -> breath)
    t_ax = np.arange(n_target, dtype=np.float32) / SR_GEN
    arc_db = np.interp(t_ax, [0, 15, 35, 65, 92, 110, 120], [-12.5, -7.5, -1.5, +4.5, +2.0, -6.5, -11.5])
    body *= (10.0 ** (arc_db / 20.0))[:, None]

    pk = float(np.max(np.abs(body)) + 1e-9)
    body = (body / pk * 0.65).astype(np.float32)
    tmp_wav = out_ogg.with_suffix(".raw.wav")
    lim_wav = out_ogg.with_suffix(".lim.wav")
    sf.write(tmp_wav, body, SR_GEN, subtype="FLOAT")

    lufs_in, _, _ = _probe_ebur128(tmp_wav)
    target_lufs = -14.1
    lim_amp = 0.56  # -5.0 dBFS ceiling prior to libopus MDCT overshoot
    for _ in range(3):
        gain_db = target_lufs - lufs_in
        subprocess.run(
            [
                FFMPEG_BIN, "-nostdin", "-v", "error", "-y", "-i", str(tmp_wav),
                "-af", f"volume={gain_db:.2f}dB,alimiter=limit={lim_amp:.3f}:attack=3:release=50:level=disabled,afade=t=in:ss=0:d=0.08,afade=t=out:st=119.92:d=0.08",
                "-c:a", "pcm_f32le", str(lim_wav),
            ],
            check=True,
        )
        subprocess.run(
            [FFMPEG_BIN, "-nostdin", "-v", "error", "-y", "-i", str(lim_wav), "-c:a", "libopus", "-b:a", "56k", str(out_ogg)],
            check=True,
        )
        ogg_lufs, _, ogg_peak = _probe_ebur128(out_ogg)
        if (-15.3 <= ogg_lufs <= -13.4) and (ogg_peak <= -1.4):
            break
        if ogg_peak > -1.4:
            # Pull limiter ceiling down proportionally for libopus transient overshoot
            excess_db = ogg_peak - (-1.7)
            lim_amp = max(0.32, lim_amp * (10.0 ** (-excess_db / 20.0)))
        if ogg_lufs < -15.3:
            target_lufs += (-14.3 - ogg_lufs)
        elif ogg_lufs > -13.4:
            target_lufs -= (ogg_lufs - (-14.3))

    tmp_wav.unlink(missing_ok=True)
    lim_wav.unlink(missing_ok=True)


def _expected_decoy_sources(vcsl_root: Path, src_track: Path) -> dict[str, str]:
    sources: dict[str, str] = {}
    for bank_name in ("piano_sus", "harp", "organ_quiet", "kick", "snare"):
        folder = vcsl_root / bank_name
        wavs = sorted(folder.glob("*.wav")) if folder.is_dir() else []
        if wavs:
            h = hashlib.sha256()
            for p in wavs:
                h.update(p.name.encode("utf-8"))
                with open(p, "rb") as f:
                    for chunk in iter(lambda: f.read(65536), b""):
                        h.update(chunk)
            sources[bank_name] = f"vcsl_cc0:{h.hexdigest()[:16]}"
        else:
            sources[bank_name] = "fallback"
    sources["interstellar_track"] = f"sha256:{_sha256_file(src_track)}"
    return sources


def build_or_load_decoys(cache_dir: Path, rebuild: bool = False) -> tuple[dict[str, Path], dict[str, Any]]:
    cache_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = cache_dir / "manifest.json"
    expected_paths = {d["id"]: cache_dir / f"{d['id']}.ogg" for d in DECOY_SPECS}
    vcsl_root = Path(os.environ.get("VCSL_CC0_DIR", "/tmp/opencode/music-lab/vcsl_cc0"))
    src_track = TRACKS_DIR / "interstellar.ogg"
    expected_sources = _expected_decoy_sources(vcsl_root, src_track)

    if not rebuild and manifest_path.is_file():
        try:
            meta = json.loads(manifest_path.read_text())
            hashes = meta.get("sha256") or {}
            if (
                meta.get("version") == DECOY_MANIFEST_VERSION
                and meta.get("sources") == expected_sources
                and set(hashes.keys()) == set(expected_paths.keys())
                and all(p.is_file() and _sha256_file(p) == hashes[did] for did, p in expected_paths.items())
            ):
                return expected_paths, meta
        except Exception:
            pass

    piano, _ = _load_vcsl_bank(vcsl_root / "piano_sus", _synth_piano_bank)
    harp, _ = _load_vcsl_bank(vcsl_root / "harp", _synth_piano_bank)
    org_q, _ = _load_vcsl_bank(vcsl_root / "organ_quiet", _synth_organ_bank)
    kicks, _ = _load_vcsl_drums(vcsl_root / "kick", "kick")
    snares, _ = _load_vcsl_drums(vcsl_root / "snare", "snare")

    cache: dict[tuple[int, int], np.ndarray] = {}
    rng = np.random.default_rng(2026)
    dur_gen = 122.0
    n_samp = int(dur_gen * SR_GEN)
    ch_hat = _hihat(False, rng)
    op_hat = _hihat(True, rng)
    clp = _clap(rng)

    # DEC_A1: 124 BPM Disco four-on-the-floor + C-major verse / F-major bridge modulation + octave disco bass
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    beat = 60.0 / 124.0
    chords_v = [("C2", ["C4", "E4", "G4"]), ("G1", ["B3", "D4", "G4"]), ("A1", ["C4", "E4", "A4"]), ("F1", ["C4", "F4", "A4"])]
    chords_b = [("F2", ["F4", "A4", "C5"]), ("Bb1", ["D4", "F4", "Bb4"]), ("G1", ["D4", "G4", "B4"]), ("C2", ["E4", "G4", "C5"])]
    for b in range(int(dur_gen / beat)):
        t = b * beat
        q = int(t // 30.0)
        _place(buf, kicks[min(5, len(kicks) - 1)], t, 0.35, 0.95)
        if b % 2 == 1:
            _place(buf, snares[min(4, len(snares) - 1)], t, 0.30, 0.80)
        _place(buf, ch_hat, t, 0.06, 0.30 + 0.15 * (q % 2), pan=0.2)
        _place(buf, op_hat, t + beat * 0.5, 0.18, 0.45, pan=-0.2)
        root, ch = (chords_b if q in (1, 2) else chords_v)[(b // 4) % 4]
        rm = _note_to_midi(root) + (5 if q == 2 else 0)
        _place(buf, _pop_stab(rm, beat * 0.42, 0.8 + 0.5 * (q in (1, 3))), t, beat * 0.42, 0.45)
        _place(buf, _pop_stab(rm + 12, beat * 0.42, 0.9 + 0.6 * (q in (1, 3))), t + beat * 0.5, beat * 0.42, 0.42)
        if b % 2 == 0 or (b % 4 == 3):
            shift = 12 if q == 3 else (5 if q == 2 else 0)
            for nn in ch:
                _place(buf, _get_pitched(piano, _note_to_midi(nn) + shift, cache), t, beat * 0.85, 0.24)
    _master_decoy(buf, expected_paths["DEC_A1_DISCO_CLUB"])

    # DEC_A2: 128 BPM EDM Pop Club Beat with intro/breakdown/drop dynamics
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    beat = 60.0 / 128.0
    chords_a2 = [("F1", ["F4", "A4", "C5"]), ("C2", ["E4", "G4", "C5"]), ("D2", ["F4", "A4", "D5"]), ("Bb1", ["F4", "Bb4", "D5"])]
    for b in range(int(dur_gen / beat)):
        t = b * beat
        q = int(t // 30.0)
        mod = 5 if q == 2 else (2 if q == 1 else 0)
        drop_g = 1.0 if q in (1, 3) else 0.55
        _place(buf, kicks[-1], t, 0.32, drop_g)
        if b % 2 == 1:
            _place(buf, clp, t, 0.20, 0.85 * drop_g)
        if q >= 1:
            for sub in range(4):
                _place(buf, ch_hat, t + sub * beat * 0.25, 0.05, (0.40 if sub == 2 else 0.18) * drop_g, pan=0.15)
        root, ch = chords_a2[(b // 4) % 4]
        _place(buf, _pop_stab(_note_to_midi(root) + mod, beat * 0.35), t + beat * 0.5, beat * 0.35, 0.48 * drop_g)
        shift = mod + (12 if q in (1, 3) else (-12 if q == 0 else 0))
        for nn in ch:
            _place(buf, _pop_stab(_note_to_midi(nn) + shift, beat * 0.4, 1.4 if q >= 1 else 0.6), t + (beat * 0.5 if b % 2 else 0.0), beat * 0.4, 0.26)
    _master_decoy(buf, expected_paths["DEC_A2_EDM_POP"])

    # DEC_A3: 116 BPM Funk-Pop Groove
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    beat = 60.0 / 116.0
    chords_a3 = [("G1", ["G4", "B4", "D5"]), ("E1", ["G4", "B4", "E5"]), ("C2", ["G4", "C5", "E5"]), ("D2", ["F#4", "A4", "D5"])]
    chords_a3b = [("E1", ["E4", "G4", "B4"]), ("A1", ["E4", "A4", "C5"]), ("D2", ["F#4", "A4", "D5"]), ("G1", ["G4", "B4", "D5"])]
    for b in range(int(dur_gen / beat)):
        t = b * beat
        q = int(t // 30.0)
        if b % 4 in (0, 2):
            _place(buf, kicks[min(3, len(kicks) - 1)], t, 0.3, 0.9)
        if b % 4 == 2:
            _place(buf, kicks[min(2, len(kicks) - 1)], t + beat * 0.5, 0.25, 0.65)
        if b % 2 == 1:
            _place(buf, snares[-1], t, 0.25, 0.85)
        if q >= 1:
            _place(buf, ch_hat, t, 0.05, 0.36)
            _place(buf, ch_hat, t + beat * 0.5, 0.05, 0.32)
        root, ch = (chords_a3b if q == 2 else chords_a3)[(b // 4) % 4]
        _place(buf, _pop_stab(_note_to_midi(root), beat * 0.45, 0.6 + 0.6 * (q in (1, 3))), t, beat * 0.45, 0.4)
        shift = 12 if q in (1, 3) else 0
        for step_off in (0.0, 0.75):
            for nn in ch:
                _place(buf, _get_pitched(piano, _note_to_midi(nn) + shift, cache), t + step_off * beat, beat * 0.5, 0.28)
    _master_decoy(buf, expected_paths["DEC_A3_FUNK_POP"])

    # DEC_B1: Solo Piano 3/4 Waltz (102 BPM Am -> Dm modulation in Q3, ZERO organ/subbass)
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    beat = 60.0 / 102.0
    prog_b1 = [("A2", ["C4", "E4", "A4"]), ("F2", ["A3", "C4", "F4"]), ("C3", ["E4", "G4", "C5"]), ("G2", ["B3", "D4", "G4"])]
    for bar in range(int(dur_gen / (3.0 * beat))):
        t0 = bar * 3.0 * beat
        q = int(t0 // 30.0)
        root, ch = prog_b1[bar % 4]
        mod = 5 if q == 2 else (2 if q == 1 else 0)
        shift = mod + (12 if q == 2 else (0 if q in (1, 3) else -12))
        _place(buf, _get_pitched(piano, _note_to_midi(root) + mod + 12, cache), t0, beat * 1.4, 0.50, rel=0.22)
        for b in (1, 2):
            for nn in ch:
                _place(buf, _get_pitched(piano, _note_to_midi(nn) + shift, cache), t0 + b * beat, beat * 0.65, 0.28, rel=0.20)
    _master_decoy(buf, expected_paths["DEC_B1_SOLO_PIANO_WALTZ"])

    # DEC_B2: Solo Piano Nocturne (68 BPM Cm -> Fm modulation in Q2/Q3, ZERO synth/organ)
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    beat = 60.0 / 68.0
    prog_b2 = [("C3", ["Eb4", "G4", "C5", "G4"]), ("Ab2", ["C4", "Eb4", "Ab4", "Eb4"]), ("F2", ["Ab3", "C4", "F4", "C4"]), ("G2", ["B3", "D4", "G4", "D4"])]
    for bar in range(int(dur_gen / (4.0 * beat))):
        t0 = bar * 4.0 * beat
        q = int(t0 // 30.0)
        root, arp = prog_b2[bar % 4]
        mod = 5 if q == 2 else (3 if q == 1 else 0)
        shift = mod + (12 if q == 2 else (-12 if q == 0 else 0))
        _place(buf, _get_pitched(piano, _note_to_midi(root) + mod, cache), t0, beat * 3.5, 0.5, rel=0.5)
        for i in range(8):
            _place(buf, _get_pitched(piano, _note_to_midi(arp[i % 4]) + shift, cache), t0 + i * beat * 0.5, beat * 0.9, 0.32, rel=0.4)
    _master_decoy(buf, expected_paths["DEC_B2_SOLO_PIANO_NOCTURNE"])

    # DEC_B3: Solo Piano Chorale (82 BPM Dm, steady quarter pulse, ZERO organ/orchestra)
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    beat = 60.0 / 82.0
    prog_b3 = [["D3", "A3", "D4", "F4"], ["Bb2", "F3", "Bb3", "D4"], ["G2", "D3", "G3", "Bb3"], ["A2", "E3", "A3", "C#4"]]
    for bar in range(int(dur_gen / (4.0 * beat))):
        t0 = bar * 4.0 * beat
        q = int(t0 // 30.0)
        ch = prog_b3[bar % 4]
        mod = 5 if q == 2 else 0
        shift = mod + (12 if q == 2 else (-12 if q == 0 else 0))
        for b in range(4):
            gain_b = 0.42 if b == 0 else (0.32 if b == 2 else 0.24)
            _place(buf, _get_pitched(piano, _note_to_midi(ch[0]) + mod, cache), t0 + b * beat, beat * 1.1, gain_b, rel=0.35)
            if b in (0, 2):
                for nn in ch[1:]:
                    _place(buf, _get_pitched(piano, _note_to_midi(nn) + shift, cache), t0 + b * beat, beat * 1.5, 0.28, rel=0.40)
            else:
                _place(buf, _get_pitched(piano, _note_to_midi(ch[2]) + shift, cache), t0 + b * beat, beat * 0.9, 0.24, rel=0.30)
    _master_decoy(buf, expected_paths["DEC_B3_SOLO_PIANO_CHORALE"])

    # DEC_C1: Shuffled Chromatic Notes + Broken Arrhythmic Timing
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    t_cur = 0.0
    while t_cur < dur_gen - 0.5:
        q = int(t_cur // 30.0)
        dt = float(rng.uniform(0.06, 0.62))
        lo_m, hi_m = [(36, 62), (45, 76), (56, 88), (42, 74)][min(3, q)]
        for _ in range(int(rng.integers(1, 5))):
            mn = int(rng.integers(lo_m, hi_m))
            bank_c = piano if rng.random() < 0.65 else harp
            _place(buf, _get_pitched(bank_c, mn, cache), t_cur + float(rng.uniform(0, 0.04)), float(rng.uniform(0.15, 0.7)), float(rng.uniform(0.18, 0.48)), rel=0.25, pan=float(rng.uniform(-0.6, 0.6)))
        t_cur += dt
    _master_decoy(buf, expected_paths["DEC_C1_SHUFFLED_NOTES_VCSL"])

    # DEC_C2: Scrambled Real Track Slices + Random Semitone Pitch Shifts
    raw_inter = subprocess.check_output(
        [FFMPEG_BIN, "-nostdin", "-v", "error", "-i", str(src_track), "-f", "f32le", "-ac", "2", "-ar", str(SR_GEN), "pipe:1"]
    )
    arr_inter = np.frombuffer(raw_inter, dtype=np.float32).reshape(-1, 2).copy()
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    pos = 0
    while pos < n_samp - SR_GEN:
        q = int((pos / SR_GEN) // 30.0)
        sl_len = int(rng.uniform(0.14, 0.38) * SR_GEN)
        src_i = int(rng.integers(0, max(1, len(arr_inter) - sl_len * 2)))
        seg = arr_inter[src_i : src_i + sl_len * 2]
        semi = [-5, 0, +7, -2][min(3, q)] + int(rng.choice([-4, -3, -1, 1, 3, 4]))
        ratio = 2.0 ** (semi / 12.0)
        n_out = min(sl_len, max(256, int(len(seg) / ratio)))
        idx = np.linspace(0, min(len(seg) - 1, int(n_out * ratio)), n_out, dtype=np.float32)
        lo = np.floor(idx).astype(np.int32)
        hi = np.minimum(lo + 1, len(seg) - 1)
        frac = (idx - lo)[:, None]
        warped = (seg[lo] * (1.0 - frac) + seg[hi] * frac).astype(np.float32)
        fade = min(int(0.015 * SR_GEN), len(warped) // 3)
        if fade > 1:
            w = np.linspace(0.0, 1.0, fade, dtype=np.float32)[:, None]
            warped[:fade] *= w
            warped[-fade:] *= (1.0 - w)
        end = min(n_samp, pos + len(warped))
        buf[pos:end] += warped[: end - pos]
        pos += len(warped) + int(rng.uniform(0.0, 0.12) * SR_GEN)
    _master_decoy(buf, expected_paths["DEC_C2_SCRAMBLED_TRACK_SLICES"])

    # DEC_C3: Bitonal Clashing Harmony + Erratic Drifting Tempo
    buf = np.zeros((n_samp, 2), dtype=np.float32)
    t_cur = 0.0
    while t_cur < dur_gen - 0.8:
        q = int(t_cur // 30.0)
        bar_beat = float(rng.uniform(0.28, 1.05))
        lo_r, hi_r = [(38, 52), (48, 64), (56, 72), (44, 60)][min(3, q)]
        r1 = int(rng.integers(lo_r, hi_r))
        r2 = r1 + int(rng.choice([1, 6, 11, 13]))
        for st in range(4):
            st_t = t_cur + st * bar_beat * float(rng.uniform(0.65, 1.35))
            if st_t >= dur_gen:
                break
            for m in (r1 + st, r2 + (st * 3) % 7, r1 + 13):
                _place(buf, _get_pitched(piano, m, cache), st_t, bar_beat * 0.7, 0.30, rel=0.22)
            if st == 0:
                _place(buf, _get_pitched(org_q, r2 - 12, cache), st_t, bar_beat * 1.5, 0.25, rel=0.25)
        t_cur += bar_beat * 2.5
    _master_decoy(buf, expected_paths["DEC_C3_BROKEN_HARMONY_TEMPO"])

    meta = {
        "version": DECOY_MANIFEST_VERSION,
        "sources": expected_sources,
        "decoys": [d["id"] for d in DECOY_SPECS],
        "sha256": {did: _sha256_file(p) for did, p in expected_paths.items()},
    }
    manifest_path.write_text(json.dumps(meta, indent=2))
    return expected_paths, meta


# --- Multi-Vector Evaluation --------------------------------------------------

def _stratified_hpss_stats(y: np.ndarray, sr: int = SR) -> tuple[float, float, float, float]:
    """Compute percussive ratio, percussive onset crest, club-band AC, and overall beat AC over 4x12s windows."""
    win = 12 * sr
    n = len(y)
    if n <= win:
        slices = [y]
    else:
        starts = np.linspace(0, n - win, 4, dtype=int)
        slices = [y[s : s + win] for s in starts]

    perc_ratios, crests, club_acs, beat_acs = [], [], [], []
    fps = sr / 512.0
    lo_c, hi_c = int(fps * 60 / 136), int(fps * 60 / 112)
    lo_b, hi_b = int(fps * 60 / 180), int(fps * 60 / 55)

    for sl in slices:
        _, y_p = librosa.effects.hpss(sl, margin=2.0, n_fft=1024, hop_length=512)
        e_tot = float(np.sum(sl**2) + 1e-12)
        perc_ratios.append(float(np.sum(y_p**2) / e_tot))
        oenv_p = librosa.onset.onset_strength(y=y_p, sr=sr, hop_length=512)
        crests.append(float(np.percentile(oenv_p, 98) / (np.median(oenv_p) + 1e-6)))
        ac = librosa.autocorrelate(oenv_p, max_size=int(2.0 * fps))
        ac_norm = ac / (ac[0] + 1e-9)
        club_acs.append(float(np.max(ac_norm[lo_c : hi_c + 1])))
        beat_acs.append(float(np.max(ac_norm[lo_b : hi_b + 1])))

    return (
        float(np.mean(perc_ratios)),
        float(np.mean(crests)),
        float(np.mean(club_acs)),
        float(np.mean(beat_acs)),
    )


def strict_p11_p14_check(concert_row: dict[str, Any]) -> tuple[bool, list[str]]:
    """Enforce flagship P11 (LRA>=6.0, dyn>=6.5, crest>=4.0) + P12-P14 (LUFS, peak<=-1.2dBFS) even on non-shipped decoys."""
    errs: list[str] = []
    lufs = concert_row.get("lufs")
    lra = concert_row.get("lra_lu")
    dyn = concert_row.get("dyn_span_db")
    crest = concert_row.get("crest")
    peak = concert_row.get("peak_dbfs")
    if not concert_row.get("p12_ok"):
        errs.append(f"P12(lufs={lufs},peak={peak})")
    if peak is None or peak > -1.2:
        errs.append(f"peak={peak}>-1.2")
    if lra is None or lra < act.P11_MIN_LRA_LU:
        errs.append(f"lra={lra}<{act.P11_MIN_LRA_LU}")
    if dyn is None or dyn < act.P11_MIN_DYN_DB:
        errs.append(f"dyn={dyn}<{act.P11_MIN_DYN_DB}")
    if crest is None or crest < act.P11_MIN_CREST:
        errs.append(f"crest={crest}<{act.P11_MIN_CREST}")
    if not concert_row.get("p13_ok"):
        errs.append(f"P13(dur={concert_row.get('dur_s')},evol={concert_row.get('spec_evol')})")
    if not concert_row.get("p14_ok"):
        errs.append(f"P14(seam={concert_row.get('seam_delta')})")
    return len(errs) == 0, errs


def evaluate_dsp_vectors(
    y: np.ndarray,
    sr: int = SR,
    contract: dict[str, Any] | None = None,
    concert_row: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run Vectors 1-3 (Harmonic, Spectral/Instrumentation, Rhythmic/Concert) on mono float32 audio."""
    contract = contract or {}
    reasons: list[str] = []

    rms = float(np.sqrt(np.mean(y**2) + 1e-12))
    rms_db = float(20.0 * np.log10(rms))
    clip_pct = float(100.0 * np.mean(np.abs(y) >= 0.995))

    if rms_db < -40.0:
        reasons.append(f"silence/underlevel rms={rms_db:.1f}dB")
    if clip_pct > 0.5:
        reasons.append(f"hard_clipping={clip_pct:.2f}%")

    # --- Vector 1: Harmonic Coherence, Key Fit, Triad Consonance & Progression ---
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=1024)
    c_mean = np.mean(chroma, axis=1) + 1e-9
    tonal_focus = float(np.max(c_mean) / np.mean(c_mean))
    c_global_n = c_mean / (np.linalg.norm(c_mean) + 1e-9)
    key_fit = float(np.max(c_global_n @ SCALE_M))

    q_len = max(1, chroma.shape[1] // 4)
    q_vecs = [np.mean(chroma[:, i * q_len : (i + 1) * q_len], axis=1) for i in range(4)]
    q_dists = []
    for i in range(3):
        a, b = q_vecs[i], q_vecs[i + 1]
        cos = float(np.dot(a, b) / ((np.linalg.norm(a) * np.linalg.norm(b)) + 1e-9))
        q_dists.append(1.0 - cos)
    harm_evo = float(np.mean(q_dists))

    blk = 11  # ~0.51 s blocks
    nb = max(2, chroma.shape[1] // blk)
    c_blk = chroma[:, : nb * blk].reshape(12, nb, blk).mean(axis=2)
    c_blk_n = c_blk / (np.linalg.norm(c_blk, axis=0, keepdims=True) + 1e-9)
    triad_cons = float(np.mean(np.max(c_blk_n.T @ TRIAD_M, axis=1)))
    harm_jump = float(np.mean(1.0 - np.sum(c_blk_n[:, :-1] * c_blk_n[:, 1:], axis=0)))

    if tonal_focus < 1.25:
        reasons.append(f"atonal_focus={tonal_focus:.2f}<1.25")
    if harm_evo < 0.008:
        reasons.append(f"static_flatline={harm_evo:.4f}<0.008")
    if key_fit < 0.80:
        reasons.append(f"broken_key_fit={key_fit:.3f}<0.80")
    if triad_cons < 0.70:
        reasons.append(f"broken_triad_cons={triad_cons:.3f}<0.70")
    if harm_jump > 0.19:
        reasons.append(f"chaotic_harm_jump={harm_jump:.3f}>0.19")

    m_harm = min(
        (tonal_focus - 1.25) / 0.50,
        (harm_evo - 0.008) / 0.02,
        (key_fit - 0.80) / 0.10,
        (triad_cons - 0.70) / 0.10,
        (0.19 - harm_jump) / 0.10,
    )

    # --- Vector 2: Spectral Richness, Sustain & Instrumentation Contract ---
    flatness = float(np.median(librosa.feature.spectral_flatness(y=y)))
    freqs, psd = signal.welch(y, fs=sr, nperseg=4096)
    total_p = float(np.sum(psd) + 1e-18)
    bands = [(30, 90), (90, 220), (220, 550), (550, 1400), (1400, 3500), (3500, 9000)]
    band_shares = [float(np.sum(psd[(freqs >= lo) & (freqs < hi)]) / total_p) for lo, hi in bands]
    active_bands = sum(1 for sh in band_shares if sh >= 0.015)

    if flatness > 0.18:
        reasons.append(f"noise_like={flatness:.3f}>0.18")
    if active_bands < 3:
        reasons.append(f"narrowband={active_bands}<3")

    mid = y[len(y) // 2 : int(len(y) * 0.85)]
    f_c, p_c = signal.welch(mid, fs=sr, nperseg=4096)
    climax_sub = float(np.sum(p_c[(f_c >= 30) & (f_c < 90)]) / (np.sum(p_c) + 1e-18))

    hop_s = int(0.05 * sr)
    n_f = len(y) // hop_s
    rms_50 = np.sqrt(np.mean(y[: n_f * hop_s].reshape(n_f, hop_s) ** 2, axis=1) + 1e-12)
    w2 = 40  # 2.0 s windows
    nw = max(1, n_f // w2)
    rw = rms_50[: nw * w2].reshape(nw, w2)
    sustain_ratio = float(np.median(np.percentile(rw, 20, axis=1) / (np.percentile(rw, 80, axis=1) + 1e-9)))

    sub_min = contract.get("require_subbass_min")
    m_sub = 1.0
    if sub_min is not None:
        m_sub = (climax_sub - sub_min) / 0.05
        if climax_sub < sub_min:
            reasons.append(f"missing_subbass={climax_sub:.3f}<{sub_min}")

    sust_min = contract.get("require_sustain_min")
    m_sust = 1.0
    if sust_min is not None:
        m_sust = (sustain_ratio - sust_min) / 0.15
        if sustain_ratio < sust_min:
            reasons.append(f"missing_organ_synth_sustain={sustain_ratio:.3f}<{sust_min}")

    m_spec = min(
        (0.18 - flatness) / 0.10,
        (active_bands - 3) / 2.0,
        m_sub,
        m_sust,
    )
    if rms_db < -40.0:
        m_spec = min(m_spec, (rms_db + 40.0) / 10.0)
    if clip_pct > 0.5:
        m_spec = min(m_spec, (0.5 - clip_pct) / 5.0)

    # --- Vector 3: Rhythmic Periodicity, Anti-Club-Beat, 3/4 Meter & Concert P11-P14 ---
    perc_ratio, perc_crest, club_ac, beat_ac = _stratified_hpss_stats(y, sr)
    club_index = float(perc_crest * club_ac * math.sqrt(max(0.0, perc_ratio)))

    if beat_ac < 0.55:
        reasons.append(f"broken_rhythm beat_ac={beat_ac:.3f}<0.55")
    if club_index > 4.5:
        reasons.append(f"club_beat_index={club_index:.2f}>4.50")

    r3_r4 = None
    m_meter = 1.0
    bpm_req = contract.get("require_3_4_bpm")
    if bpm_req is not None:
        beat_s = 60.0 / float(bpm_req)
        hop = int(0.01 * sr)
        n_b = len(y) // hop
        env = np.sqrt(np.mean(y[: n_b * hop].reshape(n_b, hop) ** 2, axis=1) + 1e-12)
        ez = env - env.mean()
        lag3 = int(round(3.0 * beat_s / 0.01))
        lag4 = int(round(4.0 * beat_s / 0.01))
        r3 = float(np.dot(ez[:-lag3], ez[lag3:]) / (np.dot(ez, ez) + 1e-12))
        r4 = float(np.dot(ez[:-lag4], ez[lag4:]) / (np.dot(ez, ez) + 1e-12))
        r3_r4 = (round(r3, 3), round(r4, 3))
        m_meter = (r3 - r4) / 0.10
        if r3 <= r4:
            reasons.append(f"meter_not_3_4 R3={r3:.3f}<=R4={r4:.3f}")

    p_ok = True
    concert_strict_ok = True
    concert_strict_errs: list[str] = []
    concert_meta: dict[str, Any] = {}
    m_concert = 1.0
    if concert_row is not None:
        p_ok = bool(concert_row["p11_ok"] and concert_row["p12_ok"] and concert_row["p13_ok"] and concert_row["p14_ok"])
        concert_strict_ok, concert_strict_errs = strict_p11_p14_check(concert_row)
        concert_meta = {
            "lufs": concert_row.get("lufs"),
            "lra_lu": concert_row.get("lra_lu"),
            "dyn_span_db": concert_row.get("dyn_span_db"),
            "peak_dbfs": concert_row.get("peak_dbfs"),
            "crest": concert_row.get("crest"),
            "spec_evol": concert_row.get("spec_evol"),
            "seam_delta": concert_row.get("seam_delta"),
        }
        if not p_ok:
            reasons.append("concert_P11_P14_fail")
            m_concert = -1.0

    m_rhythm = min(
        (beat_ac - 0.55) / 0.20,
        (4.5 - club_index) / 2.5,
        m_meter,
        m_concert,
    )

    return {
        "dsp_pass": len(reasons) == 0,
        "reasons": reasons,
        "rms_db": round(rms_db, 1),
        "tonal_focus": round(tonal_focus, 2),
        "harm_evo": round(harm_evo, 4),
        "key_fit": round(key_fit, 3),
        "triad_cons": round(triad_cons, 3),
        "harm_jump": round(harm_jump, 3),
        "flatness": round(flatness, 4),
        "active_bands": active_bands,
        "subbass": round(climax_sub, 3),
        "sustain": round(sustain_ratio, 3),
        "perc_ratio": round(perc_ratio, 3),
        "perc_crest": round(perc_crest, 2),
        "club_ac": round(club_ac, 3),
        "club_index": round(club_index, 2),
        "beat_ac": round(beat_ac, 3),
        "r3_r4": r3_r4,
        "p11_p14": p_ok,
        "concert_strict_ok": concert_strict_ok,
        "concert_strict_errs": concert_strict_errs,
        **concert_meta,
        "m_harm": round(float(m_harm), 3),
        "m_spec": round(float(m_spec), 3),
        "m_rhythm": round(float(m_rhythm), 3),
    }


def run_corrupted_sanity() -> tuple[bool, list[dict[str, Any]]]:
    """Quick fail-closed self-test on silence & hard clipping (isolated from real-decoy ROC/FPR)."""
    rng = np.random.default_rng(42)
    n = SR * 8
    cases = [
        ("CORRUPT_1_SILENCE", np.zeros(n, dtype=np.float32)),
        ("CORRUPT_2_HARD_CLIPPING", np.clip(rng.standard_normal(n) * 3.0, -1.0, 1.0).astype(np.float32)),
    ]
    rows: list[dict[str, Any]] = []
    for name, wav in cases:
        res = evaluate_dsp_vectors(wav, sr=SR)
        rows.append({"id": name, "rejected": not res["dsp_pass"], "reasons": res["reasons"]})
    return all(r["rejected"] for r in rows), rows


# --- Vector 4: Contrastive CLAP Semantic Alignment ----------------------------

def _load_clap() -> tuple[Any, Any, str]:
    import torch
    from transformers import ClapModel, ClapProcessor

    device = "cuda" if torch.cuda.is_available() else "cpu"
    try:
        model = ClapModel.from_pretrained(CLAP_MODEL_ID, local_files_only=True).to(device).eval()
        proc = ClapProcessor.from_pretrained(CLAP_MODEL_ID, local_files_only=True)
    except Exception:
        model = ClapModel.from_pretrained(CLAP_MODEL_ID).to(device).eval()
        proc = ClapProcessor.from_pretrained(CLAP_MODEL_ID)
    return model, proc, device


def _embed_audio_batched(model: Any, proc: Any, device: str, path: Path) -> np.ndarray:
    import torch

    audio = decode_mono(path, SR_GEN)
    win = 10 * SR_GEN
    chunks = [audio[i : i + win] for i in range(0, max(1, len(audio) - win + 1), win)] or [audio]
    inp = proc(audio=chunks, sampling_rate=SR_GEN, return_tensors="pt", padding=True).to(device)
    with torch.no_grad():
        emb = model.get_audio_features(**inp)
        if not isinstance(emb, torch.Tensor):
            emb = emb.pooler_output
        emb = emb / emb.norm(dim=-1, keepdim=True).clamp(min=1e-8)
    mean = emb.mean(dim=0, keepdim=True)
    mean = mean / mean.norm(dim=-1, keepdim=True).clamp(min=1e-8)
    return mean.cpu().numpy()[0]


def _embed_texts(model: Any, proc: Any, device: str, texts: list[str]) -> dict[str, np.ndarray]:
    import torch

    inp = proc(text=texts, return_tensors="pt", padding=True).to(device)
    with torch.no_grad():
        emb = model.get_text_features(**inp)
        if not isinstance(emb, torch.Tensor):
            emb = emb.pooler_output
        emb = emb / emb.norm(dim=-1, keepdim=True).clamp(min=1e-8)
    arr = emb.cpu().numpy()
    return {t: arr[i] for i, t in enumerate(texts)}


# --- ROC / AUC / FPR@TPR=0.95 Gate --------------------------------------------

def compute_separation_metrics(pos_scores: list[float], neg_scores: list[float]) -> dict[str, Any]:
    """Compute ROC-AUC and FPR@TPR=0.95 from continuous composite oracle scores."""
    pos = np.asarray(pos_scores, dtype=np.float64)
    neg = np.asarray(neg_scores, dtype=np.float64)
    n_pos, n_neg = len(pos), len(neg)

    # Threshold guaranteeing TPR >= 0.95 on the positive set:
    # Sort descending and take index ceil(0.95 * n_pos) - 1 (for n_pos=9, all 9 must pass -> min(pos)).
    sorted_pos = np.sort(pos)[::-1]
    k_idx = min(n_pos - 1, max(0, math.ceil(0.95 * n_pos) - 1))
    tau_tpr95 = float(sorted_pos[k_idx])
    tau_q05 = float(np.quantile(pos, 0.05))

    tpr_at_tau = float(np.mean(pos >= tau_tpr95))
    fpr_at_tpr95 = float(np.mean(neg >= tau_tpr95))
    fpr_at_q05 = float(np.mean(neg >= tau_q05))

    # Exact Mann-Whitney ROC-AUC
    wins = 0.0
    for sp in pos:
        for sn in neg:
            if sp > sn:
                wins += 1.0
            elif sp == sn:
                wins += 0.5
    roc_auc = wins / float(n_pos * n_neg)

    return {
        "n_pos": n_pos,
        "n_neg": n_neg,
        "pos_min": round(float(np.min(pos)), 3),
        "pos_median": round(float(np.median(pos)), 3),
        "neg_max": round(float(np.max(neg)), 3),
        "neg_median": round(float(np.median(neg)), 3),
        "tau_tpr95": round(tau_tpr95, 3),
        "tau_q05": round(tau_q05, 3),
        "tpr_at_tau": round(tpr_at_tau, 4),
        "fpr_at_tpr95": round(fpr_at_tpr95, 4),
        "fpr_at_q05": round(fpr_at_q05, 4),
        "roc_auc": round(roc_auc, 4),
        "overlap_detected": bool(fpr_at_tpr95 > 0.0 or np.min(pos) <= np.max(neg)),
    }


def _eval_dsp_worker(task: tuple[str, str, dict[str, Any] | None]) -> tuple[str, dict[str, Any]]:
    tid, path_str, contract = task
    path = Path(path_str)
    y = decode_mono(path, SR)
    concert_row = act.audit_track(path)
    dsp = evaluate_dsp_vectors(y, SR, contract=contract, concert_row=concert_row)
    return tid, dsp


def main() -> int:
    ap = argparse.ArgumentParser(description="Multi-vector music oracle with real musical hard-negative decoys & FPR@TPR=0.95 gate.")
    ap.add_argument("--decoy-dir", type=Path, default=Path(os.environ.get("EPHEMERIS_DECOY_DIR", "/tmp/opencode/music-oracle-decoys")))
    ap.add_argument("--rebuild-decoys", action="store_true", help="Force deterministic regeneration of decoy cache.")
    ap.add_argument("--json", type=Path, default=None, help="Optional path to save full JSON baseline report.")
    args = ap.parse_args()

    t0 = time.time()
    sanity_ok, sanity_rows = run_corrupted_sanity()
    sanity_summary = ", ".join(f"{r['id']}:{'REJECTED' if r['rejected'] else 'BREACH'}" for r in sanity_rows)
    print(f"=== Vector 0: Corrupted-Signal Sanity Self-Test ===\n  sanity_corrupted={'PASS' if sanity_ok else 'FAIL'} ({sanity_summary})\n", flush=True)
    if not sanity_ok:
        print("FATAL: Corrupted-signal sanity self-test breached!", file=sys.stderr)
        return 1

    decoy_paths, decoy_meta = build_or_load_decoys(args.decoy_dir, rebuild=args.rebuild_decoys)

    tracks = sorted(TRACKS_DIR.glob("*.ogg"))
    if len(tracks) != 9:
        print(f"FATAL: Expected 9 tracks in {TRACKS_DIR}, found {len(tracks)}", file=sys.stderr)
        return 1

    # Run DSP + P11-P14 concert audits across all 18 items in parallel
    dsp_tasks: list[tuple[str, str, dict[str, Any] | None]] = []
    for d in DECOY_SPECS:
        tgt = d["target_contract"]
        dsp_tasks.append((d["id"], str(decoy_paths[d["id"]]), TRACK_CONTRACTS[tgt] if tgt else None))
    for p in tracks:
        dsp_tasks.append((p.stem, str(p), TRACK_CONTRACTS.get(p.stem)))

    dsp_map: dict[str, dict[str, Any]] = {}
    with ProcessPoolExecutor(max_workers=min(6, os.cpu_count() or 4)) as pool:
        for tid, dsp in pool.map(_eval_dsp_worker, dsp_tasks):
            dsp_map[tid] = dsp

    # Load CLAP and pre-embed all positive and decoy texts once
    clap_model, clap_proc, clap_device = _load_clap()
    all_texts: list[str] = []
    for spec in TRACK_CONTRACTS.values():
        for txt in [spec["positive"], *spec["decoys"]]:
            if txt not in all_texts:
                all_texts.append(txt)
    text_embs = _embed_texts(clap_model, clap_proc, clap_device, all_texts)

    def eval_item(path: Path, tid: str, contract: dict[str, Any] | None, is_decoy: bool) -> dict[str, Any]:
        dsp = dsp_map[tid]

        a_emb = _embed_audio_batched(clap_model, clap_proc, clap_device, path)
        if contract is not None:
            pos_sim = float(np.dot(a_emb, text_embs[contract["positive"]]))
            dec_sims = [(d_txt, float(np.dot(a_emb, text_embs[d_txt]))) for d_txt in contract["decoys"]]
        else:
            # Best-case (anti-Goodhart) positive match across all 9 Ephemeris track prompts
            best_tid = max(TRACK_CONTRACTS, key=lambda k: float(np.dot(a_emb, text_embs[TRACK_CONTRACTS[k]["positive"]])))
            best_spec = TRACK_CONTRACTS[best_tid]
            pos_sim = float(np.dot(a_emb, text_embs[best_spec["positive"]]))
            dec_sims = [(d_txt, float(np.dot(a_emb, text_embs[d_txt]))) for d_txt in best_spec["decoys"]]

        top_dec_txt, max_dec = max(dec_sims, key=lambda kv: kv[1])
        clap_margin = pos_sim - max_dec
        m_sem = clap_margin / 0.10

        reasons = list(dsp["reasons"])
        if clap_margin < 0.0:
            reasons.append(f"clap_margin={clap_margin:+.4f}<0")

        score = min(dsp["m_harm"], dsp["m_spec"], dsp["m_rhythm"], m_sem)
        passed = (len(reasons) == 0) and (score >= 0.0)

        return {
            "id": tid,
            "is_decoy": is_decoy,
            "pass": passed,
            "score": round(float(score), 3),
            "m_sem": round(float(m_sem), 3),
            "clap_pos": round(pos_sim, 4),
            "clap_neg": round(max_dec, 4),
            "clap_margin": round(clap_margin, 4),
            "top_decoy": top_dec_txt[:36],
            **dsp,
            "reasons": reasons,
        }

    # --- Evaluate 9 Real Hard-Negative Decoys ---
    print("=== Vector 4A: Real Musical Hard-Negative Decoys (3 Classes x 3 Variants, 120s P11-P14 Mastered) ===", flush=True)
    print(f"{'DECOY_ID':28s} {'CLASS':21s} {'P11-14':>6s} {'LRA':>4s} {'DYN':>4s} {'PEAK':>5s} {'KEY':>5s} {'TRIAD':>5s} {'BEAT':>5s} {'CLUB':>5s} {'SUB%':>5s} {'SUST':>5s} {'CLAP_M':>7s} {'SCORE':>6s}  RESULT")
    print("-" * 142)
    neg_rows: list[dict[str, Any]] = []
    for d in DECOY_SPECS:
        did = d["id"]
        tgt = d["target_contract"]
        contract = TRACK_CONTRACTS[tgt] if tgt else None
        row = eval_item(decoy_paths[did], did, contract, is_decoy=True)
        row["class"] = d["class"]
        row["target_contract"] = tgt
        neg_rows.append(row)
        st = "REJECTED_OK" if not row["pass"] else "BREACH_PASS"
        p_lbl = "PASS" if row["concert_strict_ok"] else "FAIL"
        lra_v = row.get("lra_lu") or 0.0
        dyn_v = row.get("dyn_span_db") or 0.0
        pk_v = row.get("peak_dbfs") or 0.0
        print(
            f"{did:28s} {d['class']:21s} {p_lbl:>6s} {lra_v:4.1f} {dyn_v:4.1f} {pk_v:+5.1f} "
            f"{row['key_fit']:5.3f} {row['triad_cons']:5.3f} {row['beat_ac']:5.3f} {row['club_index']:5.2f} "
            f"{row['subbass']*100:4.1f}% {row['sustain']:5.3f} {row['clap_margin']:+7.4f} {row['score']:+6.3f}  "
            f"{st} ({','.join(row['reasons'][:3])})",
            flush=True,
        )
    decoy_hygiene_ok = all(r["concert_strict_ok"] for r in neg_rows)
    if not decoy_hygiene_ok:
        bad = [(r["id"], r["concert_strict_errs"]) for r in neg_rows if not r["concert_strict_ok"]]
        print(f"FATAL: Decoy technical P11-P14 hygiene failed (decoys must not fail on clipping/dynamics): {bad}", file=sys.stderr)

    # --- Evaluate 9 Shipped Positives ---
    print("\n=== Vectors 1-4: 9 Shipped Tracks (Harmonic + Spectral/Sub-Bass + Rhythm/P11-14 + CLAP Semantic) ===", flush=True)
    print(f"{'TRACK':18s} {'P11-14':>6s} {'KEY':>5s} {'TRIAD':>5s} {'JUMP':>5s} {'BEAT':>5s} {'CLUB':>5s} {'SUB%':>5s} {'SUST':>5s} {'3/4':>11s} {'CLAP_M':>7s} {'SCORE':>6s}  STATUS")
    print("-" * 124)
    pos_rows: list[dict[str, Any]] = []
    for p in tracks:
        tid = p.stem
        row = eval_item(p, tid, TRACK_CONTRACTS.get(tid), is_decoy=False)
        pos_rows.append(row)
        m_str = f"{row['r3_r4'][0]:+.2f}/{row['r3_r4'][1]:+.2f}" if row["r3_r4"] else "    —     "
        st = "PASS" if row["pass"] else f"FAIL ({','.join(row['reasons'])})"
        print(
            f"{tid:18s} {'PASS' if row['p11_p14'] else 'FAIL':>6s} "
            f"{row['key_fit']:5.3f} {row['triad_cons']:5.3f} {row['harm_jump']:5.3f} "
            f"{row['beat_ac']:5.3f} {row['club_index']:5.2f} {row['subbass']*100:4.1f}% {row['sustain']:5.3f} "
            f"{m_str:>11s} {row['clap_margin']:+7.4f} {row['score']:+6.3f}  {st}",
            flush=True,
        )

    # --- Calibration & FPR@TPR=0.95 Gate ---
    sep = compute_separation_metrics([r["score"] for r in pos_rows], [r["score"] for r in neg_rows])
    print("\n=== Calibration & FPR@TPR=0.95 Separation Gate ===", flush=True)
    print(
        f"  Positives (n={sep['n_pos']}): min={sep['pos_min']:+.3f}, median={sep['pos_median']:+.3f} | "
        f"Hard Negatives (n={sep['n_neg']}): max={sep['neg_max']:+.3f}, median={sep['neg_median']:+.3f}"
    )
    print(
        f"  tau(TPR>=0.95)={sep['tau_tpr95']:+.3f} (TPR={sep['tpr_at_tau']:.3f}) -> FPR@TPR=0.95 = {sep['fpr_at_tpr95']:.4f} "
        f"| tau(Q05)={sep['tau_q05']:+.3f} -> FPR@Q05 = {sep['fpr_at_q05']:.4f} | ROC-AUC = {sep['roc_auc']:.4f}"
    )

    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(
            json.dumps(
                {
                    "sanity_corrupted": {"ok": sanity_ok, "cases": sanity_rows},
                    "decoy_hygiene_p11_p14_ok": decoy_hygiene_ok,
                    "decoy_sources": decoy_meta.get("sources"),
                    "decoy_sha256": decoy_meta.get("sha256"),
                    "separation": sep,
                    "positives": pos_rows,
                    "hard_negatives": neg_rows,
                    "elapsed_s": round(time.time() - t0, 2),
                },
                indent=2,
            )
        )

    neg_rejected = sum(1 for r in neg_rows if not r["pass"])
    pos_passed = sum(1 for r in pos_rows if r["pass"])
    gate_ok = sanity_ok and decoy_hygiene_ok and (neg_rejected == len(neg_rows)) and (pos_passed == len(pos_rows)) and (not sep["overlap_detected"])
    print(
        f"\n[audit-music-multivector] sanity_corrupted={'PASS' if sanity_ok else 'FAIL'} | "
        f"decoy_p11_p14={'9/9' if decoy_hygiene_ok else 'FAIL'} | pos={pos_passed}/{len(pos_rows)} | "
        f"decoys_rejected={neg_rejected}/{len(neg_rows)} | FPR@TPR=0.95={sep['fpr_at_tpr95']:.4f} | "
        f"AUC={sep['roc_auc']:.4f} | elapsed={time.time() - t0:.1f}s -> {'PASS' if gate_ok else 'FAIL'}",
        flush=True,
    )
    return 0 if gate_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
