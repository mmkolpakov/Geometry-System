#!/usr/bin/env python3
"""
Hollywood Scoring-Stage Concert Mastering Renderer for Ephemeris (v34.0).

Combines genuine multi-sampled concert-hall orchestral recordings (zero pitch-shift > 1.5 st):
  - Yamaha C5 Concert Grand Piano (Salamander Grand Piano V3, 3 velocity layers v4/v10/v15, CC-BY 3.0)
  - Real Cathedral Pipe Organ (VSCO 2 CE Loud/Quiet Manuals + 32'/16' Subbass Pedals, CC0)
  - Full 5-Section Symphonic Strings + Soloists (Sonatina Symphonic Orchestra: 1st Violins, Violas,
    Celli, Contrabasses, Spiccato, Solo Cello, Solo Violin — CC Sampling Plus 1.0)
  - Symphonic Brass Choir (SSO 6-French-Horn Ensemble mp/ff, 3-Trombone Ensemble, Concert Tuba)
  - Semitone-by-Semitone Symphonic Male & Female Choir (42 real choir recordings, 0 st pitch shift)
  - Concert Harp, Chromatic Timpani, Gran Cassa Bass Drum, Tubular Chimes, Tam-Tam, Cymbal Swells,
    and Industrial Metallic Percussion (Brake Drum & Anvil)
  - Real Recorded Acoustic Impulse Responses (3-depth staging: Close Room / Concert Hall / Cathedral)
  - Bespoke Analog Layers ONLY where stylistically native (Vangelis CS-80, Kino Strat/P-Bass, Sub-Braaam)

Masters all 9 seamless-loop 48 kHz stereo film cues through 3-depth real convolution reverb,
mono sub-bass alignment (< 180 Hz), circular FFT cinema EQ, gentle bus glue, warm tape harmonics,
and circular pre-rolled peak limiting for zero endpoint seam clicks (< 0.0005).
"""

import concurrent.futures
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
    from scipy.signal import butter, lfilter, sosfilt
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

    # 3. Real Semitone-by-Semitone Symphonic Male & Female Choir (SSO, 0.0 st pitch shift!)
    semi_names = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"]
    male_choir = []
    for midi in range(note_to_midi("G#2"), note_to_midi("F#4") + 1):
        nm = f"{semi_names[midi % 12]}{midi // 12 - 1}"
        male_choir.append(("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Chorus/chorus-male-{nm}.wav", float(midi)))
    female_choir = []
    for midi in range(note_to_midi("G4"), note_to_midi("C6") + 1):
        nm = f"{semi_names[midi % 12]}{midi // 12 - 1}"
        female_choir.append(("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Chorus/chorus-female-{nm}.wav", float(midi)))
    m["choir_male"] = male_choir
    m["choir_female"] = female_choir

    # 4. Full 5-Section Symphonic Strings + Soloists (SSO)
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
    m["spiccato"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Basses/basses-stc-rr1-{nm}.wav", mid)
        for nm, mid in minor3rds("C1", "A2")
    ] + [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Celli/celli-stc-rr1-{nm}.wav", mid)
        for nm, mid in minor3rds("C3", "C5")
    ]
    m["solocello"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Cello/cello-{nm}.wav", mid)
        for nm, mid in minor3rds("C2", "F#4")
    ]
    m["solovln"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Violin/violin-{nm}.wav", mid)
        for nm, mid in minor3rds("G3", "A#6")
    ]

    # 5. Symphonic Woodwinds & Solo Reeds (SSO: Concert Flute, Cor Anglais, Oboe, Clarinet, Contrabassoon)
    m["flute"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Flute/flute-{nm}.wav", mid)
        for nm, mid in minor3rds("C3", "D#5")
    ]
    m["cor_anglais"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Cor Anglais/cor_anglais-{nm}.wav", mid)
        for nm, mid in minor3rds("F3", "D5")
    ]
    m["oboe"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Oboe/oboe-{nm}.wav", mid)
        for nm, mid in minor3rds("A#3", "G5")
    ]
    m["clarinet"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Clarinet/clarinet-{nm}.wav", mid)
        for nm, mid in minor3rds("D3", "B4")
    ]
    m["contrabassoon"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Contrabassoon/contrabassoon-{nm}.wav", mid)
        for nm, mid in minor3rds("A#0", "G2")
    ]

    # 6. Symphonic Zimmer Brass Choir (SSO: 6-Horns mp & ff, 3-Trumpets, 3-Trombones, Concert Tuba)
    m["horns_mp"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Horns/horns-sus-mp-{nm}-PB-loop.wav", mid)
        for nm, mid in minor3rds("E2", "E5")
    ]
    m["horns_ff"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Horns/horns-sus-ff-{nm}-PB-loop.wav", mid)
        for nm, mid in minor3rds("E2", "E5")
    ]
    m["trumpets"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples-looped/Trumpets/trumpets-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("A#3", "G5")
    ]
    m["trombones"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Trombones/trombones-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("E2", "E5")
    ]
    m["tuba"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Tuba/tuba-sus-{nm}.wav", mid)
        for nm, mid in minor3rds("E1", "C#4")
    ]

    # 7. Concert Harp & Orchestral Percussion (SSO + VSCO 2 CE)
    m["harp"] = [
        ("sso", f"Sonatina Symphonic Orchestra/Samples/Harp/harp-{nm}.wav", mid)
        for nm, mid in minor3rds("C2", "C7")
    ]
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

    # Keep short percussive/spiccato transients intact (1.5 ms de-click); scale expressive bow attacks by velocity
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


def render_real_choir(bank: dict, midi: float, dur_s: float, vel: float, attack_s: float = 0.45, release_s: float = 0.95) -> np.ndarray:
    """Semitone-accurate real Symphonic Choir (male <= F#4, female >= G4, blended around middle C-G)."""
    if midi < 65:
        return render_note(bank["choir_male"], midi, dur_s, vel, sustain_loop=True, attack_s=attack_s, release_s=release_s, cc11_arc="swell", cutoff_hz=8500)
    if midi >= 68:
        return render_note(bank["choir_female"], midi, dur_s, vel, sustain_loop=True, attack_s=attack_s, release_s=release_s, cc11_arc="swell", cutoff_hz=9200)
    m_c = render_note(bank["choir_male"], midi, dur_s, vel * 0.65, sustain_loop=True, attack_s=attack_s, release_s=release_s, cc11_arc="swell", cutoff_hz=8500)
    f_c = render_note(bank["choir_female"], midi, dur_s, vel * 0.65, sustain_loop=True, attack_s=attack_s, release_s=release_s, cc11_arc="swell", cutoff_hz=9200)
    n = min(m_c.shape[0], f_c.shape[0])
    return m_c[:n] + f_c[:n]


# ==============================================================================
# CHINESE TRADITIONAL CONCERT INSTRUMENTS (GUZHENG, ERHU, DIZI, BIANZHONG)
# Physical-modeling Karplus-Strong, python-skin formants, dimo membrane & bronze bells
# ==============================================================================

_CH_FORMANT_CACHE: dict[tuple[float, float], np.ndarray] = {}


def _ch_bp_sos(fc: float, q: float) -> np.ndarray | None:
    if not HAS_SCIPY:
        return None
    key = (fc, q)
    if key not in _CH_FORMANT_CACHE:
        nyq = SR * 0.5
        lo = max(20.0, fc / (1.0 + 0.5 / q)) / nyq
        hi = min(nyq * 0.96, fc * (1.0 + 0.5 / q)) / nyq
        _CH_FORMANT_CACHE[key] = butter(2, [lo, hi], btype="band", output="sos")
    return _CH_FORMANT_CACHE[key]


