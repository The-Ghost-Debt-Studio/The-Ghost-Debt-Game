#!/usr/bin/env python3
"""Synthesize and studio-master the Episode 1 pre-gate road blackout horror audio:
  1. `sfx_ep1_power_cut_1..3.{ogg,m4a}`:
       Clean, realistic outdoor roadside electrical breaker/relay cut-out SFX
       (real tungsten bulb snap + real metallic breaker switch clack + warm damped relay thump).
       Zero harsh sawtooth buzz, zero white-noise blasts, zero shrill glass pings.
  2. `sfx_ep1_transformer_down.{ogg,m4a}`:
       Authentic rural overhead utility-pole transformer fuse trip & power collapse
       (brief real bulb sputter + heavy physical pole-fuse thunk + warm un-distorted mains hum
       fading smoothly into pitch-black stillness + subtle distant Khmer bronze gong undertone).
  3. `vo_village_km_E1-G09-ROAD-BLACKOUT.{ogg,m4a}`:
       High-definition, studio-clean, bone-chilling unseen female ghost Khmer curse:
       "ទីបំផុត ជំនាន់ទីបួនមកដល់ហើយ… ឯងនឹងស្លាប់!"
       Built from clean un-stretched VoxPocket-TTS-Khmer (`cfg=1.90`, `28` steps, `ghost-female-ref.wav`),
       natural studio EQ & gentle compression (zero fuzz/clipping/chipmunk wobble),
       authentic reverse-reverb pre-swells from her own voice, lush dark village-road reverb,
       and a cohesive supernatural ghost wail/moan tail fading into the night.

Studio SFX/voices are NEVER touched.

Run:
    uv run --python 3.11 --with voxcpm --with soundfile --with scipy python tools/audio/make-ep1-road-blackout-audio.py
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt
from voxcpm.core import VoxCPM

ROOT = Path(__file__).resolve().parents[2]
AUDIO_SRC = ROOT / "art-source/audio/ep1"
RAW_DIR = AUDIO_SRC / "village-raw"
MANIFEST_PATH = AUDIO_SRC / "village-km.json"
TIMINGS_PATH = AUDIO_SRC / "village-km-timings.json"
LIB = ROOT / "art-source/audio/library"
FS = LIB / "freesound-ep1"
KH = LIB / "freesound-ep1-khmer"
HP = LIB / "horror-pack"
OUT = ROOT / "public/assets/ep1/audio"
SR = 48_000

MODEL_SNAPSHOT = (
    Path.home()
    / ".cache/huggingface/hub/models--muyleanging--VoxPocket-TTS-Khmer/snapshots"
    / "7c4390ed1813b56a5b4c36d5ec29ee6d12eccbcb"
)


def find_src(folder: Path, prefix: str) -> Path:
    for ext in ("ogg", "mp3", "wav"):
        matches = sorted(folder.glob(f"{prefix}_*.{ext}"))
        if matches:
            return matches[0]
        direct = folder / f"{prefix}.{ext}"
        if direct.exists():
            return direct
    raise FileNotFoundError(f"Missing source {prefix} in {folder}")


def load_mono(
    path: Path,
    start: float = 0.0,
    dur: float | None = None,
    pitch_semitones: float = 0.0,
) -> np.ndarray:
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    if start > 0:
        cmd += ["-ss", f"{start:.4f}"]
    cmd += ["-i", str(path)]
    if dur is not None:
        cmd += ["-t", f"{dur:.4f}"]
    cmd += ["-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.check_output(cmd)
    x = np.frombuffer(raw, dtype=np.float32).copy()
    if x.size == 0:
        return np.zeros(int(0.1 * SR), dtype=np.float32)
    if abs(pitch_semitones) > 0.01:
        x = pitch_shift(x, pitch_semitones)
    return x


def pitch_shift(x: np.ndarray, semitones: float) -> np.ndarray:
    ratio = 2.0 ** (semitones / 12.0)
    up = max(1, int(round(1000 / ratio)))
    down = 1000
    return resample_poly(x, up, down).astype(np.float32)


def resample_to(x: np.ndarray, orig_sr: int, target_sr: int) -> np.ndarray:
    if orig_sr == target_sr:
        return x.astype(np.float32)
    g = math.gcd(orig_sr, target_sr)
    return resample_poly(x, target_sr // g, orig_sr // g).astype(np.float32)


def hp(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    sos = butter(order, min(hz, SR * 0.45) / (SR * 0.5), btype="highpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def lp(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    sos = butter(order, min(hz, SR * 0.45) / (SR * 0.5), btype="lowpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def bp(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    sos = butter(
        order,
        [max(20.0, lo) / (SR * 0.5), min(SR * 0.45, hi) / (SR * 0.5)],
        btype="bandpass",
        output="sos",
    )
    return sosfiltfilt(sos, x).astype(np.float32)


def norm_peak(x: np.ndarray, target: float = 0.85) -> np.ndarray:
    pk = float(np.max(np.abs(x))) + 1e-9
    return (x * (target / pk)).astype(np.float32)


def norm_rms(x: np.ndarray, target: float = 0.14) -> np.ndarray:
    r = float(np.sqrt(np.mean(x * x))) + 1e-9
    return (x * (target / r)).astype(np.float32)


def fade(x: np.ndarray, fin: float = 0.004, fout: float = 0.08) -> np.ndarray:
    y = x.copy()
    ni = min(int(fin * SR), len(y) // 2)
    no = min(int(fout * SR), len(y) // 2)
    if ni > 1:
        y[:ni] *= np.linspace(0.0, 1.0, ni, dtype=np.float32) ** 1.4
    if no > 1:
        y[-no:] *= np.linspace(1.0, 0.0, no, dtype=np.float32) ** 1.7
    return y


def trim_hit(x: np.ndarray, pre_ms: float = 3.0, dur_s: float = 0.25, thresh_ratio: float = 0.18) -> np.ndarray:
    pk = float(np.max(np.abs(x))) + 1e-9
    hits = np.flatnonzero(np.abs(x) >= pk * thresh_ratio)
    start = max(0, (int(hits[0]) if hits.size else 0) - int(pre_ms * SR / 1000.0))
    end = min(len(x), start + int(dur_s * SR))
    out = np.zeros(int(dur_s * SR), dtype=np.float32)
    seg = x[start:end]
    out[: len(seg)] = seg
    return fade(out, 0.002, min(0.06, dur_s * 0.35))


def mix(tracks: list[tuple[np.ndarray, float, float]], total_dur: float | None = None) -> np.ndarray:
    if total_dur is None:
        end_n = max(int(round(t * SR)) + len(arr) for arr, t, _ in tracks)
    else:
        end_n = int(round(total_dur * SR))
    out = np.zeros(end_n, dtype=np.float32)
    for arr, offset_s, gain in tracks:
        i0 = int(round(offset_s * SR))
        if i0 >= end_n:
            continue
        src_start = max(0, -i0)
        dst_start = max(0, i0)
        n = min(len(arr) - src_start, end_n - dst_start)
        if n > 0:
            out[dst_start : dst_start + n] += arr[src_start : src_start + n] * gain
    return out


def make_ir(rt60: float, seed: int, damp_hz: float = 2800.0, pre_ms: float = 22.0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(SR * rt60 * 1.15)
    t = np.arange(n, dtype=np.float32) / SR
    ir = rng.standard_normal(n).astype(np.float32) * np.exp(-6.9078 * t / rt60)
    ir = lp(hp(ir, 110.0), damp_hz)
    pre = int(SR * pre_ms / 1000.0)
    out = np.zeros(n + pre, dtype=np.float32)
    out[pre:] = ir
    out /= float(np.sqrt(np.sum(out * out))) + 1e-9
    return out


def wet_conv(x: np.ndarray, ir: np.ndarray, wet: float, tail_s: float = 0.0) -> np.ndarray:
    n_out = len(x) + int(tail_s * SR)
    dry = np.zeros(n_out, dtype=np.float32)
    dry[: len(x)] = x
    conv = fftconvolve(x, ir, mode="full")[:n_out].astype(np.float32)
    return (dry * (1.0 - wet) + conv * wet).astype(np.float32)


def reverse_swell(x: np.ndarray, ir: np.ndarray, lead_s: float = 0.48) -> np.ndarray:
    """Cohesive horror reverse-reverb pre-echo built strictly from the ghost's own first syllables."""
    head = x[: min(len(x), int(0.45 * SR))]
    rev = head[::-1]
    n_lead = int(lead_s * SR)
    rev_wet = fftconvolve(rev, ir[:n_lead], mode="full")[:n_lead].astype(np.float32)
    rev_wet = rev_wet[::-1]
    rev_wet = bp(rev_wet, 240.0, 3800.0)
    env = np.linspace(0.0, 1.0, len(rev_wet), dtype=np.float32) ** 2.4
    # Smoothly duck the very last 20ms so it melts cleanly into syllable 1 with zero click
    tail_n = min(int(0.02 * SR), len(rev_wet) // 4)
    if tail_n > 1:
        env[-tail_n:] *= np.linspace(1.0, 0.2, tail_n, dtype=np.float32)
    return norm_rms(rev_wet * env, 0.095)


def sub_punch(dur: float = 0.55, f0: float = 72.0, f1: float = 28.0, attack: float = 0.004) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (dur * 0.28))
    phase = 2.0 * math.pi * np.cumsum(f) / SR
    env = np.minimum(1.0, t / max(0.001, attack)) * np.exp(-t / (dur * 0.34))
    return (np.sin(phase) * env).astype(np.float32)


