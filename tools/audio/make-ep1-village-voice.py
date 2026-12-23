#!/usr/bin/env python3
"""Generate and master Episode 1 Village Khmer character voices with VoxPocket-TTS-Khmer.

Reads art-source/audio/ep1/village-km.json, synthesizes every character line using
consistent real-human voice references (Woman 1 for Sora, Man 1 for Vuthy, Studio Yay Mey,
Driving Driver, and a dedicated hoarse Uncle Sok reference), applies natural per-context
acoustic mastering (close, outdoor, 1932 rotary phone, 78rpm gramophone, close whisper),
encodes 48 kHz mono Opus (.ogg) + AAC (.m4a) into public/assets/ep1/audio/, and writes
exact per-segment cue timestamps to art-source/audio/ep1/village-km-timings.json.

Run via uv (Python 3.11 + voxcpm + soundfile):
    uv run --python 3.11 --with voxcpm --with soundfile python tools/audio/make-ep1-village-voice.py
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from voxcpm.core import VoxCPM

ROOT = Path(__file__).resolve().parents[2]
AUDIO_SRC = ROOT / "art-source/audio/ep1"
MANIFEST_PATH = AUDIO_SRC / "village-km.json"
TIMINGS_PATH = AUDIO_SRC / "village-km-timings.json"
OUT_DIR = ROOT / "public/assets/ep1/audio"
RAW_DIR = AUDIO_SRC / "village-raw"

MODEL_SNAPSHOT = (
    Path.home()
    / ".cache/huggingface/hub/models--muyleanging--VoxPocket-TTS-Khmer/snapshots"
    / "7c4390ed1813b56a5b4c36d5ec29ee6d12eccbcb"
)

SEGMENT_GAP_S = 0.36


def khmer_len(text: str) -> int:
    return sum(1 for ch in text if "\u1780" <= ch <= "\u17ff")


def clean_tts_text(text: str) -> str:
    """Apply VoxPocket best practices: remove spaces between Khmer letters, clean ellipses."""
    s = text.strip()
    s = re.sub(r"(?<=[\u1780-\u17ff])\s+(?=[\u1780-\u17ff])", "", s)
    s = re.sub(r"\s+", " ", s)
    return s


def trim_silence(
    wav: np.ndarray,
    sr: int,
    threshold_db: float = -40.0,
    pad_head_s: float = 0.03,
    pad_tail_s: float = 0.075,
) -> np.ndarray:
    """Trim leading/trailing silence smoothly without clipping plosives or soft breath tails."""
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    if wav.size == 0:
        return wav
    peak = float(np.max(np.abs(wav)))
    if peak < 1e-6:
        return wav
    thresh = peak * (10.0 ** (threshold_db / 20.0))
    frame = max(1, int(sr * 0.01))
    n_frames = len(wav) // frame
    if n_frames == 0:
        return wav
    env = np.max(np.abs(wav[: n_frames * frame].reshape(n_frames, frame)), axis=1)
    active = np.flatnonzero(env > thresh)
    if active.size == 0:
        return wav
    start = max(0, int(active[0] * frame - pad_head_s * sr))
    end = min(len(wav), int((active[-1] + 1) * frame + pad_tail_s * sr))
    clipped = wav[start:end].copy()
    # Micro 6ms fade-in/out to prevent clicks at join boundaries
    fade_in = min(int(sr * 0.006), len(clipped) // 4)
    fade_out = min(int(sr * 0.015), len(clipped) // 3)
    if fade_in > 1:
        clipped[:fade_in] *= np.linspace(0.0, 1.0, fade_in, dtype=np.float32)
    if fade_out > 1:
        clipped[-fade_out:] *= np.linspace(1.0, 0.0, fade_out, dtype=np.float32)
    return clipped


def expected_bounds(tts_text: str, is_whisper: bool = False) -> tuple[float, float]:
    """Reasonable spoken duration bounds (seconds) for Khmer text to catch glitches/loops."""
    n = max(1, khmer_len(tts_text))
    if n <= 8:
        return (0.35, 3.6 if is_whisper else 2.8)
    # Natural spoken Khmer is typically ~10–26 Khmer codepoints/sec
    lo = max(0.55, n / 34.0)
    hi = max(3.0, n / 5.2 + 1.8)
    if is_whisper:
        hi += 1.4
    return (lo, hi)


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def measure_lufs(wav_path: Path) -> float:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostats",
            "-i",
            str(wav_path),
            "-af",
            "ebur128",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    matches = re.findall(r"^\s*I:\s*(-?[0-9.]+)\s+LUFS", proc.stderr, re.M)
    if matches:
        val = float(matches[-1])
        if math.isfinite(val) and val > -65.0:
            return val
    # Fallback to RMS estimate for ultra-short 1-word whispers where ebur128 returns -70
    wav, _ = sf.read(str(wav_path), dtype="float32")
    rms = float(np.sqrt(np.mean(wav**2))) + 1e-9
    return 20.0 * math.log10(rms) - 3.0


def master_and_encode(raw_wav: Path, asset_name: str, acoustic: str, premastered: bool = False) -> float:
    """Apply context-appropriate acoustic EQ/dynamics, exact LUFS normalization, and Opus+AAC encode."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ogg_path = OUT_DIR / f"{asset_name}.ogg"
    m4a_path = OUT_DIR / f"{asset_name}.m4a"
    if acoustic == "supernatural" and premastered:
        # Cinema pre-mastered WAV (FFT convolution reverb + exact horror mastering already baked in).
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(raw_wav),
                "-af", "aresample=48000,aformat=channel_layouts=mono",
                "-c:a", "libopus", "-b:a", "96k", "-application", "audio",
                str(ogg_path),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(raw_wav),
                "-af", "aresample=48000,aformat=channel_layouts=mono",
                "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
                str(m4a_path),
            ],
            check=True,
        )
        return ffprobe_duration(ogg_path)

    profiles = {
        "close": (
            "highpass=f=88,lowpass=f=13800,"
            "equalizer=f=220:t=q:w=1.0:g=1.4,"
            "equalizer=f=3200:t=q:w=1.3:g=0.4,"
            "acompressor=threshold=-20dB:ratio=2.0:attack=10:release=120:makeup=1.0",
            -19.0,
        ),
        "outdoor": (
            "highpass=f=92,lowpass=f=10200,"
            "equalizer=f=230:t=q:w=1.2:g=1.0,"
            "equalizer=f=2800:t=q:w=1.4:g=0.4,"
            "acompressor=threshold=-21dB:ratio=2.0:attack=10:release=120:makeup=1.0",
            -19.0,
        ),
        "phone": (
            "highpass=f=290,lowpass=f=3400,"
            "equalizer=f=1350:t=q:w=1.2:g=2.6,"
            "equalizer=f=2450:t=q:w=1.7:g=1.0,"
            "acompressor=threshold=-20dB:ratio=2.8:attack=6:release=85:makeup=1.8",
            -18.0,
        ),
        "gramophone": (
            "highpass=f=260,lowpass=f=3400,"
            "equalizer=f=920:t=q:w=1.2:g=2.0,"
            "equalizer=f=2100:t=q:w=1.4:g=0.8,"
            "acompressor=threshold=-22dB:ratio=2.8:attack=6:release=95:makeup=1.8",
            -18.0,
        ),
        "whisper": (
            "highpass=f=130,lowpass=f=9600,"
            "equalizer=f=3400:t=q:w=1.2:g=1.6,"
            "acompressor=threshold=-26dB:ratio=2.4:attack=6:release=120:makeup=1.5,"
            "aecho=0.85:0.8:28|58:0.16|0.08",
            -19.0,
        ),
        "supernatural": (
            "highpass=f=135,lowpass=f=8800,"
            "equalizer=f=280:t=q:w=1.2:g=2.4,"
            "equalizer=f=2900:t=q:w=1.3:g=2.2,"
            "acompressor=threshold=-24dB:ratio=2.6:attack=6:release=120:makeup=1.8,"
            "chorus=0.58:0.76:36|64:0.32|0.22:0.25|0.34:1.6|2.2,"
            "aecho=0.84:0.78:62|148|290:0.38|0.24|0.13",
            -16.5,
        ),
    }
    fx, target_lufs = profiles[acoustic]
    with tempfile.TemporaryDirectory(prefix="ep1-vo-") as td:
        shaped = Path(td) / "shaped.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(raw_wav),
                "-af",
                f"{fx},aresample=48000,aformat=channel_layouts=mono",
                "-c:a",
                "pcm_f32le",
                str(shaped),
            ],
            check=True,
        )
        cur_lufs = measure_lufs(shaped)
        gain_db = max(-16.0, min(16.0, target_lufs - cur_lufs))
        final_chain = f"volume={gain_db:.2f}dB,alimiter=limit=0.82:attack=4:release=70:level=0"

        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(shaped),
                "-af",
                final_chain,
                "-c:a",
                "libopus",
                "-b:a",
                "96k",
                "-application",
                "audio",
                str(ogg_path),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(shaped),
                "-af",
                final_chain,
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                str(m4a_path),
            ],
            check=True,
        )
    return ffprobe_duration(ogg_path)


