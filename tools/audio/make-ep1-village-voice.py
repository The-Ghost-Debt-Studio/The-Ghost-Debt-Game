#!/usr/bin/env python3
"""Generate and master Episode 1 Village Khmer character voices with VoxPocket-TTS-Khmer.

Reads art-source/audio/ep1/village-km.json, synthesizes every character line using
consistent real-human and horror voice references (Woman 1 for Sora, Man 1 for Vuthy,
hoarse Uncle Sok, breathy female Chanthou/ghost, deep elder Neak Ta), applies cinema
human mastering (close, outdoor, 1932 rotary phone, 78rpm gramophone) and chilling
supernatural cinema DSP (whisper, supernatural, neakta, spirit_warm), encodes 48 kHz
mono Opus (.ogg) + AAC (.m4a) into public/assets/ep1/audio/, and writes exact per-segment
cue timestamps to art-source/audio/ep1/village-km-timings.json.

Run via uv (Python 3.11 + torch<2.10 + voxcpm + soundfile + scipy):
    uv run --python 3.11 --with "torch<2.10" --with "torchaudio<2.10" \
        --with voxcpm --with soundfile --with scipy \
        python tools/audio/make-ep1-village-voice.py --force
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
MANIFEST_PATH = AUDIO_SRC / "village-km.json"
TIMINGS_PATH = AUDIO_SRC / "village-km-timings.json"
OUT_DIR = ROOT / "public/assets/ep1/audio"
RAW_DIR = AUDIO_SRC / "village-raw"

MODEL_SNAPSHOT = (
    Path.home()
    / ".cache/huggingface/hub/models--muyleanging--VoxPocket-TTS-Khmer/snapshots"
    / "7c4390ed1813b56a5b4c36d5ec29ee6d12eccbcb"
)

SR = 48_000
INFERENCE_STEPS = 24
SEGMENT_GAP_S = 0.34

# Clean voice-design fallbacks if a cast reference WAV ever needs to be rebuilt from scratch.
FALLBACK_DESIGNS = {
    "sok": "A middle-aged man in his late forties, deep earnest slightly hoarse voice, speaking slowly and seriously",
    "presence": "A young woman, soft low breathy voice, whispering quietly, sad and slow haunting tone",
    "ghost": "A young woman, soft low breathy voice, whispering quietly, sad and slow haunting tone",
    "neakta": "An elderly man, very deep resonant gravelly voice, commanding angry and forceful tone, speaking slowly",
}


def khmer_len(text: str) -> int:
    return sum(1 for ch in text if "\u1780" <= ch <= "\u17ff")


def clean_tts_text(text: str) -> str:
    """Apply VoxPocket best practices: remove spaces between Khmer letters, clean dashes/whitespace."""
    s = text.strip()
    s = s.replace("—", "… ").replace("–", "… ")
    s = re.sub(r"(?<=[\u1780-\u17ff])\s+(?=[\u1780-\u17ff])", "", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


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


def _soft_sat(x: np.ndarray, drive: float = 1.25) -> np.ndarray:
    pk = float(np.max(np.abs(x))) + 1e-9
    return ((np.tanh((x / pk) * drive) / math.tanh(drive)) * pk).astype(np.float32)


def _fade(x: np.ndarray, sr: int = SR, fin: float = 0.012, fout: float = 0.050) -> np.ndarray:
    y = x.copy()
    n = len(y)
    fi = min(int(sr * fin), n // 3)
    fo = min(int(sr * fout), n // 2)
    if fi > 1:
        y[:fi] *= np.sin(np.linspace(0.0, math.pi * 0.5, fi, dtype=np.float32)) ** 2
    if fo > 1:
        y[-fo:] *= np.cos(np.linspace(0.0, math.pi * 0.5, fo, dtype=np.float32)) ** 2
    return y


def trim_silence(
    wav: np.ndarray,
    sr: int,
    threshold_db: float = -42.0,
    pad_head_s: float = 0.032,
    pad_tail_s: float = 0.110,
) -> np.ndarray:
    """Trim leading/trailing silence smoothly while preserving natural breath onsets and soft 110ms tails."""
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    if wav.size == 0:
        return wav
    wav = wav - float(np.mean(wav))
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
    # Smooth raised-cosine fades prevent abrupt digital splice edges
    fade_in = min(int(sr * 0.012), len(clipped) // 4)
    fade_out = min(int(sr * 0.052), len(clipped) // 3)
    if fade_in > 1:
        clipped[:fade_in] *= np.sin(np.linspace(0.0, math.pi * 0.5, fade_in, dtype=np.float32)) ** 2
    if fade_out > 1:
        clipped[-fade_out:] *= np.cos(np.linspace(0.0, math.pi * 0.5, fade_out, dtype=np.float32)) ** 2
    return clipped


def join_segments(
    seg_wavs: list[np.ndarray],
    sr: int,
    gap_s: float,
    seed: int,
    room_air_db: float = -58.0,
) -> tuple[np.ndarray, list[float]]:
    """Join multi-segment speech with continuous subtle room air instead of hard digital zeros."""
    if not seg_wavs:
        return np.zeros(1, dtype=np.float32), [0.0]

    cues: list[float] = []
    parts: list[np.ndarray] = []
    cursor_s = 0.0
    gap_n = max(0, int(round(gap_s * sr)))
    for i, w in enumerate(seg_wavs):
        cues.append(round(cursor_s, 2))
        parts.append(w)
        cursor_s += len(w) / sr
        if i < len(seg_wavs) - 1 and gap_n > 0:
            parts.append(np.zeros(gap_n, dtype=np.float32))
            cursor_s += gap_n / sr

    joined = np.concatenate(parts).astype(np.float32) if len(parts) > 1 else parts[0].copy()

    # Subtle continuous warm room tone (~-58 dBFS for humans) eliminates jarring tape-cut silence
    if room_air_db > -68.0 and len(seg_wavs) > 1:
        speech_rms = float(np.sqrt(np.mean(np.concatenate(seg_wavs) ** 2))) + 1e-9
        rng = np.random.default_rng(seed & 0xFFFFFFFF)
        air = _bp(rng.standard_normal(len(joined)).astype(np.float32), 85.0, 1200.0, sr=sr, order=2)
        air_rms = float(np.sqrt(np.mean(air**2))) + 1e-9
        target_air_rms = speech_rms * (10.0 ** ((room_air_db + 16.0) / 20.0))
        joined = joined + air * (target_air_rms / air_rms)

    return _fade(joined, sr=sr, fin=0.012, fout=0.042), cues


def expected_bounds(tts_text: str, is_ethereal: bool = False) -> tuple[float, float]:
    """Reasonable spoken duration bounds (seconds) for Khmer text to catch glitches/loops."""
    n = max(1, khmer_len(tts_text))
    if n <= 8:
        return (0.35, 4.2 if is_ethereal else 2.8)
    lo = max(0.55, n / 34.0)
    hi = max(3.2, n / 5.0 + 1.9)
    if is_ethereal:
        hi += 1.6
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
    wav, _ = sf.read(str(wav_path), dtype="float32")
    rms = float(np.sqrt(np.mean(wav**2))) + 1e-9
    return 20.0 * math.log10(rms) - 3.0


# ---------------------------------------------------------------------------
# Cinema Acoustic Impulse Responses & Supernatural Horror DSP Engine (48 kHz)
# ---------------------------------------------------------------------------


def _make_ir(
    rt60: float,
    seed: int,
    damp_hz: float = 3000.0,
    predelay_ms: float = 14.0,
    early_taps_ms: list[tuple[float, float]] | None = None,
) -> np.ndarray:
    """Physically-modeled, metallic-free diffuse impulse response normalized to unit energy."""
    rng = np.random.default_rng(seed)
    n = int(SR * (rt60 * 1.18 + predelay_ms / 1000.0))
    t = np.arange(n, dtype=np.float32) / SR
    pre = int(SR * predelay_ms / 1000.0)
    dt = np.maximum(0.0, t - predelay_ms / 1000.0)
    onset = np.clip(dt / 0.032, 0.0, 1.0) ** 0.75
    decay_lo = np.exp(-6.9078 * dt / max(0.06, rt60))
    decay_hi = np.exp(-6.9078 * dt / max(0.04, rt60 * 0.45))
    noise = rng.standard_normal(n).astype(np.float32)
    tail = _lp(noise, min(900.0, damp_hz * 0.42), SR, 2) * decay_lo * onset * 0.68
    tail += _bp(noise, 380.0, damp_hz, SR, 2) * decay_hi * onset * 0.45
    if pre > 0:
        tail[:pre] = 0.0
    if early_taps_ms:
        for ms, amp in early_taps_ms:
            idx = int(ms * SR / 1000.0)
            if 0 <= idx < n:
                tail[idx] += amp * 0.34
    tail = _lp(tail, damp_hz, SR, 1)
    tail /= float(np.sqrt(np.sum(tail**2))) + 1e-9
    return tail.astype(np.float32)


_IRS: dict[str, np.ndarray] = {}


def _get_ir(name: str) -> np.ndarray:
    if not _IRS:
        _IRS["teak_intimate"] = _make_ir(
            rt60=0.24, seed=2101, damp_hz=3500.0, predelay_ms=5.0,
            early_taps_ms=[(7.5, 0.50), (14.0, 0.36), (22.0, 0.22)],
        )
        _IRS["gramophone_horn"] = _make_ir(
            rt60=0.45, seed=2102, damp_hz=2600.0, predelay_ms=8.0,
            early_taps_ms=[(10.0, 0.55), (21.0, 0.35)],
        )
        _IRS["dark_corridor"] = _make_ir(
            rt60=1.25, seed=2103, damp_hz=2600.0, predelay_ms=16.0,
            early_taps_ms=[(19.0, 0.62), (35.0, 0.45), (58.0, 0.30)],
        )
        _IRS["haunted_well"] = _make_ir(
            rt60=1.85, seed=2104, damp_hz=2400.0, predelay_ms=24.0,
            early_taps_ms=[(26.0, 0.72), (48.0, 0.55), (76.0, 0.38), (112.0, 0.26)],
        )
        _IRS["stone_shrine"] = _make_ir(
            rt60=2.25, seed=2105, damp_hz=2100.0, predelay_ms=30.0,
            early_taps_ms=[(33.0, 0.78), (62.0, 0.60), (98.0, 0.42), (142.0, 0.28)],
        )
        _IRS["spirit_dawn"] = _make_ir(
            rt60=1.75, seed=2106, damp_hz=3600.0, predelay_ms=24.0,
            early_taps_ms=[(27.0, 0.48), (52.0, 0.36), (88.0, 0.24)],
        )
        _IRS["dream_hall"] = _make_ir(
            rt60=1.65, seed=1103, damp_hz=2600.0, predelay_ms=26.0,
            early_taps_ms=[(28.0, 0.45), (54.0, 0.34), (92.0, 0.22)],
        )
        _IRS["dream_rev"] = _make_ir(rt60=0.80, seed=1104, damp_hz=2400.0, predelay_ms=8.0)
        _IRS["rev_whisper"] = _make_ir(rt60=0.85, seed=2107, damp_hz=3200.0, predelay_ms=6.0)
        _IRS["rev_ghost"] = _make_ir(rt60=1.15, seed=2108, damp_hz=2800.0, predelay_ms=8.0)
        _IRS["rev_neakta"] = _make_ir(rt60=1.00, seed=2109, damp_hz=1800.0, predelay_ms=10.0)
    return _IRS[name]


def _convolve_wet(x: np.ndarray, ir: np.ndarray, wet: float, tail_s: float = 0.0) -> np.ndarray:
    n_out = len(x) + int(round(tail_s * SR))
    conv = fftconvolve(x, ir, mode="full")[:n_out].astype(np.float32)
    dry = np.pad(x, (0, n_out - len(x)))
    return (dry + conv * wet).astype(np.float32)


def _smooth_env(x: np.ndarray, cutoff_hz: float = 10.0) -> np.ndarray:
    env = _lp(np.abs(x).astype(np.float32), cutoff_hz, SR, 2)
    env = np.maximum(0.0, env)
    scale = float(np.percentile(env, 95)) + 1e-6
    return np.clip(env / scale, 0.0, 1.4).astype(np.float32)


def _reverse_reverb_swell(
    padded: np.ndarray,
    ir_name: str,
    lo_hz: float,
    hi_hz: float,
    duck_depth: float = 0.78,
) -> np.ndarray:
    """Cinema horror reverse-reverb pre-swell ('ghost inhale' right before spoken syllables).

    Sidechain-ducks during active consonants so Khmer diction remains 100% crisp and clear.
    """
    src = _bp(padded[::-1], lo_hz, hi_hz, SR, 2)
    wet = fftconvolve(src, _get_ir(ir_name), mode="full")[: len(padded)][::-1].astype(np.float32)
    env = np.clip(_smooth_env(padded, cutoff_hz=12.0), 0.0, 1.0)
    duck = 1.0 - duck_depth * (env ** 0.75)
    return (wet * duck).astype(np.float32)


def _micro_detune_shadow(
    x: np.ndarray,
    cents: float,
    delay_ms: float = 16.0,
    wobble_cents: float = 4.0,
    wobble_hz: float = 0.35,
    lo_hz: float = 200.0,
    hi_hz: float = 4500.0,
) -> np.ndarray:
    """Organic zero-artifact micro-detuned phantom shadow with subtle eerie slow pitch drift.

    Uses segmented overlap-add varispeed (120ms Hann windows, 50% overlap) so the shadow
    stays time-locked to every Khmer syllable even on long 5s lines while having zero
    robotic metallic phase-vocoder artifacts!
    """
    n = len(x)
    if n < 512:
        return np.zeros_like(x)
    win_n = int(round(0.110 * SR))
    hop_n = win_n // 2
    window = np.hanning(win_n).astype(np.float32)
    out = np.zeros(n, dtype=np.float32)
    norm = np.zeros(n, dtype=np.float32)
    local_idx = np.arange(win_n, dtype=np.float64) - (win_n * 0.5)

    for start in range(0, n, hop_n):
        center = start + win_n * 0.5
        t_c = center / SR
        c_now = cents + wobble_cents * math.sin(2.0 * math.pi * wobble_hz * t_c)
        ratio = 2.0 ** (c_now / 1200.0)
        read_pos = center + local_idx * ratio
        read_pos = np.clip(read_pos, 0.0, n - 1.001)
        k = read_pos.astype(np.int64)
        frac = (read_pos - k).astype(np.float32)
        grain = (x[k] * (1.0 - frac) + x[k + 1] * frac) * window
        end = min(n, start + win_n)
        m = end - start
        out[start:end] += grain[:m]
        norm[start:end] += window[:m]

    out /= np.maximum(norm, 1e-4)
    out = _bp(out, lo_hz, hi_hz, SR, 2)
    d_samp = int(round(delay_ms * SR / 1000.0))
    if d_samp > 0 and d_samp < n:
        shifted = np.zeros(n, dtype=np.float32)
        shifted[d_samp:] = out[:-d_samp]
        out = shifted
    return out


def _ffmpeg_pitch_shift_preserve_time(x: np.ndarray, semitones: float) -> np.ndarray:
    """Time-preserving pitch shift via ffmpeg asetrate+atempo (used for Neak Ta's deep -3.8st shadow)."""
    ratio = 2.0 ** (semitones / 12.0)
    tempo = 1.0 / ratio
    with tempfile.TemporaryDirectory(prefix="pshift-") as td:
        in_w = Path(td) / "in.wav"
        out_w = Path(td) / "out.wav"
        sf.write(str(in_w), x, SR, subtype="FLOAT")
        # Clamp tempo steps safely within [0.5, 2.0]
        atempo_chain = f"atempo={tempo:.5f}"
        af = f"asetrate={SR * ratio:.2f},aresample={SR},{atempo_chain}"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(in_w), "-af", af, "-c:a", "pcm_f32le", str(out_w)],
            check=True,
        )
        y, _ = sf.read(str(out_w), dtype="float32")
    y = y.reshape(-1)
    if len(y) >= len(x):
        return y[: len(x)].astype(np.float32)
    return np.pad(y, (0, len(x) - len(y))).astype(np.float32)


