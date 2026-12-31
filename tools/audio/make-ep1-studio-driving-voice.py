#!/usr/bin/env python3
"""Generate and master Episode 1 Studio & Taxi Khmer character voices.

Upgraded natural-human synthesis (24-step smooth VoxPocket-TTS-Khmer, low-CFG conversational
prosody, organic breath tails + continuous quiet room air across segment pauses) and cinema
mastering (warm body EQ, neural de-harshing, subtle room/cabin realism, lush FFT-convolved
dream reverb for Mom Kanha, authentic 1932 rotary carbon-mic phone with layered knocks).

Run via uv (Python 3.11 + torch<2.10 + voxcpm + soundfile + scipy):
    uv run --python 3.11 --with "torch<2.10" --with "torchaudio<2.10" \
        --with voxcpm --with soundfile --with scipy \
        python tools/audio/make-ep1-studio-driving-voice.py --force
"""
from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import tempfile
import time
import zlib
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
import torchaudio
from scipy.signal import butter, fftconvolve, sosfiltfilt
from voxcpm.core import VoxCPM


def _sf_torchaudio_load(uri, *args, **kwargs):
    """Bypass broken torchcodec dylib on torchaudio 2.9 + macOS via native soundfile."""
    data, sr_loaded = sf.read(str(uri), dtype="float32", always_2d=True)
    return torch.from_numpy(data.T.copy()), sr_loaded


torchaudio.load = _sf_torchaudio_load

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
INFERENCE_STEPS = 24


def clean_tts(text: str) -> str:
    """Clean pure Khmer text for VoxPocket (no inter-letter spaces, clean dashes/whitespace)."""
    s = text.strip()
    s = s.replace("—", "… ").replace("–", "… ")
    s = re.sub(r"(?<=[\u1780-\u17ff])\s+(?=[\u1780-\u17ff])", "", s)
    return re.sub(r"\s+", " ", s).strip()