def generate_segment(
    model: VoxCPM,
    sr: int,
    text: str,
    prompt_cache: dict | None,
    direction: str | None,
    style: str | None,
    base_seed: int,
    cfg_value: float = 1.50,
    prefer_slow: bool = False,
) -> np.ndarray:
    """Synthesize one clean segment with smooth 22-step conversational diffusion.

    NEVER prepends English (style) tags into generate_with_prompt_cache, because VoxPocket
    can pronounce English style tags as Khmer syllables ('សា'/'សាត់'). Instead, when
    prefer_slow=True, samples 2 clean pure-Khmer candidates and picks the calmer, slower take.
    """
    tts_text = clean_tts_text(text)
    prefix = ""
    if prompt_cache is None and direction:
        prefix = f"({direction})"
    full_text = f"{prefix}{tts_text}"
    is_whisper = bool(
        (style and "whisper" in style.lower()) or (direction and "whisper" in direction.lower())
    )
    lo, hi = expected_bounds(tts_text, is_whisper=is_whisper)
    best_wav: np.ndarray | None = None
    best_err = float("inf")
    slow_picks: list[tuple[float, np.ndarray]] = []
    # Ideal unhurried Khmer reading pace (~10.5 - 12.8 Khmer chars/sec)
    target_slow = max(lo + 0.2, khmer_len(tts_text) / 11.8)

    for attempt in range(5):
        seed = base_seed + attempt * 97
        torch.manual_seed(seed)
        if torch.backends.mps.is_available():
            torch.mps.manual_seed(seed)
        if prompt_cache is not None:
            wav_t, _, _ = model.tts_model.generate_with_prompt_cache(
                target_text=full_text,
                prompt_cache=prompt_cache,
                min_len=2,
                max_len=2048,
                inference_timesteps=22,
                cfg_value=cfg_value,
                retry_badcase=True,
                retry_badcase_max_times=3,
                retry_badcase_ratio_threshold=6.0,
            )
            wav = wav_t.squeeze(0).detach().cpu().numpy()
        else:
            wav = model.generate(
                text=full_text,
                cfg_value=cfg_value,
                inference_timesteps=22,
                min_len=2,
                max_len=2048,
                retry_badcase=True,
                retry_badcase_max_times=3,
                retry_badcase_ratio_threshold=6.0,
            )
        wav = trim_silence(wav, sr)
        dur = len(wav) / sr
        rms = float(np.sqrt(np.mean(wav**2))) if wav.size else 0.0
        if rms < 0.004:
            continue
        if lo <= dur <= hi:
            if not prefer_slow:
                return wav
            slow_picks.append((dur, wav))
            # If already nicely unhurried (>= target_slow) or we have 2 clean takes, pick the calmer one
            if dur >= target_slow or len(slow_picks) >= 2:
                slow_picks.sort(key=lambda pair: abs(pair[0] - target_slow))
                return slow_picks[0][1]
            continue
        err = (lo - dur) if dur < lo else (dur - hi)
        if err < best_err:
            best_err = err
            best_wav = wav
        print(
            f"    retry {attempt + 1}: dur={dur:.2f}s outside [{lo:.2f}, {hi:.2f}]s for {tts_text[:30]}",
            flush=True,
        )

    if slow_picks:
        slow_picks.sort(key=lambda pair: abs(pair[0] - target_slow))
        return slow_picks[0][1]
    if best_wav is None:
        raise RuntimeError(f"Failed to synthesize audio for: {tts_text}")
    return best_wav


