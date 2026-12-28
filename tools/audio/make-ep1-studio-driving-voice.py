#!/usr/bin/env python3
"""Generate and master Episode 1 Studio & Taxi Khmer character voices (smooth 24-step, low-CFG, natural human)."""
from __future__ import annotations

import argparse
import json
import math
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
MANIFEST_PATH = AUDIO_SRC / "studio-driving-km.json"
TIMINGS_PATH = AUDIO_SRC / "studio-driving-timings.json"
OUT_DIR = ROOT / "public/assets/ep1/audio"
RAW_DIR = AUDIO_SRC / "studio-driving-raw"

MODEL_SNAPSHOT = (
    Path.home()
    / ".cache/huggingface/hub/models--muyleanging--VoxPocket-TTS-Khmer/snapshots"
    / "7c4390ed1813b56a5b4c36d5ec29ee6d12eccbcb"
)
SR = 48_000


def clean_tts(text: str) -> str:
    s = text.strip()
    s = re.sub(r"(?<=[\u1780-\u17ff])\s+(?=[\u1780-\u17ff])", "", s)
    return re.sub(r"\s+", " ", s)


def trim_silence(wav: np.ndarray, sr: int, pad_head: float = 0.025, pad_tail: float = 0.085) -> np.ndarray:
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    peak = float(np.max(np.abs(wav))) if wav.size else 0.0
    if peak < 1e-6:
        return wav
    thresh = peak * (10.0 ** (-40.0 / 20.0))
    frame = max(1, int(sr * 0.01))
    n = len(wav) // frame
    if n == 0:
        return wav
    env = np.max(np.abs(wav[: n * frame].reshape(n, frame)), axis=1)
    act = np.flatnonzero(env > thresh)
    if act.size == 0:
        return wav
    s = max(0, int(act[0] * frame - pad_head * sr))
    e = min(len(wav), int((act[-1] + 1) * frame + pad_tail * sr))
    out = wav[s:e].copy()
    fi = min(int(sr * 0.008), len(out) // 4)
    fo = min(int(sr * 0.018), len(out) // 3)
    if fi > 1:
        out[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    if fo > 1:
        out[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    return out


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return float(out)


def measure_lufs(wav_path: Path) -> float:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav_path), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True, text=True, check=False,
    )
    matches = re.findall(r"^\s*I:\s*(-?[0-9.]+)\s+LUFS", proc.stderr, re.M)
    if matches:
        v = float(matches[-1])
        if math.isfinite(v) and v > -65.0:
            return v
    wav, _ = sf.read(str(wav_path), dtype="float32")
    return 20.0 * math.log10(float(np.sqrt(np.mean(wav**2))) + 1e-9) - 3.0


def compute_envelope_16hz(wav_path: Path) -> str:
    """Compute 16 Hz vowel-band (250–2600 Hz) speech loudness envelope ('0'..'9') for taxi driver lip-sync."""
    with tempfile.TemporaryDirectory(prefix="env16-") as td:
        band_wav = Path(td) / "band.wav"
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(wav_path),
                "-af", "highpass=f=250,lowpass=f=2600,aresample=16000,aformat=channel_layouts=mono",
                "-c:a", "pcm_f32le", str(band_wav),
            ],
            check=True,
        )
        wav, sr = sf.read(str(band_wav), dtype="float32")
    hop = max(1, int(round(sr / 16.0)))
    n_frames = max(20, int(math.ceil(len(wav) / hop)))
    vals = np.zeros(n_frames, dtype=np.float32)
    for i in range(n_frames):
        seg = wav[i * hop : (i + 1) * hop]
        vals[i] = float(np.sqrt(np.mean(seg**2))) if seg.size else 0.0
    p95 = float(np.percentile(vals, 96)) if vals.size else 1.0
    scale = max(p95, 1e-4)
    digits = []
    for v in vals:
        norm = min(1.0, max(0.0, (v / scale) ** 0.85))
        if norm < 0.08:
            norm = 0.0
        digits.append(str(min(9, int(round(norm * 9)))))
    return "".join(digits)


def load_sfx_48k(path: Path) -> np.ndarray:
    with tempfile.TemporaryDirectory(prefix="ep1-sfx-") as td:
        w = Path(td) / "sfx.wav"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(path), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_f32le", str(w)],
            check=True,
        )
        data, _ = sf.read(str(w), dtype="float32")
    return np.asarray(data, dtype=np.float32).reshape(-1)


