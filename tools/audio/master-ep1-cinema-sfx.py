#!/usr/bin/env python3
"""Cinema-grade mastering pipeline for Episode 1 SFX & ambience beds.

Rebuilds Episode 1's Studio, Taxi, and Village SFX & ambience directly from the
raw CC0 Freesound, Khmer acoustic, and Horror Pack library sources in
art-source/audio/library/ with:
  - True physically-modeled FFT convolution reverb (replacing metallic ffmpeg aecho)
  - Cinema sub-bass weight, harmonic analog warmth, and crisp transient detail
  - Seamless equal-power crossfade stereo/mono ambience beds
  - Clean EBU R128 loudness & true-peak limiting (-1.2 dBFS)
  - High-bitrate 48 kHz Opus (96k mono / 112k stereo) + AAC (128k mono / 160k stereo)

Cultural rule: sacred funeral chants (amb_ep1_village_chant_horns) stay authentic
and unwarped; no Pinpeat or sacred chants are used as scares.
Neak Ta timed cues (sfx_ep1_neakta_*) and Chase music cues are left untouched.

Run:
    uv run --python 3.11 --with numpy --with scipy --with soundfile python tools/audio/master-ep1-cinema-sfx.py
"""
from __future__ import annotations

import math
import re
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfiltfilt

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "art-source/audio/library"
FS = LIB / "freesound-ep1"
KH = LIB / "freesound-ep1-khmer"
HP = LIB / "horror-pack"
EP2 = ROOT / "public/assets/ep2/audio"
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