def readable_seconds(en_text: str, clip_seconds: float) -> float:
    """Compute tight, comfortable subtitle display time synced closely to the spoken audio."""
    words = len(en_text.split())
    reading = max(1.6, words / 2.8 + 0.35)
    # Hold ~0.25s past spoken audio end so subtitles disappear cleanly with the voice.
    return round(max(clip_seconds + 0.25, reading), 2)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", help="Comma-separated take IDs to generate (e.g. E1-A1-01-1)")
    parser.add_argument("--force", action="store_true", help="Regenerate takes even if already present")
    parser.add_argument("--remaster-only", action="store_true", help="Re-master existing raw WAVs without running TTS")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    cast = manifest["cast"]
    takes = manifest["takes"]
    only_ids = set(args.only.split(",")) if args.only else None
    needed_roles = {
        t["role"]
        for t in takes
        if (only_ids is None or t["id"] in only_ids) and t.get("voiced") is not False
    }

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    existing_timings: dict[str, dict] = {}
    if TIMINGS_PATH.exists():
        try:
            prev = json.loads(TIMINGS_PATH.read_text(encoding="utf-8"))
            existing_timings = {t["id"]: t for t in prev.get("takes", [])}
        except Exception:
            existing_timings = {}

    model: VoxCPM | None = None
    sr = 44100
    prompt_caches: dict[str, dict] = {}

    def ensure_model() -> tuple[VoxCPM, int]:
        nonlocal model, sr
        if model is not None:
            return model, sr
        dev = "mps" if torch.backends.mps.is_available() else "cpu"
        model_id = str(MODEL_SNAPSHOT) if MODEL_SNAPSHOT.exists() else manifest["model"]
        t0 = time.time()
        print(f"Loading VoxPocket-TTS-Khmer on {dev} from {model_id}...", flush=True)
        model = VoxCPM.from_pretrained(
            hf_model_id=model_id,
            load_denoiser=False,
            optimize=False,
            device=dev,
        )
        sr = model.tts_model.sample_rate
        print(f"Loaded in {time.time() - t0:.1f}s (sr={sr})", flush=True)

        # Ensure Uncle Sok's dedicated reference clip exists before cloning his 4 paragraphs
        sok_cfg = cast["sok"]
        sok_ref = AUDIO_SRC / sok_cfg["reference"]
        if "sok" in needed_roles and not sok_ref.exists():
            sok_ref.parent.mkdir(parents=True, exist_ok=True)
            print(f"Designing Uncle Sok reference voice -> {sok_ref}", flush=True)
            ref_wav = generate_segment(
                model,
                sr,
                sok_cfg["referenceText"],
                prompt_cache=None,
                direction=sok_cfg["direction"],
                style=None,
                base_seed=int(sok_cfg["seed"]),
            )
            sf.write(str(sok_ref), ref_wav, sr)
            print(f"  saved sok-reference.wav ({len(ref_wav) / sr:.2f}s)", flush=True)

        # Pre-build prompt caches only for characters needed by the requested takes
        for role, cfg in cast.items():
            if role not in needed_roles:
                continue
            if "reference" in cfg and "referenceText" in cfg:
                ref_path = AUDIO_SRC / cfg["reference"]
                if not ref_path.exists():
                    raise FileNotFoundError(f"Missing cast reference for {role}: {ref_path}")
                prompt_caches[role] = model.tts_model.build_prompt_cache(
                    prompt_text=clean_tts_text(cfg["referenceText"]),
                    prompt_wav_path=str(ref_path),
                )
                print(f"  cached voice prompt: {role} ({ref_path.name})", flush=True)
        return model, sr

    total = len(takes)
    t_start = time.time()
    for idx, take in enumerate(takes, 1):
        tid = take["id"]
        asset = take["asset"]
        role = take["role"]
        acoustic = take["acoustic"]
        style = take.get("style")
        segments = take["segments"]
        raw_wav = RAW_DIR / f"{asset}.wav"
        ogg_out = OUT_DIR / f"{asset}.ogg"
        m4a_out = OUT_DIR / f"{asset}.m4a"

        if only_ids is not None and tid not in only_ids:
            continue

        if take.get("voiced") is False:
            continue

        already_done = (
            not args.force
            and not args.remaster_only
            and raw_wav.exists()
            and ogg_out.exists()
            and m4a_out.exists()
            and tid in existing_timings
        )
        if already_done:
            print(f"[{idx:02d}/{total}] {tid} (cached, {existing_timings[tid]['clip']:.2f}s)", flush=True)
            continue

        if take.get("premastered") and raw_wav.exists():
            clip_s = master_and_encode(raw_wav, asset, acoustic, premastered=True)
            en_full = " ".join(s["en"] for s in segments)
            km_full = " ".join(s["km"] for s in segments)
            sec = readable_seconds(en_full, clip_s)
            cues = [round(float(s.get("at", 0.0)), 2) for s in segments]
            existing_timings[tid] = {
                "id": tid,
                "asset": asset,
                "role": role,
                "speaker": take["speaker"],
                "wave": take["wave"],
                "acoustic": acoustic,
                "en": en_full,
                "km": km_full,
                "clip": round(clip_s, 2),
                "seconds": sec,
                "chunks": [
                    {"en": seg["en"], "km": seg["km"], "at": cues[i]}
                    for i, seg in enumerate(segments)
                ],
            }
            ordered = [existing_timings[t["id"]] for t in takes if t["id"] in existing_timings]
            TIMINGS_PATH.write_text(
                json.dumps({"language": manifest["language"], "takes": ordered}, ensure_ascii=False, indent=2)
                + "\n",
                encoding="utf-8",
            )
            print(f"[{idx:02d}/{total}] {tid:<26} role={role:<8} clip={clip_s:5.2f}s (premastered cinema)", flush=True)
            continue

        if args.remaster_only and raw_wav.exists() and tid in existing_timings:
            clip_s = master_and_encode(raw_wav, asset, acoustic)
            en_full = " ".join(s["en"] for s in segments)
            km_full = " ".join(s["km"] for s in segments)
            existing_timings[tid]["en"] = en_full
            existing_timings[tid]["km"] = km_full
            existing_timings[tid]["speaker"] = take["speaker"]
            existing_timings[tid]["role"] = role
            existing_timings[tid]["acoustic"] = acoustic
            existing_timings[tid]["clip"] = round(clip_s, 2)
            existing_timings[tid]["seconds"] = readable_seconds(en_full, clip_s)
            ordered = [existing_timings[t["id"]] for t in takes if t["id"] in existing_timings]
            TIMINGS_PATH.write_text(
                json.dumps({"language": manifest["language"], "takes": ordered}, ensure_ascii=False, indent=2)
                + "\n",
                encoding="utf-8",
            )
            print(f"[{idx:02d}/{total}] {tid} remastered ({clip_s:.2f}s)", flush=True)
            continue

        m, sample_rate = ensure_model()
        role_cfg = cast[role]
        p_cache = prompt_caches.get(role)
        direction = role_cfg.get("direction") if p_cache is None else None
        base_seed = int(take.get("seed", 1000 + idx))
        cfg_val = float(take.get("cfg", 1.46 if role == "mey" else 2.12))
        seg_gap = float(take.get("pause", SEGMENT_GAP_S))
        prefer_slow = bool(take.get("preferSlow") or (style and ("slow" in style.lower() or "gentle" in style.lower())))

        seg_wavs: list[np.ndarray] = []
        cues: list[float] = []
        cursor_s = 0.0
        t_take = time.time()
        for s_idx, seg in enumerate(segments):
            cues.append(round(cursor_s, 2))
            w = generate_segment(
                m,
                sample_rate,
                seg["tts"],
                prompt_cache=p_cache,
                direction=direction,
                style=style,
                base_seed=base_seed + s_idx * 17,
                cfg_value=cfg_val,
                prefer_slow=prefer_slow,
            )
            seg_wavs.append(w)
            cursor_s += len(w) / sample_rate
            if s_idx < len(segments) - 1 and seg_gap > 0:
                gap = np.zeros(int(seg_gap * sample_rate), dtype=np.float32)
                seg_wavs.append(gap)
                cursor_s += seg_gap

        joined = np.concatenate(seg_wavs) if len(seg_wavs) > 1 else seg_wavs[0]
        sf.write(str(raw_wav), joined, sample_rate)
        clip_s = master_and_encode(raw_wav, asset, acoustic)
        en_full = " ".join(s["en"] for s in segments)
        km_full = " ".join(s["km"] for s in segments)
        sec = readable_seconds(en_full, clip_s)

        existing_timings[tid] = {
            "id": tid,
            "asset": asset,
            "role": role,
            "speaker": take["speaker"],
            "wave": take["wave"],
            "acoustic": acoustic,
            "en": en_full,
            "km": km_full,
            "clip": round(clip_s, 2),
            "seconds": sec,
            "chunks": [
                {"en": seg["en"], "km": seg["km"], "at": cues[i]}
                for i, seg in enumerate(segments)
            ],
        }
        # Save progress incrementally after every take!
        ordered = [existing_timings[t["id"]] for t in takes if t["id"] in existing_timings]
        TIMINGS_PATH.write_text(
            json.dumps({"language": manifest["language"], "takes": ordered}, ensure_ascii=False, indent=2)
            + "\n",
            encoding="utf-8",
        )
        print(
            f"[{idx:02d}/{total}] {tid:<26} role={role:<8} clip={clip_s:5.2f}s sec={sec:5.2f}s "
            f"(gen {time.time() - t_take:.1f}s)",
            flush=True,
        )

    print(f"Done! Total elapsed: {time.time() - t_start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
