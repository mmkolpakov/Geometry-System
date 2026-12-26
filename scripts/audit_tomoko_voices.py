#!/usr/bin/env python3
"""Deterministic CI Voice Quality Oracle (Gate V1) for Tomoko's 30 Ogg Opus clips.

Validates all 30 canonical clips ({ru,en,zh-CN} x 10 acts) using stdlib Python +
ffmpeg/ffprobe (zero ML dependencies required):
  - Existence of all 30 canonical .ogg clips and zero leftover .mp3 files
  - Valid OggS 4-byte container magic header, Opus codec, 48000 Hz, mono (1 ch)
  - Duration bounds: 4.0 s <= duration <= 20.0 s
  - EBU R128 integrated loudness: -18.0 <= LUFS <= -14.5 and True Peak <= -1.0 dBFS
  - Edge cleanliness: first 25 ms RMS <= -40.0 dBFS and last 50 ms RMS <= -40.0 dBFS
  - Total voice footprint <= 1,100,000 bytes (<= 1.10 MB)
"""

from __future__ import annotations

import argparse
import array
from concurrent.futures import ThreadPoolExecutor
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
MAX_TOTAL_BYTES = 1_100_000


def _clean_num(val: float, digits: int) -> float | None:
    return round(val, digits) if math.isfinite(val) else None


def _rms_dbfs(samples: array.array) -> float:
    if not samples:
        return float("nan")
    mean_sq = sum(v * v for v in samples) / len(samples)
    return 20.0 * math.log10(math.sqrt(mean_sq) + 1e-12)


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

    # Fallback when ffprobe is absent (e.g. only ffmpeg-static is installed)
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


def audit_clip(base_dir: pathlib.Path, locale: str, act: str) -> dict:
    rel = f"{locale}/{act}.ogg"
    path = base_dir / locale / f"{act}.ogg"

    def fail_row(err_msg: str, size_bytes: int = 0) -> dict:
        return {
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

    samples = array.array("f")
    samples.frombytes(raw)
    if sys.byteorder == "big":
        samples.byteswap()
    del raw

    n_samples = len(samples)
    dur_s = n_samples / float(REQUIRED_SAMPLE_RATE)
    if probe_dur is not None and math.isfinite(probe_dur) and abs(probe_dur - dur_s) > 0.25:
        dur_s = probe_dur

    lead_n = int(REQUIRED_SAMPLE_RATE * LEAD_WINDOW_MS / 1000)
    tail_n = int(REQUIRED_SAMPLE_RATE * TAIL_WINDOW_MS / 1000)
    lead_rms = _rms_dbfs(samples[:lead_n]) if n_samples >= lead_n else float("nan")
    tail_rms = _rms_dbfs(samples[-tail_n:]) if n_samples >= tail_n else float("nan")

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

    return {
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


def main() -> int:
    ap = argparse.ArgumentParser(description="Deterministic CI Gate V1 audit for Tomoko Ogg Opus voices.")
    ap.add_argument("--dir", default="public/audio/voice", help="Root voice directory containing {ru,en,zh-CN}")
    ap.add_argument("--strict", action="store_true", help="Exit non-zero if any clip or budget check fails")
    ap.add_argument("--json", action="store_true", help="Emit strict RFC 8259 JSON report")
    args = ap.parse_args()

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
    tasks = [(locale, act) for locale in VOICE_LOCALES for act in VOICE_ACTS]
    with ThreadPoolExecutor(max_workers=8) as pool:
        rows = list(pool.map(lambda pair: audit_clip(base_dir, pair[0], pair[1]), tasks))

    total_bytes = sum(p.stat().st_size for p in all_files)
    passed_clips = sum(1 for r in rows if r["v1_ok"])
    footprint_ok = total_bytes <= MAX_TOTAL_BYTES
    no_mp3_ok = len(leftover_mp3s) == 0
    no_extra_ok = len(extra_files) == 0
    all_ok = (passed_clips == EXPECTED_CLIP_COUNT) and footprint_ok and no_mp3_ok and no_extra_ok

    report = {
        "gate": "V1",
        "dir": str(base_dir),
        "expected_clips": EXPECTED_CLIP_COUNT,
        "passed_clips": passed_clips,
        "total_bytes": total_bytes,
        "total_kb": round(total_bytes / 1024.0, 2),
        "max_total_bytes": MAX_TOTAL_BYTES,
        "footprint_ok": footprint_ok,
        "leftover_mp3s": leftover_mp3s,
        "extra_files": extra_files,
        "ok": all_ok,
        "clips": rows,
    }

    if args.json:
        print(json.dumps(report, indent=2, allow_nan=False))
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
            f"[audit-tomoko-voices] V1: {passed_clips}/{EXPECTED_CLIP_COUNT} clips PASS | "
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

    return 0 if (all_ok or not args.strict) else 1


if __name__ == "__main__":
    raise SystemExit(main())