def load_audio(
    path: Path,
    start: float = 0.0,
    dur: float | None = None,
    channels: int = 1,
    ffmpeg_af: str | None = None,
) -> np.ndarray:
    """Decode audio segment via ffmpeg into clean 48 kHz float32 numpy array."""
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    if start > 0:
        cmd += ["-ss", f"{start:.4f}"]
    cmd += ["-i", str(path)]
    if dur is not None:
        cmd += ["-t", f"{dur:.4f}"]
    af_parts = []
    if ffmpeg_af:
        af_parts.append(ffmpeg_af)
    af_parts.append(f"aresample={SR}")
    layout = "stereo" if channels == 2 else "mono"
    af_parts.append(f"aformat=channel_layouts={layout}")
    cmd += ["-af", ",".join(af_parts), "-ac", str(channels), "-f", "f32le", "-"]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.float32).copy()
    if channels == 2:
        n = (len(arr) // 2) * 2
        return arr[:n].reshape(-1, 2)
    return arr


def highpass(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    sos = butter(order, hz / (SR * 0.5), btype="highpass", output="sos")
    return sosfiltfilt(sos, x, axis=0).astype(np.float32)


def lowpass(x: np.ndarray, hz: float, order: int = 2) -> np.ndarray:
    sos = butter(order, min(hz, SR * 0.48) / (SR * 0.5), btype="lowpass", output="sos")
    return sosfiltfilt(sos, x, axis=0).astype(np.float32)


def bandpass(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    sos = butter(order, [lo / (SR * 0.5), min(hi, SR * 0.48) / (SR * 0.5)], btype="bandpass", output="sos")
    return sosfiltfilt(sos, x, axis=0).astype(np.float32)


def warm_saturate(x: np.ndarray, drive: float = 1.25) -> np.ndarray:
    """Gentle analog tanh warmth normalized to input peak so it never crushes hot signals."""
    pk = float(np.max(np.abs(x))) + 1e-9
    norm = x / pk
    sat = np.tanh(norm * drive) / math.tanh(drive)
    return (sat * pk).astype(np.float32)


def add_sub_weight(x: np.ndarray, gain: float = 0.45, lo: float = 34.0, hi: float = 95.0) -> np.ndarray:
    """Enhance low sub-bass chest punch cleanly (cinema Dolby low-end weight)."""
    sub = bandpass(x, lo, hi, order=2)
    pk = float(np.max(np.abs(sub))) + 1e-9
    sub = (np.tanh((sub / pk) * 1.4) / math.tanh(1.4)) * pk
    return (x + sub * gain).astype(np.float32)


def make_ir(
    rt60: float,
    seed: int,
    damp_hz: float = 3600.0,
    predelay_ms: float = 12.0,
    early_taps_ms: list[tuple[float, float]] | None = None,
    stereo: bool = False,
) -> np.ndarray:
    """Generate a smooth, lush, metallic-free physical room/space impulse response."""
    rng = np.random.default_rng(seed)
    n = int(SR * (rt60 * 1.18 + predelay_ms / 1000.0))
    ch = 2 if stereo else 1
    ir = np.zeros((n, ch) if stereo else (n,), dtype=np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    pre = int(SR * predelay_ms / 1000.0)
    decay = np.exp(-6.9078 * np.maximum(0.0, t - predelay_ms / 1000.0) / max(0.08, rt60))
    # Smooth diffuse onset envelope (zero slapback!)
    onset = np.clip((t - predelay_ms / 1000.0) / 0.035, 0.0, 1.0)
    env = decay * (onset ** 0.75)

    for c in range(ch):
        noise = rng.standard_normal(n).astype(np.float32)
        # Dual-band damping: highs decay ~2.2x faster than warm low-mids (true air/wood absorption)
        lo_tail = lowpass(noise, min(900.0, damp_hz * 0.45), order=2) * env
        hi_decay = np.exp(-6.9078 * np.maximum(0.0, t - predelay_ms / 1000.0) / max(0.05, rt60 * 0.48))
        hi_tail = bandpass(noise, 400.0, damp_hz, order=2) * hi_decay * (onset ** 0.75)
        tail = lo_tail * 0.68 + hi_tail * 0.45
        if pre > 0:
            tail[:pre] = 0.0
        if early_taps_ms:
            for ms, amp in early_taps_ms:
                jitter = int(rng.uniform(-1.5, 1.5) * SR / 1000.0) if stereo else 0
                idx = int(ms * SR / 1000.0) + jitter
                if 0 <= idx < n:
                    sign = 1.0 if (c == 0 or idx % 2 == 0) else -1.0
                    tail[idx] += sign * amp * 0.35
        tail = lowpass(tail, damp_hz, order=1)
        # Normalize IR by L2 energy so wet=1.0 equals unity broadband reverb power (zero clipping blowup!)
        energy = float(np.sqrt(np.sum(tail**2))) + 1e-9
        tail /= energy
        if stereo:
            ir[:, c] = tail
        else:
            ir = tail
    return ir.astype(np.float32)


IRS: dict[str, np.ndarray] = {}


def init_irs() -> None:
    IRS["teak_room"] = make_ir(
        rt60=0.68, seed=101, damp_hz=4200.0, predelay_ms=9.0,
        early_taps_ms=[(11.5, 0.7), (18.2, 0.55), (27.4, 0.42), (39.0, 0.30)],
    )
    IRS["corridor_dark"] = make_ir(
        rt60=1.35, seed=202, damp_hz=3100.0, predelay_ms=14.0,
        early_taps_ms=[(16.0, 0.65), (29.0, 0.48), (47.0, 0.36), (68.0, 0.25)],
    )
    IRS["stone_well"] = make_ir(
        rt60=1.75, seed=303, damp_hz=2600.0, predelay_ms=18.0,
        early_taps_ms=[(21.0, 0.75), (38.0, 0.62), (59.0, 0.45), (84.0, 0.34)],
    )
    IRS["monsoon_night"] = make_ir(
        rt60=2.30, seed=404, damp_hz=2300.0, predelay_ms=26.0,
        early_taps_ms=[(32.0, 0.5), (64.0, 0.38), (112.0, 0.28)],
    )
    IRS["monsoon_night_st"] = make_ir(
        rt60=2.35, seed=405, damp_hz=2200.0, predelay_ms=26.0,
        early_taps_ms=[(32.0, 0.48), (67.0, 0.35), (118.0, 0.25)], stereo=True,
    )
    IRS["funeral_yard"] = make_ir(
        rt60=1.10, seed=505, damp_hz=3400.0, predelay_ms=18.0,
        early_taps_ms=[(22.0, 0.65), (46.0, 0.45), (78.0, 0.30)],
    )


def convolve_wet(x: np.ndarray, ir_name: str, wet: float, keep_tail: float = 0.0) -> np.ndarray:
    """Apply smooth diffuse FFT convolution reverb."""
    ir = IRS[ir_name]
    n_in = len(x)
    n_out = n_in + int(keep_tail * SR)
    if x.ndim == 2:
        out = np.zeros((n_out, 2), dtype=np.float32)
        for c in range(2):
            ir_c = ir[:, c] if ir.ndim == 2 else ir
            conv = fftconvolve(x[:, c], ir_c, mode="full")[:n_out]
            dry = np.pad(x[:, c], (0, n_out - n_in))
            out[:, c] = dry + conv * wet
        return out
    conv = fftconvolve(x, ir, mode="full")[:n_out]
    dry = np.pad(x, (0, n_out - n_in))
    return (dry + conv * wet).astype(np.float32)


def fade(x: np.ndarray, fin: float = 0.006, fout: float = 0.15) -> np.ndarray:
    out = x.copy()
    n = len(out)
    fi = min(int(SR * fin), n // 3)
    fo = min(int(SR * fout), n // 2)
    if fi > 1:
        ramp = np.sin(np.linspace(0.0, math.pi * 0.5, fi, dtype=np.float32)) ** 2
        out[:fi] *= ramp[:, None] if out.ndim == 2 else ramp
    if fo > 1:
        ramp = np.cos(np.linspace(0.0, math.pi * 0.5, fo, dtype=np.float32)) ** 2
        out[-fo:] *= ramp[:, None] if out.ndim == 2 else ramp
    return out


def seamless_loop(x: np.ndarray, dur: float, xf: float) -> np.ndarray:
    """Create a click-free equal-power crossfaded seamless loop of exact length `dur`."""
    n_dur = int(round(dur * SR))
    n_xf = min(int(round(xf * SR)), n_dur // 3)
    need = n_dur + n_xf
    if len(x) < need:
        pad = need - len(x)
        x = np.pad(x, ((0, pad), (0, 0)) if x.ndim == 2 else (0, pad))
    head = x[:n_xf].copy()
    tail = x[n_dur : n_dur + n_xf].copy()
    body = x[n_xf:n_dur].copy()
    ang = np.linspace(0.0, math.pi * 0.5, n_xf, dtype=np.float32)
    w_in = np.sin(ang)
    w_out = np.cos(ang)
    if x.ndim == 2:
        seam = head * w_in[:, None] + tail * w_out[:, None]
    else:
        seam = head * w_in + tail * w_out
    return np.concatenate([seam, body], axis=0).astype(np.float32)


def mix_at(tracks: list[tuple[np.ndarray, float, float]], total_dur: float | None = None) -> np.ndarray:
    """Mix mono arrays (wav, delay_s, gain) into a single buffer."""
    max_len = int(round(total_dur * SR)) if total_dur else 0
    for w, delay_s, _ in tracks:
        max_len = max(max_len, int(round(delay_s * SR)) + len(w))
    out = np.zeros(max_len, dtype=np.float32)
    for w, delay_s, g in tracks:
        i0 = int(round(delay_s * SR))
        i1 = min(max_len, i0 + len(w))
        if i1 > i0:
            out[i0:i1] += w[: i1 - i0] * g
    return out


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
    w, _ = sf.read(str(wav_path), dtype="float32")
    return 20.0 * math.log10(float(np.sqrt(np.mean(w**2))) + 1e-9) - 3.0


def encode_master(
    wav: np.ndarray,
    name: str,
    target_lufs: float | None = None,
    target_peak_db: float | None = None,
    extra_af: str | None = None,
    opus_kbps: int | None = None,
    aac_kbps: int | None = None,
) -> str:
    """Normalize cleanly (LUFS or Peak), soft true-peak limit, and encode high-bitrate Opus + AAC."""
    is_stereo = wav.ndim == 2 and wav.shape[1] == 2
    if opus_kbps is None:
        opus_kbps = 112 if is_stereo else 96
    if aac_kbps is None:
        aac_kbps = 160 if is_stereo else 128

    wav = np.nan_to_num(wav.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    with tempfile.TemporaryDirectory(prefix=f"sfx-{name[:12]}-") as td:
        raw_p = Path(td) / "in.wav"
        sf.write(str(raw_p), wav, SR, subtype="FLOAT")
        src_p = raw_p
        if extra_af:
            shaped_p = Path(td) / "shaped.wav"
            subprocess.run(
                ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw_p), "-af", extra_af, "-c:a", "pcm_f32le", str(shaped_p)],
                check=True,
            )
            src_p = shaped_p

        if target_lufs is not None:
            cur = measure_lufs(src_p)
            gain_db = max(-20.0, min(26.0, target_lufs - cur))
            mode_str = f"{cur:5.1f} -> {target_lufs:5.1f} LUFS"
        else:
            tp = target_peak_db if target_peak_db is not None else -1.8
            w_chk, _ = sf.read(str(src_p), dtype="float32")
            pk = float(np.max(np.abs(w_chk))) + 1e-9
            cur_db = 20.0 * math.log10(pk)
            gain_db = max(-24.0, min(28.0, tp - cur_db))
            mode_str = f"peak {cur_db:5.1f} -> {tp:4.1f} dB"

        # Clean true-peak ceiling (-1.2 dBFS = 0.87)
        chain = f"volume={gain_db:.2f}dB,alimiter=limit=0.87:attack=3:release=55:level=0"
        ogg_out = OUT / f"{name}.ogg"
        m4a_out = OUT / f"{name}.m4a"
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src_p), "-af", chain,
             "-c:a", "libopus", "-b:a", f"{opus_kbps}k", "-application", "audio", str(ogg_out)],
            check=True,
        )
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src_p), "-af", chain,
             "-c:a", "aac", "-b:a", f"{aac_kbps}k", "-movflags", "+faststart", str(m4a_out)],
            check=True,
        )
    dur = len(wav) / SR
    ch_tag = "stereo" if is_stereo else "mono  "
    return f"  {name:<34s} {dur:5.2f}s {ch_tag} {mode_str} ({opus_kbps}k/{aac_kbps}k)"


