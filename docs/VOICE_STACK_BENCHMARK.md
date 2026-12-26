# Tomoko Studio Voice Benchmark & 1,106-Repo MIT/Apache Funnel · v36.82.0

## 1. Literary & Screen Voice Canon (Tomoko / Sophon / 智子)

Grounded in three primary references:
1. **Liu Cixin — *Death's End* (《死神永生》):** Traditional Japanese tea-ceremony poise — hyper-polished, gentle feminine grace on the surface masking an unruffled, indifferent alien intelligence underneath.
2. **Official Chinese Radio Drama (Ximalaya × 729 Sound Factory, voiced by Qiao Shiyu / 乔诗语):** Widely regarded as the definitive Chinese portrayal — *"极致的优雅 + 骨子里的冰冷"* (utmost Eastern elegance fused with bone-deep cosmic stillness; delivering cosmic ultimatums in the softest, politest voice).
3. **Netflix *3 Body Problem* (Sea Shimooka):** Grounded, deep, velvety mezzo-alto / warm contralto register achieved through deliberate chest-resonance placement, calm unhurried cadence, zero theatrical shouting, zero anime squeak, zero robotic monotone.

**Unified Voice Target (`RU` / `EN` / `ZH-CN`):** One frozen 6–8 s studio master anchor (`tomoko_master_ref.wav`) designed via `Qwen3-TTS-12Hz-1.7B-VoiceDesign` and cloned cross-lingually via `Qwen3-TTS-12Hz-1.7B-Base` so Tomoko is unmistakably the **same persona** across all three languages.

## 2. Baseline Audit of Legacy 30 Voice Clips (`public/audio/voice/{ru,en,zh-CN}/*.mp3`)

Measured with `ffprobe`, `ffmpeg ebur128=peak=true`, FFT spectral rolloff, and Meta `audiobox-aesthetics` (`0.0.4`):

- **5 different voices across 30 clips (mid-locale fallbacks):** `en/dark-forest.mp3` & `en/pocket-universe.mp3` fell back to Kokoro `bf_emma` (centroid jumped `2.3×` to `777–826 Hz`, `PQ 7.227 → 6.178`); `ru/photoid-time.mp3` & `ru/redemption-time.mp3` fell back to Silero `baya` + `24k` MP3 (`PQ = 5.350`, `CE = 3.807`).
- **Telephone-grade LAME MP3 brickwall lowpass:** `24k`/`32k` MP3 hard-cuts all vocal air above `6,141 Hz` / `8,367 Hz`.
- **Transient clipping & flat LRA:** `0.00 s` leading silence on `29/30` clips; `LRA = 0.6–1.9 LU` on RU/ZH-CN.
- **Canon script drift:** `ru/red-coast` spoke *"До Альфы Центавра"* instead of *"До Проксимы Центавра"*.

## 3. Live 3-Shard Open-Source Voice Funnel (`2026-12-26`, `1,106` Repos Audited)

Strict Adoptability Gate: **`MIT` / `Apache-2.0` / `BSD-2-Clause` / `BSD-3-Clause`** (both code AND weights), pushed **`>= 2026-06-26`** (`<= 6 mo`), non-archived, zero paid API keys, local CPU-feasible.

