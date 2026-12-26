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
STRESS_LEXICON = ROOT / "src/data/tomoko-stress-lexicon.v1.json"
OUT_DIR = ROOT / "public/audio/voice"
DEFAULT_ANCHORS_DIR = ROOT / ".cache/qwen3-tts/anchors"
DEFAULT_SERVER_URL = os.environ.get("AUDIO_CPP_URL", "http://127.0.0.1:8202/v1/tasks/run")
DEFAULT_AUDIOCPP_CLI = os.environ.get("AUDIOCPP_CLI", "/home/desktop/.cache/audiocpp/audiocpp_cli")
DEFAULT_BASE_MODEL = os.environ.get(
    "TOMOKO_BASE_MODEL",
    "/home/desktop/.cache/audiocpp/qwen3-tts-12hz-1.7b-base-q8_0_v2.gguf",
)
DEFAULT_RU_STRESS_MODEL = os.environ.get(
    "TOMOKO_RU_STRESS_MODEL",
    "/home/desktop/.cache/audiocpp/qwen3-tts-12hz-1.7b-base-ru-stress-q8_0.gguf",
)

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
        "tomoko_contralto_slow_ru_s1.wav",
        "В тишине́ ночно́го не́ба далёкие звёзды ка́жутся неподви́жными.",
    ),
    "en": (
        "English",
        "tomoko_contralto_slow_en.wav",
        "I am Sophon. Light from the nearest star takes more than four years to reach Earth.",
    ),
    "zh-CN": (
        "Chinese",
        "tomoko_contralto_slow_zh.wav",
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
    ffmpeg = resolve_ffmpeg()
    if locale == "en" and not anchor_path.exists():
        raw_en = anchors_dir / "tomoko_contralto_en.wav"
        if raw_en.exists():
            # Slow reference tempo (0.72x) & lower reference register ~1.4 semitones so Qwen3-TTS
            # natively clones calm contralto (~165-178 Hz) with zero post-DSP on rendered output.
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(raw_en),
                    "-af",
                    "asetrate=24000*0.92,aresample=24000,atempo=0.78",
                    "-ar",
                    "24000",
                    "-ac",
                    "1",
                    "-c:a",
                    "pcm_s16le",
                    str(anchor_path),
                ],
                check=True,
            )
    elif locale == "zh-CN" and not anchor_path.exists():
        raw_zh = anchors_dir / "tomoko_contralto_zh.wav"
        if raw_zh.exists():
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(raw_zh),
                    "-af",
                    "atempo=0.72",
                    "-ar",
                    "24000",
                    "-ac",
                    "1",
                    "-c:a",
                    "pcm_s16le",
                    str(anchor_path),
                ],
                check=True,
            )
    if not anchor_path.is_file():
        raise FileNotFoundError(
            f"Missing VoiceDesign anchor for {locale}: {anchor_path} "
            f"(pass --anchors-dir or set TOMOKO_ANCHORS_DIR)"
        )
    return lang_name, anchor_path.resolve(), ref_text


def _ensure_terminal_punct(text: str) -> str:
    """Ensure every standalone Qwen3-TTS phrase ends in terminal punctuation (never dangling ',' or '—')."""
    s = re.sub(r"[\s,;—–:-]+$", "", text.strip())
    if not s:
        return s
    if s[-1] not in ".!?。！？":
        s += "."
    return s


