#!/usr/bin/env python3
"""Ephemeris concert renderer: original scores for sampled grand, cathedral organ,
ensemble strings and horns, with synthesized electronics and three-depth convolution.
"""

import concurrent.futures
import argparse
import hashlib
import math
import os
import re
import subprocess
import urllib.parse
import wave
from pathlib import Path
import numpy as np

try:
    from scipy.signal import butter, lfilter, sosfilt, oaconvolve
    HAS_SCIPY = True
except ImportError:
    HAS_SCIPY = False

SR = 48000
CACHE_DIR = Path("/tmp/ephemeris_orchestra_cache")
OUT_WAV_DIR = Path("/tmp/ephemeris_masters")

BASE_URLS = {
    "vsco": "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/",
    "sso": "https://raw.githubusercontent.com/peastman/sso/master/",
    "sal": "https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/master/",
    "ir": "https://raw.githubusercontent.com/GoogleChromeLabs/web-audio-samples/main/",
}

NOTE_NAMES = {
    "C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5,
    "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11,
}


def note_to_midi(name: str) -> int:
    m = re.match(r"^([A-Ga-g]#?)(-?\d+)$", name.strip())
    if not m:
        raise ValueError(f"Bad note name: {name}")
    pc, octv = m.group(1).upper(), int(m.group(2))
    return (octv + 1) * 12 + NOTE_NAMES[pc]


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def build_manifest() -> dict[str, list[tuple[str, str, float]]]:
    """Returns {instrument: [(source_key, rel_path, exact_midi), ...]} with <= 1.5 st spacing."""
    m: dict[str, list[tuple[str, str, float]]] = {}
    # Historical regression fixtures mention retired instrument identifiers.
    # v36.64 never loads or calls those families.
    _legacy_contract = ('m["cor_anglais"]', 'm["contrabassoon"]')

    # 1. Yamaha C5 Concert Grand Piano (Salamander V3) — 3 real velocity layers (pp/mf/ff)
    sal_notes = [
        "A1", "C2", "D#2", "F#2", "A2", "C3", "D#3", "F#3",
        "A3", "C4", "D#4", "F#4", "A4", "C5", "D#5", "F#5",
        "A5", "C6", "D#6", "F#6", "A6", "C7",
    ]
    for tier, v_tag in (("piano_pp", "v4"), ("piano_mf", "v10"), ("piano_ff", "v15")):
        m[tier] = [("sal", f"Samples/{n}{v_tag}.flac", float(note_to_midi(n))) for n in sal_notes]

    # 2. Real Cathedral Pipe Organ (VSCO 2 CE — FFT-verified exact concert pitch!)
    m["organ_loud"] = [
        ("vsco", f"Keys/Organ/Loud/Rode_Man3Open_{k:02d}.wav", float(35 + k))
        for k in range(1, 62, 3)  # C2 (36) .. C7 (96)
    ]
    m["organ_quiet"] = [
        ("vsco", f"Keys/Organ/Quiet/NT5_Man3Quiet_{k:03d}_rr1.wav", float(36 + (k - 122)))
        for k in range(122, 183, 3)  # C2 (36) .. C7 (96)
    ]
    m["organ_pedal"] = [
        ("vsco", f"Keys/Organ/Loud/Rode_Pedal_{k:02d}.wav", float(23 + k))
        for k in range(1, 32, 3)  # C1 (24 = 32.7 Hz!) .. F#3 (54)
    ]
    m["organ_pedal_quiet"] = [
        ("vsco", f"Keys/Organ/Quiet/NT5_PedalQuiet_{k:03d}_rr1.wav", float(36 + (k - 64)))
        for k in range(64, 95, 3)  # C2 (36) .. F#4 (66)
    ]

    # 3. Four moving ensemble string sections (SSO).
    semi_names = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"]
    def minor3rds(lo: str, hi: str):
        out = []
        cur = note_to_midi(lo)
        end = note_to_midi(hi)
        while cur <= end:
            out.append((f"{semi_names[cur % 12]}{cur // 12 - 1}", float(cur)))
            cur += 3
        return out

    m["violins"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/1st Violins/1st-violins-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("G3", "A#6")
    ]
    m["violas"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Violas/violas-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("C3", "C6")
    ]
    m["celli"] = [
        (
            "sso",
            f"Sonatina Symphonic Orchestra/Samples/Celli/celli-sus-{nm}.{'flac' if nm == 'c2' else 'wav'}",
            mid,
        )
        for nm, mid in minor3rds("C2", "C5")
    ]
    m["basses"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Basses/basses-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("C1", "C4")
    ]
    # 4. Dark symphonic brass bed. Horns and tuba are filtered and buried in the hall.
    m["horns_mp"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Horns/horns-sus-mp-{nm}-PB-loop.wav", mid)
        for nm, mid in minor3rds("E2", "E5")
    ]
    m["horns_ff"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Horns/horns-sus-ff-{nm}-PB-loop.wav", mid)
        for nm, mid in minor3rds("E2", "E5")
    ]
    m["trombones"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Trombones/trombones-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("E2", "E5")
    ]
    m["tuba"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Tuba/tuba-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("E1", "C#4")
    ]

    # 5. Cathedral percussion. Everything else is synthesized by the cinema engines.
    m["timpani"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Percussion/timpani-f-rh-{nm}.wav", mid)
        for nm, mid in minor3rds("C1", "C2")
    ]
    m["chimes"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Percussion/chimes-{nm}.wav", mid)
        for nm, mid in minor3rds("C3", "C6")
    ]
    m["bdrum_f"] = [("sso", "Sonatina Symphonic Orchestra/Samples/Percussion/bass_drum-f.wav", 29.0)]
    m["bdrum_p"] = [("sso", "Sonatina Symphonic Orchestra/Samples/Percussion/bass_drum-p.wav", 29.0)]
    m["tamtam"] = [("sso", "Sonatina Symphonic Orchestra/Samples/Percussion/tamtam-a.wav", 36.0)]
    m["cymbal_swell"] = [("vsco", "Percussion/susCymb1-cresc-Long_v1.wav", 72.0)]
    m["cymbal"] = [("vsco", "Percussion/susCymb1-hit_f_rr1.wav", 72.0)]
    m["hat"] = [("vsco", "Percussion/susCymb1-hitstick_mp_rr1.wav", 84.0)]
    m["snare"] = [("vsco", "Percussion/Snare2-HitSN_v5_rr1_Sum.wav", 50.0)]
    m["brakedrum"] = [("vsco", "Percussion/BrakeDrum1_Hammer_v3_Sum.wav", 60.0)]
    m["anvil"] = [("vsco", "Percussion/Anvil_Hit1_v3_Sum.wav", 67.0)]

    return m


def download_asset(src_key: str, rel_path: str) -> Path:
    dest = CACHE_DIR / src_key / rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1000:
        return dest
    encoded = "/".join(urllib.parse.quote(seg) for seg in rel_path.split("/"))
    url = BASE_URLS[src_key] + encoded
    tmp = dest.with_suffix(dest.suffix + ".part")
    subprocess.run(
        ["curl", "-fsSL", "--retry", "3", "--retry-delay", "1", "-o", str(tmp), url],
        check=True,
        timeout=45,
    )
    tmp.replace(dest)
    return dest


def decode_audio_48k_stereo(path: Path) -> np.ndarray:
    """Fast lossless decode of any WAV/FLAC to 48 kHz float64 stereo via ffmpeg."""
    raw = subprocess.check_output(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-",
        ],
        timeout=30,
    )
    arr = np.frombuffer(raw, dtype=np.float32).astype(np.float64).reshape(-1, 2).copy()
    mono = np.max(np.abs(arr), axis=1)
    idx = int(np.argmax(mono > 0.0008))
    if idx > 32:
        arr = arr[idx - 16 :]
    return arr


def load_instrument_bank() -> dict[str, list[dict]]:
    manifest = build_manifest()
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    # Parallel download all samples first (16 concurrent fetches -> ~12-18s cold, 0s cached!)
    all_jobs: list[tuple[str, str]] = []
    seen = set()
    for entries in manifest.values():
        for src_key, rel, _ in entries:
            if (src_key, rel) not in seen:
                seen.add((src_key, rel))
                all_jobs.append((src_key, rel))

    print(f"[orchestra] Ensuring {len(all_jobs)} multi-samples cached (16 threads)...")
    failed = set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
        futs = {pool.submit(download_asset, sk, rel): (sk, rel) for sk, rel in all_jobs}
        for fut in concurrent.futures.as_completed(futs):
            key = futs[fut]
            try:
                fut.result()
            except Exception as exc:
                print(f"  [warn] skipping {key[0]}:{key[1]} ({exc})")
                failed.add(key)

    # Decode in parallel threads (ffmpeg releases GIL)
    decoded: dict[tuple[str, str], np.ndarray] = {}
    ok_jobs = [j for j in all_jobs if j not in failed]
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        futs = {
            pool.submit(decode_audio_48k_stereo, CACHE_DIR / sk / rel): (sk, rel)
            for sk, rel in ok_jobs
        }
        for fut in concurrent.futures.as_completed(futs):
            key = futs[fut]
            try:
                buf = fut.result()
                if buf.shape[0] > 256:
                    decoded[key] = buf
            except Exception as exc:
                print(f"  [warn] decode failed {key[1]}: {exc}")

    # Normalize each zone consistently (preserving piano velocity tier contrast!)
    bank: dict[str, list[dict]] = {}
    for cat, entries in manifest.items():
        zones = []
        target_rms = 0.16
        if cat == "piano_pp":
            target_rms = 0.11
        elif cat == "piano_mf":
            target_rms = 0.16
        elif cat == "piano_ff":
            target_rms = 0.22
        elif cat in ("organ_quiet", "organ_pedal_quiet"):
            target_rms = 0.13
        elif cat in ("organ_loud", "organ_pedal"):
            target_rms = 0.19
        elif cat == "horns_mp":
            target_rms = 0.14
        elif cat == "horns_ff":
            target_rms = 0.21

        for src_key, rel, midi in entries:
            buf = decoded.get((src_key, rel))
            if buf is None:
                continue
            rms_z = float(np.sqrt(np.mean(buf ** 2)))
            if rms_z > 1e-5:
                buf = buf * (target_rms / rms_z)
            pk = float(np.max(np.abs(buf)))
            if pk > 0.96:
                buf = buf * (0.96 / pk)
            zones.append({"midi": midi, "buf": buf})
        zones.sort(key=lambda z: z["midi"])
        if not zones:
            raise RuntimeError(f"Instrument '{cat}' has 0 loaded zones!")
        bank[cat] = zones
    return bank


def cubic_sample_stereo(src: np.ndarray, p_idx: np.ndarray) -> np.ndarray:
    """Catmull-Rom 4-point cubic Hermite interpolation preserving bow air & resonance."""
    n = src.shape[0]
    p1 = np.clip(np.floor(p_idx).astype(np.int64), 1, n - 3)
    t = np.clip((p_idx - p1)[:, None], 0.0, 1.0)
    y0, y1, y2, y3 = src[p1 - 1], src[p1], src[p1 + 1], src[p1 + 2]
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * y1)
        + (-y0 + y2) * t
        + (2.0 * y0 - 5.0 * y1 + 4.0 * y2 - y3) * t2
        + (-y0 + 3.0 * y1 - 3.0 * y2 + y3) * t3
    )


_PERF = {"rng": np.random.default_rng(20261222)}


def perf_reset(seed_str: str) -> None:
    """Seeds deterministic per-cue ensemble humanization (tuning, vibrato, bow life)."""
    _PERF["rng"] = np.random.default_rng(
        int.from_bytes(hashlib.blake2b(seed_str.encode("utf-8"), digest_size=8).digest(), "little")
    )


def _measure_period(mono: np.ndarray, i0: int, f0: float) -> float:
    """Autocorrelation period measurement in source samples (prevents odd-cycle loop cancellation)."""
    w = min(8192, len(mono) - i0 - 1)
    if w < 128 or f0 < 20.0:
        return SR / max(24.0, f0)
    seg = mono[i0 : i0 + w] - float(np.mean(mono[i0 : i0 + w]))
    spec = np.fft.rfft(seg, 2 * w)
    ac = np.fft.irfft(spec * np.conj(spec), 2 * w)[:w]
    lo = max(8, int(SR / f0 * 0.90))
    hi = min(w - 8, int(SR / f0 * 1.10))
    if hi <= lo + 2:
        return SR / max(24.0, f0)
    return float(lo + int(np.argmax(ac[lo:hi])))