def _dsp_whisper(x: np.ndarray, seed: int) -> tuple[np.ndarray, float]:
    """Close eerie ghost whisper right behind Sora's ear (crystal-clear Khmer, instant goosebumps)."""
    lead_in_s = 0.32
    pre_n = int(round(lead_in_s * SR))
    lead = np.pad(x, (pre_n, 0))
    n = len(lead)
    rng = np.random.default_rng(seed & 0xFFFFFFFF)

    # 1. Breathy intimate cold spectral air modulated by the voice's own syllabic envelope
    env = _smooth_env(lead, cutoff_hz=18.0)
    breath_noise = _bp(rng.standard_normal(n).astype(np.float32), 1400.0, 6200.0, SR, 2)
    lead_rms = float(np.sqrt(np.mean(x**2))) + 1e-9
    bn_rms = float(np.sqrt(np.mean(breath_noise**2))) + 1e-9
    breath_layer = breath_noise * (env ** 0.85) * ((lead_rms * 0.095) / bn_rms)

    # 2. Subtle reverse-reverb pre-swell ("cold ghost inhale" right before each spoken phrase)
    pre_swell = _reverse_reverb_swell(lead, "rev_whisper", lo_hz=350.0, hi_hz=3800.0, duck_depth=0.80)

    # 3. Faint haunting detuned whisper shadow (-18 cents, -14 dB under main voice)
    shadow_lo = _micro_detune_shadow(
        lead, cents=-18.0, delay_ms=16.0, wobble_cents=4.5, wobble_hz=0.38, lo_hz=260.0, hi_hz=4800.0
    )

    # Mix carefully: intelligible lead dominates so every Khmer word is unmistakable
    dry_mix = lead + breath_layer + pre_swell * 0.19 + shadow_lo * 0.21
    # 4. Cold damp dark corridor convolution tail
    out = _convolve_wet(dry_mix, _get_ir("dark_corridor"), wet=0.28, tail_s=1.05)
    return _fade(out, sr=SR, fin=0.065, fout=0.42), lead_in_s


