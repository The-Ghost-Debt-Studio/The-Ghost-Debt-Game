#!/usr/bin/env python3
"""Master high-craft, clean, scary Episode 1 horror SFX (Krasue, Ghosts, House Haunts, Detection).

Inspired by Southeast Asian psychological horror (Home Sweet Home):
  - Unique, unmistakable Ghost-Spotted detection stinger (saw-duang/erhu dissonant screech + chest hit)
  - Complete realistic Krasue SFX suite replacing crude procedural synths & human laugh slices
    (organic floating viscera flight loop, hollow throat-rattle calls, venomous close hisses,
    terrifying layered screams, Doppler flying swoop, wet stupa feeding, pained recoil, lethal bite)
  - Realistic White Dress Ghost / Preay SFX (dry single-impact teak bare-heel steps, soft mud drags,
    close cold breathing, eerie weeping, dry bone neck-cracks, terrifying floating glide-by)
  - Clean, dry-mono House Haunt SFX (knocks, heavy pounds, teak creaks, wardrobe taps, whispers)
    with calibrated headroom so Babylon's live room convolver + HRTF sounds crisp & never clips.

Studio SFX (sfx_ep1_studio_*) are NEVER modified.

Run:
    uv run --python 3.11 --with numpy --with scipy --with soundfile python tools/audio/make-ep1-horror-sfx.py
"""
from __future__ import annotations

import argparse
import math
import re
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "art-source/audio/library"
FS = LIB / "freesound-ep1"
KH = LIB / "freesound-ep1-khmer"
HP = LIB / "horror-pack"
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
    ffmpeg_af: str | None = None,
) -> np.ndarray:
    """Decode segment into clean 48 kHz mono float32 array with optional clean pitch shift."""
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    if start > 0:
        cmd += ["-ss", f"{start:.4f}"]
    cmd += ["-i", str(path)]
    if dur is not None:
        cmd += ["-t", f"{dur:.4f}"]
    af: list[str] = []
    if ffmpeg_af:
        af.append(ffmpeg_af)
    af.append(f"aresample={SR}")
    af.append("aformat=channel_layouts=mono")
    cmd += ["-af", ",".join(af), "-ac", "1", "-f", "f32le", "-"]
    raw = subprocess.check_output(cmd)
    x = np.frombuffer(raw, dtype=np.float32).copy()
    if abs(pitch_semitones) > 1e-3 and len(x) > 16:
        x = pitch_shift(x, pitch_semitones)
    return x


def pitch_shift(x: np.ndarray, semitones: float) -> np.ndarray:
    """Clean varispeed pitch shift (changes pitch & natural duration together — zero phase-vocoder metallic artifacts)."""
    ratio = 2.0 ** (semitones / 12.0)
    # Resample to len(x) / ratio via high-quality linear/poly interpolation
    n_out = max(16, int(round(len(x) / ratio)))
    idx = np.linspace(0.0, len(x) - 1, n_out, dtype=np.float64)
    return np.interp(idx, np.arange(len(x), dtype=np.float64), x).astype(np.float32)


def pitch_glide(x: np.ndarray, semi_start: float, semi_end: float) -> np.ndarray:
    """Smooth continuous pitch glide across clip (great for Doppler passes, recoils, and bowing screeches)."""
    n = len(x)
    if n < 32:
        return x
    t = np.linspace(0.0, 1.0, n, dtype=np.float64)
    rates = 2.0 ** ((semi_start + (semi_end - semi_start) * t) / 12.0)
    pos = np.cumsum(rates)
    pos = pos - pos[0]
    valid = pos < (n - 1)
    pos = pos[valid]
    if len(pos) < 16:
        return x
    return np.interp(pos, np.arange(n, dtype=np.float64), x).astype(np.float32)


