#!/usr/bin/env python3
"""Decoded masters: P12 transport, plus P11 dynamics and P13 evolution in strict mode."""

from __future__ import annotations

import argparse
import array
import json
import math
import pathlib
import re
import shutil
import subprocess
import sys


def _resolve_ffmpeg() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    local_static = pathlib.Path(__file__).resolve().parents[1] / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    return "ffmpeg"


FFMPEG_BIN = _resolve_ffmpeg()

EXPECTED_TRACKS = frozenset(
    {
        "interstellar.ogg",
        "kino-pulse.ogg",
        "solaris-80s.ogg",
        "vangelis-cosmos.ogg",
        "glass-minimal.ogg",
        "red-coast-elegy.ogg",
        "droplet-menace.ogg",
        "bunker-requiem.ogg",
        "arrival-eternity.ogg",
    }
)

# All 9 concert suites enforce P11 dynamic arc (solitary pp -> earned climax -> breath)
FLAGSHIP_DYNAMIC_CUES = EXPECTED_TRACKS

LUFS_MIN = -15.5
LUFS_MAX = -13.2
PEAK_MAX_DBFS = -1.0
SEAM_MAX_DELTA = 0.002
MIN_DURATION_S = 115.0
P13_MIN_EVOLUTION = 0.08
# EBU R128 / ITU-R BS.1770 studio film-score dynamics (rejects loudness-war brickwalls & flat drones
# without falsely failing real studio orchestral mixes whose LRA sits in 6.5–15 LU).
P11_MIN_LRA_LU = 6.0
P11_MIN_DYN_DB = 6.5
P11_MIN_CREST = 4.0


def _clean_num(val: float, digits: int) -> float | None:
    return round(val, digits) if math.isfinite(val) else None


def _pct(sorted_vals: list[float], p: float) -> float:
    idx = (len(sorted_vals) - 1) * (p / 100.0)
    lo = int(math.floor(idx))
    hi = min(len(sorted_vals) - 1, lo + 1)
    frac = idx - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


