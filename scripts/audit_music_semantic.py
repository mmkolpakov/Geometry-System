#!/usr/bin/env python3
"""
2026-2027 Contrastive Semantic + Perceptual Music Oracle for Ephemeris Observatory.

Replaces Goodhart-only audio heuristics with encoder-diverse semantic alignment:
  - Semantic alignment: LAION CLAP (`laion/larger_clap_music_and_speech`, Apache-2.0)
    measuring positive thematic similarity vs hard-negative decoy margin (catches
    jazz-sax drift on Vangelis, organ-less chamber drift on Interstellar/Solaris,
    and non-ominous drift on Droplet).
  - Perceptual floor: Meta `audiobox-aesthetics` (Apache-2.0, CE / PQ / PC).
  - Zero-heuristic neural vetoes via local audio.cpp (`audiocpp_server`):
      * --with-roformer: BS-RoFormer (`bs-roformer-ep368-q8_0.gguf`, task `sep`)
        vocal-stem veto — fails a track when vocal_energy_pct > 0.45% or
        vocal_peak_1s_db > -25.0 dBFS.
      * --with-ced: CED-Small (`ced-small-f32.gguf`, task `cls`) AudioSet veto
        across 15 s windows — fails a track when any vocal tag score > 0.03 or
        any banned genre tag score > 0.08.
      * --strict-neural: enables BOTH neural vetoes plus CLAP + Audiobox and
        fails closed (exit 1) if any model/server is unavailable.

Without the new flags the CLI and exit-code semantics are unchanged.

Usage (in a Python environment with torch, transformers, soundfile, audiobox-aesthetics):
  python3 scripts/audit_music_semantic.py [--strict] [--json out.json]
  python3 scripts/audit_music_semantic.py --strict-neural --json out.json
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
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

# --- Zero-heuristic neural veto gates (local audio.cpp server) ---------------
AUDIOCPP_HOME = Path(os.environ.get("AUDIOCPP_HOME", str(Path.home() / ".cache/audiocpp")))
AUDIOCPP_SERVER_CANDIDATES = (
    AUDIOCPP_HOME / "bin" / "audiocpp_server",
    AUDIOCPP_HOME / "audiocpp_server",
)
ROFORMER_MODEL = AUDIOCPP_HOME / "models" / "bs-roformer-ep368-q8_0.gguf"
CED_MODEL = AUDIOCPP_HOME / "models" / "ced-small-f32.gguf"
ROFORMER_SR = 44100  # BS-RoFormer checkpoint expects 44.1 kHz input
VOCAL_ENERGY_PCT_MAX = 0.45  # percent of mixture energy allowed in vocal stem
VOCAL_PEAK_1S_DB_MAX = -25.0  # dBFS, max 1 s RMS of vocal stem
CED_WINDOW_SEC = 15.0
CED_VOCAL_SCORE_MAX = 0.03
CED_GENRE_SCORE_MAX = 0.08
# AudioSet vocal tags (case-insensitive). "Wail, moan" is the canonical
# AudioSet compound label; the singing subtypes are unambiguously vocal.
CED_VOCAL_TAGS = frozenset(
    t.lower()
    for t in (
        "Singing", "Choir", "Opera", "Yodeling", "Chant", "Humming",
        "Groan", "Whimper", "Wail", "moan", "Wail, moan",
        "Male singing", "Female singing", "Child singing", "Synthetic singing",
    )
)
CED_BANNED_GENRE_TAGS = frozenset(
    t.lower()
    for t in (
        "Christmas music", "Lullaby", "Glockenspiel", "Wind chime",
        "Music box", "Dubstep", "Reggaeton", "Trap music",
    )
)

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


# --- audio.cpp server lifecycle ----------------------------------------------


def find_audiocpp_server() -> Path | None:
    for cand in AUDIOCPP_SERVER_CANDIDATES:
        if cand.is_file():
            return cand
    return None


def _audiocpp_env() -> dict[str, str]:
    """Server env: disable CUDA graphs, bypass proxies for loopback, and expose
    the venv's bundled NVIDIA shared libraries (libcublas.so.13, libnccl.so.2...)."""
    env = dict(os.environ)
    env["GGML_CUDA_DISABLE_GRAPHS"] = "1"
    env["NO_PROXY"] = "127.0.0.1,localhost,::1"
    env["no_proxy"] = "127.0.0.1,localhost,::1"
    nvidia_libs = sorted(str(p) for p in Path(sys.prefix).glob("lib/python*/site-packages/nvidia/*/lib") if p.is_dir())
    if nvidia_libs:
        existing = env.get("LD_LIBRARY_PATH", "")
        env["LD_LIBRARY_PATH"] = os.pathsep.join(nvidia_libs + ([existing] if existing else []))
    return env