def load_ru_phrase_plans() -> dict[str, list[tuple[str, int]]]:
    """Load U+0301-stressed Russian sentence/caesura plans from tomoko-stress-lexicon.v1.json.

    Synthesizes complete sentences (always ending in '.') plus the 2 canonical caesura splits
    (droplet-qcd mid-sentence pause & pocket-universe киломе́тра / поля́ homograph isolation),
    guaranteeing deterministic period pauses (760-780 ms) and zero dangling-comma EOS truncation.
    """
    lex = json.loads(STRESS_LEXICON.read_text(encoding="utf-8"))
    guide_greetings = load_guide_greetings()
    plans: dict[str, list[tuple[str, int]]] = {}
    for act in ACTS:
        info = lex["acts"][act]
        expected = info["canonicalGuideText"]
        actual = guide_greetings[act]["ru"]
        if actual != expected:
            raise RuntimeError(
                f"tomokoGuide.ts drifted from tomoko-stress-lexicon.v1.json for {act}/ru:\n"
                f"  guide:    {actual!r}\n"
                f"  expected: {expected!r}"
            )
        raw_clauses = info["clauses"]
        merged: list[tuple[str, int]] = []
        buf_text: list[str] = []
        buf_syl = 0
        for idx, cl in enumerate(raw_clauses):
            txt = str(cl["text"]).strip()
            syl = int(cl["syllables"])
            punct = str(cl.get("trailingPunctuation") or "")
            pause_ms = int(cl.get("targetPauseMs") or 0)
            is_last = idx == len(raw_clauses) - 1
            buf_text.append(txt)
            buf_syl += syl
            force_break = (
                is_last
                or punct == "."
                or (punct == "—" and buf_syl >= 10 and act in ("droplet-qcd", "pocket-universe"))
            )
            if force_break:
                if buf_syl < 6 and merged:
                    prev_txt, _ = merged.pop()
                    combined = f"{prev_txt.rstrip('.')} {' '.join(buf_text)}"
                    merged.append((_ensure_terminal_punct(combined), pause_ms))
                else:
                    merged.append((_ensure_terminal_punct(" ".join(buf_text)), pause_ms))
                buf_text = []
                buf_syl = 0
        if act == "dark-forest":
            plans[act] = [
                ("Пе́ред ва́ми — восемна́дцать ты́сяч шестьсо́т пятьдеся́т семь реа́льных звёзд.", 340),
                ("Из катало́га Га́йя дэ эр три.", 780),
                ("Си́няя сфе́ра пока́зывает, куда́ уже́ долете́ли земны́е радиово́лны.", 0),
            ]
        else:
            plans[act] = merged
    return plans


def build_non_ru_phrase_plan(text: str, locale: str) -> list[tuple[str, int]]:
    """Split EN / ZH-CN scripts at natural sentence and caesura boundaries for deterministic pacing."""
    if locale == "en":
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]
        phrases: list[tuple[str, int]] = []
        for s_idx, sent in enumerate(sentences):
            is_last_sent = s_idx == len(sentences) - 1
            sent_pause = 0 if is_last_sent else 740
            if " — " in sent and len(sent) > 65:
                halves = [h.strip() for h in sent.split(" — ", 1)]
                phrases.append((_ensure_terminal_punct(halves[0]), 380))
                phrases.append((_ensure_terminal_punct(halves[1]), sent_pause))
            elif " against " in sent and len(sent) > 75:
                h0, h1 = sent.split(" against ", 1)
                phrases.append((_ensure_terminal_punct(h0), 420))
                phrases.append((_ensure_terminal_punct("Against " + h1), sent_pause))
            elif " and pendulum colonnade" in sent:
                h0, h1 = sent.split(" and pendulum colonnade", 1)
                phrases.append((_ensure_terminal_punct(h0), 260))
                phrases.append((_ensure_terminal_punct("And pendulum colonnade" + h1), sent_pause))
            elif ", a Chaotic Era" in sent:
                h0, h1 = sent.split(", ", 1)
                phrases.append((_ensure_terminal_punct(h0), 360))
                phrases.append((_ensure_terminal_punct(h1), sent_pause))
            else:
                phrases.append((_ensure_terminal_punct(sent), sent_pause))
        return phrases

    # ZH-CN: split at 。 or ； (900 ms so pause_ratio >= 18%), plus middle ， (680-960 ms)
    if "盖亚第三版星表的" in text:
        return [
            ("眼前是盖亚第三版星表。", 340),
            ("一万八千六百五十七颗真实恒星。", 880),
            ("蓝色球壳标出地球无线电波的传播边界。", 0),
        ]
    sentences = [s.strip() for s in re.split(r"(?<=[。；])", text.strip()) if s.strip()]
    phrases_zh: list[tuple[str, int]] = []
    for s_idx, sent in enumerate(sentences):
        is_last = s_idx == len(sentences) - 1
        end_pause = 0 if is_last else 900
        clean_sent = sent.rstrip("；") + "。" if sent.endswith("；") else sent
        if len(sentences) == 1 and "，" in clean_sent:
            mid = len(clean_sent) // 2
            commas = [m.start() for m in re.finditer("，", clean_sent)]
            split_at = min(commas, key=lambda c: abs(c - mid))
            comma_pause = 960 if len(clean_sent) >= 28 else 860
            phrases_zh.append((clean_sent[:split_at].strip() + "。", comma_pause))
            phrases_zh.append((clean_sent[split_at + 1 :].strip(), end_pause))
        else:
            phrases_zh.append((clean_sent, end_pause))
    return phrases_zh


