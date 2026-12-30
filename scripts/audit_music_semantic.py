#!/usr/bin/env python3
"""
2026-2027 Contrastive Semantic + Perceptual Music Oracle for Ephemeris Observatory.

Replaces Goodhart-only audio heuristics with encoder-diverse semantic alignment:
  - Semantic alignment: LAION CLAP (`laion/larger_clap_music_and_speech`, Apache-2.0)
    measuring positive thematic similarity vs hard-negative decoy margin (catches
    jazz-sax drift on Vangelis, organ-less chamber drift on Interstellar/Solaris,
    and non-ominous drift on Droplet).
  - Perceptual floor: Meta `audiobox-aesthetics` (Apache-2.0, CE / PQ / PC).

Usage (in a Python environment with torch, transformers, soundfile, audiobox-aesthetics):
  python3 scripts/audit_music_semantic.py [--strict] [--json out.json]
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
import torch
from transformers import ClapModel, ClapProcessor

ROOT = Path(__file__).resolve().parent.parent
TRACKS_DIR = ROOT / "public" / "audio" / "tracks"
CLAP_MODEL_ID = "laion/larger_clap_music_and_speech"
TARGET_SR = 48000
WINDOW_SEC = 10.0

TRACK_SPECS: dict[str, dict[str, Any]] = {
    "interstellar": {
        "file": "interstellar.ogg",
        "positive": "monumental Hans Zimmer cathedral 32-foot pipe organ deep space cosmos time dilation awe",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "generic chamber piano and solo cello without pipe organ",
            "upbeat rock band guitar drums",
        ],
    },
    "solaris-80s": {
        "file": "solaris-80s.ogg",
        "positive": "Bach pipe organ chorale prelude with ethereal 1970s Soviet cosmic analog synthesizer Solaris",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "generic chamber piano and solo cello without pipe organ",
            "upbeat rock band guitar drums",
        ],
    },
    "vangelis-cosmos": {
        "file": "vangelis-cosmos.ogg",
        "positive": "vast cosmic analog synthesizer CS-80 brass swells Blade Runner deep space expanse",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "generic chamber piano and solo cello without pipe organ",
            "upbeat rock band guitar drums",
        ],
    },
    "red-coast-elegy": {
        "file": "red-coast-elegy.ogg",
        "positive": "melancholic Chinese erhu and solo cello pentatonic chamber elegy winter radio stillness Three-Body",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "upbeat rock band guitar drums",
            "electronic dance techno club beat",
        ],
    },
    "glass-minimal": {
        "file": "glass-minimal.ogg",
        "positive": "Philip Glass Koyaanisqatsi hypnotic minimalist repeating piano arpeggios low organ brass ostinato",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "upbeat rock band guitar drums",
            "ambient beatless noise drone without melody",
        ],
    },
    "droplet-menace": {
        "file": "droplet-menace.ogg",
        "positive": "ominous dark sci-fi dread sub-bass tectonic horror Sicario Dune minor key tension",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "generic chamber piano and solo cello without pipe organ",
            "upbeat rock band guitar drums",
        ],
    },
    "arrival-eternity": {
        "file": "arrival-eternity.ogg",
        "positive": "haunting zero-percussion bowed strings lament chaconne ethereal choral swell Arrival cosmic grief",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "upbeat rock band guitar drums",
            "heavy metal distorted guitar aggressive percussion",
        ],
    },
    "bunker-requiem": {
        "file": "bunker-requiem.ogg",
        "positive": "monumental symphonic cosmic requiem orchestral brass low choir deep sub-bass cathedral gravity",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "generic chamber piano and solo cello without pipe organ",
            "upbeat rock band guitar drums",
        ],
    },
    "kino-pulse": {
        "file": "kino-pulse.ogg",
        "positive": "1980s Leningrad Russian post-punk cold-wave clean chorused electric guitar melancholic minor bass drum machine Kino",
        "decoys": [
            "cheerful upbeat major key pop",
            "smooth jazz saxophone quartet lounge",
            "generic chamber piano and solo cello without pipe organ",
            "classical baroque cathedral pipe organ choir",
        ],
    },
}


def decode_48k_mono(path: Path) -> tuple[np.ndarray, float]:
    try:
        audio, sr = sf.read(str(path), dtype="float32", always_2d=True)
        mono = audio.mean(axis=1)
        if sr == TARGET_SR:
            return mono, len(mono) / float(sr)
    except Exception:
        pass
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-ac", "1", "-ar", str(TARGET_SR), str(tmp_path)],
            check=True,
        )
        audio, sr = sf.read(str(tmp_path), dtype="float32")
        return audio, len(audio) / float(sr)
    finally:
        tmp_path.unlink(missing_ok=True)


def embed_audio_windows(
    model: ClapModel, processor: ClapProcessor, audio: np.ndarray, device: str
) -> tuple[torch.Tensor, torch.Tensor]:
    win = int(WINDOW_SEC * TARGET_SR)
    chunks = [audio[i : i + win] for i in range(0, max(1, len(audio) - win + 1), win)]
    if not chunks:
        chunks = [audio]
    embs = []
    for chunk in chunks:
        inp = processor(audio=[chunk], sampling_rate=TARGET_SR, return_tensors="pt").to(device)
        with torch.no_grad():
            emb = model.get_audio_features(**inp)
            if not isinstance(emb, torch.Tensor):
                emb = emb.pooler_output
            emb = emb / emb.norm(dim=-1, keepdim=True).clamp(min=1e-8)
            embs.append(emb)
    stacked = torch.cat(embs, dim=0)
    mean_emb = stacked.mean(dim=0, keepdim=True)
    mean_emb = mean_emb / mean_emb.norm(dim=-1, keepdim=True).clamp(min=1e-8)
    return mean_emb, stacked


def embed_texts(model: ClapModel, processor: ClapProcessor, texts: list[str], device: str) -> torch.Tensor:
    inp = processor(text=texts, return_tensors="pt", padding=True).to(device)
    with torch.no_grad():
        emb = model.get_text_features(**inp)
        if not isinstance(emb, torch.Tensor):
            emb = emb.pooler_output
        return emb / emb.norm(dim=-1, keepdim=True).clamp(min=1e-8)


def main() -> int:
    parser = argparse.ArgumentParser(description="Contrastive CLAP + Audiobox semantic music audit.")
    parser.add_argument("--tracks-dir", type=Path, default=TRACKS_DIR)
    parser.add_argument("--strict", action="store_true", help="Fail non-zero if any track has negative CLAP margin.")
    parser.add_argument("--min-margin", type=float, default=0.0)
    parser.add_argument("--json", type=Path, default=None)
    args = parser.parse_args()

    t0 = time.time()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = ClapModel.from_pretrained(CLAP_MODEL_ID).to(device).eval()
    processor = ClapProcessor.from_pretrained(CLAP_MODEL_ID)

    ab_predictor = None
    try:
        from audiobox_aesthetics.infer import initialize_predictor
        ab_predictor = initialize_predictor()
    except Exception:
        ab_predictor = None

    pos_prompts = [TRACK_SPECS[k]["positive"] for k in TRACK_SPECS]
    pos_embs = embed_texts(model, processor, pos_prompts, device)
    track_ids = list(TRACK_SPECS.keys())

    results: dict[str, Any] = {}
    failures: list[str] = []
    print(f"{'Track':18s} {'PosSim':>7s} {'MaxDec':>7s} {'Margin':>8s} {'Rank':>5s} {'CE':>5s} {'PQ':>5s} {'PC':>5s}  TopDecoy")
    print("-" * 102)

    for idx, tid in enumerate(track_ids):
        spec = TRACK_SPECS[tid]
        path = args.tracks_dir / spec["file"]
        audio, dur = decode_48k_mono(path)
        mean_emb, win_embs = embed_audio_windows(model, processor, audio, device)
        decoy_embs = embed_texts(model, processor, spec["decoys"], device)

        all_pos_sims = (mean_emb @ pos_embs.T)[0].tolist()
        pos_sim = all_pos_sims[idx]
        rank = 1 + sum(1 for s in all_pos_sims if s > pos_sim)
        decoy_sims = (mean_emb @ decoy_embs.T)[0].tolist()
        max_dec_idx = int(np.argmax(decoy_sims))
        max_dec = decoy_sims[max_dec_idx]
        margin = pos_sim - max_dec
        peak_pos = float((win_embs @ pos_embs[idx : idx + 1].T).max().item())

        ab_scores = {"CE": None, "PQ": None, "PC": None, "CU": None}
        if ab_predictor is not None:
            try:
                wav_t = torch.from_numpy(audio).unsqueeze(0)
                ab_out = ab_predictor.forward([{"path": wav_t, "sample_rate": TARGET_SR}])[0]
                ab_scores = {k: round(float(ab_out[k]), 3) for k in ("CE", "PQ", "PC", "CU")}
            except Exception:
                pass

        ce_s = f"{ab_scores['CE']:5.2f}" if ab_scores["CE"] is not None else "  n/a"
        pq_s = f"{ab_scores['PQ']:5.2f}" if ab_scores["PQ"] is not None else "  n/a"
        pc_s = f"{ab_scores['PC']:5.2f}" if ab_scores["PC"] is not None else "  n/a"
        print(
            f"{tid:18s} {pos_sim:+7.4f} {max_dec:+7.4f} {margin:+8.4f} {rank:2d}/9  {ce_s} {pq_s} {pc_s}  {spec['decoys'][max_dec_idx][:32]}"
        )
        if margin < args.min_margin:
            failures.append(f"{tid}: margin={margin:+.4f} < {args.min_margin:+.4f}")

        results[tid] = {
            "duration_s": round(dur, 2),
            "pos_sim": round(pos_sim, 4),
            "peak_10s_pos": round(peak_pos, 4),
            "max_decoy_sim": round(max_dec, 4),
            "max_decoy_prompt": spec["decoys"][max_dec_idx],
            "margin": round(margin, 4),
            "self_rank": rank,
            "audiobox": ab_scores,
        }

    mean_margin = float(np.mean([r["margin"] for r in results.values()]))
    passed_cnt = sum(1 for r in results.values() if r["margin"] >= args.min_margin)
    print("-" * 102)
    print(
        f"[audit-music-semantic] {passed_cnt}/{len(results)} margin>={args.min_margin:+.2f} | "
        f"mean_margin={mean_margin:+.4f} | device={device} | elapsed={time.time() - t0:.1f}s"
    )

    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps({"model": CLAP_MODEL_ID, "device": device, "tracks": results}, indent=2))

    if args.strict and failures:
        for f in failures:
            print(f"  FAIL {f}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