def mix_phone_knocks(voice_48k: np.ndarray, mode: str) -> np.ndarray:
    """Layer subtle distant wood knocks/creak onto Vuthy's phone voice BEFORE carbon-mic bandpass."""
    voice = np.asarray(voice_48k, dtype=np.float32).reshape(-1)
    dur_s = len(voice) / SR
    v_rms = float(np.sqrt(np.mean(voice**2))) + 1e-9
    voice = voice * (0.10 / v_rms)
    k1 = load_sfx_48k(OUT_DIR / "sfx_ep1_studio_knock_1.ogg")[: int(0.45 * SR)]
    k2 = load_sfx_48k(OUT_DIR / "sfx_ep1_studio_knock_2.ogg")[: int(0.45 * SR)]
    k3 = load_sfx_48k(OUT_DIR / "sfx_ep1_studio_knock_3.ogg")[: int(0.45 * SR)]
    events: list[tuple[float, np.ndarray, float]] = []
    if mode == "tail":
        t0 = max(0.35, dur_s - 1.05)
        events = [
            (t0, k1, 0.24),
            (t0 + 0.34, k2, 0.28),
            (t0 + 0.66, k3, 0.32),
        ]
    elif mode == "panic":
        creak = load_sfx_48k(OUT_DIR / "sfx_ep1_studio_door_creak_1.ogg")[: int(1.6 * SR)]
        events = [
            (0.45, creak, 0.14),
            (1.35, k2, 0.26),
            (2.05, k3, 0.32),
            (max(2.50, dur_s - 1.15), k1, 0.36),
            (max(2.82, dur_s - 0.80), k3, 0.42),
        ]
    if not events:
        return voice
    max_len = len(voice)
    for offset_s, bg, _ in events:
        end_i = int(round(offset_s * SR)) + len(bg)
        if end_i > max_len:
            max_len = end_i
    mix = np.zeros(max_len, dtype=np.float32)
    mix[: len(voice)] += voice
    for offset_s, bg, gain in events:
        st = max(0, int(round(offset_s * SR)))
        en = min(max_len, st + len(bg))
        mix[st:en] += bg[: en - st] * gain
    return mix