def synth_guzheng_note(midi: float, dur_s: float, vel: float = 0.65, bend_cents: float = 0.0) -> np.ndarray:
    """Traditional Chinese 21-string Guzheng (古筝): silk/nylon-over-steel waveguide + paulownia body."""
    dur = max(0.12, float(dur_s))
    vel = float(np.clip(vel, 0.0, 1.0))
    n = max(256, int(round(dur * SR)))
    f0 = max(65.0, midi_to_hz(midi))
    period = SR / f0
    delay = max(8, int(math.floor(period)))
    frac = period - delay

    rng = np.random.default_rng(int(f0 * 7919 + dur * 1000) & 0xFFFFFFFF)
    exc = rng.standard_normal(delay + 2)
    b_lp = 0.42 + 0.42 * vel
    for i in range(1, exc.shape[0]):
        exc[i] = b_lp * exc[i] + (1.0 - b_lp) * exc[i - 1]
    exc -= np.mean(exc)

    # Pluck-position comb (~1/6 string length) for authentic bright-yet-woody Guzheng tone
    comb = max(2, delay // 6)
    exc[comb:] -= 0.52 * exc[:-comb]

    decay = (0.58 + 0.14 * vel) ** (1.0 / max(1.0, f0 * 0.42))
    if HAS_SCIPY:
        # Vectorized C-level Karplus-Strong IIR recurrence (~500x faster than Python loop)
        x_in = np.zeros(n, dtype=np.float64)
        m = min(delay, n)
        x_in[:m] = exc[:m]
        a_den = np.zeros(delay + 2, dtype=np.float64)
        a_den[0] = 1.0
        a_den[delay] = -0.5 * decay
        a_den[delay + 1] = -0.5 * decay
        ks = lfilter([1.0], a_den, x_in)
    else:
        buf = np.zeros(n + delay + 3, dtype=np.float64)
        buf[:delay] = exc[:delay]
        buf[delay] = (1.0 - frac) * exc[delay - 1] + frac * exc[delay]
        for i in range(delay + 1, n + delay + 1):
            buf[i] = decay * 0.5 * (buf[i - delay] + buf[i - delay - 1])
        ks = buf[:n]
    ks -= np.mean(ks)
    ks /= (np.max(np.abs(ks)) + 1e-12)

    body = np.zeros(n, dtype=np.float64)
    if HAS_SCIPY:
        for fc, q, g in ((180.0, 3.6, 0.74), (320.0, 4.4, 0.60), (900.0, 5.4, 0.44), (2400.0, 7.0, 0.24)):
            sos = _ch_bp_sos(fc, q)
            if sos is not None:
                body += g * sosfilt(sos, ks)
    t = np.arange(n, dtype=np.float64) / SR
    # Natural double-string micro-detune (+2.8 cents) instead of synthetic 2nd-harmonic shimmer
    ks2 = np.interp(np.arange(n) * (2.0 ** (2.8 / 1200.0)), np.arange(n), ks, right=0.0)
    l_sig = 0.56 * ks + 0.18 * ks2 + 0.48 * body
    r_sig = 0.56 * ks2 + 0.18 * ks + 0.48 * body

    # Fingernail tortoise-shell pick attack transient (symmetric on both channels)
    tn = min(int(0.011 * SR), n)
    if tn > 8 and HAS_SCIPY:
        click = rng.standard_normal(tn) * np.exp(-np.arange(tn) / (0.0022 * SR))
        sos_hp = _ch_bp_sos(4200.0, 1.4)
        if sos_hp is not None:
            atk = (0.18 + 0.22 * vel) * sosfilt(sos_hp, click)
            l_sig[:tn] += atk
            r_sig[:tn] += atk

    # Optional yanyin (left-hand pitch press vibrato — applied to both channels to preserve stereo pitch lock)
    if abs(bend_cents) > 1.0:
        cents = bend_cents * np.sin(np.pi * np.clip(t / max(0.25, dur * 0.65), 0.0, 1.0)) * np.exp(-t * 1.4)
        ph = 2.0 * np.pi * np.cumsum(f0 * (2.0 ** (cents / 1200.0))) / SR
        bend_wave = 0.24 * np.sin(ph) * np.exp(-t * 2.2)
        l_sig = 0.80 * l_sig + bend_wave
        r_sig = 0.80 * r_sig + bend_wave

    fi = min(int(0.0015 * SR), n // 4)
    fo = min(int(0.06 * SR), n // 2)
    if fi > 1:
        ramp_in = np.linspace(0.0, 1.0, fi)
        l_sig[:fi] *= ramp_in
        r_sig[:fi] *= ramp_in
    if fo > 1:
        ramp_out = np.cos(np.linspace(0.0, np.pi * 0.5, fo)) ** 1.4
        l_sig[-fo:] *= ramp_out
        r_sig[-fo:] *= ramp_out
    l_sig = np.nan_to_num(l_sig, nan=0.0, posinf=0.0, neginf=0.0) * (vel * 0.30)
    r_sig = np.nan_to_num(r_sig, nan=0.0, posinf=0.0, neginf=0.0) * (vel * 0.30)
    return np.column_stack([l_sig, r_sig])


def add_guzheng_guazou(bus: np.ndarray, t_start: float, chord_midis: list[float], vel: float = 0.46, pan: float = 0.24, up: bool = True, gain: float = 0.72) -> None:
    """Lush pentatonic Guzheng glissando sweep (刮奏) across 2 octaves."""
    notes = list(chord_midis) if up else list(reversed(chord_midis))
    if not notes:
        return
    span = min(0.85, 0.075 * len(notes) + 0.12)
    dt = span / max(1, len(notes))
    for i, m in enumerate(notes):
        accent = vel * (0.78 + 0.28 * math.sin(math.pi * i / max(1, len(notes) - 1)))
        sig = synth_guzheng_note(m, 1.85, accent, bend_cents=(18.0 if i == len(notes) - 1 else 0.0))
        p = float(np.clip(pan + 0.24 * (i / max(1, len(notes) - 1) - 0.5), -0.8, 0.8))
        mix_stereo(bus, sig, t_start + i * dt, pan=p, gain=gain)


def synth_erhu_note(midi: float, prev_midi: float | None, dur_s: float, vel: float = 0.62) -> np.ndarray:
    """Warm acoustic Chinese Erhu (二胡): critically-damped hua-yin settle, subtle bow friction & warm woody body."""
    dur = max(0.18, float(dur_s))
    vel = float(np.clip(vel, 0.0, 1.0))
    rel_s = 0.38
    n = max(256, int(round((dur + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    f1 = midi_to_hz(midi)
    if prev_midi is not None and abs(midi - prev_midi) <= 5.0:
        f0 = midi_to_hz(prev_midi)
    else:
        f0 = f1 * (2.0 ** (-12.0 / 1200.0))

    # Critically-damped natural finger settle (no robotic -45c slide)
    tau = 0.042
    glide = np.exp(-t / tau) * (1.0 + t / tau)
    inst_f = f1 + (f0 - f1) * glide
    # Delayed gentle singing vibrato (>=220 ms onset, 5.1 Hz, 11 cents)
    vib_env = np.clip((t - 0.22) / 0.34, 0.0, 1.0) ** 1.3
    inst_f = inst_f * (2.0 ** ((11.0 * vib_env * np.sin(2.0 * np.pi * 5.1 * t)) / 1200.0))
    phase = 2.0 * np.pi * np.cumsum(inst_f) / SR

    # Warm bowed Helmholtz harmonic spectrum (rolled off upper partials to avoid nasal buzz)
    wave_sig = np.zeros(n, dtype=np.float64)
    for h, amp in ((1, 1.0), (2, 0.46), (3, 0.24), (4, 0.11), (5, 0.055), (6, 0.025)):
        if h * f1 < SR * 0.40:
            wave_sig += amp * np.sin(h * phase)

    # Pitch-locked bow friction texture (~9% bandpassed around 2nd-3rd harmonic)
    rng = np.random.default_rng(int(midi * 431 + dur * 100) & 0xFFFFFFFF)
    if HAS_SCIPY:
        fc_bow = float(np.clip(f1 * 2.5, 900.0, 3600.0))
        sos_bow = _ch_bp_sos(fc_bow, 1.6)
        if sos_bow is not None:
            wave_sig += 0.09 * sosfilt(sos_bow, rng.standard_normal(n))

    # Messa di voce bow-pressure contour
    a_samp = min(n, max(32, int(round(0.15 * SR))))
    r_samp = min(n, max(32, int(round(rel_s * SR))))
    env = np.ones(n, dtype=np.float64)
    env[:a_samp] = np.sin(np.linspace(0.0, np.pi * 0.5, a_samp)) ** 1.4
    env[-r_samp:] *= np.cos(np.linspace(0.0, np.pi * 0.5, r_samp)) ** 1.5
    swell = 0.82 + 0.24 * np.sin(np.pi * np.clip(t / max(0.15, dur), 0.0, 1.0))
    wave_sig *= env * swell

    # Warm wooden python-skin resonator formants (wide Q — zero nasal screech)
    shaped = np.zeros(n, dtype=np.float64)
    if HAS_SCIPY:
        for fc, q, g in ((480.0, 2.2, 0.82), (1120.0, 2.8, 0.56), (2200.0, 3.4, 0.24)):
            sos = _ch_bp_sos(fc, q)
            if sos is not None:
                shaped += g * sosfilt(sos, wave_sig)
        sos_lp = butter(2, 4200.0 / (SR * 0.5), btype="low", output="sos")
        y = sosfilt(sos_lp, 0.44 * wave_sig + 0.64 * shaped)
    else:
        y = 0.48 * wave_sig
    peak = np.max(np.abs(y)) + 1e-12
    y = (y / max(1.0, peak)) * (vel * 0.22)
    y = np.nan_to_num(y, nan=0.0, posinf=0.0, neginf=0.0)
    return np.column_stack([y, y])


def synth_dizi_note(midi: float, dur_s: float, vel: float = 0.55) -> np.ndarray:
    """Chinese Dizi (笛子) bamboo transverse flute with dimo reed-membrane upper-harmonic shimmer."""
    dur = max(0.14, float(dur_s))
    vel = float(np.clip(vel, 0.0, 1.0))
    rel_s = 0.28
    n = max(256, int(round((dur + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    f0 = midi_to_hz(midi)
    vib_env = np.clip((t - 0.14) / 0.25, 0.0, 1.0)
    inst_f = f0 * (1.0 + 0.0012 * np.sin(2.0 * np.pi * 0.75 * t) + 0.0075 * vib_env * np.sin(2.0 * np.pi * 5.1 * t))
    phase = 2.0 * np.pi * np.cumsum(inst_f) / SR

    tone = np.sin(phase) + 0.34 * np.sin(2.0 * phase) + 0.15 * np.sin(3.0 * phase) + 0.06 * np.sin(4.0 * phase)
    a_samp = min(n, max(32, int(round(0.08 * SR))))
    r_samp = min(n, max(32, int(round(rel_s * SR))))
    env = np.ones(n, dtype=np.float64)
    env[:a_samp] = np.sin(np.linspace(0.0, np.pi * 0.5, a_samp)) ** 1.2
    env[-r_samp:] *= np.cos(np.linspace(0.0, np.pi * 0.5, r_samp)) ** 1.5

    rng = np.random.default_rng(int(midi * 977 + dur * 100) & 0xFFFFFFFF)
    dimo = np.zeros(n, dtype=np.float64)
    if HAS_SCIPY:
        breath = rng.standard_normal(n)
        sos_d = _ch_bp_sos(3350.0, 2.2)
        if sos_d is not None:
            dimo = sosfilt(sos_d, breath) * (0.045 + 0.075 * (0.5 + 0.5 * np.sin(phase))) * env
        bn = min(int(0.055 * SR), n)
        sos_b = _ch_bp_sos(2200.0, 1.2)
        if bn > 8 and sos_b is not None:
            dimo[:bn] += 0.22 * sosfilt(sos_b, rng.standard_normal(bn) * np.exp(-np.arange(bn) / (0.014 * SR)))

    x = (tone * env + dimo) * (vel * 0.22)
    x = np.nan_to_num(x, nan=0.0, posinf=0.0, neginf=0.0)
    return np.column_stack([x, x])


def synth_bianzhong_bell(midi: float, dur_s: float, vel: float = 0.45) -> np.ndarray:
    """Ancient Chinese Bianzhong (编钟) dual-tone almond bronze bell with authentic inharmonic partials."""
    dur = max(0.5, float(dur_s))
    vel = float(np.clip(vel, 0.0, 1.0))
    n = max(256, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    f0 = midi_to_hz(midi)
    x = np.zeros(n, dtype=np.float64)
    # Measured Bianzhong bronze modal ratios (1, 2.0, 2.7, 4.1, 5.4) + subtle almond side-strike minor-third overtone
    for ratio, amp, decay in ((1.0, 1.0, 0.95), (2.0, 0.52, 1.55), (2.7, 0.34, 2.25), (4.1, 0.20, 3.2), (5.4, 0.11, 4.5)):
        f = f0 * ratio
        if f < SR * 0.44:
            beat = 0.88 + 0.12 * np.cos(2.0 * np.pi * (0.48 + 0.12 * ratio) * t)
            x += amp * np.exp(-t * decay) * np.sin(2.0 * np.pi * f * t) * beat
    # Faint sympathetic side-tone (minor 3rd above fundamental) characteristic of Marquis Yi bronze bells
    f_side = f0 * (2.0 ** (3.0 / 12.0))
    if f_side < SR * 0.44:
        x += 0.14 * np.exp(-t * 2.4) * np.sin(2.0 * np.pi * f_side * t)

    rng = np.random.default_rng(int(midi * 313) & 0xFFFFFFFF)
    tn = min(int(0.018 * SR), n)
    if tn > 8 and HAS_SCIPY:
        click = rng.standard_normal(tn) * np.exp(-np.arange(tn) / (0.004 * SR))
        sos_c = _ch_bp_sos(2400.0, 1.5)
        if sos_c is not None:
            x[:tn] += 0.24 * sosfilt(sos_c, click)

    att = np.clip(t / 0.006, 0.0, 1.0)
    fo = min(int(0.18 * SR), n // 2)
    rel = np.ones(n, dtype=np.float64)
    if fo > 1:
        rel[-fo:] = np.cos(np.linspace(0.0, np.pi * 0.5, fo)) ** 1.4
    x = np.nan_to_num(x * att * rel, nan=0.0, posinf=0.0, neginf=0.0) * (vel * 0.24)
    return np.column_stack([x, x])


# ==============================================================================
# STYLISTICALLY NATIVE ANALOG ENGINES (CS-80, Kino Strat/P-Bass, Sub-Braaam)
# ==============================================================================

def synth_cs80_brass(midi: float, dur_s: float, vel: float, pad_mode: bool = False) -> np.ndarray:
    """Vangelis CS-80 dual-oscillator pitch-ribbon poly-brass / luminous warm pad."""
    f = midi_to_hz(midi)
    rel_s = 0.95 if pad_mode else 0.58
    n = max(128, int(round((dur_s + rel_s) * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    vib = 5.5 * np.sin(2.0 * np.pi * 5.0 * t) * np.clip((t - 0.25) / 0.45, 0.0, 1.0)
    ribbon = (-42.0 * np.exp(-t / 0.11)) if not pad_mode else (-14.0 * np.exp(-t / 0.30))

    stereo = np.zeros((n, 2), dtype=np.float64)
    for ch_idx, det_cents in enumerate((-7.5, 7.5)):
        inst_f = f * (2.0 ** ((det_cents + ribbon + vib) / 1200.0))
        phase = 2.0 * np.pi * np.cumsum(inst_f) / SR
        max_k = min(24, int(18000.0 / max(28.0, f)))
        sig = np.zeros(n, dtype=np.float64)
        for k in range(1, max_k + 1):
            sig += np.sin(k * phase) / k
        stereo[:, ch_idx] = sig

    if HAS_SCIPY:
        fc_lo = 460.0 if pad_mode else 680.0
        fc_hi = 2800.0 if pad_mode else 5400.0
        env_f = (1.0 - np.exp(-t / (0.42 if pad_mode else 0.075))) * np.exp(-t / (2.0 if pad_mode else 0.88))
        sos_lo = butter(3, fc_lo / (SR * 0.5), btype="low", output="sos")
        sos_hi = butter(3, min(13000.0, fc_hi) / (SR * 0.5), btype="low", output="sos")
        s_lo = sosfilt(sos_lo, stereo, axis=0)
        s_hi = sosfilt(sos_hi, stereo, axis=0)
        mix_hi = np.clip(env_f * (0.68 + 0.36 * vel), 0.0, 1.0)[:, None]
        stereo = s_lo * (1.0 - mix_hi) + s_hi * mix_hi

    att_s = 0.42 if pad_mode else 0.055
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
    for i in range(n):
        idx = i % delay
        nxt = (idx + 1) % delay
        val = 0.5 * (buf[idx] + buf[nxt]) * damp
        buf[idx] = val
        out[i] = val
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
    """Splits full-length recorded OpenAIR hall IRs into pristine Early Reflections (ER) and damped Late Reverb (LR)."""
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

    # Offline fallback only if recorded OpenAIR WAV is unavailable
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
        conv = np.fft.irfft(
            np.fft.rfft(audio[:, ch], n=n_fft) * np.fft.rfft(ir[:, ch], n=n_fft),
            n=n_fft,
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
    """Renders a 3-depth Abbey Road scoring-stage cue with split ER/LR OpenAIR acoustics & distance air absorption."""
    perf_reset(name)
    step_s = (60.0 / bpm) * 0.5  # eighth note
    total_s = bars * beats_per_bar * (60.0 / bpm)
    n_samp = int(round(total_s * SR))

    front_bus = np.zeros((n_samp, 2), dtype=np.float64)     # Close stage: Piano, Percussion, Sub, Soloists
    mid_bus = np.zeros((n_samp, 2), dtype=np.float64)       # Mid orchestra: Strings, Horns, Trombones, Tuba, Harp
    back_bus = np.zeros((n_samp, 2), dtype=np.float64)      # Rear loft: Pipe Organ, Choir, Pads, Chimes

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
    master -= np.mean(master, axis=0, keepdims=True)
    master = circular_mastering_ms_eq(master, name)

    # Pre-normalize to consistent headroom before light acoustic bus glue (preserves concert dynamic crest)
    pk_pre = float(np.max(np.abs(master)))
    if pk_pre > 1e-6:
        master *= (0.72 / pk_pre)
    master = circular_bus_glue(master, threshold=0.45, ratio=1.42)
    # Subtle warm analog console tape sheen (even/odd soft saturation < 1.5% THD)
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
# 9 HANS ZIMMER / CONCERT-HALL SYMPHONIC COMPOSITIONS (38-INSTRUMENT ORCHESTRA)
# ==============================================================================

def render_ephemeris_leitmotif(
    bank,
    buf,
    inst_key: str,
    root_midi: int,
    t_start: float,
    step_s: float,
    vel: float,
    pan: float,
    major: bool = False,
    gain: float = 0.72,
):
    """
    Signature 4-note cyclic Ephemeris leitmotif tying all 9 concert cues into one album:
    Minor cell (Red Coast / Chaos / Void): root -> +P5 -> +m6 -> +m3  [0, 7, 8, 3]
    Major Picardy cell (Cosmic Dawn / Rebirth): root -> +P5 -> +M6 -> +M3  [0, 7, 9, 4]
    """
    intervals = (0, 7, 9, 4) if major else (0, 7, 8, 3)
    durs = (1.65, 1.35, 1.55, 2.35)
    offsets = (0.0, 1.8, 3.3, 4.9)
    for k, (iv, d_st, off_st) in enumerate(zip(intervals, durs, offsets)):
        note = render_note(
            bank[inst_key],
            root_midi + iv,
            step_s * d_st,
            vel * (1.08 if k == 2 else 0.94),
            sustain_loop=True,
            attack_s=0.14 if inst_key in ("cor_anglais", "oboe", "clarinet", "flute") else 0.10,
            release_s=0.48,
            cc11_arc="messa",
            expressive_vib=(inst_key in ("cor_anglais", "oboe", "flute", "solovln", "solocello")),
        )
        mix_stereo(buf, note, t_start + off_st * step_s, pan=pan, gain=gain)


def compose_interstellar(bank, step_s, bpb, bars, front, mid, back):
    """
    Interstellar / Cornfield Chase + S.T.A.Y. Cathedral Arc (3/4, 32 bars, A Aeolian -> E pedal):
    True dramatic restraint & earned scale:
      - Bars 0..5  (pp):  Solitary felt Yamaha C5 ticking pendulum (NO drums, NO brass, NO organ!)
      - Bars 6..11 (mp):  Long-breath singing Solo Cello lyrical melody with breathing rests + soft Violas
      - Bars 12..17 (f):  6 French Horns soaring suspension + strings swell; Bar 17 beat 3 = suspended breath!
      - Bars 18..23 (fff): ONE earned Temple Church 32' Cathedral Pipe Organ + Choir + Tuba + Timpani apex
      - Bars 24..27 (ppp): Sudden deep-space vacuum breath — fragile felt piano clock + lone harmonic violin
      - Bars 28..31 (p->pp): Tender Solo Cello + felt piano open Asus2/add9 resolution into loop
    """
    prog_a = [
        {"bass": 33, "org": [33, 45, 52, 64], "arp": [69, 76, 72, 76, 69, 76], "str": [45, 57, 64, 76], "horn": 64, "choir": [57, 69]},  # Am(add9)
        {"bass": 29, "org": [29, 41, 48, 64], "arp": [69, 76, 72, 76, 69, 76], "str": [41, 53, 60, 72], "horn": 69, "choir": [53, 72]},  # Fmaj7(#11)
        {"bass": 36, "org": [36, 48, 55, 64], "arp": [67, 76, 72, 76, 67, 76], "str": [48, 55, 64, 76], "horn": 67, "choir": [55, 76]},  # C(add9)
        {"bass": 31, "org": [31, 43, 50, 62], "arp": [67, 74, 71, 74, 67, 74], "str": [43, 55, 62, 74], "horn": 71, "choir": [55, 74]},  # Gsus4
    ]
    prog_b = [
        {"bass": 38, "org": [38, 50, 57, 65], "arp": [69, 77, 74, 77, 69, 77], "str": [50, 57, 65, 77], "horn": 69, "choir": [57, 77]},  # Dm9
        {"bass": 29, "org": [29, 41, 48, 65], "arp": [69, 76, 72, 76, 69, 76], "str": [41, 53, 65, 76], "horn": 72, "choir": [53, 76]},  # Fmaj7
        {"bass": 33, "org": [33, 45, 52, 64], "arp": [72, 81, 76, 81, 72, 81], "str": [45, 57, 64, 81], "horn": 76, "choir": [57, 81]},  # Am cathedral apex
        {"bass": 31, "org": [31, 43, 50, 64], "arp": [71, 76, 74, 76, 71, 76], "str": [43, 55, 62, 76], "horn": 74, "choir": [55, 76]},  # G6 suspension
    ]
    # Long-breath lyrical Solo Cello melody (bars 6..11): (bar_offset, step_offset, midi, dur_steps)
    cello_theme = [
        (6, 0.0, 64, 4.5), (6, 4.5, 69, 3.0),
        (7, 1.5, 71, 3.5), (7, 5.0, 72, 5.5),
        # Bar 8 beat 3..6 = breathing rest!
        (9, 0.0, 71, 3.5), (9, 3.5, 67, 2.5),
        (10, 0.0, 69, 5.0), (11, 0.0, 64, 5.2),
    ]
    # Noble French Horn counter-theme (bars 12..16)
    horn_theme = [
        (12, 0.0, 64, 5.5), (13, 0.0, 69, 5.5),
        (14, 0.0, 71, 5.5), (15, 0.0, 72, 4.5), (15, 4.5, 74, 3.5),
        (16, 2.0, 76, 5.0),
    ]
    bar_s = bpb * 2 * step_s

    # Render long-breath solo themes first
    for b_idx, st_off, midi_n, dur_st in cello_theme:
        sc = render_note(bank["solocello"], midi_n, dur_st * step_s, 0.42, sustain_loop=True, attack_s=0.18, release_s=0.65, cc11_arc="messa", expressive_vib=True)
        mix_stereo(front, sc, b_idx * bar_s + st_off * step_s, pan=0.18, gain=0.86)
    for b_idx, st_off, midi_n, dur_st in horn_theme:
        hn = render_horns(bank, midi_n, dur_st * step_s, 0.52, attack_s=0.24, release_s=0.72, cc11_arc="swell")
        mix_stereo(mid, hn, b_idx * bar_s + st_off * step_s, pan=0.16, gain=0.86)

    for bar in range(bars):
        t_bar = bar * bar_s
        is_intro = bar < 6
        is_cello_arc = 6 <= bar < 12
        is_ascent = 12 <= bar < 18
        is_apex = 18 <= bar < 24
        is_vacuum = 24 <= bar < 28
        is_coda = bar >= 28

        prog = prog_b if is_apex else prog_a
        p = prog[(bar // 2) % len(prog)]

        if is_intro:
            arc = 0.14 + 0.12 * (bar / 6.0)
        elif is_cello_arc:
            arc = 0.30 + 0.18 * ((bar - 6) / 6.0)
        elif is_ascent:
            arc = 0.52 + 0.30 * ((bar - 12) / 6.0)
        elif is_apex:
            arc = 0.92 + 0.08 * math.sin(((bar - 18) / 6.0) * math.pi)
        elif is_vacuum:
            arc = 0.12
        else:
            arc = 0.24 * (1.0 - 0.42 * ((bar - 28) / 4.0))

        # 1. Yamaha C5 Felt Piano — fragile breathing 2-note clock in intro/vacuum, full pendulum in ascent/apex
        arp = p["arp"]
        if is_intro or is_vacuum:
            # Sparse Zimmer S.T.A.Y. felt clock: only beats 1, 2, 3 (no frantic 8th notes!)
            for st in (0, 2, 4):
                if is_vacuum and bar in (24, 25) and st == 4:
                    continue
                note = arp[st]
                vel = (0.34 if st == 0 else 0.22) * (0.65 + 0.4 * arc)
                pc = render_piano(bank, note, step_s * 3.8, vel, release_s=1.05, felt=1.0)
                mix_stereo(front, pc, t_bar + st * step_s + humanize(bar, st, 0.009), pan=-0.12 + 0.05 * st, gain=0.72)
            if bar in (4, 26):
                lh = render_piano(bank, p["bass"] + 12, bar_s * 1.9, 0.24, release_s=1.2, felt=1.0)
                mix_stereo(front, lh, t_bar, pan=-0.24, gain=0.66)
        elif bar == 17:
            # SUSPENDED BREATH before the cathedral apex: play only beat 1 + cymbal swell, then silence!
            pc = render_piano(bank, arp[0] + 12, step_s * 3.0, 0.48, release_s=1.1, felt=0.5)
            mix_stereo(front, pc, t_bar, pan=-0.10, gain=0.76)
            sw = render_note(bank["cymbal_swell"], 72, bar_s * 0.95, 0.44, attack_s=0.12, release_s=0.75)
            mix_stereo(back, sw, t_bar + step_s * 0.5, pan=0.0, gain=0.72)
            continue
        else:
            for st in range(6):
                note = arp[st] + (12 if (is_apex and st in (3, 5)) else 0)
                vel = (0.44 if st == 0 else 0.30) * (0.45 + 0.62 * arc)
                pc = render_piano(bank, note, step_s * 3.0, vel, release_s=0.78, felt=(0.8 if (is_cello_arc or is_coda) else 0.0))
                mix_stereo(front, pc, t_bar + st * step_s + humanize(bar, st, 0.007), pan=-0.16 + 0.05 * (st % 3), gain=0.76)
            if bar % 2 == 0:
                lh = render_piano(bank, p["bass"] + 12, bar_s * 1.9, 0.40 * arc, release_s=0.95, felt=(1.0 if is_coda else 0.0))
                mix_stereo(front, lh, t_bar + humanize(bar, 0, 0.005), pan=-0.28, gain=0.72)

        if is_vacuum:
            if bar == 24:
                # Ethereal high violin harmonic hovering in the vacuum decay
                harm = render_note(bank["solovln"], 81, bar_s * 3.6, 0.22, sustain_loop=True, attack_s=0.65, release_s=1.4, cc11_arc="messa")
                mix_stereo(back, harm, t_bar + step_s, pan=0.08, gain=0.68)
            continue

        if is_coda:
            if bar == 28:
                sc = render_note(bank["solocello"], 64, bar_s * 2.4, 0.30, sustain_loop=True, attack_s=0.25, release_s=0.95, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sc, t_bar, pan=0.16, gain=0.76)
                render_ephemeris_leitmotif(bank, front, "cor_anglais", 69, t_bar + step_s * 2.0, step_s, 0.28, pan=-0.14, major=False, gain=0.68)
            continue

        # 2. Quiet Church Flute Organ enters gently at bar 8; Towering 32' Cathedral Pipe Organ EARNED ONLY at Apex (18..23)!
        if bar >= 8 and bar % 2 == 0:
            dur = bar_s * 1.98
            if is_apex:
                add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.18 * arc)
                for idx_o, on in enumerate(p["org"]):
                    oc = render_real_organ(bank, on, dur, (0.42 if idx_o == 0 else 0.30) * arc, intensity=1.0, use_pedal=(idx_o == 0))
                    mix_stereo(back, oc, t_bar, pan=(idx_o - 1.5) * 0.26, gain=0.78)
            elif is_ascent:
                add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.10 * arc)
                oc = render_real_organ(bank, p["org"][0], dur, 0.26 * arc, intensity=0.45, use_pedal=False)
                mix_stereo(back, oc, t_bar, pan=0.0, gain=0.58)
            else:
                oc = render_real_organ(bank, p["org"][1], dur, 0.18 * arc, intensity=0.15, use_pedal=False)
                mix_stereo(back, oc, t_bar, pan=0.0, gain=0.48)

        # 3. Staggered 5-Section Strings (Violas bar 8 -> Celli/Basses bar 12 -> 1st Violins soaring at Apex!)
        if bar >= 8 and bar % 2 == 0:
            dur = bar_s * 1.96
            va = render_note(bank["violas"], p["str"][2], dur, 0.34 * arc, sustain_loop=True, attack_s=0.45, release_s=0.85, cc11_arc="swell")
            mix_stereo(mid, va, t_bar, pan=-0.15, gain=0.70)
        if bar >= 12 and bar % 2 == 0:
            dur = bar_s * 1.96
            bs = render_note(bank["basses"], p["str"][0], dur, 0.44 * arc, sustain_loop=True, attack_s=0.38, release_s=0.80, cc11_arc="swell")
            cl = render_note(bank["celli"], p["str"][1], dur, 0.46 * arc, sustain_loop=True, attack_s=0.38, release_s=0.80, cc11_arc="swell")
            mix_stereo(mid, bs, t_bar, pan=0.22, gain=0.78)
            mix_stereo(mid, cl, t_bar, pan=0.32, gain=0.80)
        if is_apex and bar % 2 == 0:
            dur = bar_s * 1.96
            vl = render_note(bank["violins"], p["str"][3], dur, 0.56 * arc, sustain_loop=True, attack_s=0.35, release_s=0.90, cc11_arc="swell")
            mix_stereo(mid, vl, t_bar, pan=-0.42, gain=0.88)
            sv = render_note(bank["solovln"], p["str"][3], bar_s * 1.55, 0.46 * arc, sustain_loop=True, attack_s=0.20, release_s=0.70, cc11_arc="messa", expressive_vib=True)
            mix_stereo(front, sv, t_bar + step_s, pan=-0.26, gain=0.76)

        # 4. Real Male & Female Symphonic Choir enters softly at bar 14, soars at Apex (18..23)
        if bar >= 14 and bar % 2 == 0:
            cm = render_real_choir(bank, p["choir"][0], bar_s * 1.96, (0.28 if is_ascent else 0.44) * arc, attack_s=0.50, release_s=1.0)
            mix_stereo(back, cm, t_bar, pan=-0.18, gain=0.74)
            if is_apex:
                cf = render_real_choir(bank, p["choir"][1], bar_s * 1.96, 0.48 * arc, attack_s=0.48, release_s=1.05)
                mix_stereo(back, cf, t_bar + step_s * 0.5, pan=0.18, gain=0.82)

        # 5. Apex Brass Wall (Trombones + Tuba + Trumpets + Timpani + Tam-Tam ONLY at 18..23!)
        if is_apex and bar % 2 == 0:
            tb = render_note(bank["trombones"], p["org"][1], bar_s * 1.85, 0.56 * arc, sustain_loop=True, attack_s=0.20, release_s=0.75, cc11_arc="swell", cuivre=True)
            tu = render_note(bank["tuba"], p["bass"], bar_s * 1.90, 0.60 * arc, sustain_loop=True, attack_s=0.22, release_s=0.80, cc11_arc="swell")
            hn = render_horns(bank, p["horn"], bar_s * 1.70, 0.60 * arc, attack_s=0.20, release_s=0.72, cc11_arc="swell")
            mix_stereo(mid, tb, t_bar, pan=-0.18, gain=0.84)
            mix_stereo(mid, tu, t_bar, pan=0.06, gain=0.88)
            mix_stereo(mid, hn, t_bar + step_s * 0.5, pan=0.18, gain=0.88)
            tm = render_note(bank["timpani"], p["bass"], 1.15, 0.56 * arc, attack_s=0.004, release_s=0.88)
            mix_stereo(mid, tm, t_bar, pan=-0.12, gain=0.86)
        if bar == 18:
            tt = render_note(bank["tamtam"], 36, 4.8, 0.58, attack_s=0.015, release_s=3.6)
            mix_stereo(back, tt, t_bar, pan=0.08, gain=0.76)

        # 6. Spiccato propulsion + Bass Drum ONLY during Ascent & Apex (bars 12..23)
        if is_ascent or is_apex:
            for st in (0, 2, 4):
                sp = render_note(bank["spiccato"], p["bass"] + 12, step_s * 1.05, (0.42 if st == 0 else 0.26) * arc, attack_s=0.004, release_s=0.16)
                mix_stereo(front, sp, t_bar + st * step_s + humanize(bar, st, 0.006), pan=0.22, gain=0.74)
            bd = render_note(bank["bdrum_f" if is_apex else "bdrum_p"], 29, 0.85, (0.58 if is_apex else 0.36) * arc, attack_s=0.004, release_s=0.68)
            mix_stereo(front, bd, t_bar, pan=0.0, gain=0.84)


def compose_red_coast_elegy(bank, step_s, bpb, bars, front, mid, back):
    """
    Red Coast Elegy (D Dorian, 24 bars — Alexey Rybnikov + Inner Mongolia 1969):
      - Bars 0..3  (pp):  Solitary wind-swept felt piano + distant Bianzhong bronze bell + fragile Erhu with rests
      - Bars 4..7  (mp):  Sweeping 16-beat Russian/Lydian Solo Cello elegy over warm bass pedal
      - Bars 8..15 (f):   Lush string choir + 6 French Horns + Dizi bamboo flute cosmic broadcast swell
      - Bars 16..19 (ppp): Sudden hushed reflection — solo harp/guzheng harmonics + whispered Solo Cello
      - Bars 20..23 (p->pp): Tender felt piano + violas resolving onto open D-A-E fifths
    """
    prog_a = [
        {"bass": 38, "piano": [50, 57, 62, 65], "horn": 62},
        {"bass": 34, "piano": [46, 53, 57, 62], "horn": 58},
        {"bass": 41, "piano": [48, 53, 60, 64], "horn": 60},
        {"bass": 33, "piano": [45, 52, 57, 60], "horn": 64},
    ]
    prog_b = [
        {"bass": 41, "piano": [53, 57, 60, 64], "horn": 65},
        {"bass": 36, "piano": [48, 55, 60, 64], "horn": 67},
        {"bass": 43, "piano": [50, 55, 58, 62], "horn": 62},
        {"bass": 33, "piano": [45, 52, 57, 64], "horn": 64},
    ]
    bar_s = bpb * 2 * step_s

    # Sweeping 16-beat lyrical Solo Cello melody (bars 4..7) with genuine phrase breathing
    cello_arc = [
        (4, 0.0, 62, 3.5), (4, 3.5, 69, 4.0),
        (5, 0.0, 70, 2.5), (5, 2.5, 69, 2.5), (5, 5.0, 67, 2.8),
        (6, 0.0, 65, 3.5), (6, 3.5, 64, 2.5), (6, 6.0, 62, 4.5),
        # Breath before upward yearning resolution
        (7, 3.5, 69, 4.2),
    ]
    for b_idx, st_off, mn, dur_st in cello_arc:
        sc = render_note(bank["solocello"], mn, dur_st * step_s, 0.44, sustain_loop=True, attack_s=0.16, release_s=0.62, cc11_arc="messa", expressive_vib=True)
        mix_stereo(front, sc, b_idx * bar_s + st_off * step_s, pan=0.20, gain=0.88)

    # Fragile acoustic Cor Anglais + whisper Erhu opening call (bars 1..2) with real silence before & after
    intro_call = [(1, 1.0, 62, 3.2), (1, 4.5, 65, 2.8), (2, 0.5, 69, 4.5), (2, 5.5, 67, 2.2)]
    prev_m = None
    for b_idx, st_off, em, dur_st in intro_call:
        ca = render_note(bank["cor_anglais"], em, dur_st * step_s, 0.24, sustain_loop=True, attack_s=0.22, release_s=0.68, cc11_arc="messa", expressive_vib=True)
        eh = synth_erhu_note(em, prev_m, dur_st * step_s, 0.16)
        mix_stereo(front, ca, b_idx * bar_s + st_off * step_s, pan=-0.18, gain=0.72)
        mix_stereo(mid, eh, b_idx * bar_s + st_off * step_s, pan=-0.28, gain=0.45)
        prev_m = em

    for bar in range(bars):
        t_bar = bar * bar_s
        is_intro = bar < 4
        is_cello = 4 <= bar < 8
        is_climax = 8 <= bar < 16
        is_breath = 16 <= bar < 20
        is_coda = bar >= 20

        prog = prog_b if is_climax else prog_a
        p = prog[(bar // 2) % len(prog)]

        if is_intro:
            arc = 0.16 + 0.12 * (bar / 4.0)
        elif is_cello:
            arc = 0.36 + 0.18 * ((bar - 4) / 4.0)
        elif is_climax:
            arc = 0.68 + 0.32 * math.sin(((bar - 8) / 8.0) * math.pi)
        elif is_breath:
            arc = 0.14
        else:
            arc = 0.26 * (1.0 - 0.45 * ((bar - 20) / 4.0))

        # 1. Felt Yamaha C5 Piano — sparse single notes in intro/breath, flowing arpeggio in middle
        if is_intro or is_breath:
            for st in (0, 4):
                if is_breath and bar in (16, 17) and st == 4:
                    continue
                pc = render_piano(bank, p["piano"][st // 2], step_s * 4.5, 0.24 * (0.7 + 0.5 * arc), release_s=1.2, felt=1.0)
                mix_stereo(front, pc, t_bar + st * step_s + humanize(bar, st, 0.012), pan=-0.20, gain=0.70)
        else:
            for st in (0, 2, 3, 5, 6):
                pn = p["piano"][st % 4] + (12 if st == 6 and is_climax else 0)
                pc = render_piano(bank, pn, step_s * 3.2, 0.34 * arc, release_s=0.85, felt=(1.0 if not is_climax else 0.0))
                mix_stereo(front, pc, t_bar + st * step_s + humanize(bar, st, 0.010), pan=-0.22 + 0.08 * (st % 2), gain=0.76)

        if bar in (0, 8):
            bz = synth_bianzhong_bell(50, 4.2, 0.24 if bar == 0 else 0.46)
            mix_stereo(back, bz, t_bar, pan=0.34, gain=0.66)

        if is_intro:
            continue

        if is_breath:
            if bar == 16:
                sc = render_note(bank["solocello"], 62, bar_s * 1.8, 0.24, sustain_loop=True, attack_s=0.28, release_s=1.1, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sc, t_bar + step_s, pan=0.18, gain=0.76)
            if bar == 18:
                hp = render_note(bank["harp"], 81, step_s * 4.5, 0.22, attack_s=0.008, release_s=1.6)
                mix_stereo(mid, hp, t_bar + step_s * 2, pan=0.32, gain=0.68)
                gz_n = synth_guzheng_note(69, 2.6, 0.24, bend_cents=18.0)
                mix_stereo(mid, gz_n, t_bar + step_s * 5, pan=-0.28, gain=0.62)
            continue

        if bar % 2 == 0:
            dur = bar_s * 1.98
            add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.11 * arc)
            bs = render_note(bank["basses"], p["bass"], dur, 0.36 * arc, sustain_loop=True, attack_s=0.45, release_s=0.90, cc11_arc="swell")
            mix_stereo(mid, bs, t_bar, pan=0.22, gain=0.74)
            if is_climax or is_coda:
                va = render_note(bank["violas"], p["piano"][2], dur, 0.38 * arc, sustain_loop=True, attack_s=0.48, release_s=0.95, cc11_arc="swell")
                mix_stereo(mid, va, t_bar, pan=-0.16, gain=0.74)
            if is_climax:
                vl = render_note(bank["violins"], p["piano"][3] + 12, dur, 0.48 * arc, sustain_loop=True, attack_s=0.48, release_s=1.0, cc11_arc="swell")
                hn = render_horns(bank, p["horn"], bar_s * 1.80, 0.54 * arc, attack_s=0.28, release_s=0.85, cc11_arc="swell")
                ch = render_real_choir(bank, p["piano"][3], dur, 0.40 * arc, attack_s=0.55, release_s=1.10)
                mix_stereo(mid, vl, t_bar, pan=-0.42, gain=0.82)
                mix_stereo(mid, hn, t_bar + step_s, pan=0.18, gain=0.84)
                mix_stereo(back, ch, t_bar, pan=0.0, gain=0.78)
                # Soaring Solo Violin octave answer over climax
                sv = render_note(bank["solovln"], p["piano"][3] + 12, bar_s * 1.45, 0.46 * arc, sustain_loop=True, attack_s=0.20, release_s=0.72, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sv, t_bar + step_s * 1.5, pan=-0.22, gain=0.80)

        if bar == 12:
            add_guzheng_guazou(mid, t_bar + step_s * 1.0, [53, 55, 57, 60, 62, 65, 69, 74], vel=0.56, pan=0.28, up=True, gain=0.78)
            render_ephemeris_leitmotif(bank, front, "cor_anglais", 62, t_bar + step_s * 2, step_s, 0.52, pan=-0.14, major=False, gain=0.84)
        if bar == 14:
            for d_i, dm in enumerate((74, 72, 69, 65)):
                dz = synth_dizi_note(dm, step_s * 1.9, 0.44)
                mix_stereo(mid, dz, t_bar + d_i * step_s * 2.0 + step_s * 0.5, pan=0.18, gain=0.74)


def compose_droplet_menace(bank, step_s, bpb, bars, front, mid, back):
    """
    Strong-Interaction Droplet Menace (C# Phrygian, 3/4, 32 bars):
      - Bars 0..5  (pp):  Terrifying vacuum stillness — lone metallic clock ticks + icy high violin C#6 + contrabassoon drone
      - Bars 6..13 (mp->f): Relentless Phrygian spiccato + timpani + rising horn dread
      - Bars 14..21 (fff): Fleet Annihilation Wall (Tuba + 3 Trombones + 6 Horns + Sub-Braaam + Gran Cassa)
      - Bars 22..26 (ppp): 5 FULL BARS of deafening vacuum silence aftermath — Tam-Tam decay + lone violin harmonic
      - Bars 27..31 (p->mp): Natural Selection muted trumpet escape leitmotif fading back into stillness
    """
    prog_a = [
        {"bass": 25, "chord": [49, 56, 61, 64], "brass": 49},
        {"bass": 26, "chord": [50, 56, 61, 64], "brass": 50},
        {"bass": 25, "chord": [49, 56, 61, 68], "brass": 49},
        {"bass": 32, "chord": [44, 51, 56, 61], "brass": 44},
    ]
    prog_b = [
        {"bass": 25, "chord": [49, 56, 61, 68], "brass": 49},
        {"bass": 30, "chord": [42, 49, 54, 61], "brass": 42},
        {"bass": 26, "chord": [50, 57, 61, 64], "brass": 50},
        {"bass": 32, "chord": [44, 50, 56, 63], "brass": 44},
    ]
    steps_per_bar = int(bpb * 2)
    morse = (0, 2, 3, 5)
    bar_s = steps_per_bar * step_s

    for bar in range(bars):
        t_bar = bar * bar_s
        is_stalk = bar < 6
        is_engage = 6 <= bar < 14
        is_annihilate = 14 <= bar < 22
        is_void = 22 <= bar < 27
        is_escape = bar >= 27

        prog = prog_b if is_annihilate else prog_a
        p = prog[(bar // 4) % len(prog)]

        if is_stalk:
            arc = 0.14 + 0.12 * (bar / 6.0)
        elif is_engage:
            arc = 0.42 + 0.36 * ((bar - 6) / 8.0)
        elif is_annihilate:
            arc = 0.94 + 0.06 * math.sin(((bar - 14) / 8.0) * math.pi)
        elif is_void:
            arc = 0.11
        else:
            arc = 0.30 * (1.0 - 0.35 * ((bar - 27) / 5.0))

        if is_stalk:
            # Cold mirror approach: 1 metallic tick per bar + whispered contrabassoon + icy violin C#6
            tick = render_note(bank["anvil" if bar % 2 == 0 else "brakedrum"], 67 if bar % 2 == 0 else 60, 0.28, 0.18 + 0.04 * bar, attack_s=0.002, release_s=0.22, cutoff_hz=6400)
            mix_stereo(front, tick, t_bar, pan=-0.22 if bar % 2 else 0.22, gain=0.58)
            if bar % 2 == 0:
                cbn = render_note(bank["contrabassoon"], 25, bar_s * 1.96, 0.22 * (1.0 + 0.15 * bar), sustain_loop=True, attack_s=0.35, release_s=0.70, cc11_arc="rise")
                mix_stereo(mid, cbn, t_bar, pan=-0.10, gain=0.64)
            if bar == 2:
                icy = render_note(bank["solovln"], 85, bar_s * 3.6, 0.20, sustain_loop=True, attack_s=0.55, release_s=1.2, cc11_arc="messa")
                mix_stereo(back, icy, t_bar, pan=0.0, gain=0.68)
            continue

        if is_void:
            if bar == 22:
                tt = render_note(bank["tamtam"], 36, bar_s * 4.2, 0.48, attack_s=0.015, release_s=2.8)
                mix_stereo(back, tt, t_bar, pan=0.0, gain=0.74)
                icy = render_note(bank["solovln"], 85, bar_s * 4.4, 0.24, sustain_loop=True, attack_s=0.45, release_s=1.4, cc11_arc="messa")
                mix_stereo(back, icy, t_bar + step_s, pan=0.0, gain=0.72)
                add_sub_foundation(front, 25, t_bar, bar_s * 3.5, gain=0.09)
            if bar in (24, 26):
                tick = render_note(bank["brakedrum"], 60, 0.24, 0.14, attack_s=0.002, release_s=0.20, cutoff_hz=5200)
                mix_stereo(front, tick, t_bar, pan=0.18, gain=0.46)
            continue

        if is_escape:
            if bar == 27:
                render_ephemeris_leitmotif(bank, mid, "trumpets", 61, t_bar, step_s * 0.95, 0.30, pan=0.24, major=False, gain=0.68)
            if bar % 2 == 0:
                cl = render_note(bank["celli"], p["chord"][0], bar_s * 1.9, 0.28 * arc, sustain_loop=True, attack_s=0.28, release_s=0.75, cc11_arc="messa")
                mix_stereo(mid, cl, t_bar, pan=0.20, gain=0.68)
            tick = render_note(bank["brakedrum"], 60, 0.22, 0.14, attack_s=0.002, release_s=0.18, cutoff_hz=5600)
            mix_stereo(front, tick, t_bar, pan=-0.20, gain=0.48)
            continue

        # Engagement (6..13) & Annihilation (14..21)
        if bar % 2 == 0:
            add_sub_foundation(front, p["bass"], t_bar, bar_s * 1.98, gain=0.16 * arc)
            bs = render_note(bank["basses"], p["bass"] + 12, bar_s * 1.96, 0.46 * arc, sustain_loop=True, attack_s=0.16, release_s=0.50, cc11_arc="rise")
            cl = render_note(bank["celli"], p["chord"][0], bar_s * 1.96, 0.44 * arc, sustain_loop=True, attack_s=0.18, release_s=0.50, cc11_arc="rise")
            cbn = render_note(bank["contrabassoon"], max(22, p["bass"]), bar_s * 1.96, 0.42 * arc, sustain_loop=True, attack_s=0.14, release_s=0.45, cc11_arc="rise")
            mix_stereo(mid, bs, t_bar, pan=0.18, gain=0.80)
            mix_stereo(mid, cl, t_bar, pan=0.28, gain=0.78)
            mix_stereo(mid, cbn, t_bar, pan=-0.12, gain=0.74)

        for st in range(steps_per_bar):
            if st in morse:
                acc = 1.25 if st == 0 else 0.82
                sp = render_note(bank["spiccato"], p["chord"][st % 3] - 12, step_s * 0.95, 0.48 * acc * arc, attack_s=0.003, release_s=0.13)
                mix_stereo(front, sp, t_bar + st * step_s + humanize(bar, st, 0.005), pan=0.22, gain=0.84)
            if st in (0, 2, 4):
                tick = render_note(bank["anvil" if st == 0 else "brakedrum"], 67 if st == 0 else 60, 0.24, (0.24 if st == 0 else 0.14) * arc, attack_s=0.002, release_s=0.18, cutoff_hz=6800)
                mix_stereo(front, tick, t_bar + st * step_s, pan=-0.26 if st == 2 else 0.26, gain=0.56)
            if st == 0 and (is_annihilate or bar % 2 == 0):
                bd = render_note(bank["bdrum_f"], 29, 0.78, 0.58 * arc, attack_s=0.003, release_s=0.55)
                mix_stereo(front, bd, t_bar, pan=0.0, gain=0.90)
            if bar >= 10 and st == 3:
                tm = render_note(bank["timpani"], p["bass"] + 12, 0.55, 0.48 * arc, attack_s=0.003, release_s=0.38)
                mix_stereo(mid, tm, t_bar + st * step_s, pan=-0.16, gain=0.82)

        if is_annihilate and bar % 4 == 2:
            br = synth_sub_braaam(p["bass"] + 12, bar_s * 2.3, 0.48 * arc)
            tu = render_note(bank["tuba"], p["bass"] + 12, bar_s * 2.2, 0.68 * arc, sustain_loop=True, attack_s=0.08, release_s=0.72, cc11_arc="swell")
            tb = render_note(bank["trombones"], p["brass"], bar_s * 2.2, 0.62 * arc, sustain_loop=True, attack_s=0.09, release_s=0.72, cc11_arc="swell", cuivre=True)
            hn = render_horns(bank, p["brass"] + 7, bar_s * 2.2, 0.64 * arc, attack_s=0.10, release_s=0.72, cc11_arc="swell")
            mix_stereo(front, br, t_bar, pan=0.0, gain=0.52)
            mix_stereo(mid, tu, t_bar, pan=0.0, gain=0.94)
            mix_stereo(mid, tb, t_bar + humanize(bar, 1, 0.010), pan=-0.20, gain=0.90)
            mix_stereo(mid, hn, t_bar + humanize(bar, 2, 0.012), pan=0.20, gain=0.90)
        if is_annihilate and bar % 2 == 0:
            vl = render_note(bank["solovln"], p["chord"][3] + 12, bar_s * 1.4, 0.48 * arc, sustain_loop=True, attack_s=0.10, release_s=0.45, cc11_arc="messa", expressive_vib=True)
            mix_stereo(front, vl, t_bar + step_s, pan=-0.24, gain=0.78)


def compose_vangelis_cosmos(bank, step_s, bpb, bars, front, mid, back):
    """
    Vangelis Cosmos & Blade Runner (F Lydian, 24 bars — ~81s):
      - Bars 0..4   (pp):  Solitary starlight harp + felt piano harmonics + whisper CS-80 shimmer
      - Bars 5..11  (mp):  Lone iconic F-Lydian CS-80 & French Horn melody with real cosmic breaths
      - Bars 12..17 (fff): Transcendent symphonic brass, full strings, choir & CS-80 climax
      - Bars 18..20 (ppp): Sudden breathless cosmic stillness — distant Bianzhong bell & high harp
      - Bars 21..23 (p->pp): Warm glowing F-Lydian cadence fading into starlight
    """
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
        t_bar = bar * bar_s
        is_intro = bar < 5
        is_theme = 5 <= bar < 12
        is_climax = 12 <= bar < 18
        is_breath = 18 <= bar < 21
        is_coda = bar >= 21

        prog = prog_b if is_climax else prog_a
        p = prog[(bar // 2) % len(prog)]
        if is_intro:
            arc = 0.15 + 0.11 * (bar / 5.0)
        elif is_theme:
            arc = 0.36 + 0.24 * ((bar - 5) / 7.0)
        elif is_climax:
            arc = 0.78 + 0.22 * math.sin(((bar - 12) / 6.0) * math.pi)
        elif is_breath:
            arc = 0.13
        else:
            arc = 0.24 * (1.0 - 0.50 * ((bar - 21) / 3.0))

        # Intimate starlight opening & cosmic breath stillness
        if is_intro or is_breath:
            if bar % 2 == 0:
                cs_w = synth_cs80_brass(p["chord"][1], bar_s * 1.92, 0.18 * (0.7 + 0.5 * arc), pad_mode=True)
                mix_stereo(back, cs_w, t_bar, pan=0.0, gain=0.58)
            for st in (0, 4):
                if is_breath and bar == 19 and st == 4:
                    continue
                hp = render_note(bank["harp"], p["chord"][2 + (st // 4)] + 12, 2.2, 0.20, attack_s=0.008, release_s=1.4)
                mix_stereo(mid, hp, t_bar + st * step_s, pan=-0.26 + 0.14 * st, gain=0.64)
            if bar in (1, 3, 20):
                pc = render_piano(bank, p["chord"][3], step_s * 5.0, 0.22, release_s=1.5, felt=1.0)
                mix_stereo(front, pc, t_bar + step_s * 2, pan=-0.18, gain=0.66)
            if bar == 18:
                bz_v = synth_bianzhong_bell(53, 4.4, 0.22)
                mix_stereo(back, bz_v, t_bar, pan=-0.30, gain=0.58)
            continue

        if bar % 2 == 0:
            dur = bar_s * 1.98
            add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.12 * arc)
            cs_pad = synth_cs80_brass(p["chord"][1], dur, 0.36 * arc, pad_mode=True)
            mix_stereo(back, cs_pad, t_bar, pan=0.0, gain=0.70)

            bs = render_note(bank["basses"], p["bass"] - 12 if p["bass"] >= 36 else p["bass"], dur, 0.34 * arc, sustain_loop=True, attack_s=0.45, release_s=0.90, cc11_arc="swell")
            cl = render_note(bank["celli"], p["chord"][1], dur, 0.38 * arc, sustain_loop=True, attack_s=0.45, release_s=0.90, cc11_arc="swell")
            mix_stereo(mid, bs, t_bar, pan=0.22, gain=0.72)
            mix_stereo(mid, cl, t_bar, pan=0.30, gain=0.76)

            # Iconic Blade Runner CS-80 lead answered by French Horns (with breathing space)
            if not is_coda:
                cs_lead = synth_cs80_brass(p["brass"], bar_s * 1.15, 0.52 * arc, pad_mode=False)
                mix_stereo(front, cs_lead, t_bar + step_s * 0.6, pan=-0.16, gain=0.78)
                hn = render_horns(bank, p["ans"], bar_s * 0.92, 0.52 * arc, attack_s=0.22, release_s=0.68, cc11_arc="swell")
                mix_stereo(mid, hn, t_bar + bar_s * 1.10, pan=0.22, gain=0.82)

            if is_climax:
                va = render_note(bank["violas"], p["chord"][2], dur, 0.38 * arc, sustain_loop=True, attack_s=0.46, release_s=0.92, cc11_arc="swell")
                vl = render_note(bank["violins"], p["chord"][3] + 12, dur, 0.48 * arc, sustain_loop=True, attack_s=0.48, release_s=0.96, cc11_arc="swell")
                ch_m = render_real_choir(bank, p["chord"][2], dur, 0.36 * arc, attack_s=0.50, release_s=1.05)
                ch_f = render_real_choir(bank, p["chord"][3], dur, 0.40 * arc, attack_s=0.52, release_s=1.05)
                tb = render_note(bank["trombones"], p["bass"] + 12, bar_s * 1.70, 0.52 * arc, sustain_loop=True, attack_s=0.26, release_s=0.75, cc11_arc="swell", cuivre=True)
                mix_stereo(mid, va, t_bar, pan=-0.16, gain=0.72)
                mix_stereo(mid, vl, t_bar, pan=-0.42, gain=0.82)
                mix_stereo(back, ch_m, t_bar, pan=-0.18, gain=0.74)
                mix_stereo(back, ch_f, t_bar + step_s, pan=0.18, gain=0.78)
                mix_stereo(mid, tb, t_bar, pan=0.24, gain=0.80)
                bd = render_note(bank["bdrum_f"], 29, 0.95, 0.48 * arc, attack_s=0.005, release_s=0.80)
                mix_stereo(front, bd, t_bar, pan=0.0, gain=0.78)

        if bar == 14:
            render_ephemeris_leitmotif(bank, front, "oboe", 65, t_bar, step_s, 0.44, pan=-0.12, major=True, gain=0.78)
        if bar in (7, 15):
            for k, hn_n in enumerate([p["chord"][1], p["chord"][2], p["chord"][3], p["chord"][2] + 12]):
                gl = render_note(bank["harp"], hn_n, 1.5, 0.32 * arc, attack_s=0.007, release_s=1.1)
                mix_stereo(mid, gl, t_bar + bar_s * 0.45 + k * 0.14, pan=-0.28 + k * 0.18, gain=0.70)
        if bar == 11:
            sw = render_note(bank["cymbal_swell"], 72, bar_s, 0.38, attack_s=0.12, release_s=0.95)
            mix_stereo(back, sw, t_bar, pan=0.12, gain=0.64)


def compose_solaris_80s(bank, step_s, bpb, bars, front, mid, back):
    """Eduard Artemyev Solaris nostalgia (32 bars): quiet Bach flutes & raindrop harp -> lush strings & choir apex -> hushed memory breath."""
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
        t_bar = bar * bar_s
        is_intro = bar < 6
        is_warm = 6 <= bar < 16
        is_ocean = 16 <= bar < 24
        is_breath = 24 <= bar < 28
        is_coda = bar >= 28

        prog = prog_b if is_ocean else prog_a
        p = prog[(bar // 2) % len(prog)]
        if is_intro:
            arc = 0.16 + 0.14 * (bar / 6.0)
        elif is_warm:
            arc = 0.44 + 0.28 * ((bar - 6) / 10.0)
        elif is_ocean:
            arc = 0.94 + 0.06 * math.sin(((bar - 16) / 8.0) * math.pi)
        elif is_breath:
            arc = 0.14
        else:
            arc = 0.26 * (1.0 - 0.45 * ((bar - 28) / 4.0))

        # Intimate Bach quiet flutes + raindrop harp in intro & breath
        if is_intro or is_breath:
            if bar % 2 == 0:
                dur = bar_s * 1.98
                oc = render_real_organ(bank, p["organ"][1], dur, 0.20 * (0.7 + 0.5 * arc), intensity=0.12, use_pedal=False)
                mix_stereo(back, oc, t_bar, pan=-0.10, gain=0.62)
                if bar in (2, 4, 24):
                    vc = render_note(bank["solovln"], p["solo"][0], bar_s * 1.45, 0.26, sustain_loop=True, attack_s=0.22, release_s=0.85, cc11_arc="messa", expressive_vib=True)
                    mix_stereo(front, vc, t_bar + step_s, pan=-0.16, gain=0.76)
            for st in (0, 4):
                if is_breath and bar == 25 and st == 4:
                    continue
                hc = render_note(bank["harp"], p["organ"][1 + (st // 2)] + 12, step_s * 3.0, 0.20, attack_s=0.008, release_s=1.15)
                mix_stereo(mid, hc, t_bar + st * step_s, pan=0.22, gain=0.62)
            if bar == 26:
                render_ephemeris_leitmotif(bank, front, "cor_anglais", 62, t_bar, step_s, 0.26, pan=-0.12, major=False, gain=0.70)
            continue

        if bar % 2 == 0:
            dur = bar_s * 1.98
            add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.12 * arc)
            for i, on in enumerate(p["organ"]):
                oc = render_real_organ(bank, on, dur, (0.34 if i == 0 else 0.24) * arc, intensity=arc * 0.90, use_pedal=(i == 0 and is_ocean))
                mix_stereo(back, oc, t_bar, pan=(i - 1.5) * 0.24, gain=0.70)
            pad = synth_cs80_brass(p["organ"][1], dur, 0.36 * arc, pad_mode=True)
            mix_stereo(back, pad, t_bar, pan=-0.12, gain=0.64)
            if is_ocean:
                ch = render_real_choir(bank, p["organ"][3], dur, 0.44 * arc, attack_s=0.48, release_s=0.98)
                mix_stereo(back, ch, t_bar + step_s, pan=0.14, gain=0.80)

        for st in range(8):
            if st % 2 == 0 or is_ocean:
                hn = p["organ"][1 + (st % 3)] + (24 if (is_ocean and st == 4) else 12)
                hc = render_note(bank["harp"], hn, step_s * 2.5, 0.32 * arc, attack_s=0.007, release_s=0.85)
                mix_stereo(mid, hc, t_bar + st * step_s + humanize(bar, st, 0.008), pan=0.28 * math.sin(st), gain=0.68)

        if bar % 2 == 0:
            if not is_coda:
                for m_i, mn in enumerate(p["solo"]):
                    t_note = t_bar + m_i * (bar_s * 0.48) + humanize(bar, m_i * 2, 0.009)
                    vc = render_note(bank["solovln"], mn, bar_s * 0.48, 0.50 * arc, sustain_loop=True, attack_s=0.14, release_s=0.48, cc11_arc="messa", expressive_vib=True)
                    mix_stereo(front, vc, t_note, pan=-0.18, gain=0.82)
            cc = render_note(bank["celli"], p["cello"], bar_s * 1.94, 0.44 * arc, sustain_loop=True, attack_s=0.38, release_s=0.78, cc11_arc="swell")
            va = render_note(bank["violas"], p["organ"][2], bar_s * 1.94, 0.34 * arc, sustain_loop=True, attack_s=0.40, release_s=0.78, cc11_arc="swell")
            mix_stereo(mid, cc, t_bar, pan=0.32, gain=0.78)
            mix_stereo(mid, va, t_bar, pan=-0.16, gain=0.66)
        if is_ocean and bar % 2 == 0:
            vc2 = render_note(bank["violins"], p["solo"][0] + 12, bar_s * 1.94, 0.46 * arc, sustain_loop=True, attack_s=0.44, release_s=0.85, cc11_arc="swell")
            hn_c = render_horns(bank, p["organ"][2], bar_s * 1.45, 0.50 * arc, attack_s=0.24, release_s=0.70, cc11_arc="swell")
            ob_c = render_note(bank["oboe"], p["solo"][1], bar_s * 1.20, 0.38 * arc, sustain_loop=True, attack_s=0.16, release_s=0.55, cc11_arc="messa", expressive_vib=True)
            mix_stereo(mid, vc2, t_bar, pan=-0.42, gain=0.80)
            mix_stereo(mid, hn_c, t_bar + step_s * 2, pan=0.22, gain=0.80)
            mix_stereo(front, ob_c, t_bar + step_s, pan=0.14, gain=0.74)
        if bar == 8:
            render_ephemeris_leitmotif(bank, front, "flute", 62, t_bar, step_s, 0.42 * arc, pan=-0.12, major=False, gain=0.76)
        if bar in (12, 20):
            dz_s = synth_dizi_note(74 if bar == 20 else 69, step_s * 3.0, 0.38 * arc)
            mix_stereo(mid, dz_s, t_bar + step_s * 2.0, pan=0.22, gain=0.62)
            gz_s = synth_guzheng_note(62 if bar == 12 else 65, 2.2, 0.38 * arc, bend_cents=16.0)
            mix_stereo(mid, gz_s, t_bar + step_s * 5.0, pan=-0.26, gain=0.60)


def compose_kino_pulse(bank, step_s, bpb, bars, front, mid, back):
    """
    Nocturnal Kino / Rybnikov Cosmic Ballad (A minor, 24 bars — ~53s):
      - Bars 0..5   (pp):  Solitary clean chorus guitar arpeggio + whispered solo cello (ZERO drum machine!)
      - Bars 6..11  (mp):  Heartfelt solo violin & clarinet theme over warm melodic bass & low pulse
      - Bars 12..17 (ff):  Soaring symphonic post-rock catharsis — full strings, French horns, choir & concert pulse
      - Bars 18..20 (ppp): Hushed night-sky pause — lone clean guitar + solitary felt piano chord
      - Bars 21..23 (p->pp): Tender acoustic guitar & solo cello coda fading into night
    """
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
    mel_offsets = [(0, 0, 2.4), (3, -2, 2.0), (5, 0, 2.8)]
    for bar in range(bars):
        t_bar = bar * bar_s
        is_intro = bar < 6
        is_build = 6 <= bar < 12
        is_climax = 12 <= bar < 18
        is_breath = 18 <= bar < 21
        is_coda = bar >= 21

        prog = prog_b if is_climax else prog_a
        p = prog[(bar // 2) % len(prog)]
        if is_intro:
            arc = 0.17 + 0.11 * (bar / 6.0)
        elif is_build:
            arc = 0.40 + 0.24 * ((bar - 6) / 6.0)
        elif is_climax:
            arc = 0.80 + 0.20 * math.sin(((bar - 12) / 6.0) * math.pi)
        elif is_breath:
            arc = 0.14
        else:
            arc = 0.24 * (1.0 - 0.50 * ((bar - 21) / 3.0))

        # Intimate nocturnal guitar + whispered solo cello (bars 0..5 & 18..20)
        if is_intro or is_breath:
            steps = (0, 2, 4, 6) if is_intro else (0, 4)
            for st in steps:
                if is_breath and bar == 19 and st == 4:
                    continue
                gt = synth_kino_guitar(p["guitar"][st], step_s * 2.6, 0.24 * (0.7 + 0.5 * arc), palm_mute=False)
                mix_stereo(mid, gt, t_bar + st * step_s + humanize(bar, st, 0.011), pan=-0.22 + 0.06 * st, gain=0.72)
            if bar in (2, 4):
                sc = render_note(bank["solocello"], p["strings"][0], bar_s * 1.6, 0.24, sustain_loop=True, attack_s=0.22, release_s=0.75, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sc, t_bar + step_s, pan=0.18, gain=0.76)
            if is_breath and bar in (18, 20):
                pc = render_piano(bank, p["strings"][1], step_s * 5.0, 0.20, release_s=1.4, felt=1.0)
                mix_stereo(front, pc, t_bar, pan=-0.16, gain=0.68)
            continue

        # Melodic clean guitar arpeggio + warm bass foundation
        for st in range(8):
            if is_coda and st % 2 == 1:
                continue
            gt = synth_kino_guitar(p["guitar"][st], step_s * (1.8 if not is_climax else 1.4), (0.42 if st % 2 == 0 else 0.32) * arc, palm_mute=(st in (1, 5) and is_build))
            mix_stereo(mid, gt, t_bar + st * step_s + humanize(bar, st + 0.2, 0.010), pan=-0.30 if st % 2 == 0 else 0.26, gain=0.74)
            if not is_coda and st in (0, 2, 4, 6):
                pb = synth_kino_bass(p["bass"] + (12 if st == 4 and bar % 2 == 1 else 0), step_s * 1.7, 0.54 * arc)
                mix_stereo(front, pb, t_bar + st * step_s + humanize(bar, st, 0.008), pan=0.0, gain=0.80)

        # Tasteful orchestral/concert percussion ONLY in build (soft heartbeat) and climax (no 80s drum machine!)
        if is_build:
            for st in (0, 4):
                kc = render_note(bank["bdrum_p"], 29, 0.55, 0.34 * arc, attack_s=0.005, release_s=0.45)
                mix_stereo(front, kc, t_bar + st * step_s, pan=0.0, gain=0.72)
        elif is_climax:
            for st in (0, 3, 4):
                kc = render_note(bank["bdrum_f"], 29, 0.65, 0.52 * arc, attack_s=0.004, release_s=0.52)
                mix_stereo(front, kc, t_bar + st * step_s + humanize(bar, st, 0.006), pan=0.0, gain=0.82)
            for st in (2, 6):
                sn = render_note(bank["snare"], 50, 0.32, 0.32 * arc, attack_s=0.003, release_s=0.22)
                mix_stereo(mid, sn, t_bar + st * step_s + humanize(bar, st, 0.007), pan=0.06, gain=0.66)
        if bar == 11:
            sw = render_note(bank["cymbal_swell"], 72, bar_s, 0.38, attack_s=0.12, release_s=0.90)
            mix_stereo(back, sw, t_bar, pan=0.16, gain=0.62)

        # Symphonic expansion (Real Strings, Solo Violin, French Horns & Choir in climax)
        if bar % 2 == 0:
            dur = bar_s * 1.94
            cl = render_note(bank["celli"], p["strings"][0] - 12, dur, 0.42 * arc, sustain_loop=True, attack_s=0.34, release_s=0.75, cc11_arc="swell")
            mix_stereo(mid, cl, t_bar, pan=0.30, gain=0.76)
            if is_build or is_climax:
                vl = render_note(bank["violins"], p["strings"][1] + 12, dur, 0.46 * arc, sustain_loop=True, attack_s=0.36, release_s=0.80, cc11_arc="swell")
                mix_stereo(mid, vl, t_bar, pan=-0.40, gain=0.78)
            if is_climax:
                hn = render_horns(bank, p["strings"][0], bar_s * 1.80, 0.54 * arc, attack_s=0.22, release_s=0.68, cc11_arc="swell")
                ch = render_real_choir(bank, p["strings"][1], dur, 0.40 * arc, attack_s=0.45, release_s=0.95)
                mix_stereo(mid, hn, t_bar, pan=0.20, gain=0.82)
                mix_stereo(back, ch, t_bar, pan=0.0, gain=0.76)
        if is_build and bar % 4 == 2:
            ww = render_note(bank["clarinet"], p["lead"], bar_s * 1.4, 0.38 * arc, sustain_loop=True, attack_s=0.16, release_s=0.52, cc11_arc="messa", expressive_vib=True)
            mix_stereo(front, ww, t_bar + step_s, pan=-0.16, gain=0.74)
        if is_climax:
            for beat_st, interval, d_st in mel_offsets:
                mc = render_note(bank["solovln"], p["lead"] + interval, step_s * d_st, 0.48 * arc, sustain_loop=True, attack_s=0.10, release_s=0.48, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, mc, t_bar + beat_st * step_s + humanize(bar, beat_st, 0.008), pan=0.14, gain=0.80)


def compose_glass_minimal(bank, step_s, bpb, bars, front, mid, back):
    """
    Philip Glass / Max Richter Minimalist Arc (C minor, 32 bars — ~56s):
      - Bars 0..5   (pp):  Solitary intimate felt piano 3+3+2 cell in quiet chamber stillness
      - Bars 6..13  (mp):  Warm Solo Cello long cantus firmus + delicate Concert Harp doubling
      - Bars 14..21 (ff):  Full Koyaanisqatsi symphonic bloom — spiccato, violins, winds, horns & choir
      - Bars 22..26 (ppp): Breathless suspension — sparse felt piano half-notes & high violin harmonic
      - Bars 27..31 (p->pp): Meditative return to the solitary felt piano cell
    """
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
        t_bar = bar * bar_s
        is_intro = bar < 6
        is_build = 6 <= bar < 14
        is_climax = 14 <= bar < 22
        is_breath = 22 <= bar < 27
        is_coda = bar >= 27

        prog = prog_b if is_climax else prog_a
        p = prog[(bar // 2) % len(prog)]
        if is_intro:
            arc = 0.16 + 0.12 * (bar / 6.0)
        elif is_build:
            arc = 0.38 + 0.28 * ((bar - 6) / 8.0)
        elif is_climax:
            arc = 0.80 + 0.20 * math.sin(((bar - 14) / 8.0) * math.pi)
        elif is_breath:
            arc = 0.13
        else:
            arc = 0.24 * (1.0 - 0.48 * ((bar - 27) / 5.0))

        # Breathless suspension (bars 22..26)
        if is_breath:
            for st in (0, 4):
                if bar in (23, 24) and st == 4:
                    continue
                pc = render_piano(bank, p["cell"][st], step_s * 4.2, 0.18, release_s=1.3, felt=1.0)
                mix_stereo(front, pc, t_bar + st * step_s, pan=-0.22, gain=0.66)
            if bar == 22:
                vh = render_note(bank["solovln"], 84, bar_s * 2.4, 0.18, sustain_loop=True, attack_s=0.35, release_s=1.2, cc11_arc="messa")
                mix_stereo(back, vh, t_bar, pan=0.14, gain=0.62)
            continue

        # Interlocking 3+3+2 piano ostinato (whisper felt in intro/coda, crisp concert grand in climax)
        for st in range(8):
            if is_intro and bar < 2 and st % 2 == 1:
                continue
            accent = 1.24 if st in (0, 3, 6) else 0.78
            pn = p["cell"][st]
            pc = render_piano(bank, pn, step_s * 1.5, (0.28 if (is_intro or is_coda) else 0.38) * accent * arc, release_s=0.35, felt=(1.0 if (is_intro or is_coda) else 0.0))
            mix_stereo(front, pc, t_bar + st * step_s + humanize(bar, st, 0.005), pan=-0.24, gain=0.78)

            if is_build or is_climax:
                hc = render_note(bank["harp"], pn + (12 if st in (0, 6) else 0), step_s * 1.6, 0.30 * accent * arc, attack_s=0.005, release_s=0.45)
                mix_stereo(mid, hc, t_bar + st * step_s, pan=0.28, gain=0.68)
            if is_climax and st in (0, 3, 6):
                sp = render_note(bank["spiccato"], p["bass"] + 12, step_s * 1.1, 0.44 * accent * arc, attack_s=0.004, release_s=0.15)
                mix_stereo(front, sp, t_bar + st * step_s, pan=0.16, gain=0.80)

        if is_intro or is_coda:
            continue

        if bar % 2 == 0:
            dur = bar_s * 1.96
            add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.11 * arc)
            bs = render_note(bank["basses"], p["bass"], dur, 0.36 * arc, sustain_loop=True, attack_s=0.38, release_s=0.75, cc11_arc="swell")
            c0 = render_note(bank["celli"], p["strings"][0] - 12, dur, 0.44 * arc, sustain_loop=True, attack_s=0.38, release_s=0.78, cc11_arc="swell")
            mix_stereo(mid, bs, t_bar, pan=0.22, gain=0.74)
            mix_stereo(mid, c0, t_bar, pan=0.34, gain=0.78)
            if is_build:
                sc = render_note(bank["solocello"], p["strings"][0], dur * 0.92, 0.44 * arc, sustain_loop=True, attack_s=0.22, release_s=0.68, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sc, t_bar + step_s, pan=0.18, gain=0.82)
            if is_climax:
                va = render_note(bank["violas"], p["strings"][0], dur, 0.38 * arc, sustain_loop=True, attack_s=0.38, release_s=0.78, cc11_arc="swell")
                v0 = render_note(bank["violins"], p["strings"][1] + 12, dur, 0.48 * arc, sustain_loop=True, attack_s=0.40, release_s=0.85, cc11_arc="swell")
                hn = render_horns(bank, p["horn"], bar_s * 1.50, 0.52 * arc, attack_s=0.22, release_s=0.65, cc11_arc="swell")
                ch = render_real_choir(bank, p["strings"][1], bar_s * 1.92, 0.40 * arc, attack_s=0.46, release_s=0.92)
                fl_g = render_note(bank["flute"], p["cell"][3], bar_s * 1.20, 0.32 * arc, sustain_loop=True, attack_s=0.14, release_s=0.42, cc11_arc="messa")
                mix_stereo(mid, va, t_bar, pan=-0.16, gain=0.70)
                mix_stereo(mid, v0, t_bar, pan=-0.42, gain=0.82)
                mix_stereo(mid, hn, t_bar, pan=0.18, gain=0.80)
                mix_stereo(mid, fl_g, t_bar + step_s * 3, pan=-0.14, gain=0.68)
                mix_stereo(back, ch, t_bar + step_s * 2, pan=0.0, gain=0.78)


def compose_bunker_requiem(bank, step_s, bpb, bars, front, mid, back):
    """
    Subterranean Bunker Era Requiem (Eb minor, true 7/8 2+2+3, 24 bars — ~55s):
      - Bars 0..4   (pp):  Austere subterranean stillness — quiet 32' pedal, distant chime & lone Cor Anglais
      - Bars 5..9   (mp):  Whispered modal choir entering from silence over warm contrabasses & soft 7/8 pulse
      - Bars 10..15 (fff): Monumental Dies Irae 7/8 climax — full Cathedral Organ, 6 Horns, Trombones, Tuba & Choir
      - Bars 16..19 (ppp): Chilling subterranean vacuum — lone distant chime & whispered soprano halo
      - Bars 20..23 (p->pp): Solemn quiet organ pedal & solo cello cadence
    """
    prog_a = [
        {"bass": 27, "organ": [39, 51, 58, 63], "horn": 63, "vln": 75},
        {"bass": 35, "organ": [35, 47, 54, 63], "horn": 61, "vln": 73},
        {"bass": 34, "organ": [34, 46, 53, 58], "horn": 58, "vln": 70},
        {"bass": 32, "organ": [32, 44, 51, 60], "horn": 60, "vln": 72},
    ]
    prog_b = [
        {"bass": 30, "organ": [42, 54, 61, 66], "horn": 66, "vln": 78},
        {"bass": 25, "organ": [37, 49, 56, 65], "horn": 65, "vln": 77},
        {"bass": 29, "organ": [41, 53, 60, 68], "horn": 68, "vln": 80},
        {"bass": 34, "organ": [34, 46, 53, 62], "horn": 65, "vln": 77},
    ]
    bar_s = 7.0 * step_s
    for bar in range(bars):
        t_bar = bar * bar_s
        is_intro = bar < 5
        is_choir = 5 <= bar < 10
        is_climax = 10 <= bar < 16
        is_breath = 16 <= bar < 20
        is_coda = bar >= 20

        prog = prog_b if is_climax else prog_a
        p = prog[(bar // 2) % len(prog)]
        if is_intro:
            arc = 0.14 + 0.10 * (bar / 5.0)
        elif is_choir:
            arc = 0.36 + 0.24 * ((bar - 5) / 5.0)
        elif is_climax:
            arc = 0.80 + 0.20 * math.sin(((bar - 10) / 6.0) * math.pi)
        elif is_breath:
            arc = 0.12
        else:
            arc = 0.22 * (1.0 - 0.50 * ((bar - 20) / 4.0))

        # Austere stillness in intro & subterranean vacuum breath
        if is_intro or is_breath:
            if bar % 2 == 0:
                oc = render_real_organ(bank, p["organ"][0], bar_s * 1.92, 0.20 * (0.7 + 0.5 * arc), intensity=0.10, use_pedal=True)
                mix_stereo(back, oc, t_bar, pan=0.0, gain=0.64)
            if bar in (0, 16):
                chm = render_note(bank["chimes"], p["organ"][2], 3.4, 0.24, attack_s=0.006, release_s=2.6)
                mix_stereo(back, chm, t_bar, pan=-0.32, gain=0.64)
            if bar == 2:
                render_ephemeris_leitmotif(bank, front, "cor_anglais", 63, t_bar, step_s * 0.95, 0.28, pan=-0.12, major=False, gain=0.76)
            if bar == 18:
                cf = render_real_choir(bank, p["organ"][3], bar_s * 1.85, 0.18, attack_s=0.55, release_s=1.2)
                mix_stereo(back, cf, t_bar, pan=0.16, gain=0.64)
            continue

        if bar % 2 == 0:
            dur = bar_s * 1.96
            add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.13 * arc)
            for i, on in enumerate(p["organ"]):
                if not is_climax and i > 1:
                    continue
                oc = render_real_organ(bank, on, dur, (0.36 if i == 0 else 0.26) * arc, intensity=(arc if is_climax else 0.28), use_pedal=(i == 0))
                mix_stereo(back, oc, t_bar, pan=(i - 1.5) * 0.26, gain=0.72)

            cm = render_real_choir(bank, p["organ"][2], dur, 0.38 * arc, attack_s=0.45, release_s=0.95)
            mix_stereo(back, cm, t_bar, pan=-0.18, gain=0.76)
            if is_climax:
                cf = render_real_choir(bank, p["organ"][3] + 12, dur, 0.42 * arc, attack_s=0.48, release_s=1.00)
                mix_stereo(back, cf, t_bar + step_s, pan=0.18, gain=0.80)
                if bar in (10, 14):
                    chm = render_note(bank["chimes"], p["organ"][2], 2.8, 0.38 * arc, attack_s=0.005, release_s=2.2)
                    mix_stereo(back, chm, t_bar, pan=-0.34, gain=0.68)

            if is_coda:
                sc = render_note(bank["solocello"], p["organ"][1], dur * 0.90, 0.26, sustain_loop=True, attack_s=0.28, release_s=1.0, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sc, t_bar + step_s, pan=0.18, gain=0.76)

        # True 7/8 asymmetrical 2+2+3 heartbeat ONLY in choir-build (soft) and climax (full)
        if is_choir or is_climax:
            for q_i in (0, 2, 4):
                bd = render_note(bank["bdrum_f" if (is_climax and q_i == 0) else "bdrum_p"], 29, 0.58, (0.50 if q_i == 0 else 0.28) * arc, attack_s=0.005, release_s=0.48)
                mix_stereo(front, bd, t_bar + q_i * step_s, pan=0.0, gain=0.78)
                if is_climax:
                    sp = render_note(bank["spiccato"], p["organ"][0], step_s * 1.4, 0.42 * arc, attack_s=0.004, release_s=0.15)
                    mix_stereo(front, sp, t_bar + q_i * step_s, pan=0.24, gain=0.78)

        if is_choir and bar % 2 == 0:
            hn = render_horns(bank, p["horn"], bar_s * 1.65, 0.44 * arc, attack_s=0.26, release_s=0.75, cc11_arc="swell")
            mix_stereo(mid, hn, t_bar + step_s, pan=0.20, gain=0.82)
        if is_climax and bar % 2 == 0:
            hn = render_horns(bank, p["horn"], bar_s * 1.72, 0.58 * arc, attack_s=0.20, release_s=0.70, cc11_arc="swell")
            tu = render_note(bank["tuba"], p["bass"] + 12 if p["bass"] < 28 else p["bass"], bar_s * 1.85, 0.52 * arc, sustain_loop=True, attack_s=0.24, release_s=0.72, cc11_arc="swell")
            cbn = render_note(bank["contrabassoon"], max(22, p["bass"]), bar_s * 1.85, 0.42 * arc, sustain_loop=True, attack_s=0.20, release_s=0.65, cc11_arc="swell")
            tb = render_note(bank["trombones"], p["organ"][1], bar_s * 1.75, 0.52 * arc, sustain_loop=True, attack_s=0.24, release_s=0.68, cc11_arc="swell", cuivre=True)
            vl = render_note(bank["violins"], p["vln"], bar_s * 1.88, 0.48 * arc, sustain_loop=True, attack_s=0.38, release_s=0.82, cc11_arc="swell")
            mix_stereo(mid, hn, t_bar + step_s, pan=0.20, gain=0.86)
            mix_stereo(mid, tu, t_bar, pan=0.05, gain=0.82)
            mix_stereo(mid, cbn, t_bar, pan=-0.10, gain=0.72)
            mix_stereo(mid, tb, t_bar, pan=-0.22, gain=0.82)
            mix_stereo(mid, vl, t_bar, pan=-0.42, gain=0.82)


def compose_arrival_eternity(bank, step_s, bpb, bars, front, mid, back):
    """
    Universe #647 / Returners Transcendent Dawn (24 bars, A Minor -> A Major Picardy Dawn):
      - Bars 0..5   (pp):  Solitary tea pavilion — felt piano + whispered Solo Cello + Guzheng/Dizi harmonics
      - Bars 6..11  (mf):  Growing cosmic memory — warm Violas/Celli + soft Male Choir + Cor Anglais leitmotif
      - Bars 12..15 (p):   Quiet breath before dawn — solo harp + felt piano + rising cymbal swell bar 15
      - Bars 16..20 (fff): Radiant A-Major Picardy Dawn — Cathedral Organ + Full Choir + 5-Section Strings + Chimes
      - Bars 21..23 (pp):  Hushed eternal peace — felt piano + solo violin open A-major fifths
    """
    prog_minor = [
        {"bass": 33, "chord": [45, 52, 57, 60], "mel": [69, 72, 71, 69]},
        {"bass": 29, "chord": [41, 48, 53, 60], "mel": [69, 67, 65, 64]},
        {"bass": 36, "chord": [48, 55, 60, 64], "mel": [67, 72, 71, 67]},
        {"bass": 40, "chord": [40, 47, 52, 56], "mel": [68, 69, 71, 72]},
    ]
    prog_dawn = [
        {"bass": 33, "chord": [45, 52, 57, 61], "mel": [73, 76, 73, 69]},  # A Major Picardy Dawn
        {"bass": 38, "chord": [50, 54, 57, 62], "mel": [74, 78, 76, 73]},  # D Major lift
        {"bass": 40, "chord": [40, 47, 52, 56], "mel": [76, 73, 71, 68]},  # E Major luminous suspension
        {"bass": 33, "chord": [45, 52, 57, 61], "mel": [73, 71, 69, 69]},  # Peaceful resolution
    ]
    bar_s = bpb * 2 * step_s
    for bar in range(bars):
        t_bar = bar * bar_s
        is_intro = bar < 6
        is_memory = 6 <= bar < 12
        is_breath = 12 <= bar < 16
        is_dawn = 16 <= bar < 21
        is_coda = bar >= 21

        prog = prog_dawn if (is_dawn or is_coda) else prog_minor
        p = prog[(bar // 2) % len(prog)]

        if is_intro:
            arc = 0.14 + 0.14 * (bar / 6.0)
        elif is_memory:
            arc = 0.42 + 0.24 * ((bar - 6) / 6.0)
        elif is_breath:
            arc = 0.16 if bar < 15 else 0.34
        elif is_dawn:
            arc = 0.94 + 0.06 * math.sin(((bar - 16) / 5.0) * math.pi)
        else:
            arc = 0.20 * (1.0 - 0.40 * ((bar - 21) / 3.0))

        # Intimate Tea Pavilion intro (0..5)
        if is_intro:
            if bar % 2 == 0:
                pc = render_piano(bank, p["chord"][0], bar_s * 1.9, 0.24 * (0.7 + 0.4 * arc), release_s=1.25, felt=1.0)
                mix_stereo(front, pc, t_bar, pan=-0.18, gain=0.68)
                sc = render_note(bank["solocello"], p["chord"][2], bar_s * 1.45, 0.28 * (0.7 + 0.5 * arc), sustain_loop=True, attack_s=0.28, release_s=0.95, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sc, t_bar + step_s, pan=0.20, gain=0.76)
            if bar == 2:
                add_guzheng_guazou(mid, t_bar + step_s * 2.0, [57, 60, 62, 64, 67, 69, 72], vel=0.28, pan=-0.26, up=True, gain=0.62)
                dz_a = synth_dizi_note(69, step_s * 3.4, 0.26)
                mix_stereo(mid, dz_a, t_bar + step_s * 4.5, pan=0.20, gain=0.62)
            continue

        # Quiet breath before dawn (12..15)
        if is_breath:
            if bar % 2 == 0:
                pc = render_piano(bank, p["chord"][0], bar_s * 1.9, 0.22, release_s=1.2, felt=1.0)
                mix_stereo(front, pc, t_bar, pan=-0.18, gain=0.64)
            for st in (0, 4):
                hp = render_note(bank["harp"], p["chord"][st // 2] + 24, step_s * 3.6, 0.20, attack_s=0.008, release_s=1.4)
                mix_stereo(mid, hp, t_bar + st * step_s, pan=0.30, gain=0.62)
            if bar == 15:
                sw = render_note(bank["cymbal_swell"], 72, bar_s * 0.95, 0.46, attack_s=0.12, release_s=0.85)
                mix_stereo(back, sw, t_bar, pan=0.0, gain=0.72)
            continue

        # Peaceful coda (21..23)
        if is_coda:
            if bar == 21:
                pc = render_piano(bank, 57, bar_s * 2.8, 0.22, release_s=1.5, felt=1.0)
                mix_stereo(front, pc, t_bar, pan=-0.16, gain=0.68)
                sv = render_note(bank["solovln"], 73, bar_s * 2.4, 0.24, sustain_loop=True, attack_s=0.32, release_s=1.2, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sv, t_bar + step_s, pan=0.16, gain=0.72)
            if bar == 22:
                add_guzheng_guazou(mid, t_bar + step_s * 2.0, [57, 61, 64, 69, 73], vel=0.24, pan=0.24, up=False, gain=0.60)
            continue

        # Memory (6..11) & Radiant Picardy Dawn Apex (16..20)
        if bar % 2 == 0:
            dur = bar_s * 1.98
            add_sub_foundation(front, p["bass"], t_bar, dur, gain=0.15 * arc)
            pc = render_piano(bank, p["chord"][0], dur, 0.34 * arc, release_s=0.95, felt=(0.6 if is_memory else 0.0))
            mix_stereo(front, pc, t_bar, pan=-0.20, gain=0.68)

            cm = render_real_choir(bank, p["chord"][2], dur, (0.30 if is_memory else 0.44) * arc, attack_s=0.52, release_s=1.05)
            mix_stereo(back, cm, t_bar, pan=-0.16, gain=0.76)

            cl = render_note(bank["celli"], p["chord"][0], dur, 0.42 * arc, sustain_loop=True, attack_s=0.48, release_s=0.95, cc11_arc="swell")
            va = render_note(bank["violas"], p["chord"][1], dur, 0.38 * arc, sustain_loop=True, attack_s=0.50, release_s=0.95, cc11_arc="swell")
            mix_stereo(mid, cl, t_bar, pan=0.32, gain=0.78)
            mix_stereo(mid, va, t_bar, pan=-0.16, gain=0.72)

            if is_dawn:
                bs = render_note(bank["basses"], p["bass"], dur, 0.48 * arc, sustain_loop=True, attack_s=0.45, release_s=0.95, cc11_arc="swell")
                vl = render_note(bank["violins"], p["chord"][3] + 12, dur, 0.54 * arc, sustain_loop=True, attack_s=0.46, release_s=1.0, cc11_arc="swell")
                cf = render_real_choir(bank, p["chord"][3] + 12, dur, 0.48 * arc, attack_s=0.50, release_s=1.10)
                org = render_real_organ(bank, p["chord"][0], dur, 0.44 * arc, intensity=0.92, use_pedal=True)
                hn = render_horns(bank, p["chord"][2], bar_s * 1.88, 0.58 * arc, attack_s=0.32, release_s=0.92, cc11_arc="swell")
                mix_stereo(mid, bs, t_bar, pan=0.22, gain=0.80)
                mix_stereo(mid, vl, t_bar, pan=-0.42, gain=0.88)
                mix_stereo(back, cf, t_bar + step_s, pan=0.16, gain=0.86)
                mix_stereo(back, org, t_bar, pan=0.0, gain=0.80)
                mix_stereo(mid, hn, t_bar, pan=0.20, gain=0.88)
                sv = render_note(bank["solovln"], p["mel"][0], bar_s * 1.5, 0.48 * arc, sustain_loop=True, attack_s=0.20, release_s=0.72, cc11_arc="messa", expressive_vib=True)
                mix_stereo(front, sv, t_bar + step_s, pan=-0.24, gain=0.84)

            if bar == 8:
                render_ephemeris_leitmotif(bank, front, "cor_anglais", 57, t_bar, step_s * 1.1, 0.42, pan=-0.14, major=False, gain=0.78)
            if bar == 16:
                render_ephemeris_leitmotif(bank, mid, "trumpets", 69, t_bar, step_s * 1.1, 0.50, pan=0.24, major=True, gain=0.82)
                render_ephemeris_leitmotif(bank, front, "flute", 69, t_bar + step_s * 0.5, step_s * 1.1, 0.44, pan=-0.18, major=True, gain=0.78)
                bz_a = synth_bianzhong_bell(57, 4.4, 0.48)
                mix_stereo(back, bz_a, t_bar, pan=-0.30, gain=0.74)
                chm = render_note(bank["chimes"], 69, 3.6, 0.44, attack_s=0.006, release_s=2.8)
                mix_stereo(back, chm, t_bar, pan=0.28, gain=0.76)
            if bar in (16, 18):
                add_guzheng_guazou(mid, t_bar + step_s * 1.5, [57, 59, 61, 64, 66, 69, 73, 76], vel=0.52, pan=0.28, up=True, gain=0.76)

        if is_dawn:
            for st in (0, 3, 6):
                hp = render_note(bank["harp"], p["chord"][st % 4] + 24, step_s * 3.2, 0.34 * arc, attack_s=0.008, release_s=1.25)
                mix_stereo(mid, hp, t_bar + st * step_s, pan=0.36, gain=0.70)


def main():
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
        ("interstellar", 92.0, 3, 32, compose_interstellar),
        ("kino-pulse", 108.0, 4, 24, compose_kino_pulse),
        ("solaris-80s", 82.0, 4, 32, compose_solaris_80s),
        ("vangelis-cosmos", 71.0, 4, 24, compose_vangelis_cosmos),
        ("glass-minimal", 136.0, 4, 32, compose_glass_minimal),
        ("red-coast-elegy", 66.0, 4, 24, compose_red_coast_elegy),
        ("droplet-menace", 128.0, 3, 32, compose_droplet_menace),
        ("bunker-requiem", 92.0, 3.5, 24, compose_bunker_requiem),
        ("arrival-eternity", 74.0, 4, 24, compose_arrival_eternity),
    ]
    for name, bpm, bpb, bars, fn in cues:
        render_cue(name, bpm, bpb, bars, fn, bank, irs)
    print(f"[zimmer-master] All {len(cues)} concert-hall WAV masters ready.")


if __name__ == "__main__":
    main()