def _loopback_opener() -> urllib.request.OpenerDirector:
    # ProxyHandler({}) hard-disables proxies regardless of ambient env vars.
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


class AudioCppServer:
    """Context-managed local audiocpp_server with guaranteed teardown."""

    def __init__(self, binary: Path, model: Path, family: str, model_id: str, task: str, threads: int = 4):
        self.binary = binary
        self.model = model
        self.family = family
        self.model_id = model_id
        self.task = task
        self.threads = threads
        self.proc: subprocess.Popen | None = None
        self.port: int | None = None
        self._log_path: Path | None = None
        self._opener = _loopback_opener()

    def _log_tail(self, n: int = 12) -> str:
        try:
            lines = self._log_path.read_text(errors="replace").splitlines() if self._log_path else []
            return "\n".join(lines[-n:])
        except Exception:
            return "(no server log)"

    def __enter__(self) -> "AudioCppServer":
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        with tempfile.NamedTemporaryFile(prefix="audiocpp-", suffix=".log", delete=False) as lf:
            self._log_path = Path(lf.name)
        cmd = [
            str(self.binary),
            "--host", "127.0.0.1",
            "--port", str(self.port),
            "--no-ui",
            "--model", str(self.model),
            "--family", self.family,
            "--model-id", self.model_id,
            "--task", self.task,
            "--threads", str(self.threads),
        ]
        try:
            with open(self._log_path, "wb") as logf:
                self.proc = subprocess.Popen(cmd, stdout=logf, stderr=subprocess.STDOUT, env=_audiocpp_env())
            deadline = time.time() + 120.0
            while time.time() < deadline:
                if self.proc.poll() is not None:
                    raise RuntimeError(f"audiocpp_server exited early ({self.proc.returncode}):\n{self._log_tail()}")
                try:
                    with self._opener.open(f"http://127.0.0.1:{self.port}/health", timeout=3) as resp:
                        if json.loads(resp.read().decode()).get("status") == "ok":
                            return self
                except (urllib.error.URLError, OSError, ValueError):
                    pass
                time.sleep(0.5)
            raise RuntimeError(f"audiocpp_server health timeout:\n{self._log_tail()}")
        except BaseException:
            self.close()
            raise

    def run(self, request: dict[str, Any], timeout: float = 600.0) -> dict[str, Any]:
        payload = {"model": self.model_id, "task": self.task, "request": request}
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/v1/tasks/run",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with self._opener.open(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="replace")[:600]
            raise RuntimeError(f"audiocpp_server HTTP {e.code}: {body}") from e

    def close(self) -> None:
        try:
            if self.proc is not None and self.proc.poll() is None:
                self.proc.terminate()
                try:
                    self.proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    self.proc.kill()
                    self.proc.wait(timeout=10)
        finally:
            self.proc = None
            if self._log_path is not None:
                self._log_path.unlink(missing_ok=True)
                self._log_path = None

    def __exit__(self, *exc: Any) -> None:
        self.close()


# --- Neural veto gates --------------------------------------------------------


