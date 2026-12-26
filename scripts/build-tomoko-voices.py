#!/usr/bin/env python3
"""Build Tomoko's 30 bundled studio neural voice clips (RU / EN / ZH-CN) offline.

100% local, zero paid API keys, Apache-2.0 / MIT end-to-end pipeline:
  - Model:   Qwen3-TTS-12Hz-1.7B-Base (Alibaba Qwen, Apache-2.0, GGUF q8_0)
             cloned from 3 native language-matched Qwen3-TTS-12Hz-1.7B-VoiceDesign
             anchors (RU / EN / ZH-CN) served locally by `audio.cpp` (MIT).
  - Master:  2-pass ffmpeg linear EBU R128 loudness (-16.0 LUFS, TP <= -1.0 dBFS,
             75 Hz highpass, 55 ms lead + 220 ms tail silence padding) encoded to
             48 kHz mono fullband libopus 32 kbps VBR Ogg Opus (.ogg).

Usage:
  1. Start local audio.cpp server on http://127.0.0.1:8202 with Qwen3-TTS-12Hz-1.7B-Base.
  2. Place the 3 VoiceDesign anchor WAVs in `.cache/qwen3-tts/anchors/` (or pass --anchors-dir).
  3. Run:
       python3 scripts/build-tomoko-voices.py --force
       npm run audit:voices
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
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
GUIDE = ROOT / "src/content/tomokoGuide.ts"
OUT_DIR = ROOT / "public/audio/voice"
DEFAULT_ANCHORS_DIR = ROOT / ".cache/qwen3-tts/anchors"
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

ANCHOR_SPECS: dict[str, tuple[str, str, str]] = {
    "ru": (
        "Russian",
        "tomoko_contralto_ru.wav",
        "Три сопоставимые звезды не держат периодических орбит. Крошечное возмущение полностью меняет исход.",
    ),
    "en": (
        "English",
        "tomoko_contralto_en.wav",
        "I am Sophon. Light from the nearest star takes more than four years to reach Earth.",
    ),
    "zh-CN": (
        "Chinese",
        "tomoko_contralto_zh.wav",
        "我是智子。最近恒星的光抵达地球，需要四年多。",
    ),
}

# Phonetic spoken overrides keyed by (act, locale) -> (expected_guide_text, spoken_text).
# All other 20/30 entries are derived verbatim from src/content/tomokoGuide.ts.
# If an overridden greeting changes in tomokoGuide.ts, resolve_spoken_scripts() fails loudly.
SPOKEN_OVERRIDES: dict[tuple[str, str], tuple[str, str]] = {
    (
        "red-coast",
        "ru",
    ): (
        "Сигнал «Красного берега» ушёл через Солнце со скоростью света. До Проксимы Центавра (α Центавра) ему идти больше четырёх лет.",
        "Сигнал Красного берега ушёл через Солнце со скоростью света. До ближайшей звезды, Проксима Центавра, ему идти больше четырёх лет.",
    ),
    (
        "red-coast",
        "en",
    ): (
        "The Red Coast signal left via the Sun at light speed. Reaching Proxima Centauri (α Centauri) still takes over four years.",
        "The Red Coast signal left via the Sun at light speed. Reaching Proxima Centauri still takes over four years.",
    ),
    (
        "red-coast",
        "zh-CN",
    ): (
        "红岸信号借太阳放大后以光速离去，抵达比邻星（半人马座α）仍需四年多。",
        "红岸信号借太阳放大后以光速离去，抵达比邻星仍需四年多。",
    ),
    (
        "dark-forest",
        "ru",
    ): (
        "Перед вами 18 657 реальных звёзд из каталога Gaia DR3. Синяя сфера показывает, куда уже долетели земные радиоволны.",
        "Перед вами восемнадцать тысяч шестьсот пятьдесят семь реальных звёзд из каталога Гайя дэ эр три. Синяя сфера показывает, куда уже долетели земные радиоволны.",
    ),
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
        "ru",
    ): (
        "Вселенная № 647: около одного кубического километра — поля, ручей, скромный сельский дом, искусственное солнце и врата в большой космос. Возвращатели ждут возврата массы.",
        "Вселенная номер шестьсот сорок семь: около одного кубического километра — поля, ручей, скромный сельский дом, искусственное солнце и врата в большой космос. Возвращатели ждут возврата массы.",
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
        "ru",
    ): (
        "Шесть скрытых измерений свёрнуты в многообразие Калаби — Яу. На рубеже эонов время обнуляется и цикл начинается снова.",
        "Шесть скрытых измерений свёрнуты в многообразие Калаби Яу. На рубеже эонов время обнуляется, и цикл начинается снова.",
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
    """Derive spoken scripts from tomokoGuide.ts and fail loudly if any override drifted."""
    guide_greetings = load_guide_greetings()
    spoken: dict[str, dict[str, str]] = {}
    for act in ACTS:
        spoken[act] = {}
        for loc in ("ru", "en", "zh-CN"):
            canonical = guide_greetings[act][loc]
            if (act, loc) in SPOKEN_OVERRIDES:
                expected_guide, spoken_text = SPOKEN_OVERRIDES[(act, loc)]
                if canonical != expected_guide:
                    raise RuntimeError(
                        f"tomokoGuide.ts drifted from SPOKEN_OVERRIDES for {act}/{loc}:\n"
                        f"  guide:    {canonical!r}\n"
                        f"  expected: {expected_guide!r}"
                    )
                spoken[act][loc] = spoken_text
            else:
                spoken[act][loc] = canonical
    return spoken


def resolve_anchor(anchors_dir: pathlib.Path, locale: str) -> tuple[str, pathlib.Path, str]:
    lang_name, filename, ref_text = ANCHOR_SPECS[locale]
    anchor_path = anchors_dir / filename
    if locale == "ru" and not anchor_path.exists():
        raw_ru = anchors_dir / "tomoko_anchor_a_ru.wav"
        if raw_ru.exists():
            ffmpeg = resolve_ffmpeg()
            subprocess.run(
                [ffmpeg, "-y", "-ss", "1.45", "-i", str(raw_ru), "-c:a", "pcm_s16le", str(anchor_path)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
    if not anchor_path.is_file():
        raise FileNotFoundError(
            f"Missing VoiceDesign anchor for {locale}: {anchor_path} "
            f"(pass --anchors-dir or set TOMOKO_ANCHORS_DIR)"
        )
    return lang_name, anchor_path.resolve(), ref_text


def synthesize_qwen3_tts(
    opener: urllib.request.OpenerDirector,
    server_url: str,
    text: str,
    language: str,
    ref_wav: pathlib.Path,
    ref_text: str,
    seed: int,
    out_wav: pathlib.Path,
    max_attempts: int = 3,
) -> None:
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        cur_seed = seed + attempt * 7
        payload = {
            "model": "qwen3_tts",
            "request": {
                "text": text,
                "language": language,
                "voice_ref": str(ref_wav),
                "reference_text": ref_text,
                "seed": cur_seed,
            },
        }
        req = urllib.request.Request(
            server_url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with opener.open(req, timeout=220) as resp:
                res = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_exc = exc
            print(
                f"  [retry {attempt + 1}/{max_attempts}] seed={cur_seed} failed ({exc}); retrying...",
                flush=True,
            )
            continue

        audio_field = res.get("audio", "")
        audio_b64 = audio_field.split(",", 1)[1] if audio_field.startswith("data:") else audio_field
        if not audio_b64:
            last_exc = RuntimeError(f"audio.cpp returned empty audio payload for {language}: {res}")
            continue
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        out_wav.write_bytes(base64.b64decode(audio_b64))
        return
    raise RuntimeError(
        f"audio.cpp server request failed after {max_attempts} attempts at {server_url}: {last_exc}"
    ) from last_exc


def master_clip(ffmpeg: str, in_wav: pathlib.Path, out_ogg: pathlib.Path) -> dict[str, float]:
    """Trim dead edge silence, pad 55 ms lead + 220 ms tail, 2-pass linear -16 LUFS, 48 kHz libopus 32k."""
    trimmed = in_wav.with_suffix(".trim.wav")
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(in_wav),
            "-af",
            (
                "highpass=f=75,"
                "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-52dB:detection=peak,"
                "areverse,"
                "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-52dB:detection=peak,"
                "areverse,"
                "adelay=55|55,apad=pad_dur=0.22"
            ),
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s24le",
            str(trimmed),
        ],
        check=True,
    )

    try:
        r0 = subprocess.run(
            [ffmpeg, "-hide_banner", "-i", str(trimmed), "-af", "ebur128=peak=true", "-f", "null", "-"],
            capture_output=True,
            text=True,
            check=True,
        )
        cur_i = float(re.findall(r"I:\s*([-\d.]+)\s*LUFS", r0.stderr)[-1])
        gain_db = -16.0 - cur_i

        out_ogg.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(trimmed),
                "-af",
                f"volume={gain_db:+.2f}dB,alimiter=limit=0.82:attack=0.5:release=60:level=disabled",
                "-ar",
                "48000",
                "-ac",
                "1",
                "-c:a",
                "libopus",
                "-b:a",
                "32k",
                "-application",
                "audio",
                "-vbr",
                "on",
                "-compression_level",
                "10",
                str(out_ogg),
            ],
            check=True,
        )
    finally:
        trimmed.unlink(missing_ok=True)

    r1 = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", str(out_ogg), "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    summary = r1.stderr.split("Summary:")[-1]
    lufs = float(re.findall(r"I:\s*([-\d.]+)\s*LUFS", summary)[-1])
    lra = float(re.findall(r"LRA:\s*([-\d.]+)\s*LU", summary)[-1])
    tp = float(re.findall(r"Peak:\s*([-\d.]+)\s*dBFS", summary)[-1])
    return {"kb": round(out_ogg.stat().st_size / 1024.0, 2), "lufs": lufs, "lra": lra, "tp": tp}


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Tomoko's 30 Ogg Opus studio voice clips via local audio.cpp Qwen3-TTS.")
    parser.add_argument("--force", action="store_true", help="Overwrite existing .ogg clips")
    parser.add_argument("--only-acts", default="", help="Comma-separated act IDs to render")
    parser.add_argument("--only-lang", choices=("all", "ru", "en", "zh-CN"), default="all")
    parser.add_argument("--server-url", default=DEFAULT_SERVER_URL, help="Local audio.cpp /v1/tasks/run endpoint")
    parser.add_argument(
        "--anchors-dir",
        default=os.environ.get("TOMOKO_ANCHORS_DIR", str(DEFAULT_ANCHORS_DIR)),
        help="Directory containing the 3 Qwen3-TTS VoiceDesign anchor WAV files",
    )
    parser.add_argument("--seed", type=int, default=42, help="Deterministic synthesis seed (default: 42)")
    args = parser.parse_args()

    target_acts = [a.strip() for a in args.only_acts.split(",") if a.strip()] or list(ACTS)
    unknown = [a for a in target_acts if a not in ACTS]
    if unknown:
        raise SystemExit(f"Unknown act IDs: {', '.join(unknown)}")

    locales = ("ru", "en", "zh-CN") if args.only_lang == "all" else (args.only_lang,)
    ffmpeg = resolve_ffmpeg()
    scripts = resolve_spoken_scripts()

    anchors_dir = pathlib.Path(args.anchors_dir)
    resolved_anchors = {loc: resolve_anchor(anchors_dir, loc) for loc in locales}

    # Always bypass system proxy for local loopback audio.cpp server
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    rendered = 0

    with tempfile.TemporaryDirectory(prefix="tomoko-qwen3-tts-") as tmp:
        tmp_path = pathlib.Path(tmp)
        for locale in locales:
            lang_name, ref_wav, ref_text = resolved_anchors[locale]
            for act in target_acts:
                ogg_path = OUT_DIR / locale / f"{act}.ogg"
                if ogg_path.parent.is_dir():
                    for stale in ogg_path.parent.iterdir():
                        if stale.is_file() and stale.stem == act and stale.suffix.lower() == ".mp3":
                            stale.unlink()
                if ogg_path.exists() and not args.force:
                    continue
                t0 = time.monotonic()
                raw_wav = tmp_path / locale / f"{act}.wav"
                synthesize_qwen3_tts(
                    opener=opener,
                    server_url=args.server_url,
                    text=scripts[act][locale],
                    language=lang_name,
                    ref_wav=ref_wav,
                    ref_text=ref_text,
                    seed=args.seed,
                    out_wav=raw_wav,
                )
                metrics = master_clip(ffmpeg, raw_wav, ogg_path)
                rendered += 1
                wall = time.monotonic() - t0
                print(
                    f"[{rendered:2d}] {locale}/{act}.ogg: {wall:.1f}s | {metrics['kb']:.2f} KiB | "
                    f"LUFS={metrics['lufs']:.1f} LRA={metrics['lra']:.1f} TP={metrics['tp']:.1f}",
                    flush=True,
                )

    print(f"[build-tomoko-voices] Done: {rendered} clip(s) rendered into {OUT_DIR.relative_to(ROOT)}", flush=True)


if __name__ == "__main__":
    main()
