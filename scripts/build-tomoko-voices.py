#!/usr/bin/env python3
"""
Build Tomoko's 30 bundled neural voice clips with license-clean offline studio TTS:
  - RU:    Silero TTS v5_6_ru (MIT, 48 kHz, speaker 'baya') with frozen explicit '+' stress markup
           (stress marker placed BEFORE the stressed vowel) and spelled-out numerals/acronyms.
  - EN:    Quanteex qwen3-tts ('harriet') when QUANTEEX_API_KEY is set, otherwise Kokoro-82M.
  - ZH-CN: Quanteex qwen3-tts ('fiona') when QUANTEEX_API_KEY is set, otherwise Kokoro-82M.

Usage:
  uv run --with "torch" --with "soundfile" --with "omegaconf" \
         --with "kokoro-onnx" --with "misaki[zh]" \
         python3 scripts/build-tomoko-voices.py --force
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GUIDE = ROOT / "src/content/tomokoGuide.ts"
OUT = ROOT / "public/audio/voice"
SILERO_CACHE = ROOT / ".cache/silero-voices"
KOKORO_CACHE = ROOT / ".cache/kokoro-voices"

ACTS = [
    "red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest",
    "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time",
]

SILERO_URL = "https://models.silero.ai/models/tts/ru/v5_6_ru.pt"
KOKORO_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
UA = {"User-Agent": "EphemerisObservatory/33.22 (Studio-Offline-TTS)"}
QUANTEEX_SPEECH_URL = "https://api.quanteex.com/v1/audio/speech"

# Frozen Russian voice scripts for Silero v5_6_ru (native neural stress + explicit '+' ONLY on rare/sci-fi/book terms).
# All numerals and Latin acronyms are spelled out phonetically so Silero v5_6_ru speaks naturally without stumbles.
RU_STRESSED_GREETINGS: dict[str, str] = {
    "red-coast": (
        "Сигнал Красного берега ушёл через Солнце со скоростью света. "
        "До Альфы Центавра ему идти больше четырёх лет."
    ),
    "three-suns": (
        "Три сопоставимые звезды не держат периодических орбит. "
        "Крошечное возмущение полностью меняет исход."
    ),
    "surface-sky": (
        "Внизу — пустыня Трисол+яриса и колоннада м+аятников. "
        "Когда светила выстраиваются в ряд, начинается Эра Хаоса."
    ),
    "droplet-qcd": (
        "Три с половиной метра зеркальной оболочки сильного взаимодействия "
        "против двух тысяч кораблей земного флота."
    ),
    "dark-forest": (
        "Перед вами восемнадцать тысяч шестьсот пятьдесят семь реальных звёзд "
        "из каталога Г+айя, дэ, эр, три. "
        "Синяя сфера показывает, куда уже долетели земные радиоволны."
    ),
    "photoid-time": (
        "Крупица массы на релятив+истской скорости несёт энергию взрыва звезд+ы. "
        "Рядом с горизонтом чёрной дыры время почти замирает."
    ),
    "geometry-cosmos": (
        "Геометрия пространства задаёт судьбу Вселенной и предел скорости света. "
        "След двигателя кривизн+ы снижает этот предел навсегда."
    ),
    "dimensions": (
        "Для наблюдателя в четвёртом измерении закрытый сейф открыт насквозь. "
        "Двумерная фольга сворачивает объём в плоскую картину."
    ),
    "pocket-universe": (
        "Вселенная номер шестьсот сорок семь: около одного кубического километра — "
        "поля, ручей, скромный сельский дом, искусственное солнце и врата в большой космос. "
        "Возвращ+атели ждут возврата массы."
    ),
    "redemption-time": (
        "Шесть скрытых измерений свёрнуты в многообразие Кал+аби Яу. "
        "На рубеже э-о+нов время обнуляется, и цикл начинается снова."
    ),
}

EN_SPOKEN_OVERRIDES: dict[str, str] = {
    "dark-forest": (
        "Around you are eighteen thousand six hundred fifty seven real stars from Gaia D R 3. "
        "The blue shell marks how far Earth's radio broadcasts have reached."
    ),
    "pocket-universe": (
        "Universe six forty seven: roughly one cubic kilometer, farmland, brook, modest rural farmhouse, "
        "miniature sun, and a door back to the Great Universe. The Returners await the mass."
    ),
    "redemption-time": (
        "Six hidden dimensions fold into a Calabi Yau manifold. "
        "At the aeon boundary, conformal time resets the cycle."
    ),
}

ZH_SPOKEN_OVERRIDES: dict[str, str] = {
    "dark-forest": "眼前是盖亚第三版星表的一万八千六百五十七颗真实恒星，蓝色球壳标出地球无线电波的传播边界。",
    "pocket-universe": "六百四十七号小宇宙：约一立方公里，农田、小溪、乡间农舍、微型太阳与通往大宇宙的门。归零者正等待质量归还。",
}


def read_guide_greetings() -> dict[str, dict[str, str]]:
    source = GUIDE.read_text(encoding="utf-8")
    result: dict[str, dict[str, str]] = {}
    for act in ACTS:
        block_match = re.search(
            rf'^  "?{re.escape(act)}"?: \{{(.*?)(?=^  "?[a-z0-9-]+"?: \{{|^\}};)',
            source,
            re.M | re.S,
        )
        if not block_match:
            raise RuntimeError(f"missing guide block for {act}")
        greeting = re.search(r"greeting:\s*\{(.*?)(?=\n\s*\},\n\s*hints:)", block_match.group(1), re.S)
        if not greeting:
            raise RuntimeError(f"missing greeting for {act}")
        result[act] = {}
        for locale in ("ru", "en", "zh-CN"):
            match = re.search(rf'^\s*"?{re.escape(locale)}"?:\s*"((?:\\.|[^"\\])*)"', greeting.group(1), re.M)
            if not match:
                raise RuntimeError(f"missing {locale} greeting for {act}")
            result[act][locale] = match.group(1).replace(r'\"', '"').replace(r"\\", "\\")
    return result


def download_if_missing(url: str, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists() or dst.stat().st_size < 1024:
        print(f"[download] {url} -> {dst.name}")
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=180) as resp:
            dst.write_bytes(resp.read())
    return dst


def split_ru_sentences(text: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p.strip()]
    return parts or [text.strip()]


def encode_mp3(raw_wav: Path, target_mp3: Path, audio_eq: str = "") -> None:
    target_mp3.parent.mkdir(parents=True, exist_ok=True)
    warm_eq = f"{audio_eq}," if audio_eq else ""
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(raw_wav),
            "-af",
            warm_eq + "highpass=f=75,acompressor=threshold=-20dB:ratio=2.4:attack=12:release=160,"
            "loudnorm=I=-16:TP=-2.0:LRA=7,alimiter=limit=0.78:level=disabled:attack=3:release=40,"
            "silenceremove=start_periods=1:start_duration=0.03:start_threshold=-52dB,"
            "areverse,silenceremove=start_periods=1:start_duration=0.08:start_threshold=-58dB,areverse,"
            "apad=pad_dur=0.22",
            "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "24k",
            str(target_mp3),
        ],
        check=True,
        cwd=ROOT,
    )


def synthesize_quanteex(text: str, voice: str, target_wav: Path, api_key: str) -> bool:
    if not api_key:
        return False
    payload = json.dumps(
        {
            "model": "qwen3-tts",
            "voice": voice,
            "input": text,
            "response_format": "wav",
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        QUANTEEX_SPEECH_URL,
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            **UA,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            target_wav.write_bytes(resp.read())
        return target_wav.stat().st_size > 44
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
        print(f"[quanteex:fallback] {voice} unavailable ({type(exc).__name__}), using Kokoro")
        return False


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", choices=("studio",), default="studio")
    parser.add_argument("--force", action="store_true", help="Overwrite existing clips")
    parser.add_argument("--only-acts", default="", help="Comma-separated act IDs to render")
    parser.add_argument("--only-lang", choices=("all", "ru", "en", "zh-CN"), default="all")
    args = parser.parse_args()

    target_acts = [a.strip() for a in args.only_acts.split(",") if a.strip()] or list(ACTS)
    want_ru = args.only_lang in ("all", "ru")
    want_en = args.only_lang in ("all", "en")
    want_zh = args.only_lang in ("all", "zh-CN")

    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg is required")

    import numpy as np
    import soundfile as sf
    torch = None
    kokoro = None
    g2p_zh = None
    if want_ru:
        import torch as _torch
        torch = _torch
        torch.set_num_threads(2)
        torch.manual_seed(1337)
    if want_en or want_zh:
        from kokoro_onnx import Kokoro
    if want_zh:
        from misaki import zh as misaki_zh

    silero_pt = download_if_missing(SILERO_URL, SILERO_CACHE / "v5_6_ru.pt") if want_ru else (SILERO_CACHE / "v5_6_ru.pt")
    kokoro_onnx = download_if_missing(f"{KOKORO_BASE}/kokoro-v1.0.onnx", KOKORO_CACHE / "kokoro-v1.0.onnx") if (want_en or want_zh) else None
    kokoro_voices = download_if_missing(f"{KOKORO_BASE}/voices-v1.0.bin", KOKORO_CACHE / "voices-v1.0.bin") if (want_en or want_zh) else None

    if want_ru and (want_en or want_zh):
        manifest = {
            "engine": "silero-v5_6_ru + optional quanteex-qwen3-tts + kokoro-82m-onnx fallback",
            "voices": {
                "ru": {
                    "engine": "Silero TTS v5_6_ru",
                    "speaker": "baya",
                    "license": "MIT (snakers4/silero-models)",
                    "sha256": hashlib.sha256(silero_pt.read_bytes()).hexdigest()[:16],
                },
                "en": {
                    "engine": "Quanteex qwen3-tts or Kokoro-82M v1.0 ONNX fallback",
                    "speaker": "harriet / bf_emma",
                    "license": "Apache-2.0 (hexgrad/Kokoro-82M) + MIT (kokoro-onnx)",
                    "sha256": hashlib.sha256(kokoro_onnx.read_bytes()).hexdigest()[:16],
                },
                "zh-CN": {
                    "engine": "Quanteex qwen3-tts or Kokoro-82M v1.0 ONNX + misaki ZHG2P fallback",
                    "speaker": "fiona / zf_xiaoxiao",
                    "license": "Apache-2.0 (hexgrad/Kokoro-82M) + Apache-2.0 (misaki)",
                    "sha256": hashlib.sha256(kokoro_voices.read_bytes()).hexdigest()[:16],
                },
            },
        }
        (SILERO_CACHE / "MANIFEST.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    silero_model = torch.package.PackageImporter(str(silero_pt)).load_pickle("tts_models", "model") if want_ru and torch is not None else None
    if silero_model is not None and torch is not None:
        silero_model.to(torch.device("cpu"))

    if want_en or want_zh:
        kokoro = Kokoro(str(kokoro_onnx), str(kokoro_voices))
    if want_zh:
        g2p_zh = misaki_zh.ZHG2P()

    guide_texts = read_guide_greetings()
    pause_ru = np.zeros(int(48000 * 0.42), dtype=np.float32)
    ru_warm_eq = "bass=g=2.5:f=190,treble=g=-2.5:f=5800"
    quanteex_api_key = os.environ.get("QUANTEEX_API_KEY", "").strip()

    with tempfile.TemporaryDirectory(prefix="tomoko-studio-") as tmp:
        tmp_path = Path(tmp)
        for act in target_acts:
            # 1. Russian (Silero v5_6_ru, baya, 48 kHz, SSML prosody and 420 ms sentence breaks)
            ru_mp3 = OUT / "ru" / f"{act}.mp3"
            if want_ru and (args.force or not ru_mp3.exists()):
                ru_text = RU_STRESSED_GREETINGS[act]
                chunks = split_ru_sentences(ru_text)
                waves = []
                for idx, chunk in enumerate(chunks):
                    wav_t = silero_model.apply_tts(
                        ssml_text=f'<speak><prosody rate="86%" pitch="low">{chunk}</prosody></speak>',
                        speaker="baya",
                        sample_rate=48000,
                        put_accent=True,
                        put_yo=True,
                        put_stress_homo=True,
                        put_yo_homo=True,
                    )
                    waves.append(wav_t.numpy().astype(np.float32))
                    if idx + 1 < len(chunks):
                        waves.append(pause_ru)
                raw = tmp_path / f"ru-{act}.wav"
                sf.write(str(raw), np.concatenate(waves), 48000)
                encode_mp3(raw, ru_mp3, ru_warm_eq)
                print(f"[ru:silero-v5_6] {ru_mp3.relative_to(ROOT)} {ru_mp3.stat().st_size} B")

            # 2. English (optional Quanteex qwen3-tts harriet, Kokoro-82M fallback)
            en_mp3 = OUT / "en" / f"{act}.mp3"
            if want_en and (args.force or not en_mp3.exists()):
                en_text = EN_SPOKEN_OVERRIDES.get(act, guide_texts[act]["en"]).replace(" — ", ", ").replace("—", ", ")
                raw = tmp_path / f"en-{act}.wav"
                used_quanteex = synthesize_quanteex(en_text, "harriet", raw, quanteex_api_key)
                if not used_quanteex:
                    samples, sr = kokoro.create(en_text, voice="bf_emma", speed=0.95, lang="en-gb")
                    sf.write(str(raw), samples, sr)
                encode_mp3(raw, en_mp3)
                engine = "quanteex-qwen3-tts" if used_quanteex else "kokoro-82m"
                print(f"[en:{engine}] {en_mp3.relative_to(ROOT)} {en_mp3.stat().st_size} B")

            # 3. Chinese (optional Quanteex qwen3-tts fiona, Kokoro-82M + misaki fallback)
            zh_mp3 = OUT / "zh-CN" / f"{act}.mp3"
            if want_zh and (args.force or not zh_mp3.exists()):
                zh_text = ZH_SPOKEN_OVERRIDES.get(act, guide_texts[act]["zh-CN"]).replace("——", "，")
                raw = tmp_path / f"zh-{act}.wav"
                used_quanteex = synthesize_quanteex(zh_text, "fiona", raw, quanteex_api_key)
                if not used_quanteex:
                    ph_zh, _ = g2p_zh(zh_text)
                    samples, sr = kokoro.create(ph_zh, voice="zf_xiaoxiao", speed=0.94, is_phonemes=True)
                    sf.write(str(raw), samples, sr)
                encode_mp3(raw, zh_mp3)
                engine = "quanteex-qwen3-tts" if used_quanteex else "kokoro-82m"
                print(f"[zh:{engine}] {zh_mp3.relative_to(ROOT)} {zh_mp3.stat().st_size} B")


if __name__ == "__main__":
    main()