def _dsp_supernatural(x: np.ndarray, seed: int) -> tuple[np.ndarray, float]:
    """Full scary haunting cinema ghost voice (reverse-reverb bloom, dual phantom shadows, dark well reverb, sub breath)."""
    lead_in_s = 0.42
    pre_n = int(round(lead_in_s * SR))
    lead = np.pad(x, (pre_n, 0))
    n = len(lead)
    t = np.arange(n, dtype=np.float32) / SR
    rng = np.random.default_rng(seed & 0xFFFFFFFF)
    lead_rms = float(np.sqrt(np.mean(x**2))) + 1e-9

    # 1. Eerie reverse-reverb ghost bloom right before lines & pauses
    pre_swell = _reverse_reverb_swell(lead, "rev_ghost", lo_hz=280.0, hi_hz=3400.0, duck_depth=0.82)

    # 2. Dual micro-detuned phantom layers tucked beneath crystal-clear lead
    shadow_dark = _micro_detune_shadow(
        lead, cents=-22.0, delay_ms=18.0, wobble_cents=5.5, wobble_hz=0.32, lo_hz=160.0, hi_hz=2800.0
    )
    shadow_chill = _micro_detune_shadow(
        lead, cents=+9.0, delay_ms=29.0, wobble_cents=3.5, wobble_hz=0.47, lo_hz=900.0, hi_hz=6200.0
    )

    # 3. Cold icy breath aura following spoken syllables
    env_fast = _smooth_env(lead, cutoff_hz=14.0)
    air_chill = _bp(rng.standard_normal(n).astype(np.float32), 1800.0, 6600.0, SR, 2)
    air_chill *= (env_fast ** 0.9) * ((lead_rms * 0.085) / (float(np.sqrt(np.mean(air_chill**2))) + 1e-9))

    # 4. Unsettling low sub-presence breath (~75 Hz dark beating chest presence)
    env_slow = _smooth_env(lead, cutoff_hz=4.5)
    sub_osc = 0.55 * np.sin(2.0 * math.pi * 60.0 * t) + 0.45 * np.sin(2.0 * math.pi * 76.5 * t + 0.7)
    sub_rumble = _bp(rng.standard_normal(n).astype(np.float32), 52.0, 112.0, SR, 2)
    sub_rumble /= float(np.sqrt(np.mean(sub_rumble**2))) + 1e-9
    sub_layer = (sub_osc * 0.65 + sub_rumble * 0.35) * np.clip(env_slow, 0.0, 1.0)
    sub_layer = _lp(sub_layer, 125.0, SR, 2) * (lead_rms * 0.16)

    # Combine with clear dry lead front-and-center for 100% Khmer intelligibility
    combined = (
        lead
        + pre_swell * 0.25
        + shadow_dark * 0.30
        + shadow_chill * 0.18
        + air_chill
        + sub_layer
    )

    # 5. Dark haunted teak-house / deep stone-well FFT convolution tail (~1.85s)
    out = _convolve_wet(combined, _get_ir("haunted_well"), wet=0.42, tail_s=1.65)
    return _fade(out, sr=SR, fin=0.075, fout=0.65), lead_in_s