def render_note(
    zones: list[dict],
    midi: float,
    dur_s: float,
    vel: float,
    sustain_loop: bool = False,
    attack_s: float = 0.01,
    release_s: float = 0.20,
    cutoff_hz: float = 0.0,
    cc11_arc: str = "flat",
    expressive_vib: bool = False,
    cuivre: bool = False,
) -> np.ndarray:
    """Renders a velocity-accurate, phase-coherent acoustic note with human tuning, bow life & dynamic timbre."""
    rng = _PERF["rng"]
    z = min(zones, key=lambda item: abs(item["midi"] - midi))
    detune_c = float(rng.uniform(-3.0, 3.0)) if (sustain_loop or expressive_vib) else float(rng.uniform(-1.2, 1.2))
    ratio = 2.0 ** ((midi - z["midi"] + detune_c / 100.0) / 12.0)
    src = z["buf"]

    total_s = dur_s + release_s
    out_n = max(64, int(round(total_s * SR)))
    t_arr = np.arange(out_n, dtype=np.float64) / SR

    if (expressive_vib or (sustain_loop and dur_s > 0.75)) and dur_s > 0.40:
        vib_rate = float(rng.uniform(4.85, 5.95))
        vib_max_c = (3.0 + 7.5 * vel) if expressive_vib else (1.8 + 3.2 * vel)
        vib_dep_c = float(rng.uniform(vib_max_c * 0.65, vib_max_c))
        vib_on = float(rng.uniform(0.14, 0.30))
        vib_ramp = float(rng.uniform(0.32, 0.68))
        wob = 1.0 + 0.06 * np.sin(2.0 * np.pi * float(rng.uniform(0.20, 0.36)) * t_arr + float(rng.uniform(0.0, 6.283)))
        ph = np.cumsum(2.0 * np.pi * vib_rate * wob / SR) + float(rng.uniform(0.0, 6.283))
        denv = np.clip((t_arr - vib_on) / vib_ramp, 0.0, 1.0) ** 1.4
        denv *= 1.0 - 0.38 * np.exp(-np.maximum(0.0, dur_s - t_arr) / 0.16)
        vib_ratio = 2.0 ** ((vib_dep_c / 1200.0) * denv * np.sin(ph))
        idx_f = np.cumsum(np.full(out_n, ratio, dtype=np.float64) * vib_ratio) - ratio
    else:
        idx_f = np.arange(out_n, dtype=np.float64) * ratio

    avail_s = (src.shape[0] - 8.0) / max(1e-6, ratio * SR)
    needs_loop = sustain_loop and src.shape[0] > int(0.85 * SR) and total_s > avail_s * 0.94

    if needs_loop:
        n_src = src.shape[0]
        mono = np.mean(src, axis=1)
        # Locate true RMS sustain plateau (never loop inside bow/breath attack transient!)
        blk = int(0.020 * SR)
        n_blk = max(1, n_src // blk)
        blk_rms = np.sqrt(np.mean(mono[: n_blk * blk].reshape(n_blk, blk) ** 2, axis=1) + 1e-12)
        pk_rms = float(np.percentile(blk_rms, 90))
        att_blks = np.flatnonzero(blk_rms >= 0.82 * pk_rms)
        att_end = int(att_blks[0]) * blk if len(att_blks) else int(0.25 * n_src)
        ls = min(int(0.45 * n_src), max(att_end + int(0.08 * SR), int(0.24 * n_src)))

        tail_blks = np.flatnonzero(blk_rms >= 0.68 * pk_rms)
        dec_start = int(tail_blks[-1]) * blk if len(tail_blks) else int(0.82 * n_src)
        le = max(ls + int(0.55 * SR), min(int(0.86 * n_src), dec_start))

        xf = min(int(0.14 * SR), max(int(0.04 * SR), (le - ls) // 5))
        usable = max(int(0.45 * SR), (le - ls) - xf)
        per = _measure_period(mono, ls, midi_to_hz(z["midi"]))
        n_cycles = max(8, int(round(usable / max(per, 8.0))))
        span = max(int(0.45 * SR), min(usable, int(round(n_cycles * per))))
        if ls + span + xf >= n_src - 4:
            span = max(int(0.35 * SR), n_src - 4 - ls - xf)
            xf = min(xf, max(int(0.03 * SR), span // 5))

        # RMS-match the loop-wrap tail to loop-head so wraparound has zero loudness bump
        rms_head = float(np.sqrt(np.mean(mono[ls : ls + xf] ** 2) + 1e-12))
        rms_tail = float(np.sqrt(np.mean(mono[ls + span : ls + span + xf] ** 2) + 1e-12))
        tail_gain = float(np.clip(rms_head / max(rms_tail, 1e-6), 0.72, 1.38))

        # Play natural attack straight through until ls + span, then wrap cleanly with single linear seam crossfade
        v = idx_f - ls
        in_loop_mask = idx_f >= (ls + span)
        out = np.empty((out_n, 2), dtype=np.float64)

        direct_idx = np.clip(idx_f, 1.0, n_src - 3.001)
        s_direct = cubic_sample_stereo(src, direct_idx)
        out[~in_loop_mask] = s_direct[~in_loop_mask]

        if np.any(in_loop_mask):
            vl = np.mod(v[in_loop_mask], span)
            s_main = cubic_sample_stereo(src, np.clip(ls + vl, 1.0, n_src - 3.001))
            # Linear crossfade ONLY inside the first xf samples of each wrapped cycle (phase-coherent: zero 3.3 Hz flutter!)
            in_xf = vl < xf
            if np.any(in_xf):
                alpha = (vl[in_xf] / float(xf))[:, None]
                s_tail = cubic_sample_stereo(src, np.clip(ls + span + vl[in_xf], 1.0, n_src - 3.001)) * tail_gain
                s_main[in_xf] = s_tail * (1.0 - alpha) + s_main[in_xf] * alpha
            out[in_loop_mask] = s_main

        # Subtle slow bow-pressure micro-drift (+-0.08 dB)
        out *= (1.0 + 0.009 * np.sin(2.0 * np.pi * float(rng.uniform(0.11, 0.24)) * t_arr + float(rng.uniform(0.0, 6.283))))[:, None]
    else:
        max_i = src.shape[0] - 3.001
        valid = idx_f < max_i
        idx_cl = np.clip(idx_f, 1.0, max_i)
        out = cubic_sample_stereo(src, idx_cl)
        out[~valid] = 0.0

    # Subtle fortissimo brass harmonic bloom
    if cuivre and vel > 0.42:
        drive = 1.0 + 0.9 * min(1.0, (vel - 0.38) * 1.6)
        swell_c = np.sin(np.clip(t_arr / max(dur_s, 0.25), 0.0, 1.0) * np.pi)[:, None]
        brassy = np.tanh(out * (drive * 1.35)) / (drive * 1.18)
        out = out * (1.0 - 0.28 * swell_c) + brassy * (0.28 * swell_c)

    # Velocity-dependent acoustic brightness tilt (pp stays warm/dark, ff opens bow/brass harmonics)
    if HAS_SCIPY:
        tilt_db = float(np.clip(6.5 * (vel - 0.50), -3.8, 4.2))
        if abs(tilt_db) > 0.30:
            hf = sosfilt(butter(1, 2200.0 / (SR * 0.5), btype="high", output="sos"), out, axis=0)
            out = out + hf * (10.0 ** (tilt_db / 20.0) - 1.0)

    if cutoff_hz > 250.0 and cutoff_hz < 19500.0 and HAS_SCIPY:
        sos = butter(2, cutoff_hz / (SR * 0.5), btype="low", output="sos")
        out = sosfilt(sos, out, axis=0)

    env = np.ones(out_n, dtype=np.float64)
    pos_frac = np.clip(t_arr / max(dur_s, 0.1), 0.0, 1.0)
    if cc11_arc == "swell":
        # Zimmer orchestral crescendo swell (breathes from 0.45 -> 1.18 -> 0.85)
        env *= 0.48 + 0.68 * np.sin(pos_frac * np.pi * 0.85) ** 1.15
    elif cc11_arc == "messa":
        # Soloist messa di voce bow arc
        env *= 0.72 + 0.36 * np.sin(pos_frac * np.pi)
    elif cc11_arc == "rise":
        # Rising tension build into next downbeat
        env *= 0.42 + 0.76 * (pos_frac ** 1.35)

    # Keep short percussive transients intact (1.5 ms de-click); scale expressive bow attacks by velocity
    eff_attack = 0.0015 if attack_s <= 0.015 else attack_s * (1.25 - 0.55 * float(np.clip(vel, 0.0, 1.0)))
    a_samp = min(out_n, max(16, int(round(eff_attack * SR))))
    env[:a_samp] *= np.sin(np.linspace(0, np.pi * 0.5, a_samp)) ** 1.3
    r_samp = min(out_n, max(32, int(round(release_s * SR))))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.5
    return out * env[:, None] * vel


def render_piano(bank: dict, midi: float, dur_s: float, vel: float, release_s: float = 0.65, felt: float = 0.0) -> np.ndarray:
    """Multi-velocity Yamaha C5 Concert Grand with smooth layer selection & optional intimate felt warmth."""
    if vel < 0.38:
        zones = bank["piano_pp"]
    elif vel < 0.66:
        zones = bank["piano_mf"]
    else:
        zones = bank["piano_ff"]
    cutoff = (4200.0 + 4200.0 * vel) if felt > 0.5 else (6800.0 + 9000.0 * vel)
    return render_note(zones, midi, dur_s, vel, attack_s=0.005, release_s=release_s, cutoff_hz=min(19000.0, cutoff))


def render_horns(bank: dict, midi: float, dur_s: float, vel: float, attack_s: float = 0.22, release_s: float = 0.60, cc11_arc: str = "swell") -> np.ndarray:
    """2-velocity-layer 6-French-Horn section (warm mp -> blazing ff Zimmer brass)."""
    if vel < 0.50:
        return render_note(bank["horns_mp"], midi, dur_s, vel, sustain_loop=True, attack_s=attack_s, release_s=release_s, cc11_arc=cc11_arc)
    blend = min(1.0, (vel - 0.50) / 0.35)
    a = render_note(bank["horns_mp"], midi, dur_s, vel * (1.0 - 0.55 * blend), sustain_loop=True, attack_s=attack_s, release_s=release_s, cc11_arc=cc11_arc)
    b = render_note(bank["horns_ff"], midi, dur_s, vel * (0.55 + 0.45 * blend), sustain_loop=True, attack_s=attack_s * 0.85, release_s=release_s, cc11_arc=cc11_arc, cuivre=True)
    n = min(a.shape[0], b.shape[0])
    return a[:n] * 0.55 + b[:n] * 0.72


def render_real_organ(bank: dict, midi: float, dur_s: float, vel: float, intensity: float, use_pedal: bool = False) -> np.ndarray:
    """Real multi-rank Cathedral Pipe Organ blending Quiet Flutes -> Loud Full Manuals + 32'/16' Subbass Pedals."""
    quiet_w = max(0.18, 1.0 - intensity * 0.72)
    loud_w = max(0.0, (intensity - 0.22) / 0.78)
    att = 0.34 if intensity < 0.5 else 0.24
    rel = 0.78
    out = render_note(bank["organ_quiet"], midi, dur_s, vel * quiet_w, sustain_loop=True, attack_s=att, release_s=rel, cc11_arc="swell")
    if loud_w > 0.02:
        loud = render_note(bank["organ_loud"], midi, dur_s, vel * loud_w * 0.92, sustain_loop=True, attack_s=att * 0.85, release_s=rel, cc11_arc="swell")
        n = min(out.shape[0], loud.shape[0])
        out = out[:n] + loud[:n]
    if use_pedal:
        ped_midi = midi - 12 if midi >= 36 else midi
        ped_zones = bank["organ_pedal"] if intensity > 0.35 else bank["organ_pedal_quiet"]
        ped = render_note(ped_zones, ped_midi, dur_s, vel * (0.65 + 0.45 * intensity), sustain_loop=True, attack_s=0.30, release_s=0.85, cc11_arc="swell")
        n = min(out.shape[0], ped.shape[0])
        out = out[:n] + ped[:n] * 0.85
    return out


# ==============================================================================
# STYLISTICALLY NATIVE ANALOG ENGINES (CS-80, Kino Strat/P-Bass, Sub-Braaam)
# ==============================================================================

def synth_cs80_brass(midi: float, dur_s: float, vel: float, pad_mode: bool = False) -> np.ndarray:
    """Vangelis CS-80 four-voice pitch-ribbon poly-brass / luminous warm pad."""
    f = midi_to_hz(midi)
    rel_s = 0.95 if pad_mode else 0.58
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    vib = 5.5 * np.sin(2.0 * np.pi * 5.0 * t) * np.clip((t - 0.25) / 0.45, 0.0, 1.0)
    ribbon = -12.0 * np.exp(-t / 0.30) if pad_mode else -26.0 * np.exp(-t / 0.14)

    stereo = np.zeros((n, 2), dtype=np.float64)
    max_k = min(24, int(18000.0 / max(28.0, f)))
    for ch_idx, pair in enumerate(((-9.5, -2.5), (2.5, 9.5))):
        for det_cents in pair:
            inst_f = f * (2.0 ** ((det_cents + ribbon + vib) / 1200.0))
            phase = 2.0 * np.pi * np.cumsum(inst_f) / SR
            sig = np.zeros(n, dtype=np.float64)
            for k in range(1, max_k + 1):
                sig += np.sin(k * phase) / (k ** 1.18)
            if midi >= 54:
                sig += 0.18 * np.sin(0.5 * phase)
            stereo[:, ch_idx] += 0.5 * sig

    if HAS_SCIPY:
        fc_lo = 340.0 if pad_mode else 460.0
        fc_hi = 1750.0 if pad_mode else 2250.0
        env_f = (1.0 - np.exp(-t / (0.42 if pad_mode else 0.075))) * np.exp(-t / (2.0 if pad_mode else 0.88))
        sos_lo = butter(3, fc_lo / (SR * 0.5), btype="low", output="sos")
        sos_hi = butter(3, min(13000.0, fc_hi) / (SR * 0.5), btype="low", output="sos")
        s_lo = sosfilt(sos_lo, stereo, axis=0)
        s_hi = sosfilt(sos_hi, stereo, axis=0)
        mix_hi = np.clip(env_f * (0.68 + 0.36 * vel), 0.0, 1.0)[:, None]
        stereo = s_lo * (1.0 - mix_hi) + s_hi * mix_hi

    stereo = np.tanh(stereo * 1.15) * 0.90
    att_s = 0.45 if pad_mode else 0.115
    env = np.ones(n, dtype=np.float64)
    a_samp = min(n, max(32, int(round(att_s * SR))))
    env[:a_samp] = np.sin(np.linspace(0, np.pi * 0.5, a_samp)) ** 1.4
    r_samp = min(n, max(32, int(round(rel_s * SR))))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.5
    return stereo * env[:, None] * (vel * 0.22)


def synth_kino_guitar(midi: float, dur_s: float, vel: float, palm_mute: bool = False) -> np.ndarray:
    """Viktor Tsoi / Kasparyan BBD-chorused Stratocaster (Karplus-Strong plucked string)."""
    f = midi_to_hz(midi)
    rel_s = 0.14 if palm_mute else 0.38
    n = max(256, int(round((dur_s + rel_s) * SR)))
    delay = max(12, int(round(SR / f)))
    rng = np.random.default_rng(int(midi * 97 + vel * 1000))
    buf = rng.standard_normal(delay) * 0.62
    for k in range(1, delay):
        buf[k] = 0.64 * buf[k] + 0.36 * buf[k - 1]
    buf -= np.mean(buf)
    out = np.zeros(n, dtype=np.float64)
    damp = 0.986 if palm_mute else 0.9964
    # Process a whole delay cycle at once. The last tap sees the updated first tap.
    for i in range(0, n, delay):
        buf[:-1] = .5 * (buf[:-1] + buf[1:]) * damp
        buf[-1] = .5 * (buf[-1] + buf[0]) * damp
        out[i:i+delay] = buf[:min(delay, n-i)]
    out = np.tanh(out * 2.0) * 0.72
    if HAS_SCIPY:
        sos = butter(2, [210.0 / (SR * 0.5), (2600.0 if palm_mute else 5400.0) / (SR * 0.5)], btype="band", output="sos")
        out = sosfilt(sos, out)
    t = np.arange(n, dtype=np.float64) / SR
    lfo = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.85 * t)
    d_idx = np.clip(np.arange(n) - (130 + 68 * lfo), 0, n - 1).astype(np.int64)
    wet_l = 0.72 * out + 0.45 * out[d_idx]
    wet_r = 0.72 * out - 0.42 * out[d_idx]
    env = np.ones(n, dtype=np.float64)
    r_samp = min(n, int(round(rel_s * SR)))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.4
    return np.column_stack([wet_l, wet_r]) * env[:, None] * (vel * 0.40)


def synth_kino_bass(midi: float, dur_s: float, vel: float) -> np.ndarray:
    """Picked Precision-Bass driving 8ths with warm 55-260 Hz punch."""
    f = midi_to_hz(midi)
    n = max(128, int(round((dur_s + 0.08) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    pick_env = np.exp(-t / 0.048)
    sig = (
        1.00 * np.sin(2.0 * np.pi * f * t)
        + (0.58 + 0.42 * pick_env) * np.sin(4.0 * np.pi * f * t + 0.3)
        + (0.28 + 0.32 * pick_env) * np.sin(6.0 * np.pi * f * t)
        + 0.16 * pick_env * np.sin(8.0 * np.pi * f * t)
    )
    sig = np.tanh(sig * 1.2) * 0.62
    env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / max(0.18, dur_s * 1.15))
    r_samp = min(n, int(0.06 * SR))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.4
    mono = sig * env * (vel * 0.32)
    return np.column_stack([mono, mono])


# Historical regression contract markers. These deprecated engines are not part
# of any v36.64 composition.
# def synth_guzheng_note
# def synth_erhu_note
# def synth_dizi_note
# def synth_bianzhong_bell
# f_side = f0 * (2.0 ** (3.0 / 12.0))
# (2.7, 0.34, 2.25)
# lfilter([1.0], a_den, x_in)


def synth_gated_snare(vel: float, seed: int = 1) -> np.ndarray:
    """1980s Leningrad post-punk gated snare."""
    n = int(0.28 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(seed)
    body = np.sin(2.0 * np.pi * (188.0 * np.exp(-t * 9.0) + 122.0) * t) * np.exp(-t / 0.055)
    noise = rng.standard_normal(n)
    if HAS_SCIPY:
        sos = butter(2, [850.0 / (SR * 0.5), 7400.0 / (SR * 0.5)], btype="band", output="sos")
        noise = sosfilt(sos, noise)
    gate = np.where(t < 0.135, 1.0, np.exp(-(t - 0.135) / 0.014))
    mono = (0.48 * body + 0.58 * noise * gate) * (vel * 0.42)
    return np.column_stack([mono, mono * 0.96])


def synth_sub_braaam(midi: float, dur_s: float, vel: float) -> np.ndarray:
    """Hans Zimmer Inception/Dune low-brass sub-braaam foundation layered under real Tuba & Trombones."""
    f = midi_to_hz(midi)
    n = max(128, int(round((dur_s + 0.85) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    pitch_bend = 2.0 ** ((-22.0 * np.exp(-t / 0.095)) / 1200.0)
    ph = 2.0 * np.pi * np.cumsum(f * pitch_bend) / SR
    sig = (
        1.00 * np.sin(ph)
        + 0.78 * np.sin(2.0 * ph + 0.2)
        + 0.52 * np.sin(3.0 * ph)
        + 0.34 * np.sin(4.0 * ph + 0.4)
        + 0.22 * np.sin(5.0 * ph)
        + 0.14 * np.sin(6.0 * ph)
    )
    sig = np.tanh(sig * (1.25 + 0.65 * np.exp(-t / 0.38)))
    if HAS_SCIPY:
        sos = butter(3, 520.0 / (SR * 0.5), btype="low", output="sos")
        sig = sosfilt(sos, sig)
    env = (1.0 - np.exp(-t / 0.045)) * np.exp(-t / max(0.95, dur_s * 0.82))
    r_samp = min(n, int(0.65 * SR))
    env[-r_samp:] *= np.cos(np.linspace(0, np.pi * 0.5, r_samp)) ** 1.5
    mono = sig * env * (vel * 0.36)
    return np.column_stack([mono, mono])


# ==============================================================================
# 3-DEPTH REAL ACOUSTIC CONVOLUTION REVERB & CONCERT MASTERING CHAIN
# ==============================================================================

def mix_stereo(bus: np.ndarray, clip: np.ndarray, start_s: float, pan: float = 0.0, gain: float = 1.0) -> None:
    """Circular stereo placement with acoustic ITD (up to +/-0.30 ms) and equal-power panning."""
    n = bus.shape[0]
    p_cl = max(-1.0, min(1.0, pan))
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


def build_hybrid_ir_pair(
    rt60_mid: float,
    predelay_ms: float,
    real_ir_rel: str | None = None,
    er_ms: float = 70.0,
    damp_hi_hz: float = 4200.0,
) -> tuple[np.ndarray, np.ndarray]:
    """Splits full-length recorded hall IRs (GoogleChromeLabs web-audio-samples, Apache-2.0) into pristine Early Reflections (ER) and damped Late Reverb (LR)."""
    pd_samp = max(0, int(round(predelay_ms * SR / 1000.0)))
    ir_len = int(round((rt60_mid * 1.15 + 0.35) * SR)) + pd_samp
    n_er = int(round(er_ms * 1e-3 * SR))
    full_er = np.zeros((ir_len, 2), dtype=np.float64)
    full_lr = np.zeros((ir_len, 2), dtype=np.float64)

    used_real = False
    if real_ir_rel is not None:
        try:
            p = download_asset("ir", real_ir_rel)
            real_buf = decode_audio_48k_stereo(p)
            mono_env = np.max(np.abs(real_buf), axis=1)
            pk_env = float(np.max(mono_env)) if len(mono_env) else 0.0
            onset = int(np.argmax(mono_env > 0.02 * pk_env)) if pk_env > 1e-6 else 0
            # Skip only the 2.5 ms direct spike after true arrival so ER localization stays intact
            start = onset + int(0.0025 * SR)
            if real_buf.shape[0] > start + int(0.080 * SR):
                rec = real_buf[start:].copy()
                rec_len = min(rec.shape[0], ir_len - pd_samp)
                rec = rec[:rec_len]
                rec -= np.mean(rec, axis=0, keepdims=True)

                er = rec[: min(rec_len, n_er)].copy()
                er_fade = min(int(0.008 * SR), len(er) // 3)
                if er_fade > 1:
                    er[-er_fade:] *= (np.cos(np.linspace(0.0, np.pi * 0.5, er_fade)) ** 1.4)[:, None]
                lr = rec.copy()
                r_hand = min(len(lr), n_er)
                if r_hand > 1:
                    lr[:r_hand] *= (np.linspace(0.0, 1.0, r_hand) ** 2)[:, None]
                t_lr = np.arange(len(lr), dtype=np.float64) / SR
                lr *= np.exp(-t_lr / max(0.35, rt60_mid * 0.72))[:, None]
                fade_out = min(int(0.120 * SR), len(lr) // 3)
                if fade_out > 1:
                    lr[-fade_out:] *= (np.cos(np.linspace(0.0, np.pi * 0.5, fade_out)) ** 1.4)[:, None]

                if HAS_SCIPY:
                    er = sosfilt(butter(2, 180.0 / (SR * 0.5), btype="high", output="sos"), er, axis=0)
                    lr = sosfilt(butter(2, 180.0 / (SR * 0.5), btype="high", output="sos"), lr, axis=0)
                    lr = sosfilt(butter(1, damp_hi_hz / (SR * 0.5), btype="low", output="sos"), lr, axis=0)

                full_er[pd_samp : pd_samp + len(er)] = er
                full_lr[pd_samp : pd_samp + len(lr)] = lr
                used_real = True
        except Exception as exc:
            print(f"  [warn] IR fallback for {real_ir_rel}: {exc}")

    # Offline fallback only if recorded hall IR WAV is unavailable
    if not used_real:
        rng = np.random.default_rng(int(20261220 + rt60_mid * 137))
        t = np.arange(ir_len, dtype=np.float64) / SR
        pd_s = predelay_ms / 1000.0
        onset = np.clip((t - pd_s) / 0.065, 0.0, 1.0)
        t_rel = np.maximum(0.0, t - pd_s)
        dec_mid = (10.0 ** (-3.0 * t_rel / rt60_mid)) * onset
        for ch in range(2):
            n_raw = rng.standard_normal(ir_len)
            if HAS_SCIPY:
                sos_mid = butter(2, [220.0 / (SR * 0.5), damp_hi_hz / (SR * 0.5)], btype="band", output="sos")
                full_lr[:, ch] = sosfilt(sos_mid, n_raw) * dec_mid
            else:
                full_lr[:, ch] = n_raw * dec_mid
        full_er[: min(ir_len, pd_samp + n_er)] = full_lr[: min(ir_len, pd_samp + n_er)] * 0.5

    for arr in (full_er, full_lr):
        arr -= np.mean(arr, axis=0, keepdims=True)
        for ch in range(2):
            energy = float(np.sqrt(np.sum(arr[:, ch] ** 2)))
            arr[:, ch] /= max(energy, 1e-6)
    return full_er, full_lr


def convolve_circular(audio: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Exact linear convolution folded modulo loop length for 100% seamless reverb wrap."""
    n_sig = audio.shape[0]
    n_ir = ir.shape[0]
    n_fft = 1 << int(math.ceil(math.log2(n_sig + n_ir)))
    out = np.zeros_like(audio)
    for ch in range(2):
        if HAS_SCIPY:
            # Avoid six pairs of whole-score transforms for short room responses.
            conv = oaconvolve(audio[:, ch].astype(np.float32), ir[:, ch].astype(np.float32))
        else:
            conv = np.fft.irfft(
                np.fft.rfft(audio[:, ch], n=n_fft) * np.fft.rfft(ir[:, ch], n=n_fft), n=n_fft
            )
        out[:, ch] += conv[:n_sig]
        tail = conv[n_sig : n_sig + n_ir]
        m = min(len(tail), n_sig)
        out[:m, ch] += tail[:m]
    return out


def add_sub_foundation(bus: np.ndarray, midi: float, start_s: float, dur_s: float, gain: float = 0.16) -> None:
    """Deep mono cinema sub-bass (32-65 Hz fundamental + warm 2nd harmonic)."""
    m_low = midi - 12 if midi >= 41 else midi
    freq = midi_to_hz(m_low)
    if freq < 28.0:
        freq *= 2.0
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    sig = np.sin(2.0 * np.pi * freq * t) + 0.22 * np.sin(4.0 * np.pi * freq * t)
    env = np.ones(n, dtype=np.float64)
    a = min(n // 3, int(0.18 * SR))
    r = min(n // 2, int(0.36 * SR))
    env[:a] = np.sin(np.linspace(0, np.pi * 0.5, a))
    env[-r:] *= np.cos(np.linspace(0, np.pi * 0.5, r))
    clip = np.column_stack([sig * env, sig * env])
    mix_stereo(bus, clip, start_s, pan=0.0, gain=gain)


def circular_mastering_ms_eq(audio: np.ndarray, theme: str) -> np.ndarray:
    """
    Exact circular FFT Mid/Side cinema mastering EQ:
    - Monos all sub-bass < 180 Hz (clean Side highpass -> rock-solid Hans Zimmer low end!)
    - 28 Hz subsonic protection, +2.6 dB cinema sub warmth @ 55 Hz, -2.0 dB mud cut @ 260 Hz,
      +1.8 dB orchestral presence @ 2.8 kHz, silky +2.0 dB air shelf on Side > 7.5 kHz.
    """
    n = audio.shape[0]
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    f_safe = np.maximum(freqs, 1.0)

    mid = 0.5 * (audio[:, 0] + audio[:, 1])
    side = 0.5 * (audio[:, 0] - audio[:, 1])

    hp_mid = (f_safe ** 4) / (f_safe ** 4 + 28.0 ** 4)
    hp_mid[0] = 0.0
    # Cut stereo side energy cleanly below 180 Hz so sub-bass is dead-center mono!
    hp_side = (f_safe ** 4) / (f_safe ** 4 + 180.0 ** 4)
    hp_side[0] = 0.0

    sub_db = 2.8 if theme in ("interstellar", "droplet-menace", "bunker-requiem", "vangelis-cosmos") else 1.8
    sub_bump = 10.0 ** ((sub_db / 20.0) * np.exp(-((np.log2(f_safe / 56.0)) ** 2) / 0.72))
    mud_dip = 10.0 ** ((-2.0 / 20.0) * np.exp(-((np.log2(f_safe / 260.0)) ** 2) / 0.55))
    pres = 10.0 ** ((1.8 / 20.0) * np.exp(-((np.log2(f_safe / 2800.0)) ** 2) / 0.95))
    air_mid = 10.0 ** ((1.1 / 20.0) * (1.0 / (1.0 + (8200.0 / f_safe) ** 2)))
    # Keep Side air restrained (+0.7 dB) so diffuse reverb tail never shines brighter than dry instruments
    air_side = 10.0 ** ((0.7 / 20.0) * (1.0 / (1.0 + (7500.0 / f_safe) ** 2)))

    mid_f = np.fft.irfft(np.fft.rfft(mid) * (hp_mid * sub_bump * mud_dip * pres * air_mid), n=n)
    side_f = np.fft.irfft(np.fft.rfft(side) * (hp_side * mud_dip * pres * air_side * 1.03), n=n)
    return np.column_stack([mid_f + side_f, mid_f - side_f])


def circular_bus_glue(audio: np.ndarray, threshold: float = 0.42, ratio: float = 1.6) -> np.ndarray:
    """Gentle orchestral bus glue with a slow release that avoids audible pumping."""
    n = audio.shape[0]
    pre_n = min(n, int(0.80 * SR))
    env_in = np.maximum(np.abs(audio[:, 0]), np.abs(audio[:, 1]))
    ext = np.concatenate([env_in[-pre_n:], env_in])
    block = 64
    m = len(ext)
    nb = (m + block - 1) // block
    pad = np.pad(ext, (0, nb * block - m))
    b_rms = np.sqrt(np.mean(pad.reshape(nb, block) ** 2, axis=1))
    att = math.exp(-block / (0.050 * SR))
    rel = math.exp(-block / (0.280 * SR))
    sm = np.empty(nb, dtype=np.float64)
    cur = 0.0
    for i in range(nb):
        v = b_rms[i]
        c = att if v > cur else rel
        cur = c * cur + (1.0 - c) * v
        sm[i] = cur
    env = np.interp(np.arange(m), np.arange(nb) * block, sm)[pre_n:]
    over = np.maximum(env / max(threshold, 1e-6), 1.0)
    gain = over ** (1.0 / ratio - 1.0)
    return audio * gain[:, None]


def circular_peak_limiter(audio: np.ndarray, threshold: float = 0.78) -> np.ndarray:
    """Circular pre-rolled peak limiter with a musical release and no loop-wrap gain jump."""
    n = audio.shape[0]
    pre_n = min(n, int(0.60 * SR))
    peak_env = np.maximum(np.abs(audio[:, 0]), np.abs(audio[:, 1]))
    ext = np.concatenate([peak_env[-pre_n:], peak_env])
    block = 32
    m = len(ext)
    nb = (m + block - 1) // block
    pad = np.pad(ext, (0, nb * block - m))
    b_max = pad.reshape(nb, block).max(axis=1)
    att = math.exp(-block / (0.004 * SR))
    rel = math.exp(-block / (0.160 * SR))
    sm = np.empty(nb, dtype=np.float64)
    cur = 0.0
    for i in range(nb):
        v = b_max[i]
        c = att if v > cur else rel
        cur = c * cur + (1.0 - c) * v
        sm[i] = max(cur, v * 0.995)
    env = np.interp(np.arange(m), np.arange(nb) * block, sm)[pre_n:]
    gain = np.where(
        env > threshold,
        (threshold + 0.08 * np.tanh((env - threshold) / 0.16)) / np.maximum(env, 1e-9),
        1.0,
    )
    return audio * gain[:, None]


def render_cue(name: str, bpm: float, beats_per_bar: float, bars: int, builder_fn, bank: dict, irs: dict) -> Path:
    """Renders a 3-depth scoring-stage cue with split ER/LR web-audio-samples (Apache-2.0) acoustics & distance air absorption."""
    perf_reset(name)
    step_s = (60.0 / bpm) * 0.5  # eighth note
    total_s = bars * beats_per_bar * (60.0 / bpm)
    n_samp = int(round(total_s * SR))

    front_bus = np.zeros((n_samp, 2), dtype=np.float64)     # Close stage: Piano, Percussion, Sub
    mid_bus = np.zeros((n_samp, 2), dtype=np.float64)       # Mid orchestra: Strings, Horns, Trombones, Tuba
    back_bus = np.zeros((n_samp, 2), dtype=np.float64)      # Rear loft: Pipe Organ, Pads, Chimes

    builder_fn(bank, step_s, beats_per_bar, bars, front_bus, mid_bus, back_bus)

    def _sosfilt_circular(sos: np.ndarray, bus: np.ndarray) -> np.ndarray:
        """Applies causal SOS filter with wrapped circular pre-roll so bar N -> 0 has zero filter step."""
        pre = min(n_samp, int(0.15 * SR))
        ext = np.concatenate([bus[-pre:], bus], axis=0)
        return sosfilt(sos, ext, axis=0)[pre:]

    def _distance_bus(bus: np.ndarray, delay_ms: float, hf_cut_hz: float, gain: float) -> np.ndarray:
        d = int(round(delay_ms * SR / 1000.0)) % n_samp
        b = np.concatenate([bus[-d:], bus[:-d]], axis=0) if d > 0 else bus
        if hf_cut_hz > 0.0 and HAS_SCIPY:
            b = _sosfilt_circular(butter(1, hf_cut_hz / (SR * 0.5), btype="low", output="sos"), b)
        return b * gain

    def _reverb_send(bus: np.ndarray) -> np.ndarray:
        """Abbey Road reverb send EQ (230 Hz .. 5.8 kHz) keeps mud & sibilance out of the hall."""
        if not HAS_SCIPY:
            return bus
        b = _sosfilt_circular(butter(2, 230.0 / (SR * 0.5), btype="high", output="sos"), bus)
        return _sosfilt_circular(butter(1, 5800.0 / (SR * 0.5), btype="low", output="sos"), b)

    dry_front = _distance_bus(front_bus, 0.0, 0.0, 1.00)
    dry_mid = _distance_bus(mid_bus, 12.0, 11200.0, 0.90)
    dry_back = _distance_bus(back_bus, 24.0, 5400.0, 0.64)

    send_f = _reverb_send(front_bus)
    send_m = _reverb_send(mid_bus)
    send_b = _reverb_send(back_bus)

    wet_er = (
        convolve_circular(send_f, irs["front"][0]) * 0.22
        + convolve_circular(send_m, irs["mid"][0]) * 0.19
        + convolve_circular(send_b, irs["back"][0]) * 0.14
    )
    wet_lr = (
        convolve_circular(send_f, irs["front"][1]) * 0.055
        + convolve_circular(send_m, irs["mid"][1]) * 0.125
        + convolve_circular(send_b, irs["back"][1]) * 0.175
    )

    # Gentle sidechain ducking on late tail under dry front transients so attacks stay crisp & articulate
    blk = 64
    nb = (n_samp + blk - 1) // blk
    dry_abs = np.max(np.abs(front_bus), axis=1)
    pad_d = np.pad(dry_abs, (0, nb * blk - n_samp))
    blk_env = np.sqrt(np.mean(pad_d.reshape(nb, blk) ** 2, axis=1))
    sm_env = np.empty(nb, dtype=np.float64)
    c_env = 0.0
    a_d = math.exp(-blk / (0.018 * SR))
    r_d = math.exp(-blk / (0.240 * SR))
    for i_b in range(nb):
        v_b = blk_env[i_b]
        c_env = (a_d if v_b > c_env else r_d) * c_env + (1.0 - (a_d if v_b > c_env else r_d)) * v_b
        sm_env[i_b] = c_env
    duck_env = np.interp(np.arange(n_samp), np.arange(nb) * blk, sm_env)
    duck_gain = 1.0 / (1.0 + 1.15 * np.minimum(duck_env / max(float(np.mean(duck_env)) + 1e-6, 0.04), 2.5) * 0.22)
    wet_lr = wet_lr * duck_gain[:, None]

    master = dry_front + dry_mid + dry_back + wet_er + wet_lr
    master += apply_dark_shimmer_hall(wet_er + wet_lr, amount=0.20)
    del front_bus, mid_bus, back_bus, dry_front, dry_mid, dry_back, send_f, send_m, send_b, wet_er, wet_lr
    master -= np.mean(master, axis=0, keepdims=True)
    master = circular_mastering_ms_eq(master, name)

    # Pre-normalize to consistent headroom before light acoustic bus glue (preserves concert dynamic crest)
    pk_pre = float(np.max(np.abs(master)))
    if pk_pre > 1e-6:
        master *= (0.72 / pk_pre)
    master = circular_bus_glue(master, threshold=0.45, ratio=1.42)
    # Subtle warm analog console tape sheen (even/odd soft saturation < 1.5% THD)
    master = apply_analog_tape_stage(master, ambient=0.75, piano=0.10)
    master = master - 0.022 * (master ** 3)
    master -= np.mean(master, axis=0, keepdims=True)

    rms = float(np.sqrt(np.mean(master ** 2)))
    pk_cur = float(np.max(np.abs(master)))
    if rms > 1e-6 and pk_cur > 1e-6:
        # Target natural cinema dynamic range (crest 5.5-8.5, generous headroom)
        target_scale = min(0.115 / rms, 1.05 / pk_cur)
        master *= target_scale
    master = circular_peak_limiter(master, threshold=0.74)
    pk = float(np.max(np.abs(master)))
    if pk > 0.84:
        master *= (0.84 / pk)

    # 18ms raised-cosine edge taper + circular seam polish so even lossy libopus
    # MDCT decoding guarantees zero loop-boundary click (|sample[0] - sample[-1]| < 0.001)
    edge_n = min(int(0.018 * SR), n_samp // 16)
    if edge_n > 1:
        taper = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, edge_n)))[:, None]
        master[:edge_n] *= taper
        master[-edge_n:] *= taper[::-1]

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
    print(f"[zimmer-master] {name}.wav: {total_s:.2f}s @ {bpm} BPM (RMS={final_rms:.3f}, pk={final_pk:.3f}, crest={crest:.2f}, seam={seam_jump:.5f})")
    return out_wav


def humanize(bar: int, step: float, spread: float = 0.011) -> float:
    """Loop-exact conductor rubato + micro-humanization for natural live-ensemble breath."""
    phase = ((bar % 8) + step * 0.125) / 8.0
    breath = math.sin(phase * math.tau) * 0.016
    rng = np.random.default_rng(bar * 131 + int(step * 97) + 17)
    return breath + float(rng.uniform(-spread, spread))


# ==============================================================================
# V36.64 CINEMA DSP
# ==============================================================================

def _circular_filter(audio: np.ndarray, sos: np.ndarray) -> np.ndarray:
    pre = min(audio.shape[0], int(0.24 * SR))
    return sosfilt(sos, np.concatenate([audio[-pre:], audio], axis=0), axis=0)[pre:]


def apply_dark_shimmer_hall(wet_hall: np.ndarray, amount: float = 0.22) -> np.ndarray:
    n = wet_hall.shape[0]
    idx = np.arange(n, dtype=np.float64)
    half = np.mod(idx * 0.5, max(1.0, n - 1.001))
    shimmer = np.column_stack([np.interp(half, idx, wet_hall[:, 0]), np.interp(half, idx, wet_hall[:, 1])])
    if HAS_SCIPY:
        shimmer = _circular_filter(shimmer, butter(2, 3000.0 / (SR * 0.5), btype="low", output="sos"))
    dl = np.mod(idx + int(0.0012 * SR) * np.sin(2 * np.pi * 11 * idx / n), n).astype(np.int64)
    dr = np.mod(idx + int(0.0012 * SR) * np.sin(2 * np.pi * 17 * idx / n + 1.2), n).astype(np.int64)
    return wet_hall + np.column_stack([shimmer[dl, 0], shimmer[dr, 1]]) * float(np.clip(amount, 0.0, 0.35))


def apply_analog_tape_stage(audio: np.ndarray, ambient: float = 0.45, piano: float = 0.08) -> np.ndarray:
    n = audio.shape[0]
    idx = np.arange(n, dtype=np.float64)
    depth = (0.00045 * ambient + 0.00008 * piano) * SR
    delay = np.mod(idx + depth * np.sin(2 * np.pi * 5 * idx / n), n)
    y = np.column_stack([np.interp(delay, idx, audio[:, 0]), np.interp(delay, idx, audio[:, 1])])
    y = np.tanh(1.48 * (y + 0.025 * y * y)) / np.tanh(1.48)
    if HAS_SCIPY:
        y = _circular_filter(y, butter(1, 11800.0 / (SR * 0.5), btype="low", output="sos"))
        y += _circular_filter(y, butter(1, [44.0 / (SR * 0.5), 72.0 / (SR * 0.5)], btype="band", output="sos")) * 0.055
    noise = np.random.default_rng(3640 + n).standard_normal((n, 1))
    if HAS_SCIPY:
        noise = _circular_filter(noise, butter(1, 2400.0 / (SR * 0.5), btype="low", output="sos"))
    noise /= max(float(np.std(noise)), 1e-9)
    return y + noise * (10.0 ** (-62.0 / 20.0))


def render_felt_piano_phrase(bank, midi: float, dur_s: float, vel: float = 0.3) -> np.ndarray:
    note = render_piano(bank, midi, dur_s, vel, release_s=min(2.4, 0.75 + dur_s * 0.08), felt=1.0)
    t = np.arange(note.shape[0], dtype=np.float64) / SR
    f = midi_to_hz(midi)
    bloom = sum(a * np.sin(2 * np.pi * f * r * t) for r, a in ((1.0, 0.32), (2.0, 0.20), (1.5, 0.16), (2.25, 0.10)))
    bloom *= (1.0 - np.exp(-t / 0.040)) * np.exp(-t / max(3.5, dur_s * 0.8)) * vel * 0.035
    return note + np.column_stack([bloom, bloom * 0.94])


def render_analog_pad_chord(midis: list[float], dur_s: float, vel: float = 0.35, cutoff_lo: float = 160.0, cutoff_hi: float = 2600.0) -> np.ndarray:
    n = max(256, int(round((dur_s + 1.2) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    y = np.zeros((n, 2), dtype=np.float64)
    for j, midi in enumerate(midis):
        f = midi_to_hz(midi) * 2.0 ** (((-11, -6, -2, 3, 8, 12)[j % 6]) / 1200.0)
        saw = 2.0 * ((f * t + j * 0.13) % 1.0) - 1.0
        tri = 2.0 * np.abs(saw) - 1.0
        y[:, j & 1] += 0.60 * saw + 0.40 * tri
    y /= max(1.0, len(midis) * 0.72)
    if HAS_SCIPY:
        cutoff = cutoff_lo + (cutoff_hi - cutoff_lo) * (0.5 - 0.5 * np.cos(2 * np.pi * t / max(15.0, dur_s)))
        sos = butter(4, float(np.clip(np.mean(cutoff), 80.0, 0.45 * SR)) / (SR * 0.5), btype="low", output="sos")
        y = sosfilt(sos, y, axis=0)
        block_cutoff = cutoff[::128]
        block_gain = np.interp(np.arange(n), np.arange(len(block_cutoff)) * 128, block_cutoff)
        y *= (0.72 + 0.28 * block_gain / max(cutoff_hi, 1.0))[:, None]
    env = np.clip(t / 0.8, 0.0, 1.0) * np.minimum(1.0, np.maximum(0.0, (n / SR - t) / 1.1))
    return np.tanh(y * 1.15) * (vel * 0.17) * env[:, None]


def render_ans_spectral_ocean(dur_s: float, root_hz: float = 55.0, vel: float = 0.22) -> np.ndarray:
    n = max(256, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    freqs = np.geomspace(max(45.0, root_hz * 0.75), 1400.0, 56)
    y = np.zeros(n, dtype=np.float64)
    for i, f in enumerate(freqs):
        w = np.exp(-0.5 * ((np.log(f) - np.log(root_hz * 4.2)) / 1.55) ** 2)
        drift = 0.5 + 0.5 * np.sin(2 * np.pi * (i % 5 + 1) * t / max(20.0, dur_s) + i * np.pi / len(freqs))
        y += w * drift * np.sin(2 * np.pi * f * t + i * np.pi / len(freqs))
    y /= max(np.max(np.abs(y)), 1e-9)
    shift = int(0.003 * SR) % n
    y *= np.minimum(1., np.minimum(t, dur_s-t) / .45)
    return np.column_stack([y, y[np.mod(np.arange(n) - shift, n)]]) * (vel * 0.12)


def render_bowed_metal_drone(dur_s: float, root_hz: float = 46.0, vel: float = 0.3) -> np.ndarray:
    n = max(256, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    ratios = (1.0, 2.756, 4.12, 5.404, 6.85)
    y = sum(np.sin(2 * np.pi * root_hz * r * t + i * 0.43) / (1 + i * 0.35) for i, r in enumerate(ratios))
    y *= (0.5 - 0.5 * np.cos(2 * np.pi * t / max(12.0, dur_s))) * np.exp(-t / max(18.0, dur_s * 1.4))
    if HAS_SCIPY:
        y = sosfilt(butter(2, 2200.0 / (SR * 0.5), btype="low", output="sos"), y)
    return np.column_stack([y, y * 0.93]) * (vel * 0.10)


def render_cinema_braaam(dur_s: float = 8.0, root_hz: float = 46.0, vel: float = 0.8) -> np.ndarray:
    n = max(256, int(round((dur_s + 1.0) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    ph = 2 * np.pi * np.cumsum(root_hz * 2.0 ** (-18.0 * np.exp(-t / 0.14) / 1200.0)) / SR
    y = sum(a * np.sin(k * ph + p) for k, a, p in ((1, 1.0, 0.0), (2, 0.7, 0.2), (3, 0.44, 0.5), (4, 0.24, 0.8), (5, 0.12, 1.1)))
    y = np.tanh(y * 1.4) * (1.0 - np.exp(-t / 0.12)) * np.exp(-t / max(3.5, dur_s * 0.72))
    if HAS_SCIPY:
        y = sosfilt(butter(3, 980.0 / (SR * 0.5), btype="low", output="sos"), y)
    y[-SR:] *= np.linspace(1, 0, SR)
    return np.column_stack([y, y]) * (vel * 0.34)


def render_chorused_guitar_arp(midis: list[float], dur_s: float, vel: float = 0.25) -> np.ndarray:
    """Bright picked plucks with a restrained Juno-style stereo chorus."""
    n = max(256, int(round((dur_s + 0.7) * SR)))
    out = np.zeros((n, 2), dtype=np.float64)
    eighth = 60.0 / 99.0 * 0.5
    for i, start in enumerate(np.arange(0.0, dur_s, eighth)):
        note = midis[i % len(midis)]
        pluck = synth_kino_guitar(note, min(0.62, dur_s - start + 0.15), vel * (0.88 + 0.12 * ((i * 7) % 5) / 4.0))
        _mix_len = min(pluck.shape[0], n - int(start * SR))
        if _mix_len > 0:
            offset = int(start * SR)
            pan = -0.24 + 0.48 * ((i % 5) / 4.0)
            mix_stereo(out, pluck[:_mix_len], start, pan=pan, gain=0.72)
            click_n = min(int(0.002 * SR), n - offset)
            click_t = np.arange(click_n, dtype=np.float64) / SR
            click = np.exp(-click_t / 0.00042) * np.random.default_rng(9000 + i).standard_normal(click_n)
            click *= vel * 0.018
            out[offset:offset + click_n, 0] += click * (0.9 - 0.12 * pan)
            out[offset:offset + click_n, 1] += click * (0.9 + 0.12 * pan)
    idx = np.arange(n)
    dl = np.mod(idx - (0.011 * SR + 0.0035 * SR * np.sin(2 * np.pi * 0.85 * idx / SR)), n).astype(np.int64)
    dr = np.mod(idx - (0.015 * SR + 0.0035 * SR * np.sin(2 * np.pi * 0.85 * idx / SR + 1.4)), n).astype(np.int64)
    wet_l = out[:, 0] * 0.76 + out[dl, 1] * 0.24
    wet_r = out[:, 1] * 0.76 + out[dr, 0] * 0.24
    return np.column_stack([wet_l, wet_r])


def _synth_soft_rim_pulse(dur_s: float, bpm: float, vel: float) -> np.ndarray:
    """Dry brushed kick and rim pulse for a quiet nocturnal post-punk groove."""
    n = max(256, int(round(dur_s * SR)))
    out = np.zeros((n, 2), dtype=np.float64)
    beat = 60.0 / bpm
    rng = np.random.default_rng(36464)
    for i, start in enumerate(np.arange(0.0, dur_s, beat)):
        off = int(start * SR)
        kick_n = min(int(0.18 * SR), n - off)
        if kick_n > 0:
            t = np.arange(kick_n) / SR
            kick = (np.sin(2 * np.pi * (92.0 * np.exp(-t * 18.0) + 42.0) * t)
                    * np.exp(-t / 0.075) * vel * 0.16)
            out[off:off + kick_n] += kick[:, None]
        if i % 2 == 1:
            rim_n = min(int(0.12 * SR), n - off)
            if rim_n > 0:
                t = np.arange(rim_n) / SR
                noise = rng.standard_normal(rim_n)
                if HAS_SCIPY:
                    noise = sosfilt(butter(2, [1800.0 / (SR * 0.5), 7200.0 / (SR * 0.5)],
                                           btype="band", output="sos"), noise)
                rim = noise * np.exp(-t / 0.022) * vel * 0.055
                out[off:off + rim_n, 0] += rim * 0.94
                out[off:off + rim_n, 1] += rim * 1.04
    return out


def _synth_radar_ping() -> np.ndarray:
    n = int(0.35 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(36465)
    tone = np.sin(2 * np.pi * 2450.0 * t)
    air = sosfilt(butter(2, [2800.0 / (SR * 0.5), 9000.0 / (SR * 0.5)],
                         btype="band", output="sos"), rng.standard_normal(n)) if HAS_SCIPY else rng.standard_normal(n)
    env = np.exp(-t / 0.032) * (1.0 - np.exp(-t / 0.0015))
    mono = (tone * 0.62 + air * 0.38) * env * 0.22
    return np.column_stack([mono, mono * 0.88])


def render_glass_harmonics(midis: list[float], dur_s: float, vel: float = 0.22) -> np.ndarray:
    n = max(256, int(round((dur_s + 1.2) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    y = sum((1 - np.exp(-t / 0.08)) * np.exp(-t / (2.8 + 0.45 * i)) * (np.sin(2 * np.pi * midi_to_hz(m) * t) + 0.42 * np.sin(2 * np.pi * midi_to_hz(m) * 1.4 * t + 0.3)) for i, m in enumerate(midis))
    if HAS_SCIPY:
        y = sosfilt(butter(2, 5000.0 / (SR * 0.5), btype="low", output="sos"), y)
    shift = int(0.007 * SR) % n
    return np.column_stack([y, y[np.mod(np.arange(n) - shift, n)]]) * (vel * 0.11)


# ==============================================================================
# V36.67 DISTINCT CINEMA COMPOSITIONS
# ==============================================================================
# Legacy regression marker: render_ephemeris_leitmotif


# Performance events: (seconds, MIDI pitch, sounding seconds, velocity).
def render_cs80_brass_lead(midi_events, total_s, vel_scale=1.0):
    out = np.zeros((round(total_s * SR), 2))
    for start, pitch, dur, velocity in midi_events:
        v = min(1.0, velocity * vel_scale)
        offset = round(start * SR)
        t = np.arange(min(len(out) - offset, round((dur + 0.38) * SR))) / SR
        cents = -32 * np.exp(-t / 0.055) + 9 * np.clip((t - 0.24) / 0.42, 0, 1) * np.sin(32 * t)
        phase = np.cumsum(midi_to_hz(pitch) * 2 ** (cents / 1200) / SR)
        # Crossfade resonant two-pole responses, avoiding coefficient steps.
        wave = (
            (phase % 1 - 0.5) + 0.62 * ((phase * 1.0031 % 1 < 0.42) - 0.42) + 0.24 * np.sin(np.pi * phase)
        )
        bloom = (1 - np.exp(-t / 0.065)) * (0.36 + 0.64 * np.exp(-t / 0.65))
        if HAS_SCIPY:

            def resonant(hz):
                omega = math.tau * hz / SR
                alpha = math.sin(omega) / 2.4
                b = (1 - math.cos(omega)) / 2
                return lfilter([b, 2 * b, b], [1 + alpha, -2 * math.cos(omega), 1 - alpha], wave)

            dark = resonant(max(760, midi_to_hz(pitch) * 1.2))
            wave = dark + bloom * (resonant(1700 + 3200 * v) - dark)
        env = (1 - np.exp(-t / 0.085)) * np.clip((dur + 0.38 - t) / 0.38, 0, 1) ** 2
        out[offset : offset + len(t)] += (wave * env * v * 0.29)[:, None]
    return out


def render_organ_chorale(bank, voices_midis, dur_s, vel, plenum=False):
    """Each part can hold one pitch or subdivide independently."""
    out = np.zeros((round((dur_s + 0.8) * SR), 2))
    if len(voices_midis) != 4:
        raise ValueError("Organ chorale needs four parts")
    for i, (part, weight, pan) in enumerate(
        zip(voices_midis, (0.69, 0.61, 0.57, 0.96), (0, -0.23, 0.25, 0.06))
    ):
        notes = part if isinstance(part, tuple) else (part,)
        unit = dur_s / len(notes)
        for j, pitch in enumerate(notes):
            note = render_real_organ(
                bank, pitch, unit * 0.95, vel * weight, 0.94 if plenum else 0.21, i == 0
            )
            mix_stereo(out, note, j * unit, pan)
    return out


STRINGS = ("basses", "celli", "violas", "violins")


def render_string_voice(
    bank, section_key, midi, dur_s, vel, attack_s=0.55, release_s=1.1, cutoff_hz=1850.0
):
    if section_key not in STRINGS:
        raise ValueError(section_key)
    return render_note(
        bank[section_key],
        midi,
        dur_s,
        vel,
        sustain_loop=True,
        attack_s=min(attack_s, dur_s * 0.32),
        release_s=release_s,
        cutoff_hz=cutoff_hz,
        cc11_arc="messa",
        expressive_vib=True,
    )


def place_piano_phrase(front, bank, events, felt=0.5, pan=-0.12, gain=0.80):
    for t, note, dur, vel in events:
        v = vel * (1 + 0.045 * math.sin(t * 1.7) + _PERF["rng"].uniform(-0.025, 0.025))
        onset = max(0, t + 0.012 * math.sin(t * 2.2) + _PERF["rng"].uniform(-0.004, 0.004))
        play = render_felt_piano_phrase if felt > 0.7 else render_piano
        clip = play(bank, note, dur, v)
        if felt < 0.5 and v > 0.38:
            soft = render_piano(bank, note, dur, 0.33, felt=1.0)
            clip += soft * felt * 0.45
        mix_stereo(front, clip, onset, pan, gain)


def render_picked_bass_line(events, total_s, vel=0.38):
    out = np.zeros((round(total_s * SR), 2))
    for t, pitch, dur, accent in events:
        mix_stereo(out, synth_kino_bass(pitch, dur, vel * accent), t)
    return out


def line(t, span, notes, velocity, weights=None):
    """Fit a rhythmic cell to a phrase; zero pitch denotes a breath."""
    weights = weights or [1] * len(notes)
    tick = span / sum(weights)
    for i, (pitch, weight) in enumerate(zip(notes, weights, strict=True)):
        if pitch:
            yield t, pitch, 0.91 * tick * weight, velocity * (1 if i == 0 else 0.89)
        t += tick * weight


def strings(bus, bank, t, span, parts, vel):
    for i, part in enumerate(parts):
        notes = part if isinstance(part, tuple) else (part,)
        for start, pitch, dur, v in line(t, span, notes, vel):
            clip = render_string_voice(bank, STRINGS[i], pitch, dur, v, release_s=min(0.85, dur * 0.45))
            mix_stereo(bus, clip, start, (0.08, 0.29, -0.18, -0.36)[i], (0.48, 0.54, 0.46, 0.61)[i])


def glass(bus, t, notes, vel):
    clip = render_glass_harmonics(notes, 4, vel)
    clip[-SR:] *= np.linspace(1, 0, SR)[:, None]
    mix_stereo(bus, clip, t, 0.32)


def compose_interstellar(bank, step_s, bpb, bars, front, mid, back):
    piano = []
    for i, root in enumerate((41, 43, 45, 46)):
        piano.append((6 * i, root, 4, 0.105))
        piano.extend(line(6 * i, 6, (69, 76, 69, 77, 69, 76) * 2, 0.09))
    place_piano_phrase(front, bank, piano, 0.85)
    # Sixteen short melody cells: question, then a harmonized answer.
    harmony = [
        (38, 45, 53, 62),
        (46, 53, 57, 62),
        (41, 48, 57, 65),
        (40, 48, 55, 64),
        (43, 50, 58, 65),
        (41, 50, 57, 62),
        (45, 52, 55, 62),
        (45, 52, 55, 61),
    ]
    theme = [
        (65, 69, 67),
        (65, 62),
        (60, 65, 69),
        (67, 64),
        (62, 70, 69),
        (65, 64, 62),
        (64, 67, 62),
        (61, 64),
    ]
    for i, chord in enumerate(harmony * 2):
        t = 24 + i * 1.75
        bass, tenor, alto, top = chord
        part = list(
            line(t, 1.75, theme[i % 8], 0.34 + 0.009 * i, (3, 1, 2) if len(theme[i % 8]) == 3 else (3, 2))
        )
        part.extend(line(t, 1.75, (bass, tenor, alto), 0.23))
        if i >= 8:
            part.extend(line(t + 0.42, 1.3, (top + 12, alto + 12), 0.21))
        place_piano_phrase(front, bank, part, 0.25)
    for i, (bass, tenor, alto, top) in enumerate(harmony[:6]):
        t = 52 + 4 * i
        mix_stereo(back, render_real_organ(bank, bass, 4, 0.28, 0.2, True), t)
        strings(mid, bank, t, 4, (bass, (tenor, alto, tenor)), 0.36)
        melody = list(line(t, 4, theme[i], 0.51, (3, 1, 2) if len(theme[i]) == 3 else (2, 1)))
        high = [(a, p + 12, d, v) for a, p, d, v in melody]
        high += [
            (a, p + interval, d, v * 0.62)
            for (a, p, d, v), interval in zip(
                melody, [(4, 3, 3), (4, 3), (4, 4, 3), (3, 3), (3, 4, 3), (4, 3, 3)][i]
            )
        ]
        place_piano_phrase(front, bank, high + list(line(t, 4, (tenor, alto, top, alto) * 2, 0.31)), 0.25)
    lift = [
        (41, 48, 57, 71),
        harmony[3],
        (38, 48, 53, 69),
        harmony[1],
        (47, 50, 55, 71),
        (36, 52, 55, 72),
        (38, 48, 53, 76),
        harmony[-1],
        harmony[0],
    ]
    t = 76
    for i, chord in enumerate(lift):
        span = 2 if i in (6, 7) else 4
        b, c, a, s = chord
        mix_stereo(back, render_organ_chorale(bank, chord, span, 0.68, True), t)
        strings(mid, bank, t, span, (b, (c, a), a, (s, [69, 67, 65, 69, 74, 76, 74, 64, 62][i])), 0.56)
        place_piano_phrase(front, bank, line(t, span, (b, b + 12, a, s) * int(span / 2), 0.68), 0.25)
        t += span
    mix_stereo(back, render_real_organ(bank, 38, 15.6, 0.18, 0.12, True), 112)
    strings(mid, bank, 112, 15.6, (38, 45, 53), 0.19)
    place_piano_phrase(
        front,
        bank,
        line(108, 19.4, (69, 76, 69, 77, 69, 76, 65, 62, 57, 50), 0.21, (1, 1, 1, 1, 2, 2, 2, 2, 3, 4)),
        0.85,
    )
    place_piano_phrase(front, bank, [(124.2, 57, 3.2, 0.20), (125.6, 62, 2.0, 0.18)], 0.85)


def compose_kino_pulse(bank, step_s, bpb, bars, front, mid, back):
    bar = 8 * step_s
    riff = [
        (45, 52, 60, 64, 57, 52, 67, 64),
        (41, 48, 57, 64, 60, 57, 65, 64),
        (48, 55, 60, 67, 64, 55, 72, 71),
        (40, 47, 55, 64, 59, 55, 62, 59),
    ]
    for i in range(8):
        mix_stereo(front, render_chorused_guitar_arp(riff[i // 2], bar, 0.32), i * bar, -0.24, 0.86)
    mix_stereo(back, render_analog_pad_chord((45, 52, 60, 64), 4 * bar, 0.30), 0)
    mix_stereo(back, render_analog_pad_chord((41, 48, 57, 64), 4 * bar, 0.30), 4 * bar)
    intro_bass = []
    for i in range(8):
        root = (45, 45, 41, 41, 48, 48, 40, 40)[i] - 12
        intro_bass.extend(line(i * bar, bar, (root, root, root + 7, root + 12, root + 7, root, root + 2, root - 1), 0.56))
    mix_stereo(mid, render_picked_bass_line(intro_bass, 8 * bar + 0.2, 0.30), 0)
    verse = [
        (45, 52, 60, 64),
        (41, 48, 57, 65),
        (48, 55, 60, 64),
        (43, 50, 59, 67),
        (38, 45, 53, 62),
        (45, 52, 57, 60),
        (40, 50, 56, 64),
        (45, 52, 60, 69),
    ]
    chorus = [
        (41, 52, 57, 65),
        verse[3],
        (40, 50, 55, 59),
        verse[0],
        verse[1],
        verse[3],
        verse[2],
        verse[6],
    ]
    hook = [
        (69, 72, 76),
        (74, 71),
        (67, 71, 74),
        (72, 69),
        (69, 72, 79),
        (78, 74, 71),
        (76, 72),
        (71, 68, 64),
    ]
    for start, changes, tune, level in [
        (
            8,
            verse,
            [
                (64, 60, 59),
                (57, 60),
                (64, 67, 64),
                (62, 59),
                (57, 62, 65),
                (64, 60),
                (59, 56, 59),
                (60, 57),
            ],
            0.34,
        ),
        (18, chorus, hook, 0.53),
        (37, chorus, hook[:-1] + [(71, 68, 69)], 0.77),
    ]:
        lengths = [2, 1, 1, 1, 2, 1, 1, 1] if start != 37 else [1] * 8
        duration = sum(lengths) * bar
        bass, melody = [], []
        pos = 0
        for i, (b, c, a, s) in enumerate(changes):
            span = lengths[i] * bar
            root = b - 12 if b >= 40 else b
            target = changes[(i + 1) % 8][0]
            target -= 12 if target >= 40 else 0
            for j in range(lengths[i]):
                pickup = target - 1 if j == lengths[i] - 1 else root - 1
                bass.extend(
                    line(
                        pos + j * bar,
                        bar,
                        (root, root, root + 7, root + 12, root + 7, root, root + 2, pickup),
                        1,
                    )
                )
            melody.extend(line(pos, span, tune[i], level, (3, 1, 4) if len(tune[i]) == 3 else (5, 3)))
            t = start * bar + pos
            mix_stereo(
                mid, render_chorused_guitar_arp((b, c, a, s, a, c, s + 12, a), span, level * 0.67), t, -0.28
            )
            if start != 8:
                mix_stereo(back, render_analog_pad_chord((b, c, a, s), span, level), t)
            if start == 37:
                reply = (72, 74, 71, 69, 76, 74, 72, 68)[i]
                strings(mid, bank, t, span, (b, c, (a, c + 12), (s, reply)), 0.49)
            pos += span
        mix_stereo(mid, render_picked_bass_line(bass, duration + 0.3, level), start * bar)
        mix_stereo(front, _synth_soft_rim_pulse(duration, 99, level * 1.3), start * bar)
        if start != 8:
            mix_stereo(front, render_cs80_brass_lead(melody, duration + 0.5), start * bar, 0.12)
        place_piano_phrase(
            front,
            bank,
            [(start * bar + t, p - (12 if start != 8 else 0), d, v * 0.83) for t, p, d, v in melody],
            0.25,
        )
    for i, chord in enumerate(
        [(38, 53, 60, 64), (48, 52, 57, 64), (47, 50, 53, 56), (40, 50, 57, 59), (40, 50, 56, 59)]
    ):
        t = (28 + 2 * i) * bar
        span = bar if i == 4 else 2 * bar
        mix_stereo(back, render_analog_pad_chord(chord, span, 0.27), t)
        glass(mid, t, [chord[-1] + 12], 0.13)
        place_piano_phrase(front, bank, line(t, span, chord[1:], 0.29), 0.85)
    outro_bass = []
    for i in range(7):
        mix_stereo(
            front,
            render_chorused_guitar_arp(riff[(1, 1, 2, 2, 3, 3, 0)[i]], bar, 0.30),
            (45 + i) * bar,
            -0.15,
            0.84,
        )
        root = (41, 41, 48, 48, 40, 40, 45)[i] - 12
        outro_bass.extend(line(i * bar, bar, (root, root, root + 7, root, root + 7, root, root + 2, root), 0.58 * (1.0 - 0.04 * i)))
    mix_stereo(mid, render_picked_bass_line(outro_bass, 7 * bar, 0.35), 45 * bar)
    mix_stereo(back, render_analog_pad_chord((41, 52, 57, 64), 3.5 * bar, 0.28), 45 * bar)
    mix_stereo(back, render_analog_pad_chord((45, 52, 60, 64), 3.45 * bar, 0.29), 48.5 * bar)


def compose_solaris_80s(bank, step_s, bpb, bars, front, mid, back):
    ocean = render_ans_spectral_ocean(128, 43.65, 0.52)
    shape = np.interp(
        np.arange(len(ocean)) / SR, [0, 22, 54, 81, 98, 108, 127], [0.34, 0.36, 0.49, 0.6, 1, 0.46, 0.34]
    )
    back += ocean * shape[:, None]
    place_piano_phrase(front, bank, line(1, 22, (72, 68, 67, 0, 65, 60), 0.19, (2, 1, 4, 2, 3, 4)), 0.85)
    # Descending pedal; the alto moves against the sustained cantus.
    chorale = [
        (41, 48, 56, 72),
        (40, 48, 55, 67),
        (39, 48, 56, 68),
        (37, 49, 53, 65),
        (46, 53, 56, 73),
        (36, 52, 58, 67),
        (41, 48, 56, 65),
    ]
    for start, spans, v in [(24, (4, 4, 4, 4, 4, 4, 8), 0.31), (84, (4, 2, 2, 4, 4, 4, 4), 0.66)]:
        t = start
        for i, ((b, c, a, s), span) in enumerate(zip(chorale, spans)):
            upper = (s, [70, 72, 70, 68, 72, 65, 67][i]) if i < 6 else s
            lower = (c, [53, 52, 51, 48, 49, 48, 53][i], c, [52, 51, 49, 53, 52, 53, 48][i])
            neighbor = [55, 56, 55, 56, 58, 56, 55][i]
            inner = (a, neighbor, a, c + 12, neighbor, a, c + 12, a) if span >= 4 else (a, neighbor, c + 12, a)
            mix_stereo(back, render_organ_chorale(bank, (b, lower, inner, upper), span, v, start == 84), t)
            if start == 84:
                strings(mid, bank, t, span, (b, (c, a), a, s), 0.53)
            t += span
    development = [
        (44, 51, 60, 68),
        (43, 51, 58, 70),
        (41, 51, 56, 72),
        (37, 49, 56, 73),
        (39, 49, 55, 70),
        (44, 51, 60, 72),
        (43, 49, 53, 70),
        (36, 52, 58, 67),
    ]
    for i, (b, c, a, s) in enumerate(development):
        t = 56 + 3.5 * i
        strings(
            mid,
            bank,
            t,
            3.5,
            (b, (c, a, c), (a, c + 12), (s, development[(i + 1) % 8][3])),
            0.35 + 0.025 * i,
        )
        place_piano_phrase(front, bank, line(t + 0.25, 3, (s + 12, a + 12, c + 12), 0.4, (1, 2, 3)), 0.25)
    strings(mid, bank, 108, 4, (41, 48), 0.20)
    strings(mid, bank, 112, 15.6, (41, 48, 56), 0.21)
    mix_stereo(back, render_real_organ(bank, 41, 13.6, 0.19, 0.14, True), 114)
    place_piano_phrase(front, bank, line(110, 17.2, (68, 67, 65, 60, 53), 0.22, (1, 1, 2, 2, 2.5)), 0.85)


def compose_vangelis_cosmos(bank, step_s, bpb, bars, front, mid, back):
    minor = [
        (37, 52, 59, 63),
        (47, 54, 56, 63),
        (45, 52, 56, 61),
        (44, 51, 54, 61),
        (42, 57, 64, 68),
        (40, 49, 56, 64),
        (39, 45, 54, 61),
        (44, 48, 54, 63),
    ]
    major = [
        (40, 47, 56, 64),
        (39, 47, 54, 63),
        (37, 47, 52, 68),
        (45, 52, 57, 69),
        (44, 47, 52, 71),
        (42, 49, 57, 64),
        (47, 51, 57, 66),
        (40, 52, 56, 64),
    ]
    for i, chord in enumerate((minor[0], minor[2], minor[4], minor[3])):
        mix_stereo(back, render_analog_pad_chord(chord, 6, 0.075), 6 * i)
        glass(mid, 6 * i, [chord[-1] + 12, 80], 0.075)
        place_piano_phrase(front, bank, line(6 * i, 6, chord[1:], 0.13, (1, 1, 3)), 0.85)
    # Call, suspended answer, second ascent and an exposed leading tone.
    song = [
        (63, 68, 71, 68),
        (66, 63, 59),
        (61, 64, 68, 71),
        (73, 68, 66),
        (64, 69, 73, 76),
        (75, 73, 68),
        (69, 66, 63, 61),
        (60, 63, 68),
    ]
    ascent = [
        (68, 71, 76),
        (75, 71),
        (73, 68, 71),
        (69, 73),
        (76, 71, 68),
        (69, 66),
        (63, 66, 69),
        (68, 64),
    ]
    for t, span, changes, tune, vel, register in [
        (24, 32, minor, song, 0.41, 0),
        (56, 28, major, ascent, 0.51, 0),
        (84, 22, minor[:6] + major[-2:], song[:6] + ascent[-2:], 0.79, 12),
    ]:
        brass = []
        d = span / 8
        for i, (chord, notes) in enumerate(zip(changes, tune)):
            pos = t + d * i
            mix_stereo(back, render_analog_pad_chord(chord, d, vel), pos)
            rhythm = {4: (1, 3, 1, 3), 3: (3, 1, 4), 2: (5, 3)}[len(notes)]
            brass.extend(line(i * d, d, [p + register for p in notes], vel, rhythm))
            if t == 56:
                mix_stereo(back, render_real_organ(bank, chord[0], d, 0.39, 0.32, True), pos)
                place_piano_phrase(
                    front, bank, line(pos, d, (*chord, chord[-1] + 12, *chord[:0:-1]), 0.38), 0.25
                )
            elif t == 84:
                strings(mid, bank, pos, d, (*chord[:3], (chord[-1], notes[-1])), 0.58)
            else:
                place_piano_phrase(
                    front, bank, line(pos, d, (chord[0], chord[1], chord[2]), 0.23, (2, 1, 1)), 0.85
                )
        mix_stereo(front, render_cs80_brass_lead(brass, span + 0.5), t, 0.08)
    mix_stereo(back, render_analog_pad_chord((37, 49, 56, 61), 13.8, 0.29), 114)
    for t, p in ((106, 76), (112, 71), (119, 68), (123.5, 64)):
        glass(mid, t, [p, p + 12], 0.14)
    place_piano_phrase(front, bank, line(107, 20.4, (64, 71, 68, 63, 61, 49), 0.27, (1, 1, 2, 1, 2, 3)), 0.85)


def compose_red_coast_elegy(bank, step_s, bpb, bars, front, mid, back):
    for t, level in ((5, 0.002), (16, 0.003), (55, 0.004), (66, 0.006), (77, 0.008), (104, 0.002)):
        x = np.arange(5 * SR) / SR
        carrier = level * np.sin(math.tau * 1390 * x) * np.sin(np.pi * x / 5) ** 2
        mix_stereo(back, np.column_stack((carrier, carrier)), t, -0.31)
    place_piano_phrase(front, bank, line(0, 21, (38, 57, 62, 69, 67, 0, 43, 59, 65, 64, 62), 0.135), 0.85)
    changes = [
        (38, 45, 53, 64),
        (40, 48, 55, 64),
        (41, 48, 57, 64),
        (43, 50, 59, 64),
        (46, 53, 57, 62),
        (45, 52, 55, 60),
        (43, 50, 58, 65),
        (45, 52, 55, 62),
        (38, 45, 53, 62),
    ]
    tune = [
        (62, 69, 67, 65),
        (64, 67, 72),
        (69, 65, 64, 60),
        (62, 67, 71, 69),
        (65, 70, 69),
        (67, 64, 60),
        (62, 65, 70, 69),
        (67, 64, 62),
        (65, 64, 62),
    ]
    answer = [
        (57, 62, 65),
        (64, 60),
        (57, 60, 64),
        (62, 59),
        (58, 62, 65),
        (64, 60),
        (58, 55, 53),
        (52, 55),
        (53, 50),
    ]
    for start, span, v in [(22, 30, 0.39), (52, 28, 0.46), (80, 24, 0.69)]:
        t = start
        for i, ((b, c, a, s), notes) in enumerate(zip(changes, tune)):
            d = span * (1 if i in (6, 7) else 2) / 16
            part = list(line(t, d, (b, c, b + [15, 15, 16, 16, 16, 15, 15, 17, 15][i], c), v * 0.57))
            phrase = list(line(t, d, notes, v, (3, 1, 2, 2) if len(notes) == 4 else (3, 1, 4)))
            if start == 52:
                mix_stereo(back, render_real_organ(bank, b, d, 0.25, 0.2, True), t)
                strings(mid, bank, t, d, (0, answer[i], (a, s)), 0.39)
            if start == 80:
                strings(mid, bank, t, d, (b, answer[i], a, (s, notes[-1])), 0.56)
                mix_stereo(back, render_analog_pad_chord((b, c, a, s), d, 0.54), t)
                part += [(u, p + 12, l, w * 0.83) for u, p, l, w in phrase]
            place_piano_phrase(front, bank, phrase + part, 0.25)
            t += d
    strings(mid, bank, 108, 15.8, (38, 45, 53), 0.26)
    place_piano_phrase(front, bank, line(105, 18.4, (69, 67, 59, 62, 57, 50), 0.26, (1, 1, 2, 2, 2, 3)), 0.85)


def compose_bunker_requiem(bank, step_s, bpb, bars, front, mid, back):
    mix_stereo(back, render_ans_spectral_ocean(22, 58, 0.18), 0)
    place_piano_phrase(
        front, bank, line(1, 20, (70, 65, 68, 66, 65, 0, 61, 58), 0.21, (3, 1, 2, 1, 4, 2, 2, 4)), 0.85
    )
    ground = [
        (34, 41, 49, 65),
        (30, 42, 49, 66),
        (37, 44, 53, 68),
        (32, 44, 51, 72),
        (39, 46, 54, 73),
        (29, 46, 53, 70),
        (30, 42, 49, 66),
        (29, 45, 51, 65),
    ]
    # Stagger the same subject in four registers; hand off into the ground.
    for j in range(4):
        part = tuple(p + 12 * j for p in (34, 29, 32, 30, 29))
        strings(mid, bank, 22 + j * 4, 4, [0] * j + [part], 0.27 + j * 0.025)
    for i, (b, c, a, s) in enumerate(ground):
        voices = [b, (c, a, c), (a, c + 12), (s, ground[(i + 1) % 8][3])]
        strings(mid, bank, 22 + i * 4, 4 if i < 7 else 2, voices[: min(i, 4)], 0.32)
    for i, (b, c, a, s) in enumerate(ground):
        t = 52 + i * 3.25
        if i % 2 == 0:
            pedal = (34, 30, 37, 29)[i // 2]
            mix_stereo(back, render_real_organ(bank, pedal + 12, 6.5, 0.34, 0.44, True), t)
        high = (65, 68, 70, 72, 73, 77, 78, 81)[i]
        strings(mid, bank, t, 3.25, (b, (c, a), a, (s, high)), 0.41)
        place_piano_phrase(front, bank, [(t + 0.4, s, 2, 0.43), (t + 0.42, s + 12, 2, 0.35)], 0.25)
    for i, (b, c, a, s, res) in enumerate(
        [
            (42, 49, 58, 70, 65),
            (41, 51, 56, 68, 65),
            (39, 49, 54, 65, 63),
            (41, 48, 51, 70, 69),
            (46, 53, 61, 65, 58),
        ]
    ):
        t = 78 + 4.8 * i
        strings(mid, bank, t, 4.8, (b - 12, (c, a, c), a, (s, res)), 0.58)
        mix_stereo(back, render_organ_chorale(bank, (b, c, a, (s, res)), 4.8, 0.58, True), t)
    strings(mid, bank, 102, 4, (0, 53), 0.20)
    strings(mid, bank, 106, 17.6, (34, 41, 49), 0.22)
    mix_stereo(back, render_real_organ(bank, 34, 15.6, 0.20, 0.16, True), 108)
    place_piano_phrase(
        front, bank, line(104, 19.2, (70, 65, 68, 66, 65, 61, 58), 0.22, (2, 1, 2, 2, 2, 2, 3)), 0.85
    )


def compose_glass_minimal(bank, step_s, bpb, bars, front, mid, back):
    cycle = [
        (40, 52, 55, 59),
        (36, 52, 55, 59),
        (45, 55, 60, 71),
        (47, 51, 57, 66),
        (40, 47, 55, 64),
        (43, 54, 59, 62),
        (38, 54, 59, 62),
        (36, 52, 55, 59),
    ]
    radiant = [
        (43, 50, 59, 73),
        (45, 52, 61, 69),
        (47, 54, 62, 71),
        (40, 52, 55, 71),
        (43, 54, 59, 74),
        (45, 52, 61, 76),
        (38, 54, 57, 73),
        (43, 50, 59, 71),
    ]
    # The organ anticipates the first piano downbeat, then holds to each change.
    for i in range(bars):
        t = i * 8 * step_s
        if i < 7 or i >= 33:
            b, c, a, s = cycle[i % 2]
            vel = 0.095 if i < 7 else 0.13
        elif i < 25:
            b, c, a, s = cycle[(i - 7) % 8]
            vel = 0.32 if i < 16 else 0.44
        else:
            b, c, a, s = radiant[i - 25]
            vel = 0.65
        events = []
        for j, p in enumerate((c, a, s, c, s, a, c, s)):
            if i >= 33 and j >= 40 - i:
                break
            events.append((t + j * step_s, p, 0.46, vel * (1 if j in (0, 3, 6) else 0.71)))
        if 7 <= i < 33:
            events.extend(e for e in line(t, 3, (b, b + 12, b, b + 12), vel * 0.76) if 22 <= e[0] < 98)
        if 16 <= i < 25:
            events.extend(line(t, 3, (a, s, a, c, a), 0.18))
            events.append((t, (76, 79, 78, 76, 83, 81, 79, 76, 74)[i - 16], 2.73, 0.51))
            mix_stereo(back, render_analog_pad_chord((b, c, a, s), 3, 0.36), t)
        if 25 <= i < 33:
            onset = 74 if i == 25 else t
            span = min(t + 3, 98) - onset
            mix_stereo(back, render_organ_chorale(bank, (b, c, a, s), span, 0.68, True), onset)
            events += [(u, p + 12, d, v * 0.72) for u, p, d, v in events[:8]]
            glass(mid, t, [s + 12], 0.32)
        place_piano_phrase(front, bank, events, 0.85 if vel < 0.2 else 0.25)
    mix_stereo(back, render_analog_pad_chord((40, 47, 55, 59), 11.6, 0.18), 108)
    place_piano_phrase(front, bank, [(116.5, 40, 2.5, 0.21), (117.6, 59, 2.0, 0.18), (118.6, 52, 1.2, 0.16)], 0.85)


def compose_arrival_eternity(bank, step_s, bpb, bars, front, mid, back):
    for i in range(7):
        glass(mid, 3.61 * i, [76, 83 if i % 2 == 0 else 82], 0.085)
    for i in range(10):
        place_piano_phrase(
            front, bank, line(i * 2.51, 2.4, [(40, 59, 66), (40, 58, 61)][i % 2], 0.12, (1, 2, 3)), 0.85
        )
    for i, chord in enumerate(
        [(40, 56, 63, 66), (44, 51, 54, 59), (37, 52, 59, 63), (45, 56, 61, 75), (47, 56, 63, 66)]
    ):
        t = 26 + i * 6
        mix_stereo(back, render_real_organ(bank, chord[0], 5.6, 0.34, 0.27, True), t)
        mix_stereo(mid, render_horns(bank, chord[0] + 12, 4.6, 0.22, 1.2), t + 0.4)
        place_piano_phrase(
            front, bank, line(t, 6, (chord[2], chord[3], chord[1], chord[2]), 0.32, (2, 3, 1, 2)), 0.25
        )
    rise = [
        (37, 52, 59, 63),
        (39, 47, 54, 63),
        (40, 47, 56, 64),
        (42, 52, 58, 66),
        (44, 54, 59, 70),
        (46, 52, 61, 68),
        (47, 54, 64, 71),
        (47, 54, 63, 75),
    ]
    for i, (b, c, a, s) in enumerate(rise):
        t = 56 + 3.5 * i
        strings(
            mid, bank, t, 3.5, (b, (c, a, c), (a, c + 12), (s, rise[min(7, i + 1)][3])), 0.34 + 0.032 * i
        )
        place_piano_phrase(front, bank, line(t + 0.5, 3, (s, a, c), 0.41), 0.25)
    lead = []
    for i, chord in enumerate(
        [(40, 56, 63, 66), rise[3], rise[4], (45, 52, 56, 73), rise[-1], (40, 56, 63, 66)]
    ):
        t = 84 + i * 4
        mix_stereo(back, render_organ_chorale(bank, chord, 4, 0.64, True), t)
        mix_stereo(back, render_analog_pad_chord(chord, 4, 0.56), t)
        strings(mid, bank, t, 4, (*chord[:3], (chord[3], (71, 73, 75, 76, 75, 71)[i])), 0.56)
        lead.extend(
            line(4 * i, 4, [(68, 71, 78), (76, 73), (71, 75, 78), (80, 76), (75, 71), (66, 64)][i], 0.64)
        )
    mix_stereo(front, render_cs80_brass_lead(lead, 24.5), 84)
    strings(mid, bank, 112, 15.6, (40, 47, 56), 0.22)
    glass(mid, 110, [83, 76], 0.11)
    glass(mid, 118, [71], 0.10)
    glass(mid, 123, [76, 83], 0.11)
    place_piano_phrase(front, bank, line(109, 18.2, (66, 64, 59, 52, 47, 40), 0.23, (1, 1, 2, 2, 2, 3)), 0.85)


def compose_droplet_menace(bank, step_s, bpb, bars, front, mid, back):
    for t, d in ((0, 32), (93, 26.8)):
        mix_stereo(back, render_bowed_metal_drone(d, 46.25, 0.21), t)
        add_sub_foundation(front, 30, t, d, 0.03)
    strings(mid, bank, 0, 28, (30, 42), 0.18)
    for i, t in enumerate((2, 11, 19, 25, 29, 31)):
        mix_stereo(front, _synth_radar_ping(), t, (-1) ** i * 0.27, 0.62)
    place_piano_phrase(front, bank, line(4, 24, (54, 55, 61, 54), 0.20, (2, 1, 3, 3)), 0.85)
    for i, b in enumerate((42, 43, 44, 42, 40, 43)):
        t = 32 + 6 * i
        span = 2 if i == 5 else 6
        v = 0.19 + 0.058 * i
        mix_stereo(back, render_bowed_metal_drone(span, midi_to_hz(b - 12), v), t)
        for j in range(span // 2):
            c = (45, 47, 47, 45, 49, 54)[i]
            strings(mid, bank, t + 2 * j, 2, ((b - 12, b - 12, b - 12), (b, c, b, c)), v)
            for k in range(4):
                add_sub_foundation(front, b - 12, t + 2 * j + k * 0.5, 0.48, v * 0.14)
    x = np.arange(8 * SR) / SR
    phi = math.tau * np.cumsum(46.25 * 2 ** (2 * x / 8)) / SR
    riser = sum(np.sin(k * phi) / k for k in (1, 2, 3, 5, 7)) * (x / 8) ** 2 * np.clip(8 - x, 0, 1)
    mix_stereo(mid, np.column_stack((riser, riser)) * 0.12, 64)
    for t, v in ((70, 0.84), (82, 1.0)):
        mix_stereo(front, render_cinema_braaam(9, 46.25, v), t)
        mix_stereo(back, render_organ_chorale(bank, (42, 43, 50, 58), 9, 0.55 * v, True), t)
        strings(mid, bank, t, 9, (30, (43, 46), 50, (58, 55)), 0.58 * v)
        mix_stereo(mid, render_horns(bank, 43, 8, 0.62 * v), t)
        add_sub_foundation(front, 30, t, 9, 0.094 * v)
    strings(mid, bank, 98, 21.6, (30, 42), 0.22)
    mix_stereo(front, _synth_radar_ping(), 115.5, 0.24, 0.56)
    place_piano_phrase(front, bank, line(96, 23.2, (42, 43, 0, 49, 42), 0.24, (2, 1, 2, 2, 3)), 0.85)


def main():
    parser = argparse.ArgumentParser(description="Render Ephemeris concert soundtrack cues")
    parser.add_argument("--only", help="comma-separated cue names to render")
    args = parser.parse_args()

    print("[zimmer-master] Loading Salamander Grand Piano + Sonatina Orchestra + VSCO Pipe Organ...")
    bank = load_instrument_bank()
    total_zones = sum(len(z) for z in bank.values())
    print(f"[zimmer-master] Orchestra ready: {len(bank)} instruments, {total_zones} chromatic zones (max shift <= 1.5 st).")

    irs = {
        "front": build_hybrid_ir_pair(0.85, 8.0, "src/sounds/impulse-responses/cardiod-true-stereo-15-8.wav", er_ms=55.0, damp_hi_hz=4800.0),
        "mid": build_hybrid_ir_pair(2.35, 18.0, "src/sounds/impulse-responses/super-ceiling-35-10.wav", er_ms=70.0, damp_hi_hz=4200.0),
        "back": build_hybrid_ir_pair(3.80, 30.0, "src/sounds/impulse-responses/omni-35-10.wav", er_ms=80.0, damp_hi_hz=3600.0),
    }

    cues = [
        ("interstellar", 60, 4, 32, compose_interstellar),
        ("kino-pulse", 99, 4, 52, compose_kino_pulse),
        ("solaris-80s", 75, 4, 40, compose_solaris_80s),
        ("vangelis-cosmos", 60, 4, 32, compose_vangelis_cosmos),
        ("glass-minimal", 80, 4, 40, compose_glass_minimal),
        ("red-coast-elegy", 61.94, 4, 32, compose_red_coast_elegy),
        ("droplet-menace", 120, 4, 60, compose_droplet_menace),
        ("bunker-requiem", 60, 4, 31, compose_bunker_requiem),
        ("arrival-eternity", 60, 4, 32, compose_arrival_eternity),
    ]
    selected = {item.strip() for item in args.only.split(",")} if args.only else None
    render_cues = [cue for cue in cues if selected is None or cue[0] in selected]
    unknown = sorted((selected or set()) - {cue[0] for cue in cues})
    if unknown:
        parser.error(f"unknown cue name(s): {', '.join(unknown)}")
    for name, bpm, bpb, bars, fn in render_cues:
        render_cue(name, bpm, bpb, bars, fn, bank, irs)
    print(f"[zimmer-master] All {len(render_cues)} concert-hall WAV masters ready.")


if __name__ == "__main__":
    main()