def spectral_evolution(mono: array.array) -> float:
    """Mean L1 over six pairs of unit-mass log-energy profiles at 16 kHz."""
    # Stratify 64 Hann windows across each quarter. A radix-2 DFT covers all
    # bins, not just 16 test tones that may fall between musical partials.
    n = 1024
    width = len(mono) // 4
    if width < n:
        return 0.0
    window = [math.sin(math.pi * i / n) ** 2 for i in range(n)]
    reverse = [int(f"{i:010b}"[::-1], 2) for i in range(n)]
    roots = [complex(math.cos(math.tau * i / n), -math.sin(math.tau * i / n)) for i in range(n // 2)]
    bands = [min(15, int(2 * math.log2(k / 2))) for k in range(2, n // 2)]
    profiles = []
    for q in range(4):
        energy = [0.0] * 16
        for j in range(64):
            start = q * width + j * (width - n) // 63
            x = [mono[start + i] * window[i] for i in reverse]
            half = 1
            while half < n:
                twiddles = roots[:: n // (2 * half)]
                for base in range(0, n, 2 * half):
                    for k, w in enumerate(twiddles, base):
                        a, b = x[k], w * x[k + half]
                        x[k], x[k + half] = a + b, a - b
                half *= 2
            for k, band in enumerate(bands, 2):
                energy[band] += abs(x[k]) ** 2
        # Relative compression rejects a repeated phrase with only a gain ride.
        total = sum(energy) or 1.0
        logs = [math.log1p(1000 * e / total) for e in energy]
        mass = sum(logs) or 1.0
        profiles.append([v / mass for v in logs])
    return (
        sum(
            sum(abs(a - b) for a, b in zip(p, other))
            for i, p in enumerate(profiles)
            for other in profiles[:i]
        )
        / 6
    )


def audit_track(path: pathlib.Path) -> dict:
    is_flagship = path.name in FLAGSHIP_DYNAMIC_CUES
    size_kb = 0.0

    def fail_row(err_msg: str) -> dict:
        return {
            "track": path.name,
            "size_kb": size_kb,
            "dur_s": 0.0,
            "lufs": None,
            "lra_lu": None,
            "peak_dbfs": None,
            "dyn_span_db": None,
            "quiet_pct": None,
            "seam_delta": None,
            "flagship": is_flagship,
            "p11_ok": False,
            "p12_ok": False,
            "p13_ok": False,
            "p14_ok": False,
            "lead_sil_s": None,
            "tail_sil_s": None,
            "last5_db": None,
            "spec_evol": None,
            "crest": None,
            "error": err_msg,
        }

    try:
        size_kb = round(path.stat().st_size / 1024.0, 1)
    except OSError as exc:
        return fail_row(f"file stat failed: {exc}")

    try:
        r = subprocess.run(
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
    except (subprocess.CalledProcessError, OSError) as exc:
        return fail_row(f"ebur128 probe failed: {exc}")

    err = r.stderr
    i_m = re.findall(r"I:\s+(-?\d+\.\d+)\s+LUFS", err)
    lra_m = re.findall(r"LRA:\s+(\d+\.\d+)\s+LU", err)
    pk_m = re.findall(r"Peak:\s+(-?\d+\.\d+)\s+dBFS", err)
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
                "-f",
                "f32le",
                "-ac",
                "2",
                "-ar",
                "48000",
                "pipe:1",
            ],
            capture_output=True,
            check=True,
        ).stdout
    except (subprocess.CalledProcessError, OSError) as exc:
        return fail_row(f"PCM decode failed: {exc}")

    # Stereo float32le = 8 bytes per frame; reject empty/malformed/sub-second inputs explicitly.
    if len(raw) < 8 or (len(raw) % 8) != 0:
        return fail_row(f"malformed stereo f32le payload ({len(raw)} bytes)")

    samples = array.array("f")
    samples.frombytes(raw)
    if sys.byteorder == "big":
        samples.byteswap()
    n_frames = len(samples) // 2
    del raw
    try:
        mono = array.array("f")
        mono.frombytes(
            subprocess.check_output(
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
                    "16000",
                    "-f",
                    "f32le",
                    "pipe:1",
                ]
            )
        )
        if sys.byteorder == "big":
            mono.byteswap()
    except (subprocess.CalledProcessError, OSError, ValueError) as exc:
        return fail_row(f"spectral decode failed: {exc}")
    if abs(len(mono) - n_frames / 3) > 1:
        return fail_row("inconsistent mono decode length")
    spec_evol = spectral_evolution(mono)
    crest = max(abs(x) for x in samples) / max(1e-12, math.sqrt(sum(x * x for x in samples) / len(samples)))
    dur_s = n_frames / 48000.0
    win_frames = 48000  # 1.0 s sliding window, 0.5 s hop
    if n_frames < win_frames:
        return fail_row(f"track shorter than 1.0 s ({dur_s:.3f} s)")

    hop_frames = win_frames // 2
    rms_db: list[float] = []
    for k in range(0, n_frames - win_frames + 1, hop_frames):
        s0 = k * 2
        s1 = (k + win_frames) * 2
        seg = samples[s0:s1]
        mean_sq = sum(v * v for v in seg) / len(seg)
        rms_db.append(20.0 * math.log10(math.sqrt(mean_sq + 1e-12)))

    sorted_rms = sorted(rms_db)
    p95 = _pct(sorted_rms, 95.0)
    p90 = _pct(sorted_rms, 90.0)
    p10 = _pct(sorted_rms, 10.0)
    dyn_db = p95 - p10
    quiet_pct = (sum(1 for v in rms_db if v < p90 - 7.0) / len(rms_db)) * 100.0
    seam_delta = max(abs(samples[0] - samples[-2]), abs(samples[1] - samples[-1]))

    # Gate P14: physical loop-seam continuity (no prolonged silent intro/outro gap across loop boundary)
    q_win = 12000  # 0.25 s window
    n_q = n_frames // q_win
    q_db = [
        20.0
        * math.log10(
            math.sqrt(
                sum(v * v for v in samples[i * q_win * 2 : (i + 1) * q_win * 2]) / (q_win * 2) + 1e-12
            )
        )
        for i in range(n_q)
    ]
    first_active = next((i for i, d in enumerate(q_db) if d > -36.0), n_q)
    last_active = max((i for i, d in enumerate(q_db) if d > -36.0), default=-1)
    lead_sil_s = first_active * 0.25
    tail_sil_s = max(0.0, dur_s - (last_active + 1) * 0.25)
    last5_seg = samples[max(0, (n_frames - 48000 * 5) * 2) :]
    last5_db = 20.0 * math.log10(math.sqrt(sum(v * v for v in last5_seg) / max(1, len(last5_seg)) + 1e-12))

    all_finite = all(
        math.isfinite(x)
        for x in (dur_s, lufs, lra, peak, dyn_db, quiet_pct, seam_delta, spec_evol, crest, lead_sil_s, tail_sil_s, last5_db)
    )
    p12_ok = (
        all_finite
        and (LUFS_MIN <= lufs <= LUFS_MAX)
        and (peak < PEAK_MAX_DBFS)
        and (seam_delta < SEAM_MAX_DELTA)
        and dur_s >= 30.0  # Retain P12’s transport floor; concert form is strict-only.
    )
    p13_ok = dur_s >= MIN_DURATION_S and math.isfinite(spec_evol) and spec_evol >= P13_MIN_EVOLUTION
    p14_ok = all_finite and (seam_delta < SEAM_MAX_DELTA) and lead_sil_s <= 3.5 and tail_sil_s <= 3.5 and last5_db >= -36.0
    p11_ok = all_finite and (
        (not is_flagship)
        or (
            crest >= P11_MIN_CREST
            and lra >= P11_MIN_LRA_LU
            and dyn_db >= P11_MIN_DYN_DB
        )
    )

    return {
        "track": path.name,
        "size_kb": size_kb,
        "dur_s": _clean_num(dur_s, 1),
        "lufs": _clean_num(lufs, 2),
        "lra_lu": _clean_num(lra, 2),
        "peak_dbfs": _clean_num(peak, 2),
        "dyn_span_db": _clean_num(dyn_db, 2),
        "quiet_pct": _clean_num(quiet_pct, 1),
        "seam_delta": _clean_num(seam_delta, 5),
        "flagship": is_flagship,
        "p11_ok": p11_ok,
        "p12_ok": p12_ok,
        "p13_ok": p13_ok,
        "p14_ok": p14_ok,
        "lead_sil_s": _clean_num(lead_sil_s, 2),
        "tail_sil_s": _clean_num(tail_sil_s, 2),
        "last5_db": _clean_num(last5_db, 1),
        "spec_evol": _clean_num(spec_evol, 5),
        "crest": _clean_num(crest, 3),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Audit Ephemeris concert Ogg Opus tracks (P11/P12/P13).")
    ap.add_argument("--dir", default="public/audio/tracks", help="Directory containing .ogg tracks")
    ap.add_argument(
        "--strict", action="store_true", help="Fail if any flagship cue is missing or fails P11 or P13"
    )
    ap.add_argument("--json", action="store_true", help="Emit strict RFC 8259 JSON report")
    args = ap.parse_args()

    tracks = sorted(pathlib.Path(args.dir).glob("*.ogg"))
    if not tracks:
        print(f"[audit-concert-tracks] No .ogg files found in {args.dir}", file=sys.stderr)
        return 1

    present_names = {p.name for p in tracks}
    missing_tracks = sorted(EXPECTED_TRACKS - present_names)
    rows = [audit_track(p) for p in tracks]
    if args.json:
        print(json.dumps(rows, indent=2, allow_nan=False))
    else:
        hdr = f"{'Track':22s} {'KB':>6s} {'Dur':>5s} {'LUFS':>6s} {'LRA':>5s} {'Peak':>6s} {'Dyn':>6s} {'Quiet%':>7s} {'TailS':>6s} {'End5dB':>7s} {'P11':>4s} {'P12':>4s} {'P13':>4s} {'P14':>4s}"
        print(hdr)
        print("-" * len(hdr))
        for r in rows:
            p11 = "PASS" if r["p11_ok"] else "FAIL"
            p12 = "PASS" if r["p12_ok"] else "FAIL"
            p13 = "PASS" if r["p13_ok"] else "FAIL"
            p14 = "PASS" if r["p14_ok"] else "FAIL"
            mark = "*" if r["flagship"] else " "
            lufs_s = f"{r['lufs']:6.2f}" if r["lufs"] is not None else "   NaN"
            lra_s = f"{r['lra_lu']:5.2f}" if r["lra_lu"] is not None else "  NaN"
            pk_s = f"{r['peak_dbfs']:6.2f}" if r["peak_dbfs"] is not None else "   NaN"
            dyn_s = f"{r['dyn_span_db']:6.2f}" if r["dyn_span_db"] is not None else "   NaN"
            q_s = f"{r['quiet_pct']:6.1f}%" if r["quiet_pct"] is not None else "   NaN%"
            ts_s = f"{r['tail_sil_s']:5.2f}s" if r["tail_sil_s"] is not None else "   NaN"
            e5_s = f"{r['last5_db']:7.1f}" if r["last5_db"] is not None else "    NaN"
            print(
                f"{r['track']:21s}{mark} {r['size_kb']:6.1f} {r['dur_s']:5.1f} "
                f"{lufs_s} {lra_s} {pk_s} {dyn_s} {q_s} {ts_s} {e5_s} {p11:>4s} {p12:>4s} {p13:>4s} {p14:>4s}"
            )

    failed = bool(missing_tracks)
    if missing_tracks:
        print(f"MISSING expected tracks: {', '.join(missing_tracks)}", file=sys.stderr)
    for gate in ("p12", "p11", "p13", "p14") if args.strict else ("p12",):
        failures = [r["track"] for r in rows if not r[gate + "_ok"]]
        if failures:
            print(f"[audit-concert-tracks] {gate.upper()} FAIL: {', '.join(failures)}", file=sys.stderr)
            failed = True
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