def hp(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    sos = butter(order, max(15.0, hz) / (SR * 0.5), btype="highpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def lp(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    sos = butter(order, min(hz, SR * 0.48) / (SR * 0.5), btype="lowpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def bp(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    sos = butter(order, [max(20.0, lo) / (SR * 0.5), min(hi, SR * 0.48) / (SR * 0.5)], btype="bandpass", output="sos")
    return sosfiltfilt(sos, x).astype(np.float32)


def norm_peak(x: np.ndarray, target: float = 0.85) -> np.ndarray:
    pk = float(np.max(np.abs(x))) + 1e-9
    return (x * (target / pk)).astype(np.float32)


def norm_rms(x: np.ndarray, target: float = 0.16) -> np.ndarray:
    r = float(np.sqrt(np.mean(x**2))) + 1e-9
    return (x * (target / r)).astype(np.float32)


def fade(x: np.ndarray, fin: float = 0.005, fout: float = 0.08) -> np.ndarray:
    out = x.copy()
    n = len(out)
    fi = min(int(SR * fin), n // 3)
    fo = min(int(SR * fout), n // 2)
    if fi > 1:
        out[:fi] *= np.sin(np.linspace(0.0, math.pi * 0.5, fi, dtype=np.float32)) ** 2
    if fo > 1:
        out[-fo:] *= np.cos(np.linspace(0.0, math.pi * 0.5, fo, dtype=np.float32)) ** 2
    return out


def soft_sat(x: np.ndarray, drive: float = 1.5) -> np.ndarray:
    pk = float(np.max(np.abs(x))) + 1e-9
    y = np.tanh((x / pk) * drive) / math.tanh(drive)
    return (y * pk).astype(np.float32)


def mix(tracks: list[tuple[np.ndarray, float, float]], total_dur: float | None = None) -> np.ndarray:
    n_max = int(round(total_dur * SR)) if total_dur else 0
    for w, d, _ in tracks:
        n_max = max(n_max, int(round(d * SR)) + len(w))
    out = np.zeros(max(1, n_max), dtype=np.float32)
    for w, d, g in tracks:
        i0 = int(round(d * SR))
        i1 = min(n_max, i0 + len(w))
        if i1 > i0 and i0 >= 0:
            out[i0:i1] += w[: i1 - i0] * g
    return out


def trim_hit(x: np.ndarray, pre_ms: float = 4.0, dur_s: float = 0.35, thresh_ratio: float = 0.14) -> np.ndarray:
    """Align clip cleanly to its first sharp attack transient so zero dead air delays a scare or footstep."""
    pk = float(np.max(np.abs(x))) + 1e-9
    hits = np.flatnonzero(np.abs(x) >= pk * thresh_ratio)
    i0 = max(0, int(hits[0]) - int(SR * pre_ms / 1000.0)) if hits.size else 0
    n = int(round(dur_s * SR))
    seg = x[i0 : i0 + n].copy()
    if len(seg) < n:
        seg = np.pad(seg, (0, n - len(seg)))
    return fade(seg, fin=0.002, fout=min(0.06, dur_s * 0.25))


def seamless_loop(x: np.ndarray, dur: float, xf: float = 1.2) -> np.ndarray:
    n_dur = int(round(dur * SR))
    n_xf = min(int(round(xf * SR)), n_dur // 3)
    need = n_dur + n_xf
    if len(x) < need:
        reps = int(math.ceil(need / max(1, len(x))))
        x = np.tile(x, reps)
    head = x[:n_xf].copy()
    tail = x[n_dur : n_dur + n_xf].copy()
    body = x[n_xf:n_dur].copy()
    ang = np.linspace(0.0, math.pi * 0.5, n_xf, dtype=np.float32)
    seam = head * np.sin(ang) + tail * np.cos(ang)
    return np.concatenate([seam, body]).astype(np.float32)


def make_ir(rt60: float, seed: int, damp_hz: float = 3000.0, pre_ms: float = 14.0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(SR * (rt60 * 1.15 + pre_ms / 1000.0))
    t = np.arange(n, dtype=np.float32) / SR
    pre = int(SR * pre_ms / 1000.0)
    decay = np.exp(-6.9078 * np.maximum(0.0, t - pre_ms / 1000.0) / max(0.06, rt60))
    onset = np.clip((t - pre_ms / 1000.0) / 0.028, 0.0, 1.0)
    noise = rng.standard_normal(n).astype(np.float32)
    lo_tail = lp(noise, min(900.0, damp_hz * 0.45)) * decay * (onset ** 0.75)
    hi_decay = np.exp(-6.9078 * np.maximum(0.0, t - pre_ms / 1000.0) / max(0.04, rt60 * 0.45))
    hi_tail = bp(noise, 380.0, damp_hz) * hi_decay * (onset ** 0.75)
    ir = lp(lo_tail * 0.65 + hi_tail * 0.45, damp_hz, order=1)
    if pre > 0:
        ir[:pre] = 0.0
    ir /= float(np.sqrt(np.sum(ir**2))) + 1e-9
    return ir.astype(np.float32)


IR_DARK = make_ir(rt60=1.25, seed=701, damp_hz=2800.0, pre_ms=14.0)
IR_NIGHT = make_ir(rt60=2.15, seed=702, damp_hz=2200.0, pre_ms=24.0)


def wet_conv(x: np.ndarray, ir: np.ndarray, wet: float, tail_s: float = 0.0) -> np.ndarray:
    n_out = len(x) + int(round(tail_s * SR))
    conv = fftconvolve(x, ir, mode="full")[:n_out]
    dry = np.pad(x, (0, n_out - len(x)))
    return (dry + conv * wet).astype(np.float32)


def sub_punch(dur: float = 0.75, f0: float = 72.0, f1: float = 29.0, attack: float = 0.004) -> np.ndarray:
    """Clean, tight cinema sub-bass chest thud (zero muddy rumble)."""
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float32) / SR
    freq = f1 + (f0 - f1) * np.exp(-t * 14.0)
    phase = 2.0 * math.pi * np.cumsum(freq) / SR
    env = np.clip(t / max(0.001, attack), 0.0, 1.0) * np.exp(-t * (4.6 / max(0.2, dur)))
    y = np.sin(phase) * env
    return hp(y.astype(np.float32), 28.0)


def wind_sweep(dur: float, peak_frac: float, seed: int, lo: float = 160.0, hi: float = 2400.0) -> np.ndarray:
    """Organic rushing cold-air Doppler sweep for fast ghost glides and Krasue swoops."""
    rng = np.random.default_rng(seed)
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float32) / SR
    u = t / dur
    env = np.exp(-((u - peak_frac) / (0.18 if peak_frac < 0.6 else 0.22)) ** 2)
    raw = rng.standard_normal(n).astype(np.float32)
    low_body = bp(raw, lo, lo * 3.4) * env
    mid_rush = bp(raw, lo * 2.5, hi * 0.65) * (env ** 1.4)
    air_whip = bp(raw, hi * 0.45, hi * 1.4) * (env ** 2.1)
    return fade(low_body * 0.75 + mid_rush * 0.95 + air_whip * 0.65, fin=0.04, fout=0.14)


def measure_lufs(wav_path: Path) -> float:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav_path), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True, text=True, check=False,
    )
    m = re.findall(r"^\s*I:\s*(-?[0-9.]+)\s+LUFS", proc.stderr, re.M)
    if m:
        v = float(m[-1])
        if math.isfinite(v) and v > -65.0:
            return v
    x, _ = sf.read(str(wav_path), dtype="float32")
    return 20.0 * math.log10(float(np.sqrt(np.mean(x**2))) + 1e-9) - 3.0


def encode_clean(
    name: str,
    samples: np.ndarray,
    target_lufs: float,
    peak_db: float = -3.0,
) -> tuple[str, float, float, float]:
    """Master cleanly to target LUFS + true-peak ceiling and encode 48kHz Opus + AAC."""
    OUT.mkdir(parents=True, exist_ok=True)
    x = np.nan_to_num(samples.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    x = x - float(np.mean(x))
    # Prevent extreme raw scale before ebur128
    pk = float(np.max(np.abs(x))) + 1e-9
    x = x * (0.65 / pk)
    ceil_lin = 10.0 ** (peak_db / 20.0)

    with tempfile.TemporaryDirectory(prefix="ep1-horror-") as td:
        raw_wav = Path(td) / "raw.wav"
        fin_wav = Path(td) / "fin.wav"
        sf.write(str(raw_wav), x, SR, subtype="FLOAT")
        cur_lufs = measure_lufs(raw_wav)
        gain_db = max(-22.0, min(18.0, target_lufs - cur_lufs))
        # Soft limiter strictly honoring peak_db so Babylon's threat bus (1.12x) never clips!
        af = (
            f"volume={gain_db:.2f}dB,"
            f"alimiter=limit={ceil_lin:.4f}:attack=2.5:release=55:level=0"
        )
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw_wav), "-af", af, "-c:a", "pcm_f32le", str(fin_wav)],
            check=True,
        )
        out_lufs = measure_lufs(fin_wav)
        fin_data, _ = sf.read(str(fin_wav), dtype="float32")
        out_pk_db = 20.0 * math.log10(float(np.max(np.abs(fin_data))) + 1e-9)
        dur = len(fin_data) / SR

        ogg = OUT / f"{name}.ogg"
        m4a = OUT / f"{name}.m4a"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(fin_wav),
             "-c:a", "libopus", "-b:a", "96k", "-application", "audio", str(ogg)],
            check=True,
        )
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(fin_wav),
             "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(m4a)],
            check=True,
        )
    return name, dur, out_lufs, out_pk_db