def master_and_encode(raw_wav: Path, asset_name: str, acoustic: str, phone_knocks: str | None = None) -> tuple[float, str]:
    """Zero atempo, zero asetrate — pure natural cinema mastering + Opus/AAC encode."""
    profiles = {
        "studio": (
            "highpass=f=85,lowpass=f=14500,"
            "equalizer=f=220:t=q:w=1.0:g=1.3,"
            "equalizer=f=3200:t=q:w=1.3:g=1.0,"
            "acompressor=threshold=-18dB:ratio=2.2:attack=9:release=110:makeup=1.2",
            -15.5,
        ),
        "phone": (
            "highpass=f=290,lowpass=f=3400,"
            "equalizer=f=1350:t=q:w=1.2:g=3.0,"
            "equalizer=f=2450:t=q:w=1.7:g=1.2,"
            "acompressor=threshold=-20dB:ratio=3.0:attack=6:release=85:makeup=2.0",
            -16.0,
        ),
        "cabin": (
            "highpass=f=90,lowpass=f=11500,"
            "equalizer=f=190:t=q:w=1.1:g=1.4,"
            "equalizer=f=2900:t=q:w=1.4:g=0.9,"
            "acompressor=threshold=-20dB:ratio=2.0:attack=10:release=120:makeup=1.2",
            -16.5,
        ),
        "dream": (
            "highpass=f=105,lowpass=f=7600,"
            "equalizer=f=240:t=q:w=1.1:g=1.8,"
            "equalizer=f=2400:t=q:w=1.4:g=-1.2,"
            "acompressor=threshold=-24dB:ratio=2.2:attack=10:release=140:makeup=1.4,"
            "aecho=0.82:0.74:72|178|330:0.28|0.16|0.08",
            -17.2,
        ),
    }
    fx, target_lufs = profiles[acoustic]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ep1-sd-") as td:
        src_for_fx = raw_wav
        if acoustic == "phone" and phone_knocks:
            res_w = Path(td) / "res48.wav"
            subprocess.run(
                ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw_wav), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_f32le", str(res_w)],
                check=True,
            )
            v48, _ = sf.read(str(res_w), dtype="float32")
            mixed = mix_phone_knocks(v48, phone_knocks)
            src_for_fx = Path(td) / "mixed48.wav"
            sf.write(str(src_for_fx), mixed, SR, subtype="FLOAT")
        shaped = Path(td) / "shaped.wav"
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(src_for_fx),
                "-af", f"{fx},aresample={SR},aformat=channel_layouts=mono",
                "-c:a", "pcm_f32le", str(shaped),
            ],
            check=True,
        )
        cur = measure_lufs(shaped)
        gain = max(-14.0, min(16.0, target_lufs - cur))
        fin = f"volume={gain:.2f}dB,alimiter=limit=0.88:attack=4:release=70:level=0"
        final_wav = Path(td) / "final.wav"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(shaped), "-af", fin, "-c:a", "pcm_f32le", str(final_wav)],
            check=True,
        )
        env = compute_envelope_16hz(final_wav)
        ogg_path = OUT_DIR / f"{asset_name}.ogg"
        m4a_path = OUT_DIR / f"{asset_name}.m4a"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(final_wav), "-c:a", "libopus", "-b:a", "96k", "-application", "audio", str(ogg_path)],
            check=True,
        )
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(final_wav), "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(m4a_path)],
            check=True,
        )
    return ffprobe_duration(ogg_path), env


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", help="Comma-separated keys to regenerate")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    cast = manifest["cast"]
    takes = manifest["takes"]
    only_keys = set(args.only.split(",")) if args.only else None

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    existing: dict[str, dict] = {}
    if TIMINGS_PATH.exists():
        try:
            existing = {t["key"]: t for t in json.loads(TIMINGS_PATH.read_text(encoding="utf-8")).get("takes", [])}
        except Exception:
            existing = {}

    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    model_id = str(MODEL_SNAPSHOT) if MODEL_SNAPSHOT.exists() else manifest["model"]
    t0 = time.time()
    print(f"Loading VoxPocket-TTS-Khmer on {dev}...", flush=True)
    model = VoxCPM.from_pretrained(hf_model_id=model_id, load_denoiser=False, optimize=False, device=dev)
    sr = model.tts_model.sample_rate
    print(f"Loaded in {time.time() - t0:.1f}s (sr={sr})", flush=True)

    needed_roles = {
        t["role"] for t in takes if only_keys is None or t["key"] in only_keys
    }
    caches: dict[str, dict] = {}
    for role, cfg in cast.items():
        if role not in needed_roles:
            continue
        ref_path = AUDIO_SRC / cfg["reference"]
        if not ref_path.exists() and cfg.get("direction"):
            ref_path.parent.mkdir(parents=True, exist_ok=True)
            ref_seed = int(cfg.get("seed", 1920))
            print(f"  designing {role} reference -> {ref_path.name}", flush=True)
            torch.manual_seed(ref_seed)
            if torch.backends.mps.is_available():
                torch.mps.manual_seed(ref_seed)
            ref_wav = model.generate(
                text=f"({cfg['direction']}){clean_tts(cfg['referenceText'])}",
                cfg_value=1.6,
                inference_timesteps=24,
                min_len=2,
                max_len=2048,
                retry_badcase=True,
                retry_badcase_max_times=3,
                retry_badcase_ratio_threshold=6.0,
            )
            ref_wav = trim_silence(ref_wav, sr)
            sf.write(str(ref_path), ref_wav, sr)
            print(f"  saved {ref_path.name} ({len(ref_wav) / sr:.2f}s)", flush=True)
        caches[role] = model.tts_model.build_prompt_cache(
            prompt_text=clean_tts(cfg["referenceText"]),
            prompt_wav_path=str(ref_path),
        )
        print(f"  cached {role}: {ref_path.name}", flush=True)

    for idx, take in enumerate(takes, 1):
        key = take["key"]
        if only_keys is not None and key not in only_keys:
            continue
        role = take["role"]
        asset = take["asset"]
        acoustic = take["acoustic"]
        raw_wav = RAW_DIR / f"{asset}.wav"
        if take.get("premasteredRaw") and raw_wav.exists():
            clip_s, env = master_and_encode(raw_wav, asset, acoustic)
            rec = {"key": key, "asset": asset, "role": role, "clip": round(clip_s, 2)}
            if role == "driver":
                rec["envelope"] = env
            existing[key] = rec
            print(f"  [{idx:02d}/{len(takes)}] {key} ({role}) -> {clip_s:.2f}s (premasteredRaw)", flush=True)
            continue

        # NEVER prepend English (style) into generate_with_prompt_cache (can leak as 'សា'/'សាត់').
        # Instead, use pure Khmer text + natural clause pauses + slow-pace seed selection when preferSlow is set.
        max_s = take.get("maxSeconds")
        prefer_slow = bool(take.get("preferSlow"))
        parts = take.get("segments") or [take.get("tts") or take["text"]]
        pause_s = float(take.get("pause", 0.36))
        base_seed = int(take["seed"])
        cfg_val = float(take.get("cfg", 1.46 if role == "mey" else 1.50))
        phone_knocks = take.get("phoneKnocks")

        best_wav = None
        best_dur = -1.0 if prefer_slow else 999.0
        n_attempts = 3 if (prefer_slow and max_s is None) else 6
        for attempt in range(n_attempts):
            seg_wavs = []
            ok = True
            for p_idx, p_text in enumerate(parts):
                seed = base_seed + attempt * 97 + p_idx * 19
                torch.manual_seed(seed)
                if torch.backends.mps.is_available():
                    torch.mps.manual_seed(seed)
                w_t, _, _ = model.tts_model.generate_with_prompt_cache(
                    target_text=clean_tts(p_text),
                    prompt_cache=caches[role],
                    min_len=2,
                    max_len=1800,
                    inference_timesteps=24,
                    cfg_value=cfg_val,
                    retry_badcase=True,
                    retry_badcase_max_times=3,
                    retry_badcase_ratio_threshold=6.0,
                )
                seg_w = trim_silence(w_t.squeeze(0).detach().cpu().numpy(), sr)
                rms = float(np.sqrt(np.mean(seg_w**2))) if seg_w.size else 0.0
                min_seg_s = 0.24 if len(clean_tts(p_text)) <= 8 else 0.45
                if rms < 0.004 or len(seg_w) / sr < min_seg_s:
                    ok = False
                    break
                seg_wavs.append(seg_w)
                if p_idx < len(parts) - 1:
                    seg_wavs.append(np.zeros(int(pause_s * sr), dtype=np.float32))
            if not ok or not seg_wavs:
                continue
            wav = np.concatenate(seg_wavs) if len(seg_wavs) > 1 else seg_wavs[0]
            dur = len(wav) / sr
            if max_s is None:
                if prefer_slow:
                    cap_s = max(9.5, sum(len(p) for p in parts) / 5.5 + len(parts) * pause_s)
                    if (dur > best_dur and dur <= cap_s) or (best_wav is None):
                        best_wav, best_dur = wav, dur
                else:
                    best_wav, best_dur = wav, dur
                    break
            else:
                if dur <= max_s:
                    if prefer_slow:
                        if dur > best_dur:
                            best_wav, best_dur = wav, dur
                        # Stop early if we already filled >= 85% of the slot comfortably
                        if best_dur >= max_s * 0.84:
                            break
                    else:
                        best_wav, best_dur = wav, dur
                        break
                elif best_wav is None or (not prefer_slow and dur < best_dur):
                    best_wav, best_dur = wav, dur
                    print(f"    [{key}] attempt {attempt+1}: {dur:.2f}s > max {max_s:.2f}s, retrying...", flush=True)

        assert best_wav is not None, f"Failed {key}"
        sf.write(str(raw_wav), best_wav, sr)
        clip_s, env = master_and_encode(raw_wav, asset, acoustic, phone_knocks=phone_knocks)
        rec = {
            "key": key,
            "asset": asset,
            "role": role,
            "clip": round(clip_s, 2),
        }
        if role == "driver":
            rec["envelope"] = env
        existing[key] = rec
        print(f"  [{idx:02d}/{len(takes)}] {key} ({role}) -> {clip_s:.2f}s", flush=True)

    ordered = [existing[t["key"]] for t in takes if t["key"] in existing]
    TIMINGS_PATH.write_text(json.dumps({"takes": ordered}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {TIMINGS_PATH} ({len(ordered)} takes).", flush=True)


if __name__ == "__main__":
    main()