def build_jobs() -> list[tuple[str, callable]]:
    """Define every Episode 1 cinema-mastered SFX & ambience build recipe."""
    jobs: list[tuple[str, callable]] = []

    def add(name: str, fn: callable) -> None:
        jobs.append((name, fn))

    # ======================================================================
    # 1. SEAMLESS STEREO & MONO AMBIENCE BEDS (Silkier EQ + 112k/160k Stereo)
    # ======================================================================
    add("amb_ep1_studio_rain", lambda: encode_master(
        seamless_loop(load_audio(find_src(FS, "812182"), 8.0, 58.2, 2,
            "highpass=f=52,lowpass=f=6400,equalizer=f=240:t=q:w=1.1:g=2.2,equalizer=f=3600:t=q:w=1.3:g=-1.8"),
            55.0, 3.0),
        "amb_ep1_studio_rain", target_lufs=-19.8))

    add("amb_ep1_studio_dread_bed", lambda: encode_master(
        seamless_loop(add_sub_weight(load_audio(find_src(FS, "609149"), 6.0, 55.2, 2,
            "highpass=f=28,lowpass=f=520"), gain=0.35), 52.0, 3.0),
        "amb_ep1_studio_dread_bed", target_lufs=-21.8))

    add("amb_ep1_bath_drip", lambda: encode_master(
        seamless_loop(convolve_wet(load_audio(find_src(FS, "794907"), 0.5, 28.2, 1,
            "highpass=f=200,lowpass=f=6800"), "teak_room", wet=0.22), 26.0, 2.0),
        "amb_ep1_bath_drip", target_lufs=-23.5))

    add("amb_ep1_bath_faucet", lambda: encode_master(
        seamless_loop(convolve_wet(load_audio(find_src(FS, "558859"), 0.6, 7.6, 1,
            "highpass=f=170,lowpass=f=6800"), "teak_room", wet=0.18), 6.2, 1.2),
        "amb_ep1_bath_faucet", target_lufs=-20.0))

    def make_taxi_rain():
        a = load_audio(find_src(FS, "854720"), 2.0, 51.2, 2,
            "highpass=f=48,lowpass=f=3600,equalizer=f=300:t=q:w=1.2:g=3.0")
        b = load_audio(find_src(FS, "812182"), 12.0, 51.2, 2,
            "highpass=f=90,lowpass=f=2800")
        n = min(len(a), len(b))
        return encode_master(seamless_loop(a[:n] * 1.15 + b[:n] * 0.42, 48.0, 3.0),
            "amb_ep1_taxi_rain_cabin", target_lufs=-19.8)
    add("amb_ep1_taxi_rain_cabin", make_taxi_rain)

    add("amb_ep1_taxi_dread_drone", lambda: encode_master(
        seamless_loop(add_sub_weight(load_audio(find_src(FS, "609149"), 4.0, 53.2, 2,
            "highpass=f=28,lowpass=f=560"), gain=0.35), 50.0, 3.0),
        "amb_ep1_taxi_dread_drone", target_lufs=-20.8))

    add("amb_ep1_village_rain", lambda: encode_master(
        seamless_loop(load_audio(find_src(FS, "431301"), 66.0, 47.2, 2,
            "highpass=f=50,lowpass=f=9200,equalizer=f=210:t=q:w=1.0:g=2.6,equalizer=f=3500:t=q:w=1.3:g=-1.8"),
            44.0, 3.0),
        "amb_ep1_village_rain", target_lufs=-18.0))

    add("amb_ep1_village_roof_rain", lambda: encode_master(
        seamless_loop(load_audio(find_src(FS, "854720"), 24.0, 31.7, 2,
            "highpass=f=44,lowpass=f=4200,equalizer=f=250:t=q:w=1.1:g=3.6"),
            29.0, 2.5),
        "amb_ep1_village_roof_rain", target_lufs=-18.5))

    add("amb_ep1_village_under_drips", lambda: encode_master(
        seamless_loop(convolve_wet(load_audio(find_src(FS, "794907"), 2.0, 26.2, 1,
            "highpass=f=180,lowpass=f=7200,acompressor=threshold=-26dB:ratio=2.8:attack=5:release=120"),
            "teak_room", wet=0.22), 24.0, 2.0),
        "amb_ep1_village_under_drips", target_lufs=-20.5))

    add("amb_ep1_village_shop_buzz", lambda: encode_master(
        seamless_loop(load_audio(find_src(FS, "866662"), 1.1, 2.35, 1,
            "highpass=f=140,lowpass=f=3000,acompressor=threshold=-22dB:ratio=2.4:attack=10:release=100"),
            2.0, 0.25),
        "amb_ep1_village_shop_buzz", target_lufs=-26.0))

    def make_village_radio():
        g = load_audio(find_src(FS, "175944"), 12.5, 10.5, 1,
            "bandpass=f=1050:width_type=q:w=2.4,acompressor=threshold=-24dB:ratio=3.5:attack=8:release=140")
        c = load_audio(find_src(FS, "866662"), 1.1, 2.2, 1, "highpass=f=600,lowpass=f=2500")
        c = np.tile(c, 5)[: len(g)]
        rng = np.random.default_rng(1972)
        brown = np.cumsum(rng.standard_normal(len(g)).astype(np.float32))
        brown = bandpass(brown, 700, 2400, order=2)
        brown /= (float(np.max(np.abs(brown))) + 1e-9)
        t = np.arange(len(g), dtype=np.float32) / SR
        hiss = brown * (0.14 + 0.05 * np.sin(2 * math.pi * 0.28 * t))
        mix = warm_saturate(bandpass(g * 0.85 + hiss + c * 0.20, 320, 2800), 1.35)
        mix = convolve_wet(mix, "teak_room", wet=0.14)
        return encode_master(seamless_loop(mix, 9.0, 1.2), "amb_ep1_village_radio", target_lufs=-19.5)
    add("amb_ep1_village_radio", make_village_radio)

    def make_krasue_hum():
        p = load_audio(find_src(FS, "609149"), 10.0, 11.2, 1, "bandpass=f=145:width_type=q:w=1.1")
        a = load_audio(find_src(FS, "175944"), 11.0, 11.2, 1,
            "asetrate=44100*0.64,aresample=48000,bandpass=f=480:width_type=q:w=1.6")
        n = min(len(p), len(a))
        mix = add_sub_weight(highpass(lowpass(p[:n] * 1.15 + a[:n] * 0.95, 2400), 42), 0.30)
        mix = convolve_wet(mix, "monsoon_night", wet=0.22)
        return encode_master(seamless_loop(mix, 9.5, 1.4), "amb_ep1_krasue_hum", target_lufs=-18.0)
    add("amb_ep1_krasue_hum", make_krasue_hum)

    def make_village_dread():
        # Lush Cambodian bronze gong + distant bowed Tro in true monsoon night convolution (ZERO metallic aecho!)
        g = load_audio(find_src(KH, "473523"), 1.8, 14.2, 1, "asetrate=44100*0.58,aresample=48000,highpass=f=32,lowpass=f=480")
        g = np.tile(g, 4)[: int(40.5 * SR)]
        tr = load_audio(find_src(KH, "569841"), 0.5, 4.0, 1, "asetrate=44100*0.62,aresample=48000,highpass=f=140,lowpass=f=920")
        tr_pad = np.pad(tr, (0, int(6.0 * SR)))
        tr_full = np.tile(tr_pad, 6)[: int(40.5 * SR)]
        n = min(len(g), len(tr_full))
        mono = add_sub_weight(g[:n] * 0.85 + tr_full[:n] * 0.24, gain=0.28)
        st = np.stack([mono, mono], axis=1)
        st = convolve_wet(st, "monsoon_night_st", wet=0.45)
        return encode_master(seamless_loop(st, 36.0, 4.0), "amb_ep1_village_dread", target_lufs=-25.0)
    add("amb_ep1_village_dread", make_village_dread)

    def make_chant_horns():
        # Authentic funeral horn loudspeakers (NEVER warped/scary — realistic open-yard acoustic convolution!)
        w = load_audio(EP2 / "amb_ep2_chant.ogg", 4.0, 153.5, 1,
            "highpass=f=360:p=2,lowpass=f=4300:p=2,equalizer=f=1850:t=q:w=1.2:g=5.5,equalizer=f=700:t=q:w=1:g=-2.8,"
            "acompressor=threshold=-20dB:ratio=3.5:attack=5:release=120")
        w = warm_saturate(w, 1.55)
        w = convolve_wet(w, "funeral_yard", wet=0.34)
        return encode_master(seamless_loop(w, 150.0, 3.0), "amb_ep1_village_chant_horns", target_lufs=-21.0, opus_kbps=80, aac_kbps=112)
    add("amb_ep1_village_chant_horns", make_chant_horns)

    # ======================================================================
    # 2. CINEMA MONSOON THUNDER (Deep Dolby Sub-Bass + Crisp Crack + Night Tail)
    # ======================================================================
    def thunder_shot(name: str, fid: str, start: float, dur: float, lp: float, fade_out: float):
        def _run():
            w = load_audio(find_src(FS, fid), start, dur, 1, f"highpass=f=26,lowpass=f={lp}")
            w = add_sub_weight(w, gain=0.62, lo=30.0, hi=88.0)
            w = warm_saturate(w, 1.32)
            w = convolve_wet(w, "monsoon_night", wet=0.22)
            w = fade(w, 0.008, fade_out)
            return encode_master(w, name, target_peak_db=-1.5)
        add(name, _run)

    thunder_shot("sfx_ep1_studio_thunder",   "709887",  0.0, 9.5, 3200, 2.2)
    thunder_shot("sfx_ep1_studio_thunder_2", "709887", 10.5, 9.5, 2900, 2.2)
    thunder_shot("sfx_ep1_studio_thunder_3", "431301",  1.0, 8.5, 2400, 2.2)
    thunder_shot("sfx_ep1_taxi_thunder_1",   "709887",  0.0, 8.8, 3400, 2.0)
    thunder_shot("sfx_ep1_taxi_thunder_2",   "709887", 10.4, 9.0, 3000, 2.2)
    thunder_shot("sfx_ep1_taxi_thunder_3",   "431301",  0.8, 8.4, 2500, 2.0)

    # ======================================================================
    # 3. STUDIO CALL TERROR CLIMAX & STUDIO PHYSICAL SCARES / FOLEY
    # ======================================================================
    def make_call_terror():
        # Warm vintage 1930s receiver climax: terrified gasp + glass shatter + heavy teak crash + dead line!
        gasp = load_audio(find_src(FS, "318078"), 0.22, 0.78, 1)
        glass = load_audio(find_src(FS, "221528"), 0.0, 1.45, 1)
        crash = load_audio(find_src(FS, "483354"), 0.45, 1.75, 1)
        thud = load_audio(find_src(FS, "448359"), 12.18, 0.55, 1, "asetrate=44100*0.72,aresample=48000,lowpass=f=380")
        raw = mix_at([
            (gasp, 0.05, 1.55),
            (glass, 0.56, 1.05),
            (thud, 0.96, 1.35),
            (crash, 1.02, 1.20),
        ], total_dur=2.85)
        raw = convolve_wet(raw, "teak_room", wet=0.26)
        # Warm analog carbon-mic receiver band (190-4200 Hz, NOT tinny double-380Hz!)
        phone = bandpass(raw, 190.0, 4200.0, order=2)
        phone = warm_saturate(phone, 1.65)
        # Subtle vintage receiver warm midrange presence
        return encode_master(
            fade(phone[: int(2.85 * SR)], 0.008, 0.12),
            "sfx_ep1_studio_call_terror",
            target_peak_db=-1.4,
            extra_af="equalizer=f=340:t=q:w=1.2:g=2.0,equalizer=f=1400:t=q:w=1.3:g=1.6,acompressor=threshold=-16dB:ratio=2.8:attack=4:release=70",
        )
    add("sfx_ep1_studio_call_terror", make_call_terror)

    def make_studio_door_slam():
        shut = load_audio(find_src(FS, "870437"), 2.24, 0.64, 1, "asetrate=44100*0.82,aresample=48000")
        thump = load_audio(find_src(FS, "448359"), 12.18, 0.52, 1, "asetrate=44100*0.76,aresample=48000,lowpass=f=520")
        mix = mix_at([(shut, 0.0, 1.35), (thump, 0.0, 1.35)], total_dur=0.92)
        mix = add_sub_weight(highpass(lowpass(mix, 5600), 36), gain=0.58, lo=38, hi=105)
        mix = warm_saturate(convolve_wet(mix, "teak_room", wet=0.26, keep_tail=0.18), 1.35)
        return encode_master(fade(mix, 0.003, 0.22), "sfx_ep1_studio_door_slam", target_peak_db=-1.4)
    add("sfx_ep1_studio_door_slam", make_studio_door_slam)

    def studio_shot(name: str, fid: str, start: float, dur: float, fout: float, af: str, ir: str | None = "teak_room", wet: float = 0.16, peak: float = -2.2, sub: float = 0.0):
        def _run():
            w = load_audio(find_src(FS, fid), start, dur, 1, af)
            if sub > 0:
                w = add_sub_weight(w, gain=sub)
            if ir and wet > 0:
                w = convolve_wet(w, ir, wet=wet)
            w = warm_saturate(w, 1.18)
            return encode_master(fade(w, 0.004, fout), name, target_peak_db=peak)
        add(name, _run)

    studio_shot("sfx_ep1_studio_picture",      "156578", 0.00, 1.50, 0.25, "highpass=f=70,lowpass=f=9800", "teak_room", 0.20, -1.8, 0.25)
    studio_shot("sfx_ep1_studio_glass",        "221528", 0.00, 1.65, 0.30, "highpass=f=110,lowpass=f=11500", "teak_room", 0.22, -1.8)
    studio_shot("sfx_ep1_studio_vase",         "399080", 0.10, 1.80, 0.35, "highpass=f=70,lowpass=f=10000", "teak_room", 0.20, -1.8, 0.20)
    studio_shot("sfx_ep1_studio_tear",         "873248", 6.80, 1.75, 0.35, "highpass=f=55,asetrate=44100*0.86,aresample=48000", "teak_room", 0.18, -1.8, 0.25)
    studio_shot("sfx_ep1_studio_brass",        "181115", 0.00, 2.00, 0.45, "highpass=f=110,lowpass=f=9500", "teak_room", 0.20, -2.0)
    studio_shot("sfx_ep1_studio_brass_2",      "165310", 0.00, 1.60, 0.35, "highpass=f=110,lowpass=f=9500", "teak_room", 0.20, -2.0)
    studio_shot("sfx_ep1_studio_bowl",         "245944", 1.20, 2.60, 0.50, "highpass=f=90,lowpass=f=8200", "teak_room", 0.18, -2.0)
    studio_shot("sfx_ep1_studio_creak_1",      "822745", 1.00, 1.00, 0.20, "highpass=f=85,lowpass=f=5200", "teak_room", 0.14, -2.4)
    studio_shot("sfx_ep1_studio_creak_2",      "822745", 2.10, 1.10, 0.22, "highpass=f=85,lowpass=f=4800", "teak_room", 0.14, -2.4)
    studio_shot("sfx_ep1_studio_creak_3",      "822745", 4.50, 1.75, 0.35, "highpass=f=75,lowpass=f=4600", "teak_room", 0.16, -2.4)
    studio_shot("sfx_ep1_studio_steps_slow",   "874897", 0.00, 4.20, 0.70, "highpass=f=55,lowpass=f=4200", "teak_room", 0.18, -2.2, 0.22)
    studio_shot("sfx_ep1_studio_steps_fast",   "523273", 3.50, 3.60, 0.55, "highpass=f=60,lowpass=f=4800", "teak_room", 0.18, -2.0, 0.24)
    studio_shot("sfx_ep1_studio_door_creak_1", "275471", 0.00, 2.55, 0.45, "highpass=f=85,lowpass=f=5400", "teak_room", 0.18, -2.2)
    studio_shot("sfx_ep1_studio_door_creak_2", "870437", 7.65, 1.15, 0.25, "highpass=f=85,lowpass=f=5200", "teak_room", 0.16, -2.2)
    studio_shot("sfx_ep1_studio_door_open",    "870437", 0.52, 0.72, 0.16, "highpass=f=80,lowpass=f=6200", "teak_room", 0.12, -2.4)
    studio_shot("sfx_ep1_studio_door_close",   "870437", 2.24, 0.62, 0.14, "highpass=f=58,lowpass=f=6200", "teak_room", 0.15, -2.0, 0.25)
    studio_shot("sfx_ep1_studio_door_close_2", "870437", 4.10, 0.64, 0.14, "highpass=f=58,lowpass=f=6200", "teak_room", 0.15, -2.0, 0.25)
    studio_shot("sfx_ep1_studio_door_latch",   "870437",10.30, 0.58, 0.12, "highpass=f=110,lowpass=f=7600", "teak_room", 0.12, -2.4)
    studio_shot("sfx_ep1_studio_water_stir",   "634158", 0.00, 1.75, 0.40, "highpass=f=75,lowpass=f=2800,asetrate=44100*0.78,aresample=48000", "stone_well", 0.24, -2.0)
    studio_shot("sfx_ep1_studio_bulb_flicker", "866662", 0.50, 2.55, 0.40, "highpass=f=120,lowpass=f=6800", None, 0.0, -2.6)
    studio_shot("sfx_ep1_studio_phone_ring",   "456433", 7.20, 4.00, 0.55, "highpass=f=210,lowpass=f=5600,equalizer=f=3200:t=q:w=1.4:g=-2.2", "teak_room", 0.16, -2.4)
    studio_shot("sfx_ep1_studio_breath",       "368615", 0.00, 1.45, 0.30, "highpass=f=150,lowpass=f=5600", None, 0.0, -2.4)
    studio_shot("sfx_ep1_studio_bed_joint",    "570599", 1.86, 0.60, 0.16, "highpass=f=70,lowpass=f=2600", "teak_room", 0.14, -2.4)

    def wet_heel(idx: int, foot_s: float, peel_s: float):
        def _run():
            h = load_audio(find_src(FS, "766212"), foot_s, 0.24, 1, "highpass=f=60,lowpass=f=2200")
            h = fade(h, 0.003, 0.12) * 14.0
            p = load_audio(find_src(FS, "455272"), peel_s, 0.16, 1, "highpass=f=520,lowpass=f=6200")
            p = fade(p, 0.012, 0.09) * 0.48
            mix = convolve_wet(mix_at([(h, 0.0, 1.0), (p, 0.055, 1.0)]), "teak_room", wet=0.14)
            return encode_master(fade(mix, 0.003, 0.06), f"sfx_ep1_studio_wet_heel_{idx}", target_peak_db=-2.2)
        add(f"sfx_ep1_studio_wet_heel_{idx}", _run)
    wet_heel(1, 14.38, 2.25)
    wet_heel(2, 15.14, 11.41)
    wet_heel(3, 23.34, 16.86)

    def make_strap_catch():
        w = load_audio(find_src(FS, "448359"), 16.17, 0.22, 1, "highpass=f=65,lowpass=f=1600")
        b = load_audio(find_src(FS, "181115"), 0.18, 0.31, 1, "highpass=f=900,lowpass=f=6800")
        mix = convolve_wet(mix_at([(w, 0.0, 2.4), (b, 0.027, 0.36)], 0.36), "teak_room", wet=0.14)
        return encode_master(fade(mix, 0.002, 0.15), "sfx_ep1_studio_strap_catch", target_peak_db=-2.4)
    add("sfx_ep1_studio_strap_catch", make_strap_catch)

    # ======================================================================
    # 4. TAXI CINEMA SCARES & FOLEY
    # ======================================================================
    def make_window_slam():
        boom = load_audio(find_src(FS, "448359"), 12.18, 0.64, 1, "asetrate=44100*0.74,aresample=48000,lowpass=f=480")
        slap = load_audio(find_src(FS, "728716"), 0.0, 0.65, 1, "highpass=f=85,lowpass=f=3600")
        glass = load_audio(find_src(FS, "595487"), 1.0, 0.75, 1, "highpass=f=850,lowpass=f=7800")
        mix = mix_at([(boom, 0.0, 1.6), (slap, 0.0, 1.15), (glass, 0.012, 0.90)], 1.08)
        mix = add_sub_weight(highpass(mix, 32), gain=0.60, lo=35, hi=100)
        mix = warm_saturate(convolve_wet(mix, "teak_room", wet=0.16), 1.35)
        return encode_master(fade(mix, 0.003, 0.32), "sfx_ep1_taxi_window_slam", target_peak_db=-1.4)
    add("sfx_ep1_taxi_window_slam", make_window_slam)

    def make_glass_scrape():
        g = load_audio(find_src(FS, "595487"), 14.2, 1.5, 1, "highpass=f=1150,lowpass=f=6600")
        d = load_audio(find_src(FS, "822745"), 4.5, 1.5, 1, "asetrate=44100*1.45,aresample=48000,highpass=f=1350,lowpass=f=5800")
        mix = mix_at([(g, 0.0, 1.25), (d, 0.0, 0.65)], 1.35)
        mix = convolve_wet(mix, "teak_room", wet=0.14)
        return encode_master(fade(mix, 0.06, 0.38), "sfx_ep1_taxi_glass_scrape", target_peak_db=-2.2)
    add("sfx_ep1_taxi_glass_scrape", make_glass_scrape)

    def make_branch_snap():
        s1 = load_audio(find_src(FS, "873248"), 6.75, 1.2, 1)
        s2 = load_audio(find_src(FS, "483354"), 0.45, 1.1, 1)
        mix = highpass(lowpass(mix_at([(s1, 0.0, 1.25), (s2, 0.045, 0.80)], 1.25), 7600), 65)
        mix = convolve_wet(mix, "monsoon_night", wet=0.15)
        return encode_master(fade(mix, 0.004, 0.35), "sfx_ep1_taxi_branch_snap", target_peak_db=-2.0)
    add("sfx_ep1_taxi_branch_snap", make_branch_snap)

    def make_seat_creak():
        c1 = load_audio(find_src(FS, "275471"), 0.0, 1.65, 1, "asetrate=44100*0.74,aresample=48000,highpass=f=65,lowpass=f=2800")
        c2 = load_audio(find_src(FS, "822745"), 1.0, 1.20, 1, "asetrate=44100*0.80,aresample=48000,highpass=f=60,lowpass=f=2400")
        mix = convolve_wet(mix_at([(c1, 0.0, 1.15), (c2, 0.12, 0.85)], 1.75), "teak_room", wet=0.12)
        return encode_master(fade(mix, 0.03, 0.42), "sfx_ep1_taxi_seat_creak", target_peak_db=-2.2)
    add("sfx_ep1_taxi_seat_creak", make_seat_creak)

    studio_shot("sfx_ep1_taxi_neck_breath",  "368615", 0.00, 1.42, 0.28, "asetrate=44100*0.92,aresample=48000,highpass=f=140,lowpass=f=6000", None, 0.0, -2.0)
    studio_shot("sfx_ep1_taxi_whisper_2",    "234044", 0.50, 2.65, 0.45, "highpass=f=200,lowpass=f=5200", "corridor_dark", 0.14, -2.2)
    studio_shot("sfx_ep1_taxi_whisper_3",    "175944", 1.20, 2.40, 0.48, "highpass=f=220,lowpass=f=4800", "corridor_dark", 0.16, -2.2)
    studio_shot("sfx_ep1_taxi_sora_gasp_1",  "318078", 0.18, 0.68, 0.18, "highpass=f=180,lowpass=f=6400", None, 0.0, -2.6)
    studio_shot("sfx_ep1_taxi_sora_gasp_2",  "318078", 0.04, 0.56, 0.16, "asetrate=44100*1.05,aresample=48000,highpass=f=200,lowpass=f=6200", None, 0.0, -2.6)
    studio_shot("sfx_ep1_taxi_elec_flicker", "866662", 0.45, 1.85, 0.30, "highpass=f=130,lowpass=f=7200", None, 0.0, -2.4)
    studio_shot("sfx_ep1_taxi_mud_splash_1", "634158", 0.00, 1.45, 0.32, "asetrate=44100*0.72,aresample=48000,highpass=f=60,lowpass=f=4200", "monsoon_night", 0.12, -2.2, 0.18)
    studio_shot("sfx_ep1_taxi_mud_splash_2", "634158", 1.60, 1.35, 0.30, "asetrate=44100*0.84,aresample=48000,highpass=f=65,lowpass=f=4400", "monsoon_night", 0.12, -2.2, 0.18)

    # ======================================================================
    # 5. PREAY (WHITE GHOST) HORROR BANK — TRUE DIFFUSE REVERB (ZERO aecho!)
    # ======================================================================
    def make_preay_weeping():
        sA = load_audio(find_src(FS, "318078"), 0.0, 0.98, 1, "asetrate=44100*0.80,aresample=48000,highpass=f=150,lowpass=f=3600")
        sB = load_audio(find_src(FS, "318078"), 0.18, 0.80, 1, "asetrate=44100*0.72,aresample=48000,highpass=f=130,lowpass=f=3100")
        br = load_audio(find_src(FS, "368615"), 0.0, 1.30, 1, "asetrate=44100*0.78,aresample=48000,highpass=f=140,lowpass=f=3800")
        sC = load_audio(find_src(FS, "318078"), 0.0, 0.98, 1, "asetrate=44100*0.86,aresample=48000,highpass=f=160,lowpass=f=3500")
        wh = load_audio(find_src(FS, "234044"), 0.60, 2.80, 1, "asetrate=44100*0.84,aresample=48000,bandpass=f=820:width_type=q:w=1.4")
        mix = mix_at([(sA, 0.0, 1.3), (br, 1.7, 0.85), (sB, 3.6, 1.15), (sC, 6.4, 1.25), (wh, 7.6, 0.65)], 11.0)
        mix = convolve_wet(mix, "corridor_dark", wet=0.42)
        return encode_master(seamless_loop(mix, 9.8, 1.0), "amb_ep1_preay_weeping", target_lufs=-17.5)
    add("amb_ep1_preay_weeping", make_preay_weeping)

    def make_preay_sob(idx: int, pitch: float, lp: float):
        def _run():
            w = load_audio(find_src(FS, "318078"), 0.0, 0.96, 1,
                f"asetrate=44100*{pitch},aresample=48000,highpass=f=130,lowpass=f={lp}")
            w = convolve_wet(w, "corridor_dark", wet=0.45, keep_tail=0.65)
            return encode_master(fade(w, 0.008, 0.35), f"sfx_ep1_preay_sob_{idx}", target_peak_db=-1.8)
        add(f"sfx_ep1_preay_sob_{idx}", _run)
    make_preay_sob(1, 0.80, 3600)
    make_preay_sob(2, 0.72, 3100)

    def make_preay_rattle():
        th = load_audio(find_src(FS, "368615"), 0.0, 1.30, 1, "asetrate=44100*0.62,aresample=48000,bandpass=f=480:width_type=q:w=1.2,acompressor=threshold=-20dB:ratio=3.2:attack=4:release=80")
        cr = load_audio(find_src(FS, "822745"), 1.15, 1.65, 1, "asetrate=44100*0.74,aresample=48000,bandpass=f=980:width_type=q:w=1.8")
        gr = load_audio(find_src(FS, "873248"), 2.08, 1.67, 1, "asetrate=44100*0.66,aresample=48000,bandpass=f=1320:width_type=q:w=2.1")
        mix = highpass(lowpass(mix_at([(th, 0.0, 1.35), (cr, 0.0, 0.85), (gr, 0.0, 0.45)], 1.95), 3800), 95)
        mix = warm_saturate(convolve_wet(mix, "corridor_dark", wet=0.34, keep_tail=0.35), 1.28)
        return encode_master(fade(mix, 0.04, 0.55), "sfx_ep1_preay_rattle", target_peak_db=-1.5)
    add("sfx_ep1_preay_rattle", make_preay_rattle)

    studio_shot("sfx_ep1_preay_neck_1",   "873248", 0.16, 0.56, 0.12, "asetrate=44100*1.08,aresample=48000,highpass=f=140,lowpass=f=7600,equalizer=f=950:t=q:w=1.5:g=5,acompressor=threshold=-18dB:ratio=2.8:attack=2:release=40", "teak_room", 0.22, -1.4, 0.22)
    studio_shot("sfx_ep1_preay_neck_2",   "483354", 0.44, 0.44, 0.10, "asetrate=44100*1.18,aresample=48000,highpass=f=130,lowpass=f=7200,equalizer=f=1120:t=q:w=1.5:g=4.5,acompressor=threshold=-18dB:ratio=2.8:attack=2:release=40", "teak_room", 0.22, -1.4, 0.22)
    studio_shot("sfx_ep1_preay_breath_1", "368615", 0.00, 1.32, 0.28, "asetrate=44100*0.80,aresample=48000,highpass=f=120,lowpass=f=6000,acompressor=threshold=-22dB:ratio=2.8:attack=5:release=90", "corridor_dark", 0.14, -1.8)
    studio_shot("sfx_ep1_preay_breath_2", "234044", 0.58, 2.85, 0.42, "asetrate=44100*0.84,aresample=48000,highpass=f=150,lowpass=f=6200,acompressor=threshold=-24dB:ratio=3.0:attack=5:release=110", "corridor_dark", 0.16, -1.8)
    studio_shot("sfx_ep1_preay_step_1",   "874897",14.10, 0.85, 0.16, "highpass=f=80,lowpass=f=5600,acompressor=threshold=-24dB:ratio=2.8:attack=3:release=60", "teak_room", 0.16, -2.0, 0.22)
    studio_shot("sfx_ep1_preay_step_2",   "766212",19.60, 0.90, 0.18, "highpass=f=80,lowpass=f=5400,acompressor=threshold=-24dB:ratio=2.8:attack=3:release=60", "teak_room", 0.16, -2.0, 0.22)

    def ep2_shot(name: str, src_name: str, dur: float, fout: float, af: str, ir: str | None, wet: float, peak: float, sub: float = 0.0):
        def _run():
            w = load_audio(EP2 / f"{src_name}.ogg", 0.0, dur, 1, af)
            if sub > 0:
                w = add_sub_weight(w, gain=sub)
            if ir and wet > 0:
                w = convolve_wet(w, ir, wet=wet, keep_tail=0.25 if "bell" in src_name else 0.0)
            return encode_master(fade(w, 0.005, fout), name, target_peak_db=peak)
        add(name, _run)

    ep2_shot("sfx_ep1_preay_claw_1",    "sfx_ep2_scratch_1",      1.15, 0.22, "highpass=f=150,lowpass=f=7200,acompressor=threshold=-22dB:ratio=2.8:attack=4:release=80", "teak_room", 0.20, -1.8)
    ep2_shot("sfx_ep1_preay_claw_2",    "sfx_ep2_scratch_2",      1.25, 0.24, "highpass=f=150,lowpass=f=7200,acompressor=threshold=-22dB:ratio=2.8:attack=4:release=80", "teak_room", 0.20, -1.8)
    ep2_shot("sfx_ep1_well_creak",      "sfx_ep2_creak_bamboo_1", 1.45, 0.28, "highpass=f=85,lowpass=f=5600", "monsoon_night", 0.16, -2.0)
    ep2_shot("sfx_ep1_clock_chime",     "sfx_ep2_bell_middle",    3.60, 0.85, "highpass=f=70,lowpass=f=6800", "teak_room", 0.24, -2.2, 0.20)
    ep2_shot("sfx_ep1_clock_chime_low", "sfx_ep2_bell_large",     4.20, 1.00, "asetrate=48000*0.86,aresample=48000,highpass=f=52,lowpass=f=5200", "corridor_dark", 0.30, -1.8, 0.35)

    # ======================================================================
    # 6. CINEMA HORROR SHOCK IMPACT & KHMER NOCTURNAL ACOUSTIC CUES
    # ======================================================================
    def make_village_shock():
        sub = load_audio(find_src(FS, "709887"), 0.04, 2.36, 1, "asetrate=44100*0.56,aresample=48000,lowpass=f=200")
        snap = load_audio(find_src(FS, "873248"), 0.16, 0.56, 1, "highpass=f=220,lowpass=f=5800")
        body = load_audio(find_src(FS, "609149"), 4.0, 2.35, 1, "highpass=f=95,lowpass=f=1600")
        gong = load_audio(find_src(KH, "473523"), 0.02, 2.30, 1, "asetrate=44100*0.65,aresample=48000,lowpass=f=680")
        mix = mix_at([(sub, 0.0, 2.2), (snap, 0.0, 1.25), (body, 0.0, 0.90), (gong, 0.0, 0.60)], 2.40)
        mix = add_sub_weight(mix, gain=0.70, lo=32, hi=88)
        mix = warm_saturate(convolve_wet(mix, "corridor_dark", wet=0.28, keep_tail=0.25), 1.45)
        return encode_master(fade(mix, 0.004, 0.85), "sfx_ep1_village_shock", target_peak_db=-1.2)
    add("sfx_ep1_village_shock", make_village_shock)

    def khmer_cue(name: str, fid: str, start: float, end: float, pitch: float, hp: float, lp: float, wet: float, fin: float, fout: float, peak: float, sub: float = 0.0):
        def _run():
            w = load_audio(find_src(KH, fid), start, end - start, 1,
                f"asetrate=44100*{pitch},aresample=48000,highpass=f={hp},lowpass=f={lp}")
            if sub > 0:
                w = add_sub_weight(w, gain=sub, lo=36, hi=120)
            w = warm_saturate(convolve_wet(w, "monsoon_night", wet=wet, keep_tail=1.10), 1.15)
            return encode_master(fade(w, fin, fout), name, target_peak_db=peak)
        add(name, _run)

    khmer_cue("sfx_ep1_village_tro_sigh_1", "569841", 0.0, 4.8, 0.86, 130, 3200, 0.44, 0.40, 1.5, -8.5)
    khmer_cue("sfx_ep1_village_tro_sigh_2", "467483", 0.4, 6.8, 0.74, 150, 3200, 0.44, 0.50, 1.8, -8.5)
    khmer_cue("sfx_ep1_village_khloy_sigh", "659915", 0.0, 3.85, 0.88, 200, 3600, 0.45, 0.35, 1.2, -9.5)
    khmer_cue("sfx_ep1_village_dark_gong",  "473523", 0.0, 11.5, 1.00, 38, 2400, 0.36, 0.02, 2.5, -5.5, 0.45)

    def make_tro_scare():
        hi = load_audio(find_src(KH, "467483"), 0.2, 2.5, 1, "asetrate=44100*0.94,aresample=48000,highpass=f=240,lowpass=f=5200")
        lo = load_audio(find_src(KH, "569841"), 0.1, 2.5, 1, "asetrate=44100*0.89,aresample=48000,highpass=f=140,lowpass=f=2800")
        n = min(len(hi), len(lo))
        mix = warm_saturate(hi[:n] * 0.90 + lo[:n] * 0.90, 1.28)
        mix = convolve_wet(mix, "corridor_dark", wet=0.38, keep_tail=0.65)
        return encode_master(fade(mix, 0.03, 1.15), "sfx_ep1_village_tro_scare", target_peak_db=-3.5)
    add("sfx_ep1_village_tro_scare", make_tro_scare)

    # ======================================================================
    # 7. WELL, GATE, LOCKS, CLOCK & VILLAGE HAUNT FOLEY (True Stone-Well Reverb!)
    # ======================================================================
    studio_shot("sfx_ep1_village_lock_click", "181115", 0.20, 0.24, 0.06, "asetrate=44100*1.45,aresample=48000,highpass=f=400,lowpass=f=8800", None, 0.0, -2.6)
    studio_shot("sfx_ep1_village_lock_open",  "165310", 0.00, 1.25, 0.25, "highpass=f=130,lowpass=f=8200", "monsoon_night", 0.12, -2.0)
    studio_shot("sfx_ep1_village_gate_open",  "275471", 0.00, 2.35, 0.45, "asetrate=44100*0.82,aresample=48000,highpass=f=65,lowpass=f=4800", "monsoon_night", 0.16, -2.0, 0.20)
    studio_shot("sfx_ep1_clock_tick",         "728716", 0.04, 0.16, 0.05, "asetrate=44100*1.65,aresample=48000,bandpass=f=1600:width_type=q:w=2.4", "teak_room", 0.08, -3.8)
    studio_shot("sfx_ep1_shrine_place",       "245944", 1.28, 0.85, 0.22, "highpass=f=130,lowpass=f=6800", "teak_room", 0.16, -2.6)

    def make_well_splash():
        w = load_audio(find_src(FS, "634158"), 2.00, 0.90, 1,
            "asetrate=44100*0.76,aresample=48000,highpass=f=80,lowpass=f=5200,acompressor=threshold=-20dB:ratio=2.8:attack=4:release=80")
        w = convolve_wet(w, "stone_well", wet=0.52, keep_tail=0.95)
        return encode_master(fade(w, 0.005, 0.45), "sfx_ep1_well_splash", target_peak_db=-1.6)
    add("sfx_ep1_well_splash", make_well_splash)

    def make_well_tug():
        w = load_audio(find_src(FS, "483354"), 0.44, 1.15, 1,
            "asetrate=44100*0.72,aresample=48000,highpass=f=60,lowpass=f=3400")
        w = add_sub_weight(w, gain=0.40, lo=40, hi=110)
        w = convolve_wet(w, "stone_well", wet=0.48, keep_tail=0.80)
        return encode_master(fade(w, 0.005, 0.42), "sfx_ep1_well_tug", target_peak_db=-1.5)
    add("sfx_ep1_well_tug", make_well_tug)

    studio_shot("sfx_ep1_village_engine_tick", "539514", 0.0, 26.0, 6.0, "highpass=f=380,lowpass=f=10500", None, 0.0, -8.5)
    add("sfx_ep1_village_comb_loop", lambda: encode_master(
        seamless_loop(load_audio(find_src(FS, "455272"), 2.0, 17.0, 1, "highpass=f=240,lowpass=f=11500"), 16.0, 0.6),
        "sfx_ep1_village_comb_loop", target_lufs=-24.0))
    studio_shot("sfx_ep1_village_pour_1", "508178", 0.15, 2.10, 0.25, "highpass=f=85,lowpass=f=9500", "teak_room", 0.18, -4.5)
    studio_shot("sfx_ep1_village_pour_2", "508178", 2.55, 1.65, 0.25, "highpass=f=85,lowpass=f=9500", "teak_room", 0.18, -5.5)
    studio_shot("sfx_ep1_village_pour_3", "508178", 7.35, 2.70, 0.30, "highpass=f=85,lowpass=f=9500", "teak_room", 0.18, -4.5)
    studio_shot("sfx_ep1_village_bed_creak", "570599", 0.0, 2.95, 0.25, "highpass=f=55,lowpass=f=5400", "teak_room", 0.18, -6.5)

    # ======================================================================
    # 8. HORROR PACK REMASTER (Higher Bitrate + Room/Night Air + Sub Punch!)
    # ======================================================================
    def hp_shot(name: str, src_name: str, start: float, end: float, target_lufs: float | None, target_peak: float | None, af: str, fin: float, fout: float, ir: str | None = None, wet: float = 0.0, sub: float = 0.0):
        def _run():
            w = load_audio(HP / f"{src_name}.mp3", start, end - start, 1, af)
            if sub > 0:
                w = add_sub_weight(w, gain=sub, lo=35, hi=105)
            if ir and wet > 0:
                w = convolve_wet(w, ir, wet=wet, keep_tail=0.25 if wet >= 0.18 else 0.0)
            w = warm_saturate(w, 1.15)
            return encode_master(fade(w, fin, fout), name, target_lufs=target_lufs, target_peak_db=target_peak)
        add(name, _run)

    dog_af = "highpass=f=165:p=2,lowpass=f=9800,afftdn=nr=10:nf=-50"
    hp_shot("sfx_ep1_village_dog_howl_1", "khmer-dog-howl",  0.16, 10.20, -17.0, None, dog_af, 0.04, 0.9, "monsoon_night", 0.18)
    hp_shot("sfx_ep1_village_dog_howl_2", "khmer-dog-howl", 10.45, 17.40, -17.0, None, dog_af, 0.04, 0.9, "monsoon_night", 0.18)
    hp_shot("sfx_ep1_village_dog_howl_3", "khmer-dog-howl", 10.45, 14.60, -17.0, None, dog_af, 0.04, 1.1, "monsoon_night", 0.18)

    knock_af = "highpass=f=40,lowpass=f=13000"
    hp_shot("sfx_ep1_studio_knock_1",   "door-knocking", 114.12, 114.90, -22.5, None, knock_af, 0.004, 0.25, "teak_room", 0.22, 0.35)
    hp_shot("sfx_ep1_studio_knock_2",   "door-knocking",  71.02,  71.90, -22.5, None, knock_af, 0.004, 0.25, "teak_room", 0.22, 0.35)
    hp_shot("sfx_ep1_studio_knock_3",   "door-knocking",  99.08, 100.10, -22.5, None, knock_af, 0.004, 0.25, "teak_room", 0.22, 0.35)
    hp_shot("sfx_ep1_studio_panel_tap", "door-knocking",  94.18,  94.62, -23.5, None, knock_af, 0.003, 0.12, "teak_room", 0.18, 0.22)
    hp_shot("sfx_ep1_door_pound_1",     "door-knocking",   2.18,   4.60, None, -1.3,  knock_af, 0.004, 0.45, "teak_room", 0.26, 0.55)
    hp_shot("sfx_ep1_door_pound_2",     "door-knocking",  37.00,  38.45, None, -1.3,  knock_af, 0.004, 0.35, "teak_room", 0.26, 0.55)

    laugh_af = "highpass=f=110,lowpass=f=13500"
    hp_shot("sfx_ep1_krasue_alert",   "woman-laugh", 17.78, 20.60, -18.5, None, laugh_af, 0.01, 0.35, "monsoon_night", 0.20)
    hp_shot("sfx_ep1_krasue_laugh_1", "woman-laugh",  1.75,  5.10, None, -2.5,  laugh_af, 0.02, 0.50, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_krasue_laugh_2", "woman-laugh",  9.50, 12.40, None, -2.5,  laugh_af, 0.02, 0.45, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_krasue_laugh_3", "woman-laugh", 41.70, 44.40, None, -2.5,  laugh_af, 0.01, 0.35, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_krasue_laugh_4", "woman-laugh", 44.85, 46.95, None, -2.5,  laugh_af, 0.01, 0.30, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_krasue_cackle",  "woman-laugh", 35.70, 39.60, None, -1.4,  laugh_af, 0.005, 0.50, "monsoon_night", 0.22)

    wh_af = "highpass=f=320:p=2,highpass=f=320:p=2,highpass=f=260,lowpass=f=11500,afftdn=nr=8:nf=-48"
    hp_shot("sfx_ep1_studio_whisper_1", "child-whispers",  0.42,  1.75, -17.0, None, wh_af, 0.02, 0.25, "corridor_dark", 0.14)
    hp_shot("sfx_ep1_studio_whisper_2", "child-whispers",  5.90,  8.70, -17.0, None, wh_af, 0.03, 0.40, "corridor_dark", 0.14)
    hp_shot("sfx_ep1_preay_whisper_1",  "child-whispers", 12.60, 15.40, -16.0, None, wh_af, 0.03, 0.40, "corridor_dark", 0.16)
    hp_shot("sfx_ep1_preay_whisper_2",  "child-whispers", 15.30, 17.60, -16.0, None, wh_af, 0.03, 0.50, "corridor_dark", 0.16)
    hp_shot("sfx_ep1_taxi_whisper_1",   "child-whispers",  7.95,  9.10, -21.0, None, wh_af, 0.02, 0.25, "corridor_dark", 0.14)

    ch_af = "highpass=f=180:p=2,highpass=f=180:p=2,lowpass=f=12500"
    hp_shot("sfx_ep1_ghost_children_1", "ghost-children-laughing",   0.70,   6.20, None, -3.5, ch_af, 0.05, 1.0, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_ghost_children_2", "ghost-children-laughing",  19.30,  24.60, None, -3.5, ch_af, 0.05, 1.0, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_ghost_children_3", "ghost-children-laughing",  36.60,  39.70, None, -3.5, ch_af, 0.05, 0.8, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_ghost_children_4", "ghost-children-laughing",  54.10,  58.60, None, -3.5, ch_af, 0.05, 1.0, "monsoon_night", 0.22)
    hp_shot("sfx_ep1_ghost_children_5", "ghost-children-laughing", 174.30, 181.80, None, -3.5, ch_af, 0.05, 1.2, "monsoon_night", 0.22)

    hp_shot("sfx_ep1_village_stinger_low", "ghost-moan", 1.00, 7.20, -19.2, None,
        "highpass=f=32,lowpass=f=9500", 0.02, 1.2, "monsoon_night", 0.28, 0.55)

    return jobs


def main() -> None:
    t0 = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    print("Initializing physically-modeled FFT convolution impulse responses...", flush=True)
    init_irs()
    jobs = build_jobs()
    print(f"Cinema-mastering {len(jobs)} Episode 1 SFX & ambience clips (6 workers)...", flush=True)
    results: dict[str, str] = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fn): name for name, fn in jobs}
        for fut in as_completed(futs):
            name = futs[fut]
            results[name] = fut.result()
    for name, _ in jobs:
        print(results[name], flush=True)
    print(f"Done! Cinema-mastered {len(jobs)} SFX & ambience files in {time.time() - t0:.1f}s.", flush=True)


if __name__ == "__main__":
    main()