def trim_silence(
    wav: np.ndarray,
    sr: int,
    threshold_db: float = -42.0,
    pad_head: float = 0.032,
    pad_tail: float = 0.110,
) -> np.ndarray:
    """Trim silence gently while keeping natural breath onsets and soft 110ms exhale tails."""
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    if wav.size == 0:
        return wav
    wav = wav - float(np.mean(wav))
    peak = float(np.max(np.abs(wav)))
    if peak < 1e-6:
        return wav
    thresh = peak * (10.0 ** (threshold_db / 20.0))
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
    # Smooth raised-cosine fades prevent abrupt tape-cut artifacts
    fi = min(int(sr * 0.012), len(out) // 4)
    fo = min(int(sr * 0.052), len(out) // 3)
    if fi > 1:
        out[:fi] *= np.sin(np.linspace(0.0, math.pi * 0.5, fi, dtype=np.float32)) ** 2
    if fo > 1:
        out[-fo:] *= np.cos(np.linspace(0.0, math.pi * 0.5, fo, dtype=np.float32)) ** 2
    return out


def _hp(x: np.ndarray, hz: float, sr: int = SR, order: int = 2) -> np.ndarray:
    if len(x) < 32:
        return x
    sos = butter(order, max(18.0, min(hz, sr * 0.45)) / (sr * 0.5), btype="highpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def _lp(x: np.ndarray, hz: float, sr: int = SR, order: int = 2) -> np.ndarray:
    if len(x) < 32:
        return x
    sos = butter(order, max(40.0, min(hz, sr * 0.48)) / (sr * 0.5), btype="lowpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def _bp(x: np.ndarray, lo: float, hi: float, sr: int = SR, order: int = 2) -> np.ndarray:
    if len(x) < 32:
        return x
    sos = butter(
        order,
        [max(20.0, lo) / (sr * 0.5), min(hi, sr * 0.48) / (sr * 0.5)],
        btype="bandpass",
        output="sos",
    )
    return sosfiltfilt(sos, x).astype(np.float32)


def _soft_sat(x: np.ndarray, drive: float = 1.2) -> np.ndarray:
    pk = float(np.max(np.abs(x))) + 1e-9
    return ((np.tanh((x / pk) * drive) / math.tanh(drive)) * pk).astype(np.float32)


def _fade(x: np.ndarray, sr: int = SR, fin: float = 0.012, fout: float = 0.045) -> np.ndarray:
    y = x.copy()
    n = len(y)
    fi = min(int(sr * fin), n // 3)
    fo = min(int(sr * fout), n // 2)
    if fi > 1:
        y[:fi] *= np.sin(np.linspace(0.0, math.pi * 0.5, fi, dtype=np.float32)) ** 2
    if fo > 1:
        y[-fo:] *= np.cos(np.linspace(0.0, math.pi * 0.5, fo, dtype=np.float32)) ** 2
    return y


def join_segments(
    seg_wavs: list[np.ndarray],
    sr: int,
    pause_s: float,
    seed: int,
    room_air_db: float = -58.0,
) -> np.ndarray:
    """Join speech segments with natural breath pauses bridged by ultra-low organic room air."""
    if not seg_wavs:
        return np.zeros(1, dtype=np.float32)
    if len(seg_wavs) == 1:
        return _fade(seg_wavs[0], sr=sr, fin=0.012, fout=0.040)

    gap_n = max(0, int(round(pause_s * sr)))
    parts: list[np.ndarray] = []
    for i, w in enumerate(seg_wavs):
        parts.append(w)
        if i < len(seg_wavs) - 1 and gap_n > 0:
            parts.append(np.zeros(gap_n, dtype=np.float32))
    joined = np.concatenate(parts).astype(np.float32)

    # Continuous ultra-quiet warm room air (~-58 dBFS relative to speech) prevents dead digital tape cuts
    speech_rms = float(np.sqrt(np.mean(np.concatenate(seg_wavs) ** 2))) + 1e-9
    rng = np.random.default_rng(seed & 0xFFFFFFFF)
    air = rng.standard_normal(len(joined)).astype(np.float32)
    air = _bp(air, 85.0, 1250.0, sr=sr, order=2)
    air_rms = float(np.sqrt(np.mean(air**2))) + 1e-9
    # Scale so room tone stays ~42 dB beneath speech RMS (lands ~ -58 dBFS after mastering)
    target_air_rms = speech_rms * (10.0 ** ((room_air_db + 16.0) / 20.0))
    joined = joined + air * (target_air_rms / air_rms)
    return _fade(joined, sr=sr, fin=0.012, fout=0.042)


def _make_ir(
    rt60: float,
    seed: int,
    damp_hz: float = 3400.0,
    predelay_ms: float = 10.0,
    early_taps_ms: list[tuple[float, float]] | None = None,
) -> np.ndarray:
    """Smooth metallic-free physical room/hall impulse response normalized to unit L2 energy."""
    rng = np.random.default_rng(seed)
    n = int(SR * (rt60 * 1.18 + predelay_ms / 1000.0))
    t = np.arange(n, dtype=np.float32) / SR
    pre = int(SR * predelay_ms / 1000.0)
    dt = np.maximum(0.0, t - predelay_ms / 1000.0)
    onset = np.clip(dt / 0.025, 0.0, 1.0) ** 0.75
    decay_lo = np.exp(-6.9078 * dt / max(0.05, rt60))
    decay_hi = np.exp(-6.9078 * dt / max(0.03, rt60 * 0.48))
    noise = rng.standard_normal(n).astype(np.float32)
    tail = _lp(noise, min(950.0, damp_hz * 0.42), SR, 2) * decay_lo * onset * 0.68
    tail += _bp(noise, 400.0, damp_hz, SR, 2) * decay_hi * onset * 0.44
    if pre > 0:
        tail[:pre] = 0.0
    if early_taps_ms:
        for ms, amp in early_taps_ms:
            idx = int(ms * SR / 1000.0)
            if 0 <= idx < n:
                tail[idx] += amp * 0.30
    tail = _lp(tail, damp_hz, SR, 1)
    tail /= float(np.sqrt(np.sum(tail**2))) + 1e-9
    return tail.astype(np.float32)


_IRS: dict[str, np.ndarray] = {}


def _get_ir(name: str) -> np.ndarray:
    if not _IRS:
        _IRS["teak_intimate"] = _make_ir(
            rt60=0.22,
            seed=1101,
            damp_hz=3400.0,
            predelay_ms=5.0,
            early_taps_ms=[(7.0, 0.55), (12.5, 0.40), (19.0, 0.25)],
        )
        _IRS["car_cabin"] = _make_ir(
            rt60=0.16,
            seed=1102,
            damp_hz=2300.0,
            predelay_ms=3.5,
            early_taps_ms=[(5.2, 0.60), (9.8, 0.42), (14.5, 0.28)],
        )
        _IRS["dream_hall"] = _make_ir(
            rt60=1.65,
            seed=1103,
            damp_hz=2600.0,
            predelay_ms=26.0,
            early_taps_ms=[(28.0, 0.45), (54.0, 0.34), (92.0, 0.22)],
        )
        _IRS["dream_rev"] = _make_ir(
            rt60=0.80,
            seed=1104,
            damp_hz=2400.0,
            predelay_ms=8.0,
        )
    return _IRS[name]


def _convolve_wet(x: np.ndarray, ir: np.ndarray, wet: float, tail_s: float = 0.0) -> np.ndarray:
    n_out = len(x) + int(round(tail_s * SR))
    conv = fftconvolve(x, ir, mode="full")[:n_out].astype(np.float32)
    dry = np.pad(x, (0, n_out - len(x)))
    return (dry + conv * wet).astype(np.float32)


def _apply_dream_dsp(x: np.ndarray) -> np.ndarray:
    """Warm, tender, slightly haunting echoing dream acoustics for Mom Kanha (zero metallic aecho)."""
    pre_n = int(round(0.24 * SR))
    padded = np.pad(x, (pre_n, 0))
    # Very gentle reverse-reverb dream glow (-25 dB) that blooms tenderly before Mom speaks
    rev_src = _bp(padded[::-1], 240.0, 2600.0, SR, 2)
    rev_wet = fftconvolve(rev_src, _get_ir("dream_rev"), mode="full")[: len(padded)][::-1].astype(np.float32)
    # Sidechain-duck pre-glow during spoken syllables so Mom's words stay crystal clear & tender
    env = np.abs(padded)
    env_sm = _lp(env, 8.0, SR, 2)
    env_norm = np.clip(env_sm / (float(np.percentile(env_sm, 95)) + 1e-6), 0.0, 1.0)
    rev_ducked = rev_wet * (1.0 - 0.72 * env_norm)
    combined = padded + rev_ducked * 0.065
    # Lush warm dream hall convolution with gentle natural fade-out tail
    out = _convolve_wet(combined, _get_ir("dream_hall"), wet=0.34, tail_s=0.92)
    return _fade(out, sr=SR, fin=0.055, fout=0.45)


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
    """Natural cinema vocal mastering (warm body, de-harsher, transparent dynamics, FFT space) + Opus/AAC encode."""
    profiles = {
        "studio": (
            "highpass=f=78:p=2,lowpass=f=14500:p=1,"
            "equalizer=f=205:t=q:w=1.0:g=1.6,"
            "equalizer=f=480:t=q:w=1.4:g=-0.9,"
            "equalizer=f=2800:t=q:w=1.3:g=0.8,"
            "equalizer=f=5400:t=q:w=1.4:g=-2.2,"
            "acompressor=threshold=-20dB:ratio=1.8:attack=14:release=140:makeup=1.0",
            -15.8,
        ),
        "phone": (
            "highpass=f=270:p=2,lowpass=f=3500:p=2,"
            "equalizer=f=480:t=q:w=1.2:g=1.2,"
            "equalizer=f=1380:t=q:w=1.3:g=2.4,"
            "equalizer=f=2500:t=q:w=1.5:g=0.8,"
            "acompressor=threshold=-20dB:ratio=2.4:attack=8:release=95:makeup=1.5",
            -16.0,
        ),
        "cabin": (
            "highpass=f=85:p=2,lowpass=f=11200:p=1,"
            "equalizer=f=195:t=q:w=1.0:g=1.8,"
            "equalizer=f=440:t=q:w=1.4:g=-1.1,"
            "equalizer=f=2700:t=q:w=1.4:g=1.0,"
            "equalizer=f=5600:t=q:w=1.4:g=-2.2,"
            "acompressor=threshold=-20dB:ratio=1.85:attack=12:release=130:makeup=1.0",
            -16.5,
        ),
        "dream": (
            "highpass=f=92:p=2,lowpass=f=8600:p=1,"
            "equalizer=f=225:t=q:w=1.0:g=2.0,"
            "equalizer=f=480:t=q:w=1.4:g=-0.8,"
            "equalizer=f=2600:t=q:w=1.3:g=0.8,"
            "equalizer=f=5200:t=q:w=1.4:g=-2.4,"
            "acompressor=threshold=-22dB:ratio=1.8:attack=14:release=150:makeup=1.0",
            -17.0,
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

        # Stage 2: numpy/scipy cinema acoustic finishing (organic room air / cabin / analog phone / dream hall)
        sig, _ = sf.read(str(shaped), dtype="float32")
        sig = np.nan_to_num(sig.reshape(-1), nan=0.0, posinf=0.0, neginf=0.0)
        if acoustic == "studio":
            sig = _fade(_convolve_wet(sig, _get_ir("teak_intimate"), wet=0.05, tail_s=0.06), SR, 0.008, 0.055)
        elif acoustic == "cabin":
            sig = _fade(_convolve_wet(sig, _get_ir("car_cabin"), wet=0.065, tail_s=0.05), SR, 0.008, 0.05)
        elif acoustic == "phone":
            # Subtle 1932 carbon-microphone analog warmth + quiet vintage line texture
            sig = _soft_sat(sig, drive=1.20)
            rng = np.random.default_rng(zlib.crc32(asset_name.encode()) & 0xFFFFFFFF)
            line_hiss = _bp(rng.standard_normal(len(sig)).astype(np.float32), 450.0, 2900.0, SR, 2)
            s_rms = float(np.sqrt(np.mean(sig**2))) + 1e-9
            h_rms = float(np.sqrt(np.mean(line_hiss**2))) + 1e-9
            sig = _fade(sig + line_hiss * ((s_rms * 0.012) / h_rms), SR, 0.010, 0.05)
        elif acoustic == "dream":
            sig = _apply_dream_dsp(sig)

        post_wav = Path(td) / "post.wav"
        sf.write(str(post_wav), sig, SR, subtype="FLOAT")

        cur = measure_lufs(post_wav)
        gain = max(-14.0, min(16.0, target_lufs - cur))
        fin = f"volume={gain:.2f}dB,alimiter=limit=0.86:attack=4:release=70:level=0"
        final_wav = Path(td) / "final.wav"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(post_wav), "-af", fin, "-c:a", "pcm_f32le", str(final_wav)],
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", help="Comma-separated keys to regenerate")
    parser.add_argument("--force", action="store_true", help="Regenerate takes even if already cached")
    parser.add_argument("--remaster-only", action="store_true", help="Re-master existing raw WAVs without running TTS")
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

    needed_roles = {
        t["role"] for t in takes if only_keys is None or t["key"] in only_keys
    }

    model: VoxCPM | None = None
    sr = 44100
    caches: dict[str, dict] = {}

    def ensure_model() -> tuple[VoxCPM, int]:
        nonlocal model, sr
        if model is not None:
            return model, sr
        dev = "mps" if torch.backends.mps.is_available() else "cpu"
        model_id = str(MODEL_SNAPSHOT) if MODEL_SNAPSHOT.exists() else manifest["model"]
        t0 = time.time()
        print(f"Loading VoxPocket-TTS-Khmer on {dev}...", flush=True)
        model = VoxCPM.from_pretrained(hf_model_id=model_id, load_denoiser=False, optimize=False, device=dev)
        sr = model.tts_model.sample_rate
        print(f"Loaded in {time.time() - t0:.1f}s (sr={sr})", flush=True)

        for role, cfg in cast.items():
            if role not in needed_roles:
                continue
            ref_path = AUDIO_SRC / cfg["reference"]
            if not ref_path.exists():
                if not cfg.get("direction"):
                    raise FileNotFoundError(f"Missing cast reference for {role}: {ref_path}")
                ref_path.parent.mkdir(parents=True, exist_ok=True)
                ref_seed = int(cfg.get("seed", 1920))
                print(f"  designing {role} reference -> {ref_path.name}", flush=True)
                torch.manual_seed(ref_seed)
                if torch.backends.mps.is_available():
                    torch.mps.manual_seed(ref_seed)
                ref_wav = model.generate(
                    text=f"({cfg['direction']}){clean_tts(cfg['referenceText'])}",
                    cfg_value=1.55,
                    inference_timesteps=INFERENCE_STEPS,
                    min_len=2,
                    max_len=2048,
                    retry_badcase=True,
                    retry_badcase_max_times=3,
                    retry_badcase_ratio_threshold=6.0,
                )
                ref_wav = trim_silence(ref_wav, sr)
                sf.write(str(ref_path), ref_wav, sr, subtype="PCM_16")
                print(f"  saved {ref_path.name} ({len(ref_wav) / sr:.2f}s)", flush=True)
            caches[role] = model.tts_model.build_prompt_cache(
                prompt_text=clean_tts(cfg["referenceText"]),
                prompt_wav_path=str(ref_path),
            )
            print(f"  cached {role}: {ref_path.name}", flush=True)
        return model, sr

    for idx, take in enumerate(takes, 1):
        key = take["key"]
        if only_keys is not None and key not in only_keys:
            continue
        role = take["role"]
        asset = take["asset"]
        acoustic = take["acoustic"]
        phone_knocks = take.get("phoneKnocks")
        raw_wav = RAW_DIR / f"{asset}.wav"
        ogg_out = OUT_DIR / f"{asset}.ogg"
        m4a_out = OUT_DIR / f"{asset}.m4a"

        already_done = (
            not args.force
            and not args.remaster_only
            and raw_wav.exists()
            and ogg_out.exists()
            and m4a_out.exists()
            and key in existing
        )
        if already_done:
            print(f"  [{idx:02d}/{len(takes)}] {key} (cached, {existing[key]['clip']:.2f}s)", flush=True)
            continue

        if (args.remaster_only or (take.get("premasteredRaw") and not args.force)) and raw_wav.exists():
            clip_s, env = master_and_encode(raw_wav, asset, acoustic, phone_knocks=phone_knocks)
            rec = {"key": key, "asset": asset, "role": role, "clip": round(clip_s, 2)}
            if role == "driver":
                rec["envelope"] = env
            existing[key] = rec
            tag = "remastered" if args.remaster_only else "premasteredRaw"
            print(f"  [{idx:02d}/{len(takes)}] {key} ({role}) -> {clip_s:.2f}s ({tag})", flush=True)
            continue

        m, sample_rate = ensure_model()

        # NEVER prepend English (style) or (direction) into generate_with_prompt_cache
        # (VoxPocket can pronounce English tags as Khmer syllables like 'សា'/'សាត់').
        # Pure Khmer text + natural low-CFG + smooth breath pauses yield truly human prosody.
        max_s = take.get("maxSeconds")
        prefer_slow = bool(take.get("preferSlow"))
        parts = take.get("segments") or [take.get("tts") or take["text"]]
        pause_s = float(take.get("pause", 0.34))
        base_seed = int(take["seed"])
        cfg_val = float(take.get("cfg", 1.48 if role in ("kanha", "mey") else 1.50))

        best_wav = None
        best_dur = -1.0 if prefer_slow else 999.0
        n_attempts = 2 if (prefer_slow and max_s is None) else 6
        slow_floor_s = sum(len(clean_tts(p)) for p in parts) / 15.5 + max(0, len(parts) - 1) * pause_s
        for attempt in range(n_attempts):
            seg_wavs = []
            ok = True
            for p_idx, p_text in enumerate(parts):
                seed = base_seed + attempt * 97 + p_idx * 19
                torch.manual_seed(seed)
                if torch.backends.mps.is_available():
                    torch.mps.manual_seed(seed)
                clean_part = clean_tts(p_text)
                w_t, _, _ = m.tts_model.generate_with_prompt_cache(
                    target_text=clean_part,
                    prompt_cache=caches[role],
                    min_len=2,
                    max_len=1800,
                    inference_timesteps=INFERENCE_STEPS,
                    cfg_value=cfg_val,
                    retry_badcase=True,
                    retry_badcase_max_times=3,
                    retry_badcase_ratio_threshold=6.0,
                )
                seg_w = trim_silence(w_t.squeeze(0).detach().cpu().numpy(), sample_rate)
                rms = float(np.sqrt(np.mean(seg_w**2))) if seg_w.size else 0.0
                min_seg_s = 0.24 if len(clean_part) <= 8 else 0.45
                if rms < 0.004 or len(seg_w) / sample_rate < min_seg_s:
                    ok = False
                    break
                seg_wavs.append(seg_w)
            if not ok or not seg_wavs:
                continue
            room_db = -66.0 if acoustic == "dream" else -58.0
            wav = join_segments(seg_wavs, sample_rate, pause_s, seed=base_seed + attempt * 31, room_air_db=room_db)
            dur = len(wav) / sample_rate
            if max_s is None:
                if prefer_slow:
                    cap_s = max(9.5, sum(len(p) for p in parts) / 5.5 + len(parts) * pause_s)
                    if (dur > best_dur and dur <= cap_s) or (best_wav is None):
                        best_wav, best_dur = wav, dur
                    if best_dur >= slow_floor_s and best_dur <= cap_s:
                        break
                else:
                    best_wav, best_dur = wav, dur
                    break
            else:
                # Account for tiny ~0.05s room/cabin reverb tail when checking maxSeconds
                slot_limit = max_s - 0.06
                if dur <= slot_limit:
                    if prefer_slow:
                        if dur > best_dur:
                            best_wav, best_dur = wav, dur
                        if best_dur >= slot_limit * 0.84:
                            break
                    else:
                        best_wav, best_dur = wav, dur
                        break
                elif best_wav is None or (not prefer_slow and dur < best_dur):
                    best_wav, best_dur = wav, dur
                    print(f"    [{key}] attempt {attempt+1}: {dur:.2f}s > max {max_s:.2f}s, retrying...", flush=True)

        assert best_wav is not None, f"Failed {key}"
        sf.write(str(raw_wav), best_wav, sample_rate)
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
        # Save incrementally so partial runs never lose timings
        ordered = [existing[t["key"]] for t in takes if t["key"] in existing]
        TIMINGS_PATH.write_text(json.dumps({"takes": ordered}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"  [{idx:02d}/{len(takes)}] {key} ({role}) -> {clip_s:.2f}s", flush=True)

    ordered = [existing[t["key"]] for t in takes if t["key"] in existing]
    TIMINGS_PATH.write_text(json.dumps({"takes": ordered}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {TIMINGS_PATH} ({len(ordered)} takes).", flush=True)


if __name__ == "__main__":
    main()
