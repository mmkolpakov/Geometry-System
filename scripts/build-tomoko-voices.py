#!/usr/bin/env python3
"""Build Tomoko's 30 bundled studio audio-guide clips (RU / EN / ZH-CN) offline.

100% local, zero paid API keys, Apache-2.0 / MIT end-to-end pipeline:
  - Model:   Qwen3-TTS-12Hz-1.7B-CustomVoice (Alibaba Qwen, Apache-2.0, BF16 GGUF)
             served locally by `audio.cpp` (MIT), native 1.0x unstretched full-sentence
             synthesis (`voice_id="vivian"`, zero WSOLA time-stretching or clause chopping).
  - Master:  2-pass ffmpeg linear EBU R128 loudness (-16.0 LUFS, TP <= -1.5 dBFS,
             75 Hz highpass, 55 ms lead + 220 ms tail silence padding) encoded to
             48 kHz mono fullband libopus 40 kbps VBR Ogg Opus (.ogg).

Usage:
  1. Start local audio.cpp server with Qwen3-TTS-12Hz-1.7B-CustomVoice BF16 GGUF on
     AUDIO_CPP_URL (default http://127.0.0.1:8202/v1/tasks/run).
  2. Run:
       python3 scripts/build-tomoko-voices.py --force
       npm run audit:voices
       npm run audit:voices-prosody
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
GUIDE = ROOT / "src/content/tomokoGuide.ts"
STRESS_LEXICON = ROOT / "src/data/tomoko-stress-lexicon.v1.json"
OUT_DIR = ROOT / "public/audio/voice"
DEFAULT_SERVER_URL = os.environ.get("AUDIO_CPP_URL", "http://127.0.0.1:8202/v1/tasks/run")

ACTS: tuple[str, ...] = (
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

LANG_NAMES: dict[str, str] = {
    "ru": "Russian",
    "en": "English",
    "zh-CN": "Chinese",
}

CURATOR_INSTRUCT = (
    "Speak as a calm, warm, poised museum observatory audio-guide curator with natural human cadence, "
    "clear diction, and gentle breathing pauses between sentences."
)

# Verified deterministic seeds per (locale, act) for native 1.0x Qwen3-TTS-1.7B-CustomVoice BF16 (vivian)
PINNED_SEEDS: dict[tuple[str, str], int] = {
    ("ru", "red-coast"): 104,
    ("ru", "three-suns"): 102,
    ("ru", "surface-sky"): 104,
    ("ru", "droplet-qcd"): 104,
    ("ru", "dark-forest"): 102,
    ("ru", "photoid-time"): 101,
    ("ru", "geometry-cosmos"): 107,
    ("ru", "dimensions"): 101,
    ("ru", "pocket-universe"): 104,
    ("ru", "redemption-time"): 102,
    ("en", "red-coast"): 103,
    ("en", "three-suns"): 104,
    ("en", "surface-sky"): 101,
    ("en", "droplet-qcd"): 101,
    ("en", "dark-forest"): 104,
    ("en", "photoid-time"): 102,
    ("en", "geometry-cosmos"): 103,
    ("en", "dimensions"): 103,
    ("en", "pocket-universe"): 101,
    ("en", "redemption-time"): 102,
    ("zh-CN", "red-coast"): 101,
    ("zh-CN", "three-suns"): 104,
    ("zh-CN", "surface-sky"): 102,
    ("zh-CN", "droplet-qcd"): 104,
    ("zh-CN", "dark-forest"): 102,
    ("zh-CN", "photoid-time"): 104,
    ("zh-CN", "geometry-cosmos"): 101,
    ("zh-CN", "dimensions"): 104,
    ("zh-CN", "pocket-universe"): 104,
    ("zh-CN", "redemption-time"): 102,
}

# Phonetic spoken overrides keyed by (act, locale) -> (expected_guide_text, spoken_text).
SPOKEN_OVERRIDES: dict[tuple[str, str], tuple[str, str]] = {
    (
        "dark-forest",
        "en",
    ): (
        "Around you are 18,657 real stars from Gaia DR3. The blue shell marks how far Earth's radio broadcasts have reached.",
        "Around you are eighteen thousand six hundred fifty seven real stars from Gaia D R 3. The blue shell marks how far Earth's radio broadcasts have reached.",
    ),
    (
        "dark-forest",
        "zh-CN",
    ): (
        "眼前是盖亚 DR3 的 18,657 颗真实恒星，蓝色球壳标出地球无线电波的传播边界。",
        "眼前是盖亚第三版星表的一万八千六百五十七颗真实恒星，蓝色球壳标出地球无线电波的传播边界。",
    ),
    (
        "pocket-universe",
        "en",
    ): (
        "Universe 647: roughly one cubic kilometer — farmland, brook, modest rural farmhouse, miniature sun, and a door back to the Great Universe. The Returners await the mass.",
        "Universe six forty seven: roughly one cubic kilometer — farmland, brook, modest rural farmhouse, miniature sun, and a door back to the Great Universe. The Returners await the mass.",
    ),
    (
        "pocket-universe",
        "zh-CN",
    ): (
        "647号小宇宙：约一立方公里——农田、小溪、乡间农舍、微型太阳与通往大宇宙的门。归零者正等待质量归还。",
        "六百四十七号小宇宙：约一立方公里，农田、小溪、乡间农舍、微型太阳与通往大宇宙的门。归零者正等待质量归还。",
    ),
    (
        "redemption-time",
        "zh-CN",
    ): (
        "六个额外维卷曲于卡拉比—丘流形之中；纪元尽头，共形时间重启轮回。",
        "六个额外维卷曲于卡拉比丘流形之中；纪元尽头，共形时间重启轮回。",
    ),
}


def resolve_ffmpeg() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    local_static = ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    raise SystemExit("ffmpeg is required (install system ffmpeg or npm install ffmpeg-static)")


def load_guide_greetings() -> dict[str, dict[str, str]]:
    """Parse canonical per-act greetings directly from src/content/tomokoGuide.ts."""
    source = GUIDE.read_text(encoding="utf-8")
    table_match = re.search(r"export const TOMOKO_ACT_GUIDES\b.*?=\s*\{(.*?)\n\};", source, re.S)
    if not table_match:
        raise RuntimeError(f"Could not locate TOMOKO_ACT_GUIDES in {GUIDE}")
    body = table_match.group(1)
    greetings: dict[str, dict[str, str]] = {}
    for act in ACTS:
        act_match = re.search(
            rf'(?m)^  (?:"{re.escape(act)}"|{re.escape(act)}):\s*\{{(.*?)(?=^  (?:"[a-z0-9-]+"|[a-z0-9-]+):\s*\{{|\Z)',
            body,
            re.S,
        )
        if not act_match:
            raise RuntimeError(f"Canonical act {act!r} missing from {GUIDE}")
        greet_match = re.search(r"greeting:\s*\{(.*?)\}", act_match.group(1), re.S)
        if not greet_match:
            raise RuntimeError(f"Missing greeting block for act {act!r} in {GUIDE}")
        g_body = greet_match.group(1)
        loc_map: dict[str, str] = {}
        for loc in ("ru", "en", "zh-CN"):
            lm = re.search(rf'(?:"{re.escape(loc)}"|{re.escape(loc)}):\s*("(?:\\.|[^"\\])*")', g_body)
            if not lm:
                raise RuntimeError(f"Missing {loc!r} greeting for act {act!r} in {GUIDE}")
            loc_map[loc] = json.loads(lm.group(1))
        greetings[act] = loc_map
    return greetings


def resolve_spoken_scripts() -> dict[str, dict[str, str]]:
    """Derive canonical full-sentence spoken scripts from tomokoGuide.ts + tomoko-stress-lexicon.v1.json."""
    guide_greetings = load_guide_greetings()
    lex = json.loads(STRESS_LEXICON.read_text(encoding="utf-8"))
    spoken: dict[str, dict[str, str]] = {}
    for act in ACTS:
        spoken[act] = {}
        info = lex["acts"][act]
        expected_ru = info["canonicalGuideText"]
        actual_ru = guide_greetings[act]["ru"]
        stressed_plain = info.get("stressedSpokenScript", "").replace("\u0301", "")
        if actual_ru != expected_ru and actual_ru.replace("«", "").replace("»", "") != stressed_plain:
            raise RuntimeError(f"tomokoGuide.ts drifted from tomoko-stress-lexicon.v1.json for {act}/ru")
        ru_clean = stressed_plain.replace("«", "").replace("»", "")
        ru_clean = ru_clean.replace("Внизу — ", "Внизу ").replace("Перед вами — ", "Перед вами ")
        spoken[act]["ru"] = ru_clean

        for loc in ("en", "zh-CN"):
            canonical = guide_greetings[act][loc]
            if (act, loc) in SPOKEN_OVERRIDES:
                expected_guide, spoken_text = SPOKEN_OVERRIDES[(act, loc)]
                if canonical != expected_guide:
                    raise RuntimeError(f"tomokoGuide.ts drifted from SPOKEN_OVERRIDES for {act}/{loc}")
                spoken[act][loc] = spoken_text
            else:
                spoken[act][loc] = canonical
    return spoken


def synthesize_customvoice(
    opener: urllib.request.OpenerDirector,
    server_url: str,
    text: str,
    locale: str,
    voice_id: str,
    seed: int,
    out_wav: pathlib.Path,
) -> None:
    payload = {
        "model": "qwen3_tts",
        "request": {
            "text": text,
            "language": LANG_NAMES[locale],
            "voice_id": voice_id,
            "instruct": CURATOR_INSTRUCT,
            "temperature": 0.62,
            "top_p": 0.90,
            "repetition_penalty": 1.06,
            "seed": seed,
        },
    }
    req = urllib.request.Request(
        server_url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with opener.open(req, timeout=180) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    audio_field = res.get("audio", "")
    b64 = audio_field.split(",", 1)[1] if audio_field.startswith("data:") else audio_field
    if not b64:
        raise RuntimeError(f"Empty audio payload for {locale}: {res}")
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    out_wav.write_bytes(base64.b64decode(b64))


def master_clip(ffmpeg: str, src_wav: pathlib.Path, dst_ogg: pathlib.Path, bitrate: str = "40k") -> None:
    """Trim edge silence gently, add 55 ms lead + 220 ms tail padding, linear -16 LUFS, 40k fullband mono Opus."""
    pre = (
        "highpass=f=75,"
        "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-48dB:detection=peak,"
        "areverse,"
        "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-48dB:detection=peak,"
        "areverse,"
        "aresample=48000,afade=t=in:d=0.012,adelay=55|55,apad=pad_dur=0.22"
    )
    p1 = subprocess.run(
        [
            ffmpeg, "-v", "info", "-y", "-i", str(src_wav),
            "-af", f"{pre},loudnorm=I=-16.0:TP=-1.5:LRA=7:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True, text=True, check=True,
    )
    idx = p1.stderr.rfind("{")
    st = json.loads(p1.stderr[idx : p1.stderr.rfind("}") + 1])
    ln = (
        f"loudnorm=I=-16.0:TP=-1.5:LRA=7:linear=true:"
        f"measured_I={st['input_i']}:measured_LRA={st['input_lra']}:"
        f"measured_TP={st['input_tp']}:measured_thresh={st['input_thresh']}:"
        f"offset={st['target_offset']}"
    )
    dst_ogg.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg, "-v", "error", "-y", "-i", str(src_wav),
            "-af", f"{pre},{ln}",
            "-ar", "48000", "-ac", "1",
            "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on", "-application", "audio", "-compression_level", "10",
            str(dst_ogg),
        ],
        check=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Tomoko's 30 Ogg Opus curator clips via local audio.cpp Qwen3-TTS BF16.")
    parser.add_argument("--force", action="store_true", help="Overwrite existing .ogg clips")
    parser.add_argument("--only-acts", default="", help="Comma-separated act IDs to render")
    parser.add_argument("--only-lang", choices=("all", "ru", "en", "zh-CN"), default="all")
    parser.add_argument("--voice-id", default="vivian", help="CustomVoice speaker preset (default: vivian)")
    parser.add_argument("--bitrate", default="40k", help="Opus VBR bitrate (default: 40k)")
    parser.add_argument("--server-url", default=DEFAULT_SERVER_URL, help="Local audio.cpp /v1/tasks/run endpoint")
    args = parser.parse_args()

    ffmpeg = resolve_ffmpeg()
    scripts = resolve_spoken_scripts()
    target_acts = tuple(a.strip() for a in args.only_acts.split(",") if a.strip()) or ACTS
    unknown = [a for a in target_acts if a not in ACTS]
    if unknown:
        raise SystemExit(f"Unknown act IDs: {', '.join(unknown)}")
    target_langs = ("ru", "en", "zh-CN") if args.only_lang == "all" else (args.only_lang,)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    rendered = 0
    with tempfile.TemporaryDirectory() as td:
        tmp_dir = pathlib.Path(td)
        for loc in target_langs:
            for act in target_acts:
                dst = OUT_DIR / loc / f"{act}.ogg"
                stale_mp3 = dst.with_suffix(".mp3")
                if stale_mp3.exists():
                    stale_mp3.unlink()
                if dst.exists() and not args.force:
                    continue
                wav_p = tmp_dir / f"{loc}_{act}.wav"
                seed = PINNED_SEEDS.get((loc, act), 101)
                synthesize_customvoice(opener, args.server_url, scripts[act][loc], loc, args.voice_id, seed, wav_p)
                master_clip(ffmpeg, wav_p, dst, bitrate=args.bitrate)
                rendered += 1
                print(f"  rendered {loc}/{act}.ogg ({dst.stat().st_size / 1024:.1f} KiB, seed={seed})", flush=True)
    print(f"[build-tomoko-voices] Done: {rendered} clip(s) rendered into {OUT_DIR.relative_to(ROOT)}", flush=True)


if __name__ == "__main__":
    main()