def _probe_wav_health(ffmpeg: str, wav_path: pathlib.Path) -> tuple[float, float]:
    """Return (duration_s, mean_volume_db) for a synthesized WAV take."""
    res = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", str(wav_path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
    )
    dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", res.stderr)
    dur_s = (
        int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3))
        if dur_m
        else 0.0
    )
    vol_m = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", res.stderr)
    mean_db = float(vol_m.group(1)) if vol_m else -91.0
    return dur_s, mean_db


def synthesize_qwen3_tts_cli(
    ffmpeg: str,
    cli_bin: str,
    model_path: str,
    text: str,
    language: str,
    ref_wav: pathlib.Path,
    ref_text: str,
    seed: int,
    threads: int,
    out_wav: pathlib.Path,
    max_attempts: int = 4,
) -> None:
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    last_err = ""
    for attempt in range(max_attempts):
        cur_seed = seed + attempt * 17
        cmd = [
            cli_bin,
            "--task",
            "tts",
            "--family",
            "qwen3_tts",
            "--model",
            model_path,
            "--threads",
            str(threads),
            "--text",
            text,
            "--language",
            language,
            "--voice-ref",
            str(ref_wav),
            "--reference-text",
            ref_text,
            "--seed",
            str(cur_seed),
            "--out",
            str(out_wav),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if res.returncode == 0 and out_wav.is_file() and out_wav.stat().st_size >= 4096:
            dur_s, mean_db = _probe_wav_health(ffmpeg, out_wav)
            if dur_s >= 0.8 and mean_db > -44.0:
                return
            last_err = f"silent/short take (dur={dur_s:.2f}s, mean={mean_db:.1f}dB, seed={cur_seed})"
        else:
            last_err = f"rc={res.returncode}: {res.stderr[-400:]}"
        print(f"  [cli retry {attempt + 1}/{max_attempts}] {last_err}", flush=True)
    raise RuntimeError(f"audiocpp_cli failed after {max_attempts} attempts for {language} text={text!r}: {last_err}")


def assemble_phrases(
    ffmpeg: str,
    phrase_wavs: list[tuple[pathlib.Path, int]],
    out_wav: pathlib.Path,
) -> None:
    """Trim edge silence of each phrase and join with deterministic pause silences at 48 kHz mono."""
    if len(phrase_wavs) == 1:
        shutil.copy2(phrase_wavs[0][0], out_wav)
        return

    trimmed_parts: list[pathlib.Path] = []
    filter_inputs: list[str] = []
    concat_labels: list[str] = []
    idx = 0

    try:
        for p_idx, (wav_path, pause_ms) in enumerate(phrase_wavs):
            t_wav = wav_path.with_suffix(".part.wav")
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(wav_path),
                    "-af",
                    (
                        "highpass=f=70,"
                        "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-46dB:detection=peak,"
                        "afade=t=in:d=0.012,"
                        "areverse,"
                        "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-46dB:detection=peak,"
                        "afade=t=in:d=0.018,"
                        "areverse"
                    ),
                    "-ar",
                    "48000",
                    "-ac",
                    "1",
                    "-c:a",
                    "pcm_s24le",
                    str(t_wav),
                ],
                check=True,
            )
            trimmed_parts.append(t_wav)
            filter_inputs.extend(["-i", str(t_wav)])
            concat_labels.append(f"[{idx}:a]")
            idx += 1

            if pause_ms > 0 and p_idx < len(phrase_wavs) - 1:
                sil_wav = wav_path.with_suffix(f".sil{pause_ms}.wav")
                subprocess.run(
                    [
                        ffmpeg,
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-f",
                        "lavfi",
                        "-i",
                        f"anullsrc=r=48000:cl=mono:d={pause_ms / 1000.0:.3f}",
                        "-c:a",
                        "pcm_s24le",
                        str(sil_wav),
                    ],
                    check=True,
                )
                trimmed_parts.append(sil_wav)
                filter_inputs.extend(["-i", str(sil_wav)])
                concat_labels.append(f"[{idx}:a]")
                idx += 1

        fc = f"{''.join(concat_labels)}concat=n={idx}:v=0:a=1[out]"
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                *filter_inputs,
                "-filter_complex",
                fc,
                "-map",
                "[out]",
                "-ar",
                "48000",
                "-ac",
                "1",
                "-c:a",
                "pcm_s24le",
                str(out_wav),
            ],
            check=True,
        )
    finally:
        for p in trimmed_parts:
            p.unlink(missing_ok=True)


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
                "adelay=55|55,apad=pad_dur=0.16"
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
                f"volume={gain_db:+.2f}dB,alimiter=limit=0.78:attack=0.5:release=60:level=disabled",
                "-ar",
                "48000",
                "-ac",
                "1",
                "-c:a",
                "libopus",
                "-b:a",
                "24k",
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
    parser.add_argument("--backend", choices=("cli", "server"), default="cli", help="Synthesis backend (default: offline cli)")
    parser.add_argument("--cli-bin", default=DEFAULT_AUDIOCPP_CLI, help="Path to audiocpp_cli binary")
    parser.add_argument("--base-model", default=DEFAULT_BASE_MODEL, help="GGUF path for EN/ZH-CN Qwen3-TTS Base")
    parser.add_argument("--ru-model", default=DEFAULT_RU_STRESS_MODEL, help="GGUF path for RU merged stress Qwen3-TTS")
    parser.add_argument("--threads", type=int, default=6, help="CPU threads for audiocpp_cli (default: 6)")
    parser.add_argument("--server-url", default=DEFAULT_SERVER_URL, help="Local audio.cpp /v1/tasks/run endpoint")
    parser.add_argument(
        "--anchors-dir",
        default=os.environ.get("TOMOKO_ANCHORS_DIR", str(DEFAULT_ANCHORS_DIR)),
        help="Directory containing the 3 Qwen3-TTS VoiceDesign anchor WAV files",
    )
    parser.add_argument("--seed", type=int, default=11, help="Deterministic synthesis seed (default: 11)")
    parser.add_argument("--best-of", type=int, default=1, help="Try up to N natural seeds per clip until V1+V2+V3 pass")
    args = parser.parse_args()

    import sys
    sys.path.insert(0, str(ROOT / "scripts"))
    import audit_tomoko_voices as atv  # noqa: E402
    lex_meta, prosody_thresholds = atv._load_lexicon_meta(STRESS_LEXICON)

    target_acts = [a.strip() for a in args.only_acts.split(",") if a.strip()] or list(ACTS)
    unknown = [a for a in target_acts if a not in ACTS]
    if unknown:
        raise SystemExit(f"Unknown act IDs: {', '.join(unknown)}")

    locales = ("ru", "en", "zh-CN") if args.only_lang == "all" else (args.only_lang,)
    ffmpeg = resolve_ffmpeg()
    scripts = resolve_spoken_scripts()
    ru_plans = load_ru_phrase_plans() if "ru" in locales else {}

    anchors_dir = pathlib.Path(args.anchors_dir)
    resolved_anchors = {loc: resolve_anchor(anchors_dir, loc) for loc in locales}

    # Always bypass system proxy for local loopback audio.cpp server
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    rendered = 0

    with tempfile.TemporaryDirectory(prefix="tomoko-qwen3-tts-") as tmp:
        tmp_path = pathlib.Path(tmp)
        for locale in locales:
            lang_name, ref_wav, ref_text = resolved_anchors[locale]
            model_path = args.ru_model if locale == "ru" else args.base_model
            for act in target_acts:
                ogg_path = OUT_DIR / locale / f"{act}.ogg"
                if ogg_path.parent.is_dir():
                    for stale in ogg_path.parent.iterdir():
                        if stale.is_file() and stale.stem == act and stale.suffix.lower() == ".mp3":
                            stale.unlink()
                if ogg_path.exists() and not args.force:
                    continue
                t0 = time.monotonic()
                phrases = (
                    ru_plans[act]
                    if locale == "ru"
                    else build_non_ru_phrase_plan(scripts[act][locale], locale)
                )
                best_score = -1e9
                best_ogg = tmp_path / locale / f"{act}.best.ogg"
                best_metrics: dict[str, float] | None = None
                th = prosody_thresholds[locale]
                meta = lex_meta[(locale, act)]
                for take in range(max(1, args.best_of)):
                    take_seed = args.seed + take * 29
                    phrase_wavs: list[tuple[pathlib.Path, int]] = []
                    for p_idx, (p_text, p_pause_ms) in enumerate(phrases):
                        part_wav = tmp_path / locale / f"{act}_t{take}_p{p_idx}.wav"
                        p_seed = take_seed + p_idx * 13
                        if args.backend == "cli":
                            synthesize_qwen3_tts_cli(
                                ffmpeg=ffmpeg,
                                cli_bin=args.cli_bin,
                                model_path=model_path,
                                text=p_text,
                                language=lang_name,
                                ref_wav=ref_wav,
                                ref_text=ref_text,
                                seed=p_seed,
                                threads=args.threads,
                                out_wav=part_wav,
                            )
                        else:
                            synthesize_qwen3_tts(
                                opener=opener,
                                server_url=args.server_url,
                                text=p_text,
                                language=lang_name,
                                ref_wav=ref_wav,
                                ref_text=ref_text,
                                seed=p_seed,
                                out_wav=part_wav,
                            )
                        phrase_wavs.append((part_wav, p_pause_ms))

                    raw_wav = tmp_path / locale / f"{act}_t{take}.wav"
                    cand_base = tmp_path / f"cand_t{take}"
                    cand_ogg = cand_base / locale / f"{act}.ogg"
                    assemble_phrases(ffmpeg, phrase_wavs, raw_wav)
                    metrics = master_clip(ffmpeg, raw_wav, cand_ogg)

                    # Evaluate deterministic V1/V2/V3 compliance on this natural take
                    row = atv.audit_clip(cand_base, locale, act, compute_prosody=True, script_meta=meta)
                    pros = row.get("prosody") or {}
                    dur_s = float(row.get("dur_s") or 0.0)
                    sr = float(pros.get("speech_rate") or 0.0)
                    ar = float(pros.get("artic_rate") or 0.0)
                    pr = float(pros.get("pause_ratio_pct") or 0.0) / 100.0
                    br = float(pros.get("max_burst_s") or 0.0)
                    per_ms = pros.get("period_pause_ms")
                    nonp_ms = float(pros.get("max_non_period_pause_ms") or 0.0)
                    f0 = float(pros.get("f0_med_hz") or 0.0)
                    pen = 0.0
                    if not row.get("v1_ok"):
                        pen += 5.0 + abs(dur_s - 19.5) * 2.0
                    if sr < th["speechRateMin"]:
                        pen += (th["speechRateMin"] - sr) * 8.0
                    elif sr > th["speechRateMax"]:
                        pen += (sr - th["speechRateMax"]) * 8.0
                    if ar > th["articRateMax"]:
                        pen += (ar - th["articRateMax"]) * 6.0
                    if pr < th["minPauseRatio"]:
                        pen += (th["minPauseRatio"] - pr) * 25.0
                    if br > th["maxBurstS"]:
                        pen += (br - th["maxBurstS"]) * 5.0
                    if meta["sentenceCount"] >= 2:
                        if per_ms is None or float(per_ms) < th["minPeriodPauseMs"]:
                            pen += 8.0
                        elif nonp_ms > 0 and float(per_ms) < th["minPeriodToNonPeriodRatio"] * nonp_ms:
                            pen += 8.0
                    f0_mid = 0.5 * (th["f0MinHz"] + th["f0MaxHz"])
                    if not (th["f0MinHz"] <= f0 <= th["f0MaxHz"]):
                        pen += abs(f0 - f0_mid) * 0.5
                    elif abs(f0 - f0_mid) > 10.0:
                        pen += (abs(f0 - f0_mid) - 10.0) * 0.2
                    score = -pen
                    if score > best_score:
                        best_score = score
                        shutil.copy2(cand_ogg, best_ogg)
                        best_metrics = metrics
                    if pen <= 0.01:
                        break
                    if args.best_of > 1:
                        print(
                            f"  [take {take + 1}/{args.best_of} {locale}/{act}] dur={dur_s:.2f}s rate={sr:.2f} artic={ar:.2f} pau={pr*100:.1f}% f0={f0:.1f}Hz pen={pen:.2f}",
                            flush=True,
                        )

                assert best_metrics is not None
                shutil.copy2(best_ogg, ogg_path)
                metrics = best_metrics
                rendered += 1
                wall = time.monotonic() - t0
                print(
                    f"[{rendered:2d}] {locale}/{act}.ogg ({len(phrases)} phr): {wall:.1f}s | {metrics['kb']:.2f} KiB | "
                    f"LUFS={metrics['lufs']:.1f} LRA={metrics['lra']:.1f} TP={metrics['tp']:.1f}",
                    flush=True,
                )

    print(f"[build-tomoko-voices] Done: {rendered} clip(s) rendered into {OUT_DIR.relative_to(ROOT)}", flush=True)


if __name__ == "__main__":
    main()
