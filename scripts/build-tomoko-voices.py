#!/usr/bin/env python3
"""Build Tomoko's bundled greeting clips with edge-tts and compact MP3 mastering."""

import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GUIDE = ROOT / "src/content/tomokoGuide.ts"
OUT = ROOT / "public/audio/voice"
ACTS = ["red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest", "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time"]
VOICES = {"ru": "ru-RU-SvetlanaNeural", "en": "en-GB-SoniaNeural", "zh-CN": "zh-CN-XiaoxiaoNeural"}


def greetings():
    source = GUIDE.read_text(encoding="utf-8")
    result = {}
    for act in ACTS:
        block_match = re.search(rf'^  "?{re.escape(act)}"?: \{{(.*?)(?=^  "?[a-z0-9-]+"?: \{{|^\}};)', source, re.M | re.S)
        if not block_match:
            raise RuntimeError(f"missing guide block for {act}")
        block = block_match.group(1)
        greeting = re.search(r"greeting:\s*\{(.*?)(?=\n\s*\},\n\s*hints:)", block, re.S)
        if not greeting:
            raise RuntimeError(f"missing greeting for {act}")
        result[act] = {}
        for locale in VOICES:
            match = re.search(rf'^\s*"?{re.escape(locale)}"?:\s*"((?:\\.|[^"\\])*)"', greeting.group(1), re.M)
            if not match:
                raise RuntimeError(f"missing {locale} greeting for {act}")
            result[act][locale] = match.group(1).replace(r'\"', '"').replace(r'\\', '\\')
    return result


def run(*args):
    subprocess.run(args, check=True, cwd=ROOT)


def main():
    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is required")
    with tempfile.TemporaryDirectory(prefix="tomoko-voices-") as tmp:
        tmp_path = Path(tmp)
        for act, texts in greetings().items():
            for locale, voice in VOICES.items():
                raw = tmp_path / f"{locale}-{act}.mp3"
                target = OUT / locale / f"{act}.mp3"
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists() and target.stat().st_size > 4096:
                    print(f"[tomoko] skip existing {target.relative_to(ROOT)} ({target.stat().st_size} bytes)")
                    continue
                spoken = texts[locale].replace(" — ", "-").replace("—", ", ")
                for attempt in range(1, 5):
                    try:
                        run("uvx", "--from", "edge-tts", "edge-tts", "--voice", voice, "--text", spoken, "--write-media", str(raw))
                        break
                    except subprocess.CalledProcessError:
                        if attempt == 4:
                            raise
                        time.sleep(1.8 * attempt)
                run("ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw), "-af", "loudnorm=I=-16:TP=-1.5:LRA=7", "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "24k", str(target))
                print(f"[tomoko] {target.relative_to(ROOT)} {target.stat().st_size} bytes")
                time.sleep(0.35)


if __name__ == "__main__":
    main()
