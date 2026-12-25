#!/usr/bin/env python3
"""
Ephemeris Concert Score Acoustic Auditor (Gates P11 & P12).

Measures objective film-score acoustic health across all 9 Ogg Opus cues in public/audio/tracks/:
  - Integrated Loudness (EBU R128 I, gate -16.0..-12.8 LUFS)
  - Loudness Range (EBU R128 LRA, LU — detects flat brick-walled chord loops vs real orchestral arcs)
  - True Peak (dBFS, must stay < -0.5 dBFS — zero digital clipping)
  - 1-second RMS Dynamic Span (P95 - P10 dB) & Quiet/Breath Section Ratio (% of track >= 7 dB below P90)
  - Stereo Loop-Seam Discontinuity (max(|L[0]-L[-1]|, |R[0]-R[-1]|), must stay < 0.006)

Exit code 0 when all expected tracks are present and pass Gate P12 transport checks
(and --strict enforces flagship P11 dynamic arcs).
"""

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

EXPECTED_TRACKS = frozenset({
    "interstellar.ogg",
    "kino-pulse.ogg",
    "solaris-80s.ogg",
    "vangelis-cosmos.ogg",
    "glass-minimal.ogg",
    "red-coast-elegy.ogg",
    "droplet-menace.ogg",
    "bunker-requiem.ogg",
    "arrival-eternity.ogg",
})

# All 9 concert suites enforce P11 dynamic arc (solitary pp -> earned climax -> breath)
FLAGSHIP_DYNAMIC_CUES = EXPECTED_TRACKS

LUFS_MIN = -16.0
LUFS_MAX = -12.8
PEAK_MAX_DBFS = -0.5
SEAM_MAX_DELTA = 0.006
MIN_DURATION_S = 30.0
P11_MIN_LRA_LU = 10.0
P11_MIN_DYN_DB = 12.0
P11_MIN_QUIET_PCT = 25.0


def _clean_num(val: float, digits: int) -> float | None:
    return round(val, digits) if math.isfinite(val) else None


def _pct(sorted_vals: list[float], p: float) -> float:
    idx = (len(sorted_vals) - 1) * (p / 100.0)
    lo = int(math.floor(idx))
    hi = min(len(sorted_vals) - 1, lo + 1)
    frac = idx - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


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

    all_finite = all(
        math.isfinite(x) for x in (dur_s, lufs, lra, peak, dyn_db, quiet_pct, seam_delta)
    )
    p12_ok = (
        all_finite
        and (LUFS_MIN <= lufs <= LUFS_MAX)
        and (peak < PEAK_MAX_DBFS)
        and (seam_delta < SEAM_MAX_DELTA)
        and (dur_s >= MIN_DURATION_S)
    )
    p11_ok = all_finite and (
        (not is_flagship)
        or (lra >= P11_MIN_LRA_LU and dyn_db >= P11_MIN_DYN_DB and quiet_pct >= P11_MIN_QUIET_PCT)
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
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Audit Ephemeris concert Ogg Opus tracks (P11/P12).")
    ap.add_argument("--dir", default="public/audio/tracks", help="Directory containing .ogg tracks")
    ap.add_argument("--strict", action="store_true", help="Fail if any flagship cue is missing or fails P11")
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
        hdr = f"{'Track':22s} {'KB':>6s} {'Dur':>5s} {'LUFS':>6s} {'LRA':>5s} {'Peak':>6s} {'Dyn':>6s} {'Quiet%':>7s} {'Seam':>7s} {'P11':>4s} {'P12':>4s}"
        print(hdr)
        print("-" * len(hdr))
        for r in rows:
            p11 = "PASS" if r["p11_ok"] else "FAIL"
            p12 = "PASS" if r["p12_ok"] else "FAIL"
            mark = "*" if r["flagship"] else " "
            lufs_s = f"{r['lufs']:6.2f}" if r["lufs"] is not None else "   NaN"
            lra_s = f"{r['lra_lu']:5.2f}" if r["lra_lu"] is not None else "  NaN"
            pk_s = f"{r['peak_dbfs']:6.2f}" if r["peak_dbfs"] is not None else "   NaN"
            dyn_s = f"{r['dyn_span_db']:6.2f}" if r["dyn_span_db"] is not None else "   NaN"
            q_s = f"{r['quiet_pct']:6.1f}%" if r["quiet_pct"] is not None else "   NaN%"
            sm_s = f"{r['seam_delta']:7.5f}" if r["seam_delta"] is not None else "    NaN"
            print(
                f"{r['track']:21s}{mark} {r['size_kb']:6.1f} {r['dur_s']:5.1f} "
                f"{lufs_s} {lra_s} {pk_s} {dyn_s} {q_s} {sm_s} {p11:>4s} {p12:>4s}"
            )

    p12_fail = [r["track"] for r in rows if not r["p12_ok"]]
    p11_fail = [r["track"] for r in rows if not r["p11_ok"]]
    if missing_tracks:
        print(f"[audit-concert-tracks] MISSING expected tracks: {', '.join(missing_tracks)}", file=sys.stderr)
        return 1
    if p12_fail:
        print(f"[audit-concert-tracks] P12 FAIL: {', '.join(p12_fail)}", file=sys.stderr)
        return 1
    if args.strict and p11_fail:
        print(f"[audit-concert-tracks] P11 FAIL (flagship dynamic arc): {', '.join(p11_fail)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
