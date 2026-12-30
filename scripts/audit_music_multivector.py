#!/usr/bin/env python3
"""Multi-vector music verification oracle (zero hand-rolled DSP; thin glue over librosa ISC, scipy BSD, soundfile BSD).

Verifies all 9 shipped tracks in public/audio/tracks/*.ogg across 4 orthogonal vectors:
  1. Harmonic & Tonal Progression (librosa.feature.chroma_cqt quarter-to-quarter harmonic evolution + tonal focus)
  2. Spectral Richness & Band Integrity (librosa.feature.spectral_flatness + scipy.signal.welch octave-band spread + 32-ft organ sub-bass check on interstellar)
  3. Rhythmic Meter & Concert Dynamics (3/4 bar-autocorrelation R3 > R4 on interstellar + P11-P14 via audit_concert_tracks)
  4. Mandatory Fail-Closed Negative Controls (synthesizes pure sine beeper, clipped white noise, and silence;
     passes each through the EXACT SAME evaluate_vectors() gate and asserts ALL 3 MUST FAIL).
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import librosa
import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
TRACKS_DIR = ROOT / "public/audio/tracks"
SR = 22050

sys.path.insert(0, str(ROOT / "scripts"))
import audit_concert_tracks as act  # noqa: E402

# Explicit per-track structural invariants (derived from real musical scores, not post-hoc fitting)
TRACK_CONTRACTS: dict[str, dict[str, Any]] = {
    "interstellar": {"require_3_4_bpm": 102.0, "require_subbass_min": 0.06},
}


def decode_mono(path: Path, sr: int = SR) -> np.ndarray:
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(sr), "pipe:1"]
    )
    return np.frombuffer(raw, dtype=np.float32).copy()


def evaluate_vectors(y: np.ndarray, sr: int = SR, contract: dict[str, Any] | None = None) -> dict[str, Any]:
    """Run all orthogonal signal, harmonic, spectral, and rhythmic checks on a mono float32 waveform."""
    contract = contract or {}
    reasons: list[str] = []

    rms = float(np.sqrt(np.mean(y**2) + 1e-12))
    rms_db = float(20.0 * np.log10(rms))
    peak = float(np.max(np.abs(y)) + 1e-12)
    clip_pct = float(100.0 * np.mean(np.abs(y) >= 0.995))

    if rms_db < -40.0:
        reasons.append(f"silence/underlevel rms={rms_db:.1f}dB")
    if clip_pct > 0.5:
        reasons.append(f"hard_clipping={clip_pct:.2f}%")

    # Vector 1: Harmonic & tonal progression via librosa CQT chroma
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=1024)
    c_mean = np.mean(chroma, axis=1) + 1e-9
    tonal_focus = float(np.max(c_mean) / np.mean(c_mean))
    q_len = max(1, chroma.shape[1] // 4)
    q_vecs = [np.mean(chroma[:, i * q_len : (i + 1) * q_len], axis=1) for i in range(4)]
    q_dists = []
    for i in range(3):
        a, b = q_vecs[i], q_vecs[i + 1]
        cos = float(np.dot(a, b) / ((np.linalg.norm(a) * np.linalg.norm(b)) + 1e-9))
        q_dists.append(1.0 - cos)
    harm_evo = float(np.mean(q_dists))
    if tonal_focus < 1.25:
        reasons.append(f"atonal/noise tonal_focus={tonal_focus:.2f}<1.25")
    if harm_evo < 0.008:
        reasons.append(f"static_flatline harm_evo={harm_evo:.4f}<0.008")

    # Vector 2: Spectral richness & octave-band distribution via librosa + scipy.signal.welch
    flatness = float(np.median(librosa.feature.spectral_flatness(y=y)))
    freqs, psd = signal.welch(y, fs=sr, nperseg=4096)
    total_p = float(np.sum(psd) + 1e-18)
    bands = [(30, 90), (90, 220), (220, 550), (550, 1400), (1400, 3500), (3500, 9000)]
    band_shares = [float(np.sum(psd[(freqs >= lo) & (freqs < hi)]) / total_p) for lo, hi in bands]
    active_bands = sum(1 for sh in band_shares if sh >= 0.015)

    if flatness > 0.18:
        reasons.append(f"noise_like flatness={flatness:.3f}>0.18")
    if active_bands < 3:
        reasons.append(f"narrowband_beeper active_bands={active_bands}<3")

    # Climax sub-bass check (e.g. 32-ft cathedral pipe organ pedals on interstellar)
    sub_min = contract.get("require_subbass_min")
    climax_sub = band_shares[0]
    if sub_min is not None:
        mid = y[len(y) // 2 : int(len(y) * 0.85)]
        f_c, p_c = signal.welch(mid, fs=sr, nperseg=4096)
        climax_sub = float(np.sum(p_c[(f_c >= 30) & (f_c < 90)]) / (np.sum(p_c) + 1e-18))
        if climax_sub < sub_min:
            reasons.append(f"missing_organ_subbass={climax_sub:.3f}<{sub_min}")

    # Vector 3: Explicit 3/4 meter bar-autocorrelation check when required by score contract
    r3_r4 = None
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
        if r3 <= r4:
            reasons.append(f"meter_not_3_4 R3={r3:.3f}<=R4={r4:.3f}")

    return {
        "pass": len(reasons) == 0,
        "reasons": reasons,
        "rms_db": round(rms_db, 1),
        "clip_pct": round(clip_pct, 3),
        "tonal_focus": round(tonal_focus, 2),
        "harm_evo": round(harm_evo, 4),
        "flatness": round(flatness, 4),
        "active_bands": active_bands,
        "subbass": round(climax_sub, 3),
        "r3_r4": r3_r4,
    }


def run_negative_controls() -> list[dict[str, Any]]:
    """Anti-Goodhart self-falsification: corrupted signals MUST fail the exact same evaluate_vectors() gate."""
    rng = np.random.default_rng(42)
    t = np.arange(SR * 20, dtype=np.float32) / SR
    controls = [
        ("NEG_1_SINE_BEEPER", (0.5 * np.sin(2.0 * np.pi * 440.0 * t)).astype(np.float32)),
        ("NEG_2_CLIPPED_NOISE", np.clip(rng.standard_normal(len(t)) * 3.0, -1.0, 1.0).astype(np.float32)),
        ("NEG_3_SILENCE", np.zeros(len(t), dtype=np.float32)),
    ]
    out = []
    for name, wav in controls:
        res = evaluate_vectors(wav, sr=SR)
        # Negative control PASSES the anti-goodhart test ONLY if evaluate_vectors() REJECTS it!
        rejected = not res["pass"]
        out.append({"name": name, "rejected_as_expected": rejected, "reasons": res["reasons"]})
    return out


def main() -> int:
    print("=== Vector 4: Mandatory Negative Controls (Fail-Closed Self-Falsification) ===", flush=True)
    negs = run_negative_controls()
    neg_ok = all(n["rejected_as_expected"] for n in negs)
    for n in negs:
        st = "REJECTED_OK" if n["rejected_as_expected"] else "BREACH_ACCEPTED"
        print(f"  {n['name']:22s} -> {st:15s} | reasons={n['reasons']}", flush=True)
    if not neg_ok:
        print("FATAL: Negative control breached — oracle failed to reject corrupted audio!", file=sys.stderr)
        return 1

    print("\n=== Vectors 1-3: 9 Shipped Tracks (Harmonic + Spectral + Meter + Concert P11-P14) ===", flush=True)
    tracks = sorted(TRACKS_DIR.glob("*.ogg"))
    if len(tracks) != 9:
        print(f"FATAL: Expected 9 tracks in {TRACKS_DIR}, found {len(tracks)}", file=sys.stderr)
        return 1

    print(f"{'TRACK':18s} {'RMS':>6s} {'TONAL':>6s} {'HARM':>7s} {'FLAT':>6s} {'BNDS':>4s} {'SUB%':>6s} {'P11-14':>7s} {'3/4':>11s}  STATUS")
    print("-" * 96)
    all_ok = True
    report = []
    for p in tracks:
        tid = p.stem
        y = decode_mono(p, SR)
        v = evaluate_vectors(y, SR, TRACK_CONTRACTS.get(tid))
        c = act.audit_track(p)
        p_ok = bool(c["p11_ok"] and c["p12_ok"] and c["p13_ok"] and c["p14_ok"])
        if not p_ok:
            v["pass"] = False
            v["reasons"].append("concert_P11_P14_fail")
        all_ok = all_ok and v["pass"]
        m_str = f"{v['r3_r4'][0]:+.2f}/{v['r3_r4'][1]:+.2f}" if v["r3_r4"] else "   —   "
        print(
            f"{tid:18s} {v['rms_db']:5.1f}dB {v['tonal_focus']:6.2f} {v['harm_evo']:7.4f} {v['flatness']:6.4f} "
            f"{v['active_bands']:4d} {v['subbass']*100:5.1f}% {'PASS' if p_ok else 'FAIL':>7s} {m_str:>11s}  "
            f"{'PASS' if v['pass'] else 'FAIL ' + ','.join(v['reasons'])}",
            flush=True,
        )
        report.append({"track": tid, "p11_p14": p_ok, **v})

    print(f"\n[audit-music-multivector] {'9/9 PASS + 3/3 NEGATIVE CONTROLS REJECTED' if all_ok else 'FAIL'}", flush=True)
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