def build_all() -> list[tuple[str, np.ndarray, float, float]]:
    # Resolve all source paths upfront
    p_scream = find_src(FS, "845164")
    p_rattle = find_src(FS, "496080")
    p_snarl = find_src(FS, "743297")
    p_gcry = find_src(FS, "238501")
    p_wcry = find_src(FS, "449439")
    p_aeat = find_src(FS, "533868")
    p_weat = find_src(FS, "678462")
    p_fwood = find_src(FS, "523273")
    p_fwood2 = find_src(FS, "766212")
    p_fcreak = find_src(FS, "874897")
    p_knock = find_src(FS, "448359")
    p_wknock = find_src(FS, "728716")
    p_creak = find_src(FS, "822745")
    p_dcreak1 = find_src(FS, "275471")
    p_dcreak2 = find_src(FS, "870437")
    p_splint1 = find_src(FS, "483354")
    p_splint2 = find_src(FS, "873248")
    p_breath = find_src(FS, "368615")
    p_whimp = find_src(FS, "318078")
    p_whisp1 = find_src(FS, "832742")
    p_whisp2 = find_src(FS, "234044")
    p_whisp3 = find_src(FS, "175944")
    p_drip = find_src(FS, "422873")
    p_splash = find_src(FS, "634158")
    p_erhu_hi = find_src(KH, "467483")
    p_erhu_lo = find_src(KH, "569841")
    p_gong = find_src(KH, "473523")
    p_moan = find_src(HP, "ghost-moan")
    p_dknock = find_src(HP, "door-knocking")

    jobs: list[tuple[str, np.ndarray, float, float]] = []

    # =========================================================================
    # 1. UNIQUE GHOST-SPOTTED DETECTION STINGER (Home Sweet Home signature!)
    # =========================================================================
    # Instant jarring dissonant high Saw Duang / Erhu screech (minor 2nd + tritone clash)
    # + razor-dry snap transient + tight sub-chest slam + ghostly shriek harmonic edge.
    e_hi_a = norm_rms(hp(load_mono(p_erhu_hi, start=0.18, dur=1.45), 650.0))
    e_screech_1 = pitch_glide(e_hi_a, 4.6, 2.8)
    e_screech_2 = pitch_glide(e_hi_a, 5.5, 6.2)  # Clashing minor-2nd beating against voice 1!
    e_tritone = pitch_glide(norm_rms(hp(load_mono(p_erhu_lo, start=0.6, dur=1.4), 300.0)), 6.0, 4.5)
    # Crisp glassy rosin bite + fast horror envelope
    n_det = int(1.65 * SR)
    t_det = np.arange(n_det, dtype=np.float32) / SR
    screech_env = np.clip(t_det / 0.008, 0.0, 1.0) * np.exp(-t_det * 2.1)
    # Sudden spike at 0.0s with sharp bow scrape texture
    s1 = np.pad(e_screech_1, (0, max(0, n_det - len(e_screech_1))))[:n_det]
    s2 = np.pad(e_screech_2, (0, max(0, n_det - len(e_screech_2))))[:n_det]
    s3 = np.pad(e_tritone, (0, max(0, n_det - len(e_tritone))))[:n_det]
    bow_clash = soft_sat(bp(s1 * 0.62 + s2 * 0.58 + s3 * 0.34, 700.0, 6800.0), 1.9) * screech_env

    crack_transient = norm_peak(hp(trim_hit(load_mono(p_splint2, start=10.0, dur=0.5), pre_ms=1.5, dur_s=0.18), 420.0), 0.9)
    gong_drop = norm_rms(lp(load_mono(p_gong, start=0.55, dur=1.5, pitch_semitones=-5.0), 950.0))
    gong_drop = fade(gong_drop, fin=0.004, fout=0.55)
    sub_hit = sub_punch(dur=0.85, f0=82.0, f1=28.0, attack=0.003)
    ghost_edge = norm_rms(bp(load_mono(p_scream, start=2.35, dur=0.65, pitch_semitones=1.5), 1600.0, 5200.0))
    ghost_edge = fade(ghost_edge, fin=0.012, fout=0.22)

    detected = mix([
        (bow_clash, 0.0, 1.05),
        (crack_transient, 0.0, 0.72),
        (sub_hit, 0.0, 0.95),
        (gong_drop, 0.008, 0.42),
        (ghost_edge, 0.015, 0.24),
    ], total_dur=1.80)
    detected = fade(wet_conv(detected, IR_DARK, wet=0.18, tail_s=0.25), fin=0.002, fout=0.35)
    jobs.append(("sfx_ep1_ghost_detected", detected, -13.5, -2.5))

    # =========================================================================
    # 2. KRASUE COMPLETE REALISTIC SFX OVERHAUL (zero robotic synths!)
    # =========================================================================
    # 2a. Organic floating flight & dripping viscera loop (amb_ep1_krasue_flight + amb_ep1_krasue_hum)
    br_slow = norm_rms(bp(load_mono(p_breath, start=0.05, dur=1.4, pitch_semitones=-4.5), 110.0, 1800.0))
    moan_air = norm_rms(bp(load_mono(p_moan, start=1.2, dur=5.6, pitch_semitones=-2.5), 180.0, 1650.0))
    wet_drop = norm_rms(bp(load_mono(p_drip, start=0.0, dur=2.95, pitch_semitones=-2.0), 380.0, 4200.0))
    wet_flesh = norm_rms(bp(load_mono(p_weat, start=0.2, dur=3.4, pitch_semitones=-4.0), 220.0, 2600.0))
    rng_kf = np.random.default_rng(8801)
    n_kf = int(9.8 * SR)
    t_kf = np.arange(n_kf, dtype=np.float32) / SR
    flutter = 0.62 + 0.38 * np.sin(2 * math.pi * 1.85 * t_kf) * np.sin(2 * math.pi * 0.42 * t_kf + 0.8)
    air_bed = bp(rng_kf.standard_normal(n_kf).astype(np.float32), 140.0, 820.0) * flutter * 0.22
    kf_raw = mix([
        (air_bed, 0.0, 0.85),
        (np.tile(br_slow, 6)[:n_kf], 0.0, 0.26),
        (np.tile(moan_air, 2)[:n_kf], 0.3, 0.22),
        (np.tile(wet_drop, 4)[:n_kf], 0.15, 0.20),
        (np.tile(wet_flesh, 3)[:n_kf], 0.7, 0.17),
    ], total_dur=9.8)
    kf_loop = seamless_loop(hp(lp(kf_raw, 4600.0), 65.0), dur=8.4, xf=1.3)
    jobs.append(("amb_ep1_krasue_flight", kf_loop, -21.5, -6.5))
    # Also update legacy amb_ep1_krasue_hum with the same clean organic loop so nothing references muddy drone!
    jobs.append(("amb_ep1_krasue_hum", kf_loop, -21.5, -6.5))

    # 2b. Terrifying hollow guttural female Krasue calls (replaces cheesy party laugh!)
    rat_1 = norm_rms(bp(load_mono(p_rattle, start=0.15, dur=1.85, pitch_semitones=3.8), 220.0, 5200.0))
    rat_2 = norm_rms(bp(load_mono(p_rattle, start=1.25, dur=1.70, pitch_semitones=4.6), 240.0, 5600.0))
    rat_3 = norm_rms(bp(load_mono(p_rattle, start=4.15, dur=1.95, pitch_semitones=2.8), 200.0, 4800.0))
    cry_1 = norm_rms(bp(load_mono(p_gcry, start=1.65, dur=2.2, pitch_semitones=1.5), 320.0, 4600.0))
    cry_2 = norm_rms(bp(load_mono(p_gcry, start=3.20, dur=2.0, pitch_semitones=-1.2), 280.0, 4400.0))
    moan_k = norm_rms(bp(load_mono(p_moan, start=1.6, dur=2.2, pitch_semitones=3.0), 260.0, 3800.0))
    snarl_lo = norm_rms(bp(load_mono(p_snarl, start=0.2, dur=1.3, pitch_semitones=4.2), 300.0, 5400.0))

    for i, (r_seg, v_seg, g_v) in enumerate([
        (rat_1, cry_1, 0.58),
        (rat_2, moan_k, 0.52),
        (rat_3, cry_2, 0.62),
        (snarl_lo, cry_1, 0.50),
    ], start=1):
        call = mix([(fade(r_seg, 0.03, 0.25), 0.0, 0.78), (fade(v_seg, 0.06, 0.35), 0.14, g_v)])
        call = fade(wet_conv(hp(call, 140.0), IR_NIGHT, wet=0.22, tail_s=0.45), fin=0.015, fout=0.35)
        jobs.append((f"sfx_ep1_krasue_laugh_{i}", call, -16.5, -4.5))

    # 2c. Krasue venomous close hisses / snarls (searching / leaning / listening)
    sn1 = norm_rms(bp(load_mono(p_snarl, start=0.22, dur=1.25, pitch_semitones=3.2), 260.0, 6200.0))
    sn2 = norm_rms(bp(load_mono(p_snarl, start=1.60, dur=1.35, pitch_semitones=2.0), 240.0, 5800.0))
    br_in = norm_rms(bp(load_mono(p_breath, start=0.1, dur=1.0, pitch_semitones=2.0)[::-1], 320.0, 5400.0))
    wet_s = norm_rms(bp(load_mono(p_weat, start=2.5, dur=0.95, pitch_semitones=1.5), 600.0, 6000.0))

    hiss1 = fade(mix([(fade(br_in, 0.04, 0.1), 0.0, 0.45), (fade(sn1, 0.02, 0.22), 0.14, 0.92), (fade(wet_s, 0.02, 0.2), 0.2, 0.32)]), 0.01, 0.22)
    hiss2 = fade(mix([(fade(sn2, 0.02, 0.25), 0.0, 0.95), (fade(rat_2[:len(sn2)], 0.02, 0.25), 0.05, 0.48), (fade(wet_s, 0.02, 0.2), 0.12, 0.35)]), 0.01, 0.24)
    jobs.append(("sfx_ep1_krasue_hiss_1", hiss1, -15.5, -4.0))
    jobs.append(("sfx_ep1_krasue_hiss_2", hiss2, -15.5, -4.0))

    # 2d. Krasue blood-red alert & lethal attack shrieks (raw screaming woman + demonic throat rattle + snarl!)
    scr_a = norm_rms(bp(load_mono(p_scream, start=0.42, dur=1.55, pitch_semitones=0.6), 280.0, 6800.0))
    scr_b = norm_rms(bp(load_mono(p_scream, start=2.15, dur=1.42, pitch_semitones=-0.8), 250.0, 6800.0))
    scr_hi = norm_rms(bp(load_mono(p_scream, start=2.25, dur=1.25, pitch_semitones=2.8), 650.0, 7200.0))
    sn_att = norm_rms(bp(load_mono(p_snarl, start=0.22, dur=1.25, pitch_semitones=2.6), 240.0, 5600.0))

    k_alert = mix([
        (trim_hit(sn_att, pre_ms=3.0, dur_s=1.15), 0.0, 0.68),
        (trim_hit(scr_b, pre_ms=3.0, dur_s=1.35), 0.02, 0.92),
        (fade(rat_1[: int(1.2 * SR)], 0.02, 0.25), 0.04, 0.55),
    ])
    k_alert = fade(wet_conv(soft_sat(hp(k_alert, 160.0), 1.45), IR_NIGHT, wet=0.18, tail_s=0.35), 0.004, 0.32)
    jobs.append(("sfx_ep1_krasue_alert", k_alert, -14.0, -3.0))

    k_cackle = mix([
        (trim_hit(scr_a, pre_ms=2.0, dur_s=1.50), 0.0, 0.92),
        (trim_hit(scr_hi, pre_ms=2.0, dur_s=1.20), 0.03, 0.48),
        (fade(rat_2, 0.02, 0.28), 0.0, 0.62),
        (fade(sn_att, 0.02, 0.25), 0.06, 0.55),
        (wind_sweep(1.5, 0.35, 9101, 200.0, 2600.0), 0.0, 0.38),
    ])
    k_cackle = fade(wet_conv(soft_sat(hp(k_cackle, 140.0), 1.55), IR_NIGHT, wet=0.16, tail_s=0.35), 0.004, 0.34)
    jobs.append(("sfx_ep1_krasue_cackle", k_cackle, -13.8, -2.8))

    # 2e. Krasue fast flying swoop / burst pass
    k_pass_snarl = pitch_glide(sn_att, 3.5, -2.0)
    k_pass_scr = pitch_glide(scr_b[: int(1.1 * SR)], 2.2, -3.2)
    k_pass = mix([
        (wind_sweep(1.75, 0.44, 9102, 150.0, 3200.0), 0.0, 0.95),
        (fade(k_pass_snarl, 0.05, 0.25), 0.22, 0.65),
        (fade(k_pass_scr, 0.04, 0.28), 0.34, 0.72),
        (sub_punch(0.65, 68.0, 28.0, 0.08), 0.48, 0.52),
    ], total_dur=1.9)
    jobs.append(("sfx_ep1_krasue_pass", fade(k_pass, 0.02, 0.26), -14.2, -3.0))

    # 2f. Krasue wet visceral feeding behind the stupas (seamless loop)
    eat_a = norm_rms(bp(load_mono(p_aeat, start=0.1, dur=5.8, pitch_semitones=-1.5), 160.0, 5200.0))
    eat_b = norm_rms(bp(load_mono(p_weat, start=0.0, dur=3.7, pitch_semitones=-2.0), 220.0, 5600.0))
    eat_c = norm_rms(bp(load_mono(p_aeat, start=9.5, dur=4.0, pitch_semitones=-2.5), 140.0, 4800.0))
    rat_low = norm_rms(bp(load_mono(p_rattle, start=0.5, dur=3.0, pitch_semitones=-1.5), 160.0, 2400.0))
    feed_raw = mix([
        (eat_a, 0.0, 0.80),
        (eat_b, 1.1, 0.65),
        (eat_c, 3.6, 0.78),
        (eat_b, 4.9, 0.58),
        (fade(rat_low, 0.15, 0.35), 2.1, 0.24),
        (np.tile(wet_drop, 3)[: int(7.8 * SR)], 0.0, 0.22),
    ], total_dur=7.8)
    jobs.append(("sfx_ep1_krasue_feed", seamless_loop(hp(feed_raw, 90.0), dur=6.4, xf=1.2), -17.5, -5.0))

    # 2g. Krasue pained recoil (driven off by thorns or ward completion)
    rec_scr = pitch_glide(scr_a, 3.2, -4.5)
    rec_sn = pitch_glide(sn_att, 2.8, -5.0)
    recoil = mix([
        (fade(rec_scr, 0.01, 0.35), 0.0, 0.90),
        (fade(rec_sn, 0.02, 0.30), 0.06, 0.65),
        (wind_sweep(1.5, 0.28, 9103, 240.0, 2800.0), 0.0, 0.45),
    ])
    recoil = fade(wet_conv(hp(recoil, 140.0), IR_NIGHT, wet=0.22, tail_s=0.45), 0.005, 0.4)
    jobs.append(("sfx_ep1_krasue_recoil", recoil, -14.5, -3.2))

    # 2h. Krasue caught / lethal lunge blackout bite
    bite_snap = norm_peak(trim_hit(load_mono(p_splint2, start=10.1, dur=0.45), pre_ms=2.0, dur_s=0.30), 0.95)
    bite_wet = norm_rms(trim_hit(load_mono(p_weat, start=2.65, dur=0.65), pre_ms=2.0, dur_s=0.48))
    caught = mix([
        (trim_hit(scr_b, pre_ms=2.0, dur_s=0.98), 0.0, 0.96),
        (trim_hit(sn_att, pre_ms=2.0, dur_s=0.92), 0.0, 0.72),
        (bite_snap, 0.08, 0.78),
        (bite_wet, 0.10, 0.55),
        (sub_punch(0.95, 92.0, 26.0, 0.003), 0.02, 1.0),
    ], total_dur=1.15)
    # Sharp cinematic blackout cut near 0.95s leaving a cold low ring
    n_cut = int(0.96 * SR)
    caught_tail = lp(caught[n_cut:].copy(), 180.0) * np.linspace(0.35, 0.0, max(1, len(caught) - n_cut), dtype=np.float32)
    caught_out = np.concatenate([fade(caught[:n_cut], 0.002, 0.015), caught_tail])
    jobs.append(("sfx_ep1_krasue_caught", caught_out, -12.8, -2.2))

    # =========================================================================
    # 3. WHITE DRESS GHOST / PREAY REALISTIC SFX (DRY MONO + SCARY GLIDE/HITS)
    # =========================================================================
    # 3a. Dry single bare-heel wood floorboard footsteps (ZERO mud splash! ZERO double reverb!)
    # Slices selected from verified sharp wood-step peaks in 523273 / 766212 / 874897
    wood_slices = [
        (p_fwood, 0.42, 0.36, -2.2),
        (p_fwood, 1.42, 0.36, -1.6),
        (p_fwood, 3.42, 0.36, -2.6),
        (p_fcreak, 37.88, 0.44, -1.8),
    ]
    for idx, (src, st, dur_s, semi) in enumerate(wood_slices, start=1):
        seg = load_mono(src, start=st, dur=dur_s + 0.15, pitch_semitones=semi)
        seg = hp(lp(seg, 5800.0), 55.0)
        step = trim_hit(seg, pre_ms=3.0, dur_s=dur_s, thresh_ratio=0.16)
        # Subtle warm teak resonance thump
        body = bp(step, 80.0, 240.0) * 0.42
        jobs.append((f"sfx_ep1_ghost_step_wood_{idx}", fade(step + body, 0.002, 0.08), -18.5, -5.5))
    # Also update legacy sfx_ep1_preay_step_1 / _2 with clean wood steps so all callers improve!
    for idx in (1, 2):
        src, st, dur_s, semi = wood_slices[idx - 1]
        seg = hp(lp(load_mono(src, start=st, dur=dur_s + 0.15, pitch_semitones=semi), 5800.0), 55.0)
        step = trim_hit(seg, pre_ms=3.0, dur_s=dur_s, thresh_ratio=0.16)
        jobs.append((f"sfx_ep1_preay_step_{idx}", fade(step + bp(step, 80.0, 240.0) * 0.42, 0.002, 0.08), -18.5, -5.5))

    # 3b. Realistic damp-earth & wet-mud bare-heel footsteps (UnderHouseHunt & ActThreeEscape downstairs)
    # Crafted from real recorded mud/dirt/ground foley (never sink splashes or monster eating!).
    shared_audio = ROOT / "public/assets/shared/audio"
    kenney_steps = LIB / "kenney_impact_sounds"
    mud_recipes = [
        (0, 0, 0, -1.3, 0.012, 0.032, 0.38),
        (1, 2, 1, -2.0, 0.015, 0.038, 0.40),
        (2, 1, 2, -1.6, 0.010, 0.034, 0.39),
    ]
    for idx, (m_i, d_i, g_i, semi, d_off, g_off, dur_s) in enumerate(mud_recipes, start=1):
        mud_raw = load_mono(shared_audio / f"sfx_step_mud_00{m_i}.ogg", pitch_semitones=semi)
        dirt_raw = load_mono(shared_audio / f"sfx_step_dirt_00{d_i}.ogg", pitch_semitones=semi + 0.3)
        grass_raw = load_mono(kenney_steps / f"footstep_grass_00{g_i}.ogg", pitch_semitones=semi - 0.5)
        heel_raw = load_mono(p_fwood, start=0.42 + idx * 0.98, dur=0.35, pitch_semitones=-4.2)

        mud_body = norm_rms(hp(lp(trim_hit(mud_raw, pre_ms=3.0, dur_s=dur_s, thresh_ratio=0.14), 4000.0), 55.0))
        dirt_grit = norm_rms(bp(trim_hit(dirt_raw, pre_ms=3.0, dur_s=dur_s - 0.03, thresh_ratio=0.14), 220.0, 3400.0))
        lift_drag = norm_rms(bp(trim_hit(grass_raw, pre_ms=4.0, dur_s=0.22, thresh_ratio=0.16), 450.0, 2600.0))
        earth_thud = norm_rms(bp(trim_hit(heel_raw, pre_ms=2.5, dur_s=0.20, thresh_ratio=0.16), 55.0, 210.0))

        mud_step = mix(
            [
                (mud_body, 0.0, 0.78),
                (dirt_grit, d_off, 0.46),
                (earth_thud, 0.0, 0.36),
                (fade(lift_drag, 0.012, 0.08), g_off, 0.22),
            ],
            total_dur=dur_s,
        )
        mud_step = fade(soft_sat(hp(lp(mud_step, 4200.0), 48.0), 1.4), 0.002, 0.085)
        jobs.append((f"sfx_ep1_ghost_step_mud_{idx}", mud_step, -17.0, -4.5))

    # 3c. Ghost close cold breath & listening inhale (clean, non-hissy, dry mono)
    br1 = hp(lp(load_mono(p_breath, start=0.0, dur=1.45, pitch_semitones=-2.5), 4800.0), 120.0)
    wh_sub = norm_rms(bp(load_mono(p_whisp1, start=0.0, dur=1.3, pitch_semitones=-3.5), 300.0, 3200.0))
    preay_br1 = fade(mix([(norm_rms(br1), 0.0, 0.85), (wh_sub, 0.12, 0.25)]), 0.03, 0.25)
    jobs.append(("sfx_ep1_preay_breath_1", preay_br1, -18.0, -5.0))

    # Sharp listening inhale (reversed cold breath + quiet gasp catch)
    br_inhale = norm_rms(hp(lp(load_mono(p_breath, start=0.05, dur=1.1, pitch_semitones=1.0)[::-1], 5200.0), 160.0))
    whimp_g = norm_rms(bp(load_mono(p_whimp, start=0.1, dur=0.95, pitch_semitones=-1.5), 280.0, 4200.0))
    preay_br2 = fade(mix([(br_inhale, 0.0, 0.82), (whimp_g, 0.25, 0.32)]), 0.025, 0.18)
    jobs.append(("sfx_ep1_preay_breath_2", preay_br2, -17.5, -5.0))

    # 3d. Dry chilling ghostly throat rattle & bone neck cracks
    p_rat = fade(hp(lp(load_mono(p_rattle, start=0.18, dur=1.65, pitch_semitones=1.8), 4600.0), 160.0), 0.02, 0.28)
    jobs.append(("sfx_ep1_preay_rattle", p_rat, -16.5, -4.5))

    # 3 rapid dry bone clicks (neck twist!)
    sp_a = norm_peak(hp(trim_hit(load_mono(p_splint2, start=10.05, dur=0.3), pre_ms=1.5, dur_s=0.14), 320.0), 0.9)
    sp_b = norm_peak(hp(trim_hit(load_mono(p_splint1, start=8.12, dur=0.3), pre_ms=1.5, dur_s=0.15), 280.0), 0.85)
    sp_c = norm_peak(hp(trim_hit(load_mono(p_splint2, start=6.88, dur=0.3), pre_ms=1.5, dur_s=0.16), 240.0), 0.92)
    neck1 = fade(mix([(sp_a, 0.0, 0.78), (sp_b, 0.075, 0.95), (sp_c, 0.165, 0.85)], total_dur=0.45), 0.002, 0.09)
    neck2 = fade(mix([(sp_c, 0.0, 0.85), (sp_a, 0.095, 0.92), (sp_b, 0.19, 0.72)], total_dur=0.48), 0.002, 0.10)
    jobs.append(("sfx_ep1_preay_neck_1", neck1, -15.5, -4.0))
    jobs.append(("sfx_ep1_preay_neck_2", neck2, -15.5, -4.0))

    # 3e. Eerie broken female weeping in the dark (dry spatial mono + faint ghost shimmer)
    sob1 = fade(hp(lp(load_mono(p_gcry, start=1.55, dur=3.1, pitch_semitones=-0.5), 5400.0), 160.0), 0.06, 0.45)
    sob2 = fade(hp(lp(load_mono(p_wcry, start=5.65, dur=3.2, pitch_semitones=-1.5), 4800.0), 160.0), 0.08, 0.48)
    jobs.append(("sfx_ep1_preay_sob_1", wet_conv(sob1, IR_DARK, wet=0.14, tail_s=0.35), -18.0, -5.0))
    jobs.append(("sfx_ep1_preay_sob_2", wet_conv(sob2, IR_DARK, wet=0.14, tail_s=0.35), -18.0, -5.0))

    # 3f. Terrifying supernatural fast floating glide-by (Taxi Beat 1 crossing + Village housePass!)
    wail_pass = pitch_glide(norm_rms(bp(load_mono(p_gcry, start=3.25, dur=1.25), 380.0, 4800.0)), 3.2, -3.5)
    glide = mix([
        (wind_sweep(1.65, 0.42, 9201, 130.0, 3400.0), 0.0, 0.95),
        (fade(wail_pass, 0.05, 0.25), 0.18, 0.62),
        (fade(preay_br2, 0.04, 0.18), 0.28, 0.48),
        (sub_punch(0.68, 72.0, 26.0, 0.06), 0.42, 0.64),
    ], total_dur=1.80)
    jobs.append(("sfx_ep1_ghost_glide", fade(glide, 0.02, 0.28), -14.2, -3.0))

    # =========================================================================
    # 4. CLEAN, ULTRA-SCARY JUMPSCARE & STINGER LAYERS (ZERO CLIPPING!)
    # =========================================================================
    # Dedicated village jumpscare hit (replaces Studio's telephone crash sfx_ep1_studio_call_terror!)
    js_scr = trim_hit(norm_rms(bp(load_mono(p_scream, start=2.20, dur=1.35, pitch_semitones=-0.4), 320.0, 6600.0)), pre_ms=2.0, dur_s=1.25)
    js_erhu = trim_hit(bow_clash, pre_ms=2.0, dur_s=1.35)
    js_slam = trim_hit(norm_peak(hp(load_mono(p_dknock, start=2.15, dur=0.55, pitch_semitones=-3.0), 45.0), 0.95), pre_ms=2.0, dur_s=0.45)
    js_sub = sub_punch(dur=1.10, f0=96.0, f1=26.0, attack=0.003)
    js_hit = mix([
        (js_slam, 0.0, 0.85),
        (js_sub, 0.0, 0.96),
        (js_erhu, 0.0, 0.72),
        (js_scr, 0.012, 0.88),
        (crack_transient, 0.0, 0.52),
    ], total_dur=1.70)
    js_hit = fade(wet_conv(soft_sat(js_hit, 1.35), IR_DARK, wet=0.16, tail_s=0.35), 0.002, 0.40)
    jobs.append(("sfx_ep1_village_scare_hit", js_hit, -13.0, -2.4))

    # Clean, sculpted village stinger layers with proper headroom so layering NEVER distorts!
    # Low dread impact
    st_low = mix([
        (sub_punch(1.25, 76.0, 26.0, 0.004), 0.0, 0.95),
        (fade(norm_rms(lp(load_mono(p_gong, start=0.55, dur=1.9, pitch_semitones=-6.0), 750.0)), 0.006, 0.65), 0.01, 0.62),
        (js_slam, 0.0, 0.55),
    ], total_dur=2.05)
    jobs.append(("sfx_ep1_village_stinger_low", fade(st_low, 0.002, 0.45), -14.8, -3.5))

    # Sharp shock stab (metallic bow crack + sub hit)
    e_stab = pitch_glide(norm_rms(bp(load_mono(p_erhu_hi, start=0.18, dur=0.95), 550.0, 6200.0)), 2.5, -1.5)
    shock = mix([
        (crack_transient, 0.0, 0.85),
        (fade(e_stab, 0.004, 0.35), 0.0, 0.78),
        (sub_punch(0.75, 84.0, 30.0, 0.003), 0.0, 0.82),
    ], total_dur=1.25)
    jobs.append(("sfx_ep1_village_shock", fade(wet_conv(shock, IR_DARK, wet=0.16, tail_s=0.25), 0.002, 0.32), -14.2, -3.2))

    # Haunting bowed Tro / Erhu dread sustain
    e_dread = norm_rms(bp(load_mono(p_erhu_lo, start=0.45, dur=2.6, pitch_semitones=-1.5), 240.0, 4400.0))
    e_dread_clash = norm_rms(bp(load_mono(p_erhu_hi, start=0.35, dur=2.5, pitch_semitones=-7.2), 380.0, 4800.0))
    tro_scare = fade(mix([(e_dread, 0.0, 0.75), (e_dread_clash, 0.04, 0.45)], total_dur=2.6), 0.02, 0.65)
    jobs.append(("sfx_ep1_village_tro_scare", wet_conv(tro_scare, IR_DARK, wet=0.20, tail_s=0.45), -16.0, -4.2))

    # Dark gong sub drop
    dg = fade(norm_rms(lp(load_mono(p_gong, start=0.50, dur=3.2, pitch_semitones=-4.0), 1400.0)), 0.008, 0.85)
    dg = mix([(dg, 0.0, 0.82), (sub_punch(1.4, 62.0, 26.0, 0.012), 0.0, 0.68)], total_dur=3.2)
    jobs.append(("sfx_ep1_village_dark_gong", fade(dg, 0.005, 0.75), -15.5, -4.0))

    # =========================================================================
    # 5. CLEAN DRY-MONO HOUSE HAUNT SFX (ZERO DOUBLE-REVERB MUD OR BLASTING!)
    # =========================================================================
    # Clean wooden knocks (single crisp dry impacts — Babylon room reverb adds realistic house space!)
    knock_slices = [
        (p_knock, 8.92, 0.36, 0.0),
        (p_knock, 15.92, 0.36, -0.8),
        (p_knock, 18.92, 0.38, -1.5),
    ]
    for idx, (src, st, dur_s, semi) in enumerate(knock_slices, start=1):
        seg = hp(lp(load_mono(src, start=st, dur=dur_s + 0.15, pitch_semitones=semi), 6200.0), 75.0)
        jobs.append((f"sfx_ep1_house_knock_{idx}", trim_hit(seg, pre_ms=2.5, dur_s=dur_s, thresh_ratio=0.18), -17.5, -5.5))

    # Heavy realistic door/wood pounds (clean dry low-mid punch — replaces loud clipped door_pound_1/2!)
    pound_slices = [
        (p_dknock, 2.20, 0.55, -2.2),
        (p_knock, 39.42, 0.55, -3.0),
    ]
    for idx, (src, st, dur_s, semi) in enumerate(pound_slices, start=1):
        seg = hp(lp(load_mono(src, start=st, dur=dur_s + 0.15, pitch_semitones=semi), 4200.0), 50.0)
        hit = trim_hit(seg, pre_ms=2.5, dur_s=dur_s, thresh_ratio=0.16)
        wood_body = bp(hit, 70.0, 210.0) * 0.45
        p_out = fade(hit + wood_body, 0.002, 0.12)
        jobs.append((f"sfx_ep1_house_pound_{idx}", p_out, -16.0, -4.8))
        # Also refresh sfx_ep1_door_pound_1/2 cleanly so any direct references are crisp & un-clipped
        jobs.append((f"sfx_ep1_door_pound_{idx}", p_out, -16.0, -4.8))

    # Clean dry wood floor/door creaks (gentle, realistic teak house groans — never harsh static!)
    creak_slices = [
        (p_creak, 0.0, 1.05, -0.5),
        (p_creak, 2.15, 1.05, -1.2),
        (p_dcreak1, 0.10, 1.15, -1.0),
    ]
    for idx, (src, st, dur_s, semi) in enumerate(creak_slices, start=1):
        seg = hp(lp(load_mono(src, start=st, dur=dur_s, pitch_semitones=semi), 4800.0), 110.0)
        jobs.append((f"sfx_ep1_house_creak_{idx}", fade(seg, 0.02, 0.18), -19.5, -6.5))

    # Clean dry hollow wardrobe knuckle taps
    tap1 = trim_hit(hp(lp(load_mono(p_wknock, start=0.18, dur=0.45, pitch_semitones=1.5), 5500.0), 140.0), pre_ms=2.0, dur_s=0.28)
    tap2 = trim_hit(hp(lp(load_mono(p_wknock, start=0.72, dur=0.45, pitch_semitones=0.5), 5500.0), 140.0), pre_ms=2.0, dur_s=0.30)
    jobs.append(("sfx_ep1_house_tap_1", tap1, -18.5, -6.0))
    jobs.append(("sfx_ep1_house_tap_2", tap2, -18.5, -6.0))

    # Clean ghostly house whispers (intimate, de-hissed, zero clipping!)
    wh1 = fade(bp(load_mono(p_whisp1, start=0.0, dur=1.45, pitch_semitones=-1.5), 220.0, 6400.0), 0.04, 0.28)
    wh2 = fade(bp(load_mono(p_whisp2, start=0.35, dur=1.85, pitch_semitones=-1.0), 220.0, 6400.0), 0.05, 0.32)
    jobs.append(("sfx_ep1_preay_whisper_1", wh1, -18.5, -5.5))
    jobs.append(("sfx_ep1_preay_whisper_2", wh2, -18.5, -5.5))

    return jobs


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", help="Only encode jobs whose name starts with this prefix.")
    args = parser.parse_args()
    t0 = time.time()
    print("Building Episode 1 high-craft horror SFX...", flush=True)
    jobs = build_all()
    if args.only:
        jobs = [j for j in jobs if j[0].startswith(args.only)]
    results = []
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(encode_clean, n, s, lufs, pk) for (n, s, lufs, pk) in jobs]
        for f in as_completed(futs):
            results.append(f.result())
    results.sort(key=lambda r: r[0])
    for name, dur, lufs, pk in results:
        print(f"  {name:34s}  {dur:5.2f}s  {lufs:6.1f} LUFS  peak={pk:5.1f} dBFS", flush=True)
    print(f"Encoded {len(results)} clean horror SFX pairs (.ogg + .m4a) in {time.time() - t0:.1f}s.", flush=True)


if __name__ == "__main__":
    main()