| Shard | Distinct Repos Scanned | Passing Strict Filter | Verified Top Winners |
| --- | ---: | ---: | --- |
| **A — Multilingual TTS & Local Runtimes** | **372** | **138** | `0xShug0/audio.cpp` (Apache-2.0, `v0.9.9` C++/GGML AVX-512), `Qwen3-TTS-12Hz-1.7B` (Apache-2.0 GGUF), `OpenMOSS/MOSS-TTS-Nano` (Apache-2.0 100M 48 kHz ONNX CPU), `QwenAudio/CosyVoice` (`Fun-CosyVoice3-0.5B-2512`, Apache-2.0), `OpenBMB/VoxCPM2` (Apache-2.0), `ServeurpersoCom/qwentts.cpp` (MIT), `Lourdle/cosyvoice.cpp` (MIT) |
| **B — ASR WER, Stress & G2P Oracles** | **300** | **96** | `Qwen3-ASR-0.6B-GGUF` (Apache-2.0 in `audio.cpp`), `ggml-org/whisper.cpp` (MIT), `SYSTRAN/faster-whisper` (MIT), `salute-developers/GigaAM` (MIT RU SOTA), `modelscope/FunASR` (MIT ZH SOTA), `Den4ikAI/ruaccent` (MIT, active `2026-12-25`), `wenet-e2e/WeTextProcessing` (Apache-2.0), `mozillazg/python-pinyin` (MIT) |
| **C — Studio Mastering, Enhancement, VAD & Lip-Sync** | **434** | **159** | `Rikorose/DeepFilterNet` (MIT/Apache, 48 kHz `RTF < 0.05`), `ceva-ip/DPDFNet` + `fast-dpdfnet` (Apache-2.0 48 kHz `31× RT`), `k2-fsa/sherpa-onnx` (Apache-2.0), `jiixyj/libebur128` + `slhck/ffmpeg-normalize` (MIT), `snakers4/silero-vad` (MIT), `met4citizen/HeadAudio` (MIT browser `AudioWorklet` 15 Oculus visemes), `DanielSWolf/rhubarb-lip-sync` (MIT), `MahmoudAshraf97/ctc-forced-aligner` (BSD-2) |
| **Total** | **1,106** | **393** | **100% local, zero-key, permissive end-to-end voice pipeline** |

### Rejected Popular Candidates (Logged for Anti-Churn)
- **Retired / Archived:** `resemble-ai/chatterbox` (retired Aug 2026), `rhasspy/piper` (archived), `supertone-oss-archive/supertonic` (archived), `jianfch/stable-ts` (archived).
- **Non-Commercial / Restrictive Weights:** `k2-fsa/OmniVoice` (CC-BY-NC), `microsoft/VibeVoice` (non-commercial), `SWivid/F5-TTS` (CC-BY-NC), `snakers4/silero-models` (CC-BY-NC-SA), `boson-ai/higgs-audio` (non-commercial), `fishaudio/fish-speech` (custom community license), `index-tts/index-tts` (custom bilibili license + no RU), `KittenML/KittenTTS` (community cap / no ZH).
- **Copyleft / Non-OSI:** `spotify/pedalboard`, `sergree/matchering`, `OHF-Voice/piper1-gpl`, `espeak-ng`, `bootphon/phonemizer` (all GPL-3.0); `TEN-framework/ten-vad` (Agora non-compete clause).
- **Stale (`< 2026-06-26`):** `resemble-enhance`, `ClearerVoice-Studio`, `AudioSR`, `VoiceFixer`, `pyloudnorm`, `rnnoise`, `kokoro` (also no RU/cloning), `Spark-TTS`, `Orpheus-TTS`, `ZipVoice`.

## 4. Target Studio Delivery & Objective Voice Gates (`V1–V4`)

- **Codec & Bandwidth:** `libopus -ar 48000 -ac 1 -b:a 32k -application audio -vbr on` (`.ogg`) → **`20,062 Hz`** fullband studio air at **`~921 KB`** total (`−86 KB` smaller than legacy 32k MP3 `1,007 KB`, keeping `dist <= 22.00 MB`).
- **Mastering (`V1`):** `I ∈ [-16.8, -15.2] LUFS`, `TP <= -1.2 dBFS`, `LRA ∈ [2.2, 7.5] LU`, `lead_sil ∈ [0.03, 0.15] s`, `tail_sil ∈ [0.15, 0.40] s`, `-45 dB` HF cutoff `>= 14,000 Hz`.
- **Perceptual Studio Quality (`V2`):** Meta `audiobox-aesthetics` `PQ >= 7.20`, `CU >= 6.00`, `CE >= 5.50` across all 30 clips.
- **Round-Trip ASR Intelligibility (`V3`):** `Qwen3-ASR-0.6B-GGUF` / `faster-whisper` round-trip `RU WER <= 5%`, `EN WER <= 4%`, `ZH-CN CER <= 3%` + natural cadence bounds (`RU 90–130 WPM`, `EN 110–145 WPM`, `ZH 190–255 CPM`).
- **Unified Tomoko Timbre Lock (`V4`):** Intra-locale spectral centroid spread `< 25%` and consistent voice identity across all 30 clips.
