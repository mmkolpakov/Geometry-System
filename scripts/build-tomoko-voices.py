#!/usr/bin/env python3
"""Build Tomoko's 30 bundled neural greeting clips with offline MIT-licensed Piper TTS (or optional --engine edge)."""

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GUIDE = ROOT / "src/content/tomokoGuide.ts"
OUT = ROOT / "public/audio/voice"
PIPER_CACHE = ROOT / ".cache/piper-voices"
ACTS = [
    "red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest",
    "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time",
]
EDGE_VOICES = {"ru": "ru-RU-SvetlanaNeural", "en": "en-GB-SoniaNeural", "zh-CN": "zh-CN-XiaoxiaoNeural"}
PIPER_VOICES = {
    "ru": {
        "name": "ru_RU-irina-medium",
        "path": "ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx",
        "license": "MIT (rhasspy/piper-voices)",
        "length_scale": "1.04",
    },
    "en": {
        "name": "en_GB-alba-medium",
        "path": "en/en_GB/alba/medium/en_GB-alba-medium.onnx",
        "license": "MIT / CC-BY-4.0 (rhasspy/piper-voices)",
        "length_scale": "1.02",
    },
    "zh-CN": {
        "name": "zh_CN-huayan-medium",
        "path": "zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx",
        "license": "MIT (rhasspy/piper-voices)",
        "length_scale": "1.04",
    },
}
HF_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main"
UA = {"User-Agent": "EphemerisObservatory/33.18 (Piper-Offline-TTS)"}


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
        for locale in EDGE_VOICES:
            match = re.search(rf'^\s*"?{re.escape(locale)}"?:\s*"((?:\\.|[^"\\])*)"', greeting.group(1), re.M)
            if not match:
                raise RuntimeError(f"missing {locale} greeting for {act}")
            result[act][locale] = match.group(1).replace(r'\"', '"').replace(r'\\', '\\')
    return result


def run(*args, input_text=None):
    subprocess.run(
        args,
        check=True,
        cwd=ROOT,
        input=input_text.encode("utf-8") if input_text is not None else None,
    )


def ensure_piper_models():
    PIPER_CACHE.mkdir(parents=True, exist_ok=True)
    manifest = {"engine": "piper-tts", "source": "https://huggingface.co/rhasspy/piper-voices", "voices": {}}
    paths = {}
    for locale, cfg in PIPER_VOICES.items():
        onnx_dst = PIPER_CACHE / f"{cfg['name']}.onnx"
        json_dst = PIPER_CACHE / f"{cfg['name']}.onnx.json"
        for rel, dst in ((cfg["path"], onnx_dst), (cfg["path"] + ".json", json_dst)):
            if not dst.exists() or dst.stat().st_size < 1024:
                url = f"{HF_BASE}/{rel}"
                print(f"[piper] downloading {rel} ...")
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=120) as resp:
                    dst.write_bytes(resp.read())
        sha = hashlib.sha256(onnx_dst.read_bytes()).hexdigest()[:16]
        manifest["voices"][locale] = {
            "name": cfg["name"],
            "license": cfg["license"],
            "url": f"{HF_BASE}/{cfg['path']}",
            "sha256": sha,
            "bytes": onnx_dst.stat().st_size,
        }
        paths[locale] = (onnx_dst, json_dst, cfg["length_scale"])
    (PIPER_CACHE / "MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return paths


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", choices=("piper", "edge"), default="piper")
    parser.add_argument("--force", action="store_true", help="Overwrite existing clips")
    args = parser.parse_args()

    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is required")

    piper_models = ensure_piper_models() if args.engine == "piper" else None

    with tempfile.TemporaryDirectory(prefix="tomoko-voices-") as tmp:
        tmp_path = Path(tmp)
        for act, texts in greetings().items():
            for locale in ("ru", "en", "zh-CN"):
                target = OUT / locale / f"{act}.mp3"
                target.parent.mkdir(parents=True, exist_ok=True)
                if not args.force and target.exists() and target.stat().st_size > 4096:
                    print(f"[tomoko] skip existing {target.relative_to(ROOT)} ({target.stat().st_size} bytes)")
                    continue
                spoken = texts[locale].replace(" — ", ", ").replace("—", ", ")
                if args.engine == "piper":
                    raw = tmp_path / f"{locale}-{act}.wav"
                    onnx_path, cfg_path, lscale = piper_models[locale]
                    run(
                        "uvx", "--from", "piper-tts", "piper",
                        "-m", str(onnx_path),
                        "-c", str(cfg_path),
                        "--length-scale", lscale,
                        "-f", str(raw),
                        input_text=spoken + "\n",
                    )
                else:
                    raw = tmp_path / f"{locale}-{act}.mp3"
                    voice = EDGE_VOICES[locale]
                    for attempt in range(1, 5):
                        try:
                            run("uvx", "--from", "edge-tts", "edge-tts", "--voice", voice, "--text", spoken, "--write-media", str(raw))
                            break
                        except subprocess.CalledProcessError:
                            if attempt == 4:
                                raise
                            time.sleep(1.8 * attempt)
                run(
                    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-i", str(raw),
                    "-af", "highpass=f=80,loudnorm=I=-16:TP=-2.5:LRA=7,alimiter=limit=0.75:level=disabled:attack=3:release=40",
                    "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "24k",
                    str(target),
                )
                print(f"[tomoko:{args.engine}] {target.relative_to(ROOT)} {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