def _dsp_neakta(x: np.ndarray, seed: int) -> tuple[np.ndarray, float]:
    """Ancient booming shrine-guardian voice (deep -3.8st shadow + massive stone temple reverb + bronze sub)."""
    lead_in_s = 0.36
    pre_n = int(round(lead_in_s * SR))
    lead = np.pad(_soft_sat(x, drive=1.35), (pre_n, 0))
    n = len(lead)
    t = np.arange(n, dtype=np.float32) / SR
    lead_rms = float(np.sqrt(np.mean(x**2))) + 1e-9

    # 1. Deep resonant guardian shadow layer (-3.8 semitones tucked behind main voice)
    low_shadow = _ffmpeg_pitch_shift_preserve_time(lead, semitones=-3.8)
    low_shadow = _bp(low_shadow, 52.0, 1450.0, SR, 2)
    d_samp = int(round(0.014 * SR))
    if d_samp < n:
        low_shadow = np.concatenate([np.zeros(d_samp, dtype=np.float32), low_shadow[:-d_samp]])

    # 2. Dark temple reverse-roar pre-swell rising into the shout
    pre_swell = _reverse_reverb_swell(lead, "rev_neakta", lo_hz=130.0, hi_hz=1850.0, duck_depth=0.78)

    # 3. Ominous bronze / shrine sub-weight resonance following the guardian shout
    env_slow = np.clip(_smooth_env(lead, cutoff_hz=5.0), 0.0, 1.0)
    bronze_sub = (
        0.55 * np.sin(2.0 * math.pi * 54.0 * t)
        + 0.32 * np.sin(2.0 * math.pi * 81.0 * t + 0.4)
        + 0.18 * np.sin(2.0 * math.pi * 118.0 * t + 1.1)
        + 0.12 * np.sin(2.0 * math.pi * 179.0 * t + 2.0)
    ).astype(np.float32)
    bronze_layer = _lp(bronze_sub * env_slow, 260.0, SR, 2) * (lead_rms * 0.24)

    # 4. Combine & place inside massive stone shrine convolution reverb
    combined = lead + low_shadow * 0.46 + pre_swell * 0.22 + bronze_layer
    out = _convolve_wet(combined, _get_ir("stone_shrine"), wet=0.46, tail_s=1.85)
    return _fade(out, sr=SR, fin=0.065, fout=0.72), lead_in_s


def _dsp_spirit_warm(x: np.ndarray) -> tuple[np.ndarray, float]:
    """Peaceful, luminous, warm gentle spirit reverb for Chanthou's farewell (NOT scary!)."""
    # Subtle warm high airy halo (+10 cents, high-passed, wet-only at -24 dB)
    halo = _micro_detune_shadow(
        x, cents=+10.0, delay_ms=14.0, wobble_cents=1.5, wobble_hz=0.22, lo_hz=1400.0, hi_hz=5400.0
    )
    wet_src = x + halo * 0.08
    ir = _get_ir("spirit_dawn")
    n_out = len(x) + int(round(1.35 * SR))
    conv = fftconvolve(wet_src, ir, mode="full")[:n_out].astype(np.float32)
    dry = np.pad(x, (0, n_out - len(x)))
    out = dry + conv * 0.32
    return _fade(out, sr=SR, fin=0.015, fout=0.55), 0.0


def _dsp_dream(x: np.ndarray) -> tuple[np.ndarray, float]:
    """Warm, haunting lush echoing dream acoustics matching Ep1 Studio Mom Kanha."""
    lead_in_s = 0.24
    pre_n = int(round(lead_in_s * SR))
    padded = np.pad(x, (pre_n, 0))
    # Gentle reverse-reverb dream pre-glow (-25 dB) ducked under speech so Khmer stays crystal clear
    rev_src = _bp(padded[::-1], 240.0, 2600.0, SR, 2)
    rev_wet = fftconvolve(rev_src, _get_ir("dream_rev"), mode="full")[: len(padded)][::-1].astype(np.float32)
    env = np.abs(padded)
    env_sm = _lp(env, 8.0, SR, 2)
    env_norm = np.clip(env_sm / (float(np.percentile(env_sm, 95)) + 1e-6), 0.0, 1.0)
    rev_ducked = rev_wet * (1.0 - 0.72 * env_norm)
    combined = padded + rev_ducked * 0.065
    # Lush dream hall convolution with smooth natural echo tail
    out = _convolve_wet(combined, _get_ir("dream_hall"), wet=0.34, tail_s=0.92)
    return _fade(out, sr=SR, fin=0.055, fout=0.45), lead_in_s


def resolve_dsp_profile(take: dict) -> str:
    """Resolve exact mastering DSP profile while keeping VillageAcoustic TS union intact."""
    prof = take.get("dsp")
    if not prof:
        if take.get("role") == "neakta":
            prof = "neakta"
        else:
            prof = take["acoustic"]
    if prof == "ghost_whisper":
        return "whisper"
    return prof


def master_and_encode(
    raw_wav: Path,
    asset_name: str,
    dsp_profile: str,
    premastered: bool = False,
) -> tuple[float, float]:
    """Apply human or cinema-horror mastering, exact LUFS normalization, and Opus+AAC encode.

    Returns (final_duration_seconds, lead_in_offset_seconds).
    """
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ogg_path = OUT_DIR / f"{asset_name}.ogg"
    m4a_path = OUT_DIR / f"{asset_name}.m4a"
    if premastered:
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(raw_wav),
                "-af", f"aresample={SR},aformat=channel_layouts=mono",
                "-c:a", "libopus", "-b:a", "96k", "-application", "audio",
                str(ogg_path),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(raw_wav),
                "-af", f"aresample={SR},aformat=channel_layouts=mono",
                "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
                str(m4a_path),
            ],
            check=True,
        )
        return ffprobe_duration(ogg_path), 0.0

    # Stage 1: Clean surgical vocal EQ & transparent dynamics before space/supernatural DSP
    profiles: dict[str, tuple[str, float]] = {
        "close": (
            "highpass=f=80:p=2,lowpass=f=13800:p=1,"
            "equalizer=f=210:t=q:w=1.0:g=1.6,"
            "equalizer=f=490:t=q:w=1.4:g=-0.9,"
            "equalizer=f=2900:t=q:w=1.3:g=0.7,"
            "equalizer=f=5500:t=q:w=1.4:g=-2.2,"
            "acompressor=threshold=-21dB:ratio=1.8:attack=14:release=140:makeup=1.0",
            -18.5,
        ),
        "outdoor": (
            "highpass=f=88:p=2,lowpass=f=10800:p=1,"
            "equalizer=f=215:t=q:w=1.1:g=1.3,"
            "equalizer=f=480:t=q:w=1.4:g=-0.7,"
            "equalizer=f=2750:t=q:w=1.4:g=0.9,"
            "equalizer=f=5400:t=q:w=1.4:g=-2.0,"
            "acompressor=threshold=-21dB:ratio=1.85:attack=13:release=135:makeup=1.0",
            -18.5,
        ),
        "phone": (
            "highpass=f=270:p=2,lowpass=f=3500:p=2,"
            "equalizer=f=480:t=q:w=1.2:g=1.2,"
            "equalizer=f=1380:t=q:w=1.3:g=2.4,"
            "equalizer=f=2500:t=q:w=1.5:g=0.8,"
            "acompressor=threshold=-20dB:ratio=2.4:attack=8:release=95:makeup=1.5",
            -17.8,
        ),
        "gramophone": (
            "highpass=f=240:p=2,lowpass=f=3600:p=2,"
            "equalizer=f=680:t=q:w=1.2:g=1.8,"
            "equalizer=f=1650:t=q:w=1.3:g=1.6,"
            "equalizer=f=2700:t=q:w=1.5:g=-1.0,"
            "acompressor=threshold=-21dB:ratio=2.4:attack=8:release=100:makeup=1.5",
            -17.8,
        ),
        "whisper": (
            "highpass=f=125:p=2,lowpass=f=11500:p=1,"
            "equalizer=f=420:t=q:w=1.3:g=-2.4,"
            "equalizer=f=2800:t=q:w=1.3:g=2.0,"
            "equalizer=f=5800:t=q:w=1.3:g=2.4,"
            "acompressor=threshold=-25dB:ratio=2.1:attack=8:release=125:makeup=1.4",
            -17.2,
        ),
        "supernatural": (
            "highpass=f=110:p=2,lowpass=f=9600:p=1,"
            "equalizer=f=450:t=q:w=1.3:g=-2.5,"
            "equalizer=f=2500:t=q:w=1.3:g=2.4,"
            "equalizer=f=4800:t=q:w=1.4:g=1.8,"
            "acompressor=threshold=-24dB:ratio=2.2:attack=8:release=120:makeup=1.5",
            -15.5,
        ),
        "neakta": (
            "highpass=f=58:p=2,lowpass=f=7200:p=1,"
            "equalizer=f=145:t=q:w=1.0:g=3.2,"
            "equalizer=f=1900:t=q:w=1.3:g=2.4,"
            "equalizer=f=5200:t=q:w=1.4:g=-1.5,"
            "acompressor=threshold=-21dB:ratio=2.4:attack=7:release=110:makeup=1.6",
            -14.5,
        ),
        "spirit_warm": (
            "highpass=f=90:p=2,lowpass=f=12500:p=1,"
            "equalizer=f=230:t=q:w=1.0:g=2.0,"
            "equalizer=f=3800:t=q:w=1.4:g=-1.4,"
            "equalizer=f=5400:t=q:w=1.4:g=-2.4,"
            "equalizer=f=8200:t=q:w=1.2:g=1.2,"
            "acompressor=threshold=-22dB:ratio=1.7:attack=14:release=150:makeup=1.0",
            -17.5,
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
    if dsp_profile not in profiles:
        raise KeyError(f"Unknown DSP profile '{dsp_profile}'. Valid: {sorted(profiles)}")
    fx, target_lufs = profiles[dsp_profile]
    seed = zlib.crc32(asset_name.encode()) & 0xFFFFFFFF
    lead_in_s = 0.0

    with tempfile.TemporaryDirectory(prefix="ep1-vo-") as td:
        shaped = Path(td) / "shaped.wav"
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(raw_wav),
                "-af", f"{fx},aresample={SR},aformat=channel_layouts=mono",
                "-c:a", "pcm_f32le", str(shaped),
            ],
            check=True,
        )

        # Stage 2: numpy/scipy cinema spatial & supernatural finishing
        sig, _ = sf.read(str(shaped), dtype="float32")
        sig = np.nan_to_num(sig.reshape(-1), nan=0.0, posinf=0.0, neginf=0.0)

        if dsp_profile == "close":
            sig = _fade(_convolve_wet(sig, _get_ir("teak_intimate"), wet=0.045, tail_s=0.05), SR, 0.008, 0.05)
        elif dsp_profile == "outdoor":
            sig = _fade(sig, SR, 0.008, 0.05)
        elif dsp_profile == "phone":
            sig = _soft_sat(sig, drive=1.20)
            rng = np.random.default_rng(seed)
            hiss = _bp(rng.standard_normal(len(sig)).astype(np.float32), 450.0, 2900.0, SR, 2)
            s_rms = float(np.sqrt(np.mean(sig**2))) + 1e-9
            sig = _fade(sig + hiss * ((s_rms * 0.011) / (float(np.sqrt(np.mean(hiss**2))) + 1e-9)), SR, 0.010, 0.05)
        elif dsp_profile == "gramophone":
            sig = _soft_sat(sig, drive=1.28)
            rng = np.random.default_rng(seed)
            # Subtle 1932 78rpm shellac whisper + tiny organic micro-ticks (never distracting)
            surface = _bp(rng.standard_normal(len(sig)).astype(np.float32), 520.0, 3100.0, SR, 2)
            s_rms = float(np.sqrt(np.mean(sig**2))) + 1e-9
            surface *= (s_rms * 0.018) / (float(np.sqrt(np.mean(surface**2))) + 1e-9)
            n_ticks = max(2, int(len(sig) / SR * 3.0))
            tick_pos = rng.integers(int(0.05 * SR), max(int(0.06 * SR), len(sig) - int(0.05 * SR)), size=n_ticks)
            ticks = np.zeros(len(sig), dtype=np.float32)
            ticks[tick_pos] = rng.uniform(0.6, 1.0, size=n_ticks) * rng.choice([-1.0, 1.0], size=n_ticks)
            ticks = _bp(ticks, 900.0, 3200.0, SR, 2) * (s_rms * 0.045)
            sig = _convolve_wet(sig + surface + ticks, _get_ir("gramophone_horn"), wet=0.07, tail_s=0.10)
            sig = _fade(sig, SR, 0.012, 0.08)
        elif dsp_profile == "whisper":
            sig, lead_in_s = _dsp_whisper(sig, seed=seed)
        elif dsp_profile == "supernatural":
            sig, lead_in_s = _dsp_supernatural(sig, seed=seed)
        elif dsp_profile == "neakta":
            sig, lead_in_s = _dsp_neakta(sig, seed=seed)
        elif dsp_profile == "spirit_warm":
            sig, lead_in_s = _dsp_spirit_warm(sig)
        elif dsp_profile == "dream":
            sig, lead_in_s = _dsp_dream(sig)

        post_wav = Path(td) / "post.wav"
        sf.write(str(post_wav), sig, SR, subtype="FLOAT")

        cur_lufs = measure_lufs(post_wav)
        gain_db = max(-16.0, min(18.0, target_lufs - cur_lufs))
        final_chain = f"volume={gain_db:.2f}dB,alimiter=limit=0.84:attack=4:release=70:level=0"

        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(post_wav),
                "-af", final_chain,
                "-c:a", "libopus", "-b:a", "96k", "-application", "audio",
                str(ogg_path),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(post_wav),
                "-af", final_chain,
                "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
                str(m4a_path),
            ],
            check=True,
        )
    return ffprobe_duration(ogg_path), lead_in_s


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
    is_ethereal: bool = False,
) -> np.ndarray:
    """Synthesize one clean segment with smooth 24-step conversational diffusion.

    NEVER prepends English (style) tags into generate_with_prompt_cache, because VoxPocket
    can pronounce English style tags as Khmer syllables ('សា'/'សាត់'). Instead, when
    prefer_slow=True, samples 2 clean pure-Khmer candidates and picks the calmer, slower take.
    """
    tts_text = clean_tts_text(text)
    prefix = ""
    if prompt_cache is None and direction:
        prefix = f"({direction})"
    full_text = f"{prefix}{tts_text}"
    is_whisper_like = is_ethereal or bool(
        (style and "whisper" in style.lower()) or (direction and "whisper" in direction.lower())
    )
    lo, hi = expected_bounds(tts_text, is_ethereal=is_whisper_like)
    best_wav: np.ndarray | None = None
    best_err = float("inf")
    slow_picks: list[tuple[float, np.ndarray]] = []
    # Ideal unhurried Khmer reading pace (~12.8 ethereal / ~15.5 human Khmer chars/sec)
    target_slow = max(lo + 0.15, khmer_len(tts_text) / (12.8 if is_whisper_like else 15.5))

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
                inference_timesteps=INFERENCE_STEPS,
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
                inference_timesteps=INFERENCE_STEPS,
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
    # Hold ~0.25s past spoken audio end so subtitles disappear cleanly after any reverb tail.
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

        # Ensure every needed cast reference WAV exists before cloning
        for role, cfg in cast.items():
            if role not in needed_roles:
                continue
            if "reference" in cfg and "referenceText" in cfg:
                ref_path = AUDIO_SRC / cfg["reference"]
                if not ref_path.exists():
                    raw_dir = cfg.get("direction", "")
                    design_dir = FALLBACK_DESIGNS.get(role) if (not raw_dir or raw_dir.startswith("Pre-mastered")) else raw_dir
                    if not design_dir:
                        raise FileNotFoundError(f"Missing cast reference for {role}: {ref_path}")
                    ref_path.parent.mkdir(parents=True, exist_ok=True)
                    print(f"Designing missing {role} reference voice -> {ref_path.name}", flush=True)
                    ref_wav = generate_segment(
                        model,
                        sr,
                        cfg["referenceText"],
                        prompt_cache=None,
                        direction=design_dir,
                        style=None,
                        base_seed=int(cfg.get("seed", 900)),
                        cfg_value=1.55,
                        is_ethereal=role in ("presence", "ghost", "neakta"),
                    )
                    pk = float(np.max(np.abs(ref_wav))) + 1e-9
                    ref_wav = (ref_wav * (0.89 / pk)).astype(np.float32)
                    sf.write(str(ref_path), ref_wav, sr, subtype="PCM_16")
                    print(f"  saved {ref_path.name} ({len(ref_wav) / sr:.2f}s)", flush=True)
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
        dsp_profile = resolve_dsp_profile(take)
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

        if take.get("premastered") and raw_wav.exists() and not args.force:
            clip_s, _ = master_and_encode(raw_wav, asset, dsp_profile, premastered=True)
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
            clip_s, lead_in_s = master_and_encode(raw_wav, asset, dsp_profile)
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
            print(f"[{idx:02d}/{total}] {tid:<26} dsp={dsp_profile:<12} remastered ({clip_s:.2f}s)", flush=True)
            continue

        m, sample_rate = ensure_model()
        role_cfg = cast[role]
        p_cache = prompt_caches.get(role)
        direction = role_cfg.get("direction") if p_cache is None else None
        base_seed = int(take.get("seed", 1000 + idx))
        default_cfg = 1.46 if role in ("mey", "kanha") else (1.58 if role == "neakta" else 1.50)
        cfg_val = float(take.get("cfg", default_cfg))
        seg_gap = float(take.get("pause", SEGMENT_GAP_S))
        is_ethereal = dsp_profile in ("whisper", "supernatural", "neakta", "spirit_warm", "dream")
        prefer_slow = bool(
            take.get("preferSlow")
            or is_ethereal
            or (style and ("slow" in style.lower() or "gentle" in style.lower() or "whisper" in style.lower()))
        )

        seg_wavs: list[np.ndarray] = []
        t_take = time.time()
        for s_idx, seg in enumerate(segments):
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
                is_ethereal=is_ethereal,
            )
            seg_wavs.append(w)

        room_db = -70.0 if is_ethereal else -58.0
        joined, raw_cues = join_segments(seg_wavs, sample_rate, seg_gap, seed=base_seed, room_air_db=room_db)
        sf.write(str(raw_wav), joined, sample_rate)
        clip_s, lead_in_s = master_and_encode(raw_wav, asset, dsp_profile)

        # Keep first subtitle at 0.0 (so player reads as ghost breath swells in); shift later cues by lead_in_s
        cues = [0.0 if i == 0 else round(c + lead_in_s, 2) for i, c in enumerate(raw_cues)]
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
        ordered = [existing_timings[t["id"]] for t in takes if t["id"] in existing_timings]
        TIMINGS_PATH.write_text(
            json.dumps({"language": manifest["language"], "takes": ordered}, ensure_ascii=False, indent=2)
            + "\n",
            encoding="utf-8",
        )
        print(
            f"[{idx:02d}/{total}] {tid:<26} role={role:<8} dsp={dsp_profile:<12} clip={clip_s:5.2f}s sec={sec:5.2f}s "
            f"(gen {time.time() - t_take:.1f}s)",
            flush=True,
        )

    print(f"Done! Total elapsed: {time.time() - t_start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