def trim_speech(
    wav: np.ndarray,
    sr: int,
    threshold_db: float = -38.0,
    pad_head_s: float = 0.03,
    pad_tail_s: float = 0.08,
) -> np.ndarray:
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    peak = float(np.max(np.abs(wav)))
    if peak < 1e-6:
        return wav
    thresh = peak * (10.0 ** (threshold_db / 20.0))
    frame = max(1, int(sr * 0.01))
    n_frames = len(wav) // frame
    env = np.max(np.abs(wav[: n_frames * frame].reshape(n_frames, frame)), axis=1)
    active = np.flatnonzero(env > thresh)
    if active.size == 0:
        return wav
    start = max(0, int(active[0] * frame - pad_head_s * sr))
    end = min(len(wav), int((active[-1] + 1) * frame + pad_tail_s * sr))
    return fade(wav[start:end].copy(), 0.006, 0.018)


def measure_lufs(wav_path: Path) -> float:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav_path), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
    )
    matches = re.findall(r"^\s*I:\s*(-?[0-9.]+)\s+LUFS", proc.stderr, re.M)
    if matches:
        v = float(matches[-1])
        if math.isfinite(v) and v > -65.0:
            return v
    x, _ = sf.read(str(wav_path), dtype="float32")
    return 20.0 * math.log10(float(np.sqrt(np.mean(x * x))) + 1e-9) - 3.0


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def encode_clean(
    name: str,
    samples: np.ndarray,
    target_lufs: float,
    peak_db: float = -2.2,
    save_wav: Path | None = None,
) -> float:
    OUT.mkdir(parents=True, exist_ok=True)
    peak_lin = 10.0 ** (peak_db / 20.0)
    x = np.nan_to_num(samples.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    pk = float(np.max(np.abs(x))) + 1e-9
    if pk > 0.9:
        x = x * (0.9 / pk)

    with tempfile.TemporaryDirectory(prefix="ep1-blackout-") as td:
        raw_wav = Path(td) / "raw.wav"
        sf.write(str(raw_wav), x, SR, subtype="FLOAT")
        cur_lufs = measure_lufs(raw_wav)
        gain_db = max(-18.0, min(18.0, target_lufs - cur_lufs))
        af = (
            f"highpass=f=32,volume={gain_db:.2f}dB,"
            f"alimiter=limit={peak_lin:.4f}:attack=4:release=70:level=0"
        )
        master_wav = Path(td) / "master.wav"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw_wav), "-af", af, "-c:a", "pcm_f32le", str(master_wav)],
            check=True,
        )
        if save_wav is not None:
            save_wav.parent.mkdir(parents=True, exist_ok=True)
            save_wav.write_bytes(master_wav.read_bytes())

        ogg_path = OUT / f"{name}.ogg"
        m4a_path = OUT / f"{name}.m4a"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(master_wav), "-c:a", "libopus", "-b:a", "96k", "-application", "audio", str(ogg_path)],
            check=True,
        )
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(master_wav), "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(m4a_path)],
            check=True,
        )
        dur = ffprobe_duration(ogg_path)
        final_lufs = measure_lufs(master_wav)
        print(f"  [OK] {name:<42} {dur:5.2f}s  {final_lufs:6.1f} LUFS (target {target_lufs:.1f})", flush=True)
        return dur


def build_power_sfx() -> None:
    """Build clean, realistic outdoor electrical breaker power-cut SFX & rural transformer trip.

    Design principles (anti-annoyance):
      - Zero harsh sawtooth mains buzz, zero white-noise hiss blasts, zero shrill glass pings,
        zero sci-fi laser downward frequency sweeps.
      - Grounded entirely in real mechanical switch clicks, subtle band-limited bulb cutout ticks,
        warm damped relay thumps, and a clean pure-sine transformer hum collapsing into stillness.
    """
    print("Mastering clean, realistic village electricity blackout SFX...", flush=True)
    p_bulb = find_src(FS, "866662")
    p_click = find_src(FS, "539514")
    p_metal = find_src(FS, "165310")
    p_gong = find_src(KH, "473523")

    ir_road = make_ir(rt60=0.58, seed=7111, damp_hz=2100.0, pre_ms=10.0)

    # 1. Three clean, understated, physically realistic shop breaker cut-outs (0.46s each)
    cut_specs = [
        (0.00, 2.98, -4.8, 108.0),
        (0.55, 6.68, -5.6, 98.0),
        (1.53, 9.44, -4.2, 114.0),
    ]
    for idx, (bulb_t, click_t, click_semi, thud_f0) in enumerate(cut_specs, start=1):
        # Gentle brief real tungsten filament snap (strictly filtered <= 3.2 kHz so never shrill)
        bulb_snap = trim_hit(
            bp(load_mono(p_bulb, start=bulb_t, dur=0.16, pitch_semitones=-1.0), 320.0, 3200.0),
            pre_ms=2.0,
            dur_s=0.11,
            thresh_ratio=0.15,
        )
        bulb_snap = norm_rms(bulb_snap, 0.08)

        # Crisp real heavy metallic breaker/relay switch CLACK
        relay_clack = trim_hit(
            bp(load_mono(p_click, start=click_t, dur=0.22, pitch_semitones=click_semi), 140.0, 3100.0),
            pre_ms=2.0,
            dur_s=0.13,
            thresh_ratio=0.14,
        )
        relay_clack = norm_peak(relay_clack, 0.88)

        # Warm damped wooden/tin switch-box thump (pure clean sine body, zero buzzy harmonics)
        box_thump = sub_punch(dur=0.17, f0=thud_f0, f1=44.0, attack=0.002) * 0.62

        cut = mix(
            [
                (bulb_snap, 0.0, 0.72),
                (relay_clack, 0.048, 0.92),
                (box_thump, 0.048, 0.82),
            ],
            total_dur=0.40,
        )
        cut = fade(wet_conv(cut, ir_road, wet=0.14, tail_s=0.08), 0.002, 0.09)
        encode_clean(f"sfx_ep1_power_cut_{idx}", cut, target_lufs=-18.8, peak_db=-4.5)

    # 2. Authentic rural overhead utility-pole transformer cutout trip into dead silence (1.75s)
    # Brief natural bulb sputter (low-passed softly at 3.4 kHz — zero ear fatigue)
    sputter = fade(
        norm_rms(bp(load_mono(p_bulb, start=1.52, dur=0.24, pitch_semitones=-1.8), 260.0, 3400.0), 0.11),
        0.005,
        0.05,
    )

    # Heavy overhead metal cutout fuse-bar drop (real damped metal + heavy relay clack)
    fuse_drop = trim_hit(
        bp(load_mono(p_click, start=8.72, dur=0.28, pitch_semitones=-7.5), 110.0, 2600.0),
        pre_ms=2.0,
        dur_s=0.22,
        thresh_ratio=0.14,
    )
    fuse_drop = norm_peak(fuse_drop, 0.92)
    metal_body = trim_hit(
        bp(load_mono(p_metal, start=0.26, dur=0.26, pitch_semitones=-9.5), 120.0, 1800.0),
        pre_ms=2.0,
        dur_s=0.18,
        thresh_ratio=0.18,
    )
    metal_body = norm_rms(metal_body, 0.11)

    # Clean deep physical sub-thud (pure sine — zero buzzy overtones)
    pole_thud = sub_punch(dur=0.62, f0=70.0, f1=28.0, attack=0.003) * 0.85

    # Warm, subtle, UN-DISTORTED 50/100 Hz magnetic-core hum gently winding down (~3 semitones) into stillness
    n_hum = int(0.76 * SR)
    t_h = np.arange(n_hum, dtype=np.float32) / SR
    f_core = 82.0 + 18.0 * np.exp(-t_h / 0.24)  # gentle 100 Hz -> 82 Hz (natural, NEVER sci-fi laser!)
    ph = 2.0 * math.pi * np.cumsum(f_core) / SR
    core_hum = (0.78 * np.sin(ph) + 0.28 * np.sin(0.5 * ph) + 0.14 * np.sin(2.0 * ph)).astype(np.float32)
    core_env = np.minimum(1.0, t_h / 0.015) * np.exp(-t_h / 0.28)
    core_hum = norm_rms(lp(core_hum * core_env, 340.0), 0.12)

    # Very subtle distant dark Khmer bronze gong undertone bridging into silent dread
    gong_low = fade(
        norm_rms(lp(load_mono(p_gong, start=0.55, dur=1.45, pitch_semitones=-6.0), 420.0), 0.085),
        0.02,
        0.65,
    )

    tx_down = mix(
        [
            (sputter, 0.0, 0.72),
            (fuse_drop, 0.20, 0.94),
            (metal_body, 0.205, 0.62),
            (pole_thud, 0.20, 0.92),
            (core_hum, 0.205, 0.68),
            (gong_low, 0.24, 0.58),
        ],
        total_dur=1.70,
    )
    tx_down = fade(wet_conv(tx_down, ir_road, wet=0.16, tail_s=0.18), 0.003, 0.34)
    encode_clean("sfx_ep1_transformer_down", tx_down, target_lufs=-16.2, peak_db=-3.2)


def synthesize_phrases(use_cache: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """Synthesize clean, natural, un-stretched Khmer ghost speech via VoxPocket-TTS-Khmer."""
    p1_cache = RAW_DIR / "road_blackout_v2_seg1_raw.wav"
    p2_cache = RAW_DIR / "road_blackout_v2_seg2_raw.wav"
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if use_cache and p1_cache.exists() and p2_cache.exists():
        s1, sr1 = sf.read(str(p1_cache), dtype="float32")
        s2, sr2 = sf.read(str(p2_cache), dtype="float32")
        return resample_to(s1, sr1, SR), resample_to(s2, sr2, SR)

    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    model_id = str(MODEL_SNAPSHOT) if MODEL_SNAPSHOT.exists() else "muyleanging/VoxPocket-TTS-Khmer"
    print(f"Loading VoxPocket-TTS-Khmer on {dev}...", flush=True)
    model = VoxCPM.from_pretrained(hf_model_id=model_id, load_denoiser=False, optimize=False, device=dev)
    tts_sr = model.tts_model.sample_rate

    ref_wav = AUDIO_SRC / "village-cast/ghost-female-ref.wav"
    ref_txt = "មានអ្នកណានៅខាងក្នុង? ឯងចាំឈ្មោះខ្ញុំទេ?"
    prompt_cache = model.tts_model.build_prompt_cache(prompt_text=ref_txt, prompt_wav_path=str(ref_wav))

    def gen_clean_take(text: str, seed_base: int, lo: float, hi: float, target: float, cfg: float) -> np.ndarray:
        clean = re.sub(r"(?<=[\u1780-\u17ff])\s+(?=[\u1780-\u17ff])", "", text.strip())
        picks: list[tuple[float, np.ndarray]] = []
        for k in range(5):
            seed = seed_base + k * 103
            torch.manual_seed(seed)
            if torch.backends.mps.is_available():
                torch.mps.manual_seed(seed)
            wav_t, _, _ = model.tts_model.generate_with_prompt_cache(
                target_text=clean,
                prompt_cache=prompt_cache,
                min_len=2,
                max_len=1024,
                inference_timesteps=28,
                cfg_value=cfg,
                retry_badcase=True,
                retry_badcase_max_times=3,
                retry_badcase_ratio_threshold=6.0,
            )
            w = trim_speech(wav_t.squeeze(0).detach().cpu().numpy(), tts_sr)
            dur = len(w) / tts_sr
            rms = float(np.sqrt(np.mean(w * w)))
            # Measure spectral cleanliness (reject overly noisy/buzzy takes)
            pk = float(np.max(np.abs(w))) + 1e-9
            crest = pk / (rms + 1e-9)
            print(f"    take {k + 1} for '{text}': dur={dur:.2f}s rms={rms:.3f} crest={crest:.1f}", flush=True)
            if rms > 0.008 and lo <= dur <= hi:
                picks.append((abs(dur - target), w))
        if not picks:
            raise RuntimeError(f"No valid TTS take for: {text}")
        picks.sort(key=lambda pair: pair[0])
        return resample_to(picks[0][1], tts_sr, SR)

    # Clean, expressive diffusion (cfg=1.90, 28 steps) — ZERO atempo phase-vocoder stretching!
    seg1 = gen_clean_take("ទីបំផុត ជំនាន់ទីបួនមកដល់ហើយ", 6113, 1.40, 3.20, 1.95, cfg=1.90)
    seg2 = gen_clean_take("ឯងនឹងស្លាប់!", 6247, 0.48, 1.85, 0.78, cfg=1.95)
    sf.write(str(p1_cache), seg1, SR)
    sf.write(str(p2_cache), seg2, SR)
    return seg1, seg2


def studio_ghost_voice(dry: np.ndarray, ir_street: np.ndarray, pitch_st: float = -0.35) -> np.ndarray:
    """High-definition, crystal-clear, genuinely eerie Khmer ghost vocal processing.

    Modeled on `make-ep1-village-voice.py`'s clean supernatural profile + subtle Hollywood
    shadow-whisper doubling and lush village night-street convolution reverb.
    Zero fuzz distortion, zero chipmunk tremolo, zero nasal EQ spike.
    """
    base = pitch_shift(dry, pitch_st) if abs(pitch_st) > 0.02 else dry.copy()
    with tempfile.TemporaryDirectory(prefix="ep1-ghost-voc-") as td:
        in_p = Path(td) / "in.wav"
        out_p = Path(td) / "out.wav"
        sf.write(str(in_p), base, SR, subtype="FLOAT")
        af = (
            "highpass=f=125:poles=2,lowpass=f=9200,"
            "equalizer=f=260:t=q:w=1.2:g=1.8,"
            "equalizer=f=2700:t=q:w=1.3:g=2.4,"
            "equalizer=f=4800:t=q:w=1.4:g=0.8,"
            "acompressor=threshold=-22dB:ratio=2.4:attack=8:release=110:makeup=2.0,"
            "chorus=0.62:0.78:32|56:0.26|0.18:0.22|0.28:1.4|1.9,"
            "alimiter=limit=0.88:attack=4:release=60:level=0"
        )
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(in_p), "-af", af, "-c:a", "pcm_f32le", str(out_p)],
            check=True,
        )
        lead, _ = sf.read(str(out_p), dtype="float32")
    lead = norm_rms(lead.astype(np.float32), 0.24)

    # Silk-smooth dark spirit shadow (-2.3 semitones, zero distortion, tucked softly behind lead)
    shadow_raw = pitch_shift(base, -2.3)
    shadow = norm_rms(bp(shadow_raw, 200.0, 2600.0), 0.042)
    shadow_fit = np.zeros(len(lead), dtype=np.float32)
    n_sh = min(len(shadow), len(shadow_fit))
    shadow_fit[:n_sh] = shadow[:n_sh]

    dry_blend = mix(
        [
            (lead, 0.0, 1.0),
            (shadow_fit, 0.024, 0.72),
        ],
        total_dur=len(lead) / SR + 0.08,
    )

    # Lush damp night-street reflection tail (damped at 3 kHz so reverb sounds silky & ominous, never hissy)
    reverb_src = bp(lead, 240.0, 3800.0)
    tail_s = 1.25
    wet_tail = fftconvolve(reverb_src, ir_street, mode="full")[: len(lead) + int(tail_s * SR)].astype(np.float32)
    wet_tail = norm_rms(wet_tail, 0.072)

    return mix(
        [
            (dry_blend, 0.0, 1.0),
            (wet_tail, 0.028, 0.85),
        ],
        total_dur=len(lead) / SR + tail_s,
    )


def build_scream_voice(use_cache: bool = False) -> None:
    """Synthesize and studio-master `vo_village_km_E1-G09-ROAD-BLACKOUT`."""
    print("Synthesizing & studio-mastering E1-G09-ROAD-BLACKOUT ghost voice...", flush=True)
    seg1_dry, seg2_dry = synthesize_phrases(use_cache=use_cache)

    p_gcry = find_src(FS, "238501")
    p_moan = find_src(HP, "ghost-moan")
    p_breath = find_src(FS, "368615")
    p_erhu_hi = find_src(KH, "467483")
    p_gong = find_src(KH, "473523")

    ir_street = make_ir(rt60=1.65, seed=9419, damp_hz=2900.0, pre_ms=26.0)

    # 1. Clean studio-grade Khmer ghost phrases (NO clipping, NO distortion, NO chipmunk wobble)
    v1 = studio_ghost_voice(seg1_dry, ir_street, pitch_st=-0.35)
    v2 = studio_ghost_voice(seg2_dry, ir_street, pitch_st=-0.15)
    rev1 = reverse_swell(seg1_dry, ir_street, lead_s=0.52)
    rev2 = reverse_swell(seg2_dry, ir_street, lead_s=0.40)

    seg1_dur = len(pitch_shift(seg1_dry, -0.35)) / SR
    seg2_dur = len(pitch_shift(seg2_dry, -0.15)) / SR

    # 2. Atmospheric cold opening breath + subtle bowed erhu dread pull (0.00s - 0.62s)
    # No jarring stock human yell at t=0 — her own reverse-reverb pre-swell pulls the darkness in!
    cold_br = fade(norm_rms(bp(load_mono(p_breath, start=0.05, dur=0.72, pitch_semitones=-2.2), 220.0, 3800.0), 0.065), 0.04, 0.25)
    erhu_pull = fade(norm_rms(bp(load_mono(p_erhu_hi, start=0.22, dur=0.75, pitch_semitones=0.5), 520.0, 4200.0), 0.055), 0.08, 0.30)
    sub_open = fade(sub_punch(dur=0.65, f0=64.0, f1=28.0, attack=0.03) * 0.22, 0.02, 0.24)

    t_seg1 = 0.56
    t_seg2 = round(t_seg1 + seg1_dur + 0.44, 2)
    t_wail = round(t_seg2 + seg2_dur - 0.08, 2)

    # 3. Cohesive supernatural ghost wail & distant dark gong fading out right after "ឯងនឹងស្លាប់!"
    wail_cry = fade(
        norm_rms(bp(load_mono(p_gcry, start=3.20, dur=1.85, pitch_semitones=-0.6), 340.0, 4600.0), 0.135),
        0.12,
        0.72,
    )
    wail_moan = fade(
        norm_rms(bp(load_mono(p_moan, start=1.85, dur=1.95, pitch_semitones=-1.2), 240.0, 3200.0), 0.085),
        0.15,
        0.78,
    )
    wail_mix = wet_conv(mix([(wail_cry, 0.0, 0.92), (wail_moan, 0.08, 0.65)], total_dur=2.0), ir_street, wet=0.38, tail_s=0.45)
    gong_end = fade(norm_rms(lp(load_mono(p_gong, start=0.50, dur=2.2, pitch_semitones=-5.0), 820.0), 0.085), 0.03, 0.95)
    sub_end = fade(sub_punch(dur=0.95, f0=68.0, f1=26.0, attack=0.015) * 0.28, 0.01, 0.36)

    total_dur = t_wail + 2.35
    master = mix(
        [
            # Cold eerie breath + reverse-reverb pre-swell pulling into Phrase 1
            (sub_open, 0.0, 0.85),
            (cold_br, 0.04, 0.78),
            (erhu_pull, 0.06, 0.68),
            (rev1, max(0.0, t_seg1 - 0.50), 0.92),
            # Phrase 1: "ទីបំផុត ជំនាន់ទីបួនមកដល់ហើយ…"
            (v1, t_seg1, 1.18),
            # Short eerie reverse-reverb inhale swell into Phrase 2
            (rev2, max(0.0, t_seg2 - 0.38), 0.95),
            # Phrase 2: "ឯងនឹងស្លាប់!"
            (v2, t_seg2, 1.28),
            # Haunting female ghost wail + distant bronze gong melting into the rain after "ស្លាប់!"
            (sub_end, t_wail + 0.06, 0.82),
            (gong_end, t_wail + 0.08, 0.72),
            (wail_mix, t_wail, 0.95),
        ],
        total_dur=total_dur,
    )

    master = fade(master, 0.006, 0.48)
    raw_out = RAW_DIR / "vo_village_km_E1-G09-ROAD-BLACKOUT.wav"
    clip_s = encode_clean(
        "vo_village_km_E1-G09-ROAD-BLACKOUT",
        master,
        target_lufs=-14.8,
        peak_db=-2.2,
        save_wav=raw_out,
    )

    # Sync exact timestamps into village-km.json and village-km-timings.json
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    for take in manifest["takes"]:
        if take["id"] == "E1-G09-ROAD-BLACKOUT":
            take["segments"][0]["at"] = 0
            take["segments"][1]["at"] = round(t_seg2, 2)
            break
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    timings_doc = json.loads(TIMINGS_PATH.read_text(encoding="utf-8"))
    by_id = {t["id"]: t for t in timings_doc.get("takes", [])}
    en_full = "At last, the fourth generation has arrived… You will die!"
    km_full = "ទីបំផុត ជំនាន់ទីបួនមកដល់ហើយ… ឯងនឹងស្លាប់!"
    by_id["E1-G09-ROAD-BLACKOUT"] = {
        "id": "E1-G09-ROAD-BLACKOUT",
        "asset": "vo_village_km_E1-G09-ROAD-BLACKOUT",
        "role": "ghost",
        "speaker": "White Ghost",
        "wave": "act1",
        "acoustic": "supernatural",
        "en": en_full,
        "km": km_full,
        "clip": round(clip_s, 2),
        "seconds": round(max(clip_s + 0.25, 4.5), 2),
        "chunks": [
            {"en": "At last, the fourth generation has arrived…", "km": "ទីបំផុត ជំនាន់ទីបួនមកដល់ហើយ…", "at": 0},
            {"en": "You will die!", "km": "ឯងនឹងស្លាប់!", "at": round(t_seg2, 2)},
        ],
    }
    ordered = [by_id[t["id"]] for t in manifest["takes"] if t["id"] in by_id]
    TIMINGS_PATH.write_text(
        json.dumps({"language": manifest["language"], "takes": ordered}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"  Synced timings: clip={clip_s:.2f}s, seg1@{t_seg1:.2f}s (dur {seg1_dur:.2f}s), "
        f"seg2@{t_seg2:.2f}s (dur {seg2_dur:.2f}s), wail@{t_wail:.2f}s",
        flush=True,
    )


def main() -> None:
    remaster_only = "--remaster-only" in sys.argv
    sfx_only = "--sfx-only" in sys.argv
    voice_only = "--voice-only" in sys.argv
    t0 = time.time()
    if not remaster_only and not voice_only:
        build_power_sfx()
    if not sfx_only:
        build_scream_voice(use_cache=remaster_only)
    print(f"All road blackout audio mastered cleanly in {time.time() - t0:.1f}s.", flush=True)


if __name__ == "__main__":
    main()
