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

The voice heard in that dark ("Little Sora… you came home.") is an ordinary take in
`village-km.json`, made by `make-ep1-village-voice.py`.

Studio SFX/voices are NEVER touched.

Run:
    uv run --python 3.11 --with soundfile --with scipy python tools/audio/make-ep1-road-blackout-audio.py
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import tempfile
import time
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt

ROOT = Path(__file__).resolve().parents[2]
AUDIO_SRC = ROOT / "art-source/audio/ep1"
LIB = ROOT / "art-source/audio/library"
FS = LIB / "freesound-ep1"
KH = LIB / "freesound-ep1-khmer"
OUT = ROOT / "public/assets/ep1/audio"
SR = 48_000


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


def sub_punch(dur: float = 0.55, f0: float = 72.0, f1: float = 28.0, attack: float = 0.004) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (dur * 0.28))
    phase = 2.0 * math.pi * np.cumsum(f) / SR
    env = np.minimum(1.0, t / max(0.001, attack)) * np.exp(-t / (dur * 0.34))
    return (np.sin(phase) * env).astype(np.float32)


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


def main() -> None:
    t0 = time.time()
    build_power_sfx()
    print(f"All road blackout audio mastered cleanly in {time.time() - t0:.1f}s.", flush=True)


if __name__ == "__main__":
    main()