def roformer_veto(server: AudioCppServer, track_path: Path) -> dict[str, Any]:
    """BS-RoFormer vocal-stem veto: energy share and peak 1 s RMS of vocals."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav44 = Path(tmp.name)
    try:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(track_path), "-ac", "2", "-ar", str(ROFORMER_SR), str(wav44)],
            check=True,
        )
        mixture, _ = sf.read(str(wav44), dtype="float32", always_2d=True)
        res = server.run({"audio": str(wav44)}, timeout=600.0)
        stems = res.get("named_audio_outputs") or []
        vocal_stem = next((s for s in stems if s.get("id") == "vocals"), None)
        if vocal_stem is None or not vocal_stem.get("audio"):
            raise RuntimeError(f"sep response missing vocals stem (got {[s.get('id') for s in stems]})")
        vocals, _ = sf.read(io.BytesIO(base64.b64decode(vocal_stem["audio"])), dtype="float32", always_2d=True)
        mix_mono = mixture.mean(axis=1)
        voc_mono = vocals.mean(axis=1)
        n = min(len(mix_mono), len(voc_mono))
        mix_e = float(np.sum(mix_mono[:n].astype(np.float64) ** 2))
        voc_e = float(np.sum(voc_mono[:n].astype(np.float64) ** 2))
        energy_pct = 100.0 * voc_e / max(mix_e, 1e-12)
        win = ROFORMER_SR  # 1 s windows
        rms_vals = [
            float(np.sqrt(np.mean(voc_mono[i : i + win].astype(np.float64) ** 2)))
            for i in range(0, len(voc_mono), win)
            if len(voc_mono[i : i + win]) >= win // 2
        ]
        peak_db = 20.0 * np.log10(max(rms_vals) + 1e-12) if rms_vals else -120.0
        reasons = []
        if energy_pct > VOCAL_ENERGY_PCT_MAX:
            reasons.append(f"vocal_energy_pct={energy_pct:.3f}% > {VOCAL_ENERGY_PCT_MAX}%")
        if peak_db > VOCAL_PEAK_1S_DB_MAX:
            reasons.append(f"vocal_peak_1s_db={peak_db:.1f} > {VOCAL_PEAK_1S_DB_MAX} dBFS")
        return {
            "vocal_energy_pct": round(energy_pct, 4),
            "vocal_peak_1s_db": round(float(peak_db), 2),
            "fail": bool(reasons),
            "reasons": reasons,
        }
    finally:
        wav44.unlink(missing_ok=True)


def ced_veto(server: AudioCppServer, audio: np.ndarray) -> dict[str, Any]:
    """CED-Small AudioSet veto across 15 s windows: vocal + banned genre tags."""
    win = int(CED_WINDOW_SEC * TARGET_SR)
    chunks = [audio[i : i + win] for i in range(0, len(audio), win)] or [audio]
    max_vocal_tag, max_vocal_score = None, 0.0
    max_genre_tag, max_genre_score = None, 0.0
    violations: list[dict[str, Any]] = []
    for widx, chunk in enumerate(chunks):
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            wav_path = Path(tmp.name)
        try:
            sf.write(str(wav_path), chunk, TARGET_SR, subtype="PCM_16")
            res = server.run({"audio": str(wav_path), "top_k": 527}, timeout=180.0)
        finally:
            wav_path.unlink(missing_ok=True)
        scores = (res.get("custom_schema_output") or {}).get("data", {}).get("scores") or []
        if not scores:
            raise RuntimeError(f"cls response missing scores for window {widx}")
        for entry in scores:
            label = str(entry.get("label", ""))
            score = float(entry.get("score", 0.0))
            key = label.lower()
            if key in CED_VOCAL_TAGS:
                if score > max_vocal_score:
                    max_vocal_tag, max_vocal_score = label, score
                if score > CED_VOCAL_SCORE_MAX:
                    violations.append({"window": widx, "tag": label, "score": round(score, 4), "kind": "vocal"})
            elif key in CED_BANNED_GENRE_TAGS:
                if score > max_genre_score:
                    max_genre_tag, max_genre_score = label, score
                if score > CED_GENRE_SCORE_MAX:
                    violations.append({"window": widx, "tag": label, "score": round(score, 4), "kind": "genre"})
    return {
        "windows": len(chunks),
        "max_vocal_tag": max_vocal_tag,
        "max_vocal_score": round(max_vocal_score, 4),
        "max_genre_tag": max_genre_tag,
        "max_genre_score": round(max_genre_score, 4),
        "violations": violations,
        "fail": bool(violations),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Contrastive CLAP + Audiobox semantic music audit.")
    parser.add_argument("--tracks-dir", type=Path, default=TRACKS_DIR)
    parser.add_argument("--strict", action="store_true", help="Fail non-zero if any track has negative CLAP margin.")
    parser.add_argument("--min-margin", type=float, default=0.0)
    parser.add_argument("--json", type=Path, default=None)
    parser.add_argument(
        "--with-roformer",
        action="store_true",
        help="BS-RoFormer vocal-stem veto (fails track if vocal_energy_pct > 0.45%% or vocal_peak_1s_db > -25.0 dBFS).",
    )
    parser.add_argument(
        "--with-ced",
        action="store_true",
        help="CED-Small AudioSet veto over 15 s windows (vocal tags > 0.03 or banned genre tags > 0.08 fail track).",
    )
    parser.add_argument(
        "--strict-neural",
        action="store_true",
        help="Enable BS-RoFormer + CED-Small + CLAP + Audiobox; fail closed if any model/server is unavailable.",
    )
    args = parser.parse_args()

    if args.strict_neural:
        args.with_roformer = True
        args.with_ced = True
        args.strict = True

    # Neural asset preflight: fail closed under --strict-neural, warn+skip otherwise.
    server_bin = find_audiocpp_server()
    if args.with_roformer or args.with_ced:
        missing: list[str] = []
        if server_bin is None:
            missing.append(f"audiocpp_server (looked in {', '.join(str(p) for p in AUDIOCPP_SERVER_CANDIDATES)})")
        if args.with_roformer and not ROFORMER_MODEL.is_file():
            missing.append(str(ROFORMER_MODEL))
        if args.with_ced and not CED_MODEL.is_file():
            missing.append(str(CED_MODEL))
        if missing:
            msg = "[audit-music-semantic] neural gate assets missing: " + "; ".join(missing)
            if args.strict_neural:
                print(f"FAIL-CLOSED {msg}", file=sys.stderr)
                return 1
            print(f"WARNING {msg} — skipping neural gates", file=sys.stderr)
            args.with_roformer = False
            args.with_ced = False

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
    if args.strict_neural and ab_predictor is None:
        print("FAIL-CLOSED audiobox-aesthetics unavailable under --strict-neural", file=sys.stderr)
        return 1

    pos_prompts = [TRACK_SPECS[k]["positive"] for k in TRACK_SPECS]
    pos_embs = embed_texts(model, processor, pos_prompts, device)
    track_ids = list(TRACK_SPECS.keys())

    results: dict[str, Any] = {}
    failures: list[str] = []
    neural_failures: list[str] = []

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
            except Exception as e:
                if args.strict_neural:
                    neural_failures.append(f"{tid}: audiobox error under --strict-neural: {e}")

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

    # --- BS-RoFormer vocal-stem veto pass ---
    if args.with_roformer and server_bin is not None:
        try:
            with AudioCppServer(server_bin, ROFORMER_MODEL, "bs_roformer", "roformer", "sep") as srv:
                for tid in track_ids:
                    path = args.tracks_dir / TRACK_SPECS[tid]["file"]
                    try:
                        veto = roformer_veto(srv, path)
                    except Exception as e:
                        if args.strict_neural:
                            print(f"FAIL-CLOSED roformer gate error on {tid}: {e}", file=sys.stderr)
                            return 1
                        veto = {"error": str(e), "fail": True}
                    results[tid]["roformer"] = veto
                    if veto.get("fail"):
                        detail = "; ".join(veto.get("reasons") or [veto.get("error", "veto failed")])
                        neural_failures.append(f"{tid}: roformer {detail}")
        except RuntimeError as e:
            if args.strict_neural:
                print(f"FAIL-CLOSED roformer server unavailable: {e}", file=sys.stderr)
                return 1
            print(f"WARNING roformer server unavailable: {e} — gate skipped", file=sys.stderr)
            args.with_roformer = False

    # --- CED-Small AudioSet veto pass ---
    if args.with_ced and server_bin is not None:
        try:
            with AudioCppServer(server_bin, CED_MODEL, "ced", "ced", "cls") as srv:
                for tid in track_ids:
                    path = args.tracks_dir / TRACK_SPECS[tid]["file"]
                    try:
                        audio, _ = decode_48k_mono(path)
                        veto = ced_veto(srv, audio)
                    except Exception as e:
                        if args.strict_neural:
                            print(f"FAIL-CLOSED CED gate error on {tid}: {e}", file=sys.stderr)
                            return 1
                        veto = {"error": str(e), "fail": True}
                    results[tid]["ced"] = veto
                    if veto.get("fail"):
                        if veto.get("error"):
                            detail = veto["error"]
                        else:
                            detail = "; ".join(
                                f"{v['tag']}={v['score']:.4f} (w{v['window']}, {v['kind']})" for v in veto["violations"][:4]
                            )
                        neural_failures.append(f"{tid}: ced {detail}")
        except RuntimeError as e:
            if args.strict_neural:
                print(f"FAIL-CLOSED CED server unavailable: {e}", file=sys.stderr)
                return 1
            print(f"WARNING CED server unavailable: {e} — gate skipped", file=sys.stderr)
            args.with_ced = False

    # --- Per-track summary table ---
    header = f"{'Track':18s} {'PosSim':>7s} {'MaxDec':>7s} {'Margin':>8s} {'Rank':>5s} {'CE':>5s} {'PQ':>5s} {'PC':>5s}"
    if args.with_roformer:
        header += f" {'Voc%':>7s} {'Voc1sDB':>8s}"
    if args.with_ced:
        header += f" {'CEDveto':>8s}"
    header += "  TopDecoy"
    print(header)
    print("-" * len(header))

    for tid in track_ids:
        r = results[tid]
        ab = r["audiobox"]
        ce_s = f"{ab['CE']:5.2f}" if ab["CE"] is not None else "  n/a"
        pq_s = f"{ab['PQ']:5.2f}" if ab["PQ"] is not None else "  n/a"
        pc_s = f"{ab['PC']:5.2f}" if ab["PC"] is not None else "  n/a"
        row = (
            f"{tid:18s} {r['pos_sim']:+7.4f} {r['max_decoy_sim']:+7.4f} {r['margin']:+8.4f} "
            f"{r['self_rank']:2d}/9  {ce_s} {pq_s} {pc_s}"
        )
        if args.with_roformer:
            rf = r.get("roformer") or {}
            if "vocal_energy_pct" in rf:
                row += f" {rf['vocal_energy_pct']:7.3f} {rf['vocal_peak_1s_db']:8.1f}"
            else:
                row += f" {'err':>7s} {'err':>8s}"
        if args.with_ced:
            cd = r.get("ced") or {}
            if "fail" in cd:
                row += f" {'FAIL' if cd['fail'] else 'ok':>8s}"
            else:
                row += f" {'err':>8s}"
        row += f"  {r['max_decoy_prompt'][:32]}"
        print(row)

    mean_margin = float(np.mean([r["margin"] for r in results.values()]))
    passed_cnt = sum(1 for r in results.values() if r["margin"] >= args.min_margin)
    print("-" * len(header))
    gates = []
    if args.with_roformer:
        gates.append("roformer")
    if args.with_ced:
        gates.append("ced")
    gate_s = f" | gates={'+'.join(gates)}" if gates else ""
    print(
        f"[audit-music-semantic] {passed_cnt}/{len(results)} margin>={args.min_margin:+.2f} | "
        f"mean_margin={mean_margin:+.4f} | device={device}{gate_s} | elapsed={time.time() - t0:.1f}s"
    )

    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(
            json.dumps(
                {
                    "model": CLAP_MODEL_ID,
                    "device": device,
                    "gates": {"roformer": args.with_roformer, "ced": args.with_ced, "strict_neural": args.strict_neural},
                    "tracks": results,
                },
                indent=2,
            )
        )

    exit_code = 0
    if args.strict and failures:
        for f in failures:
            print(f"  FAIL {f}", file=sys.stderr)
        exit_code = 1
    if neural_failures:
        for f in neural_failures:
            print(f"  VETO {f}", file=sys.stderr)
        exit_code = 1
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())