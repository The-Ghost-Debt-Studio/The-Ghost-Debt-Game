#!/usr/bin/env python3
"""Generate and cinema-master Episode 1 Dark-Call haunted whisper voice clips (Neak Ta, Ghost, Vuthy).

Uses the cached VoxPocket-TTS-Khmer model with the existing cast voice references
(neakta-human-ref.wav, ghost-female-ref.wav, vuthy-reference.wav) and applies eerie per-persona
horror mastering into 48 kHz mono Opus (.ogg) + AAC (.m4a) under public/assets/ep1/audio/.
"""
from __future__ import annotations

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
CAST_DIR = AUDIO_SRC / "village-cast"
OUT_DIR = ROOT / "public/assets/ep1/audio"

MODEL_SNAPSHOT = (
    Path.home()
    / ".cache/huggingface/hub/models--muyleanging--VoxPocket-TTS-Khmer/snapshots"
    / "7c4390ed1813b56a5b4c36d5ec29ee6d12eccbcb"
)

CAST = {
    "neakTa": {
        "ref": CAST_DIR / "neakta-human-ref.wav",
        "ref_text": "សងអញវិញ!",
    },
    "ghost": {
        "ref": CAST_DIR / "ghost-female-ref.wav",
        "ref_text": "មានអ្នកណានៅខាងក្នុង? ឯងចាំឈ្មោះខ្ញុំទេ?",
    },
    "vuthy": {
        "ref": CAST_DIR / "vuthy-reference.wav",
        "ref_text": "នេះជាសំឡេងនិយាយសាកល្បង ហើយខ្ញុំសង្ឃឹមថាវាមានភាពច្បាស់លាស់គ្រប់គ្រាន់ក្នុងការអានសាររបស់លោកអ្នក។",
    },
}

LINES = [
    # Funeral area
    (
        "dc_fu_neakta_1",
        "neakTa",
        "សូរ៉ា ដើរចេញពីពន្លឺភ្លើងមក សងអ្វីដែលឈាមឯងជំពាក់",
        7101,
    ),
    (
        "dc_fu_ghost_1",
        "ghost",
        "សូរ៉ា កុំសម្លឹងតែក្ដារមឈូស ងាកមើលក្រោយខ្នងឯងមក",
        7102,
    ),
    (
        "dc_fu_vuthy_1",
        "vuthy",
        "សូរ៉ា បងវុទ្ធីណា ពន្លត់ចង្កៀងហើយដើរចេញមកក្រៅបន្តិចមក",
        7103,
    ),
    (
        "dc_fu_ghost_2",
        "ghost",
        "សូរ៉ា ខ្សែសីមាស្ដើងណាស់ ឱ្យខ្ញុំចូលទៅជិតបន្តិចមក",
        7104,
    ),
    # Inside main house
    (
        "dc_ho_neakta_1",
        "neakTa",
        "សូរ៉ា អញកំពុងឈរនៅក្រោមក្ដារជាន់ ក្រោមជើងឯងនេះ",
        7105,
    ),
    (
        "dc_ho_ghost_1",
        "ghost",
        "សូរ៉ា ហេតុអ្វីពួកគេទុកខ្ញុំក្នុងទីងងឹត មកជិតខ្ញុំមក",
        7106,
    ),
    (
        "dc_ho_vuthy_1",
        "vuthy",
        "សូរ៉ា នៅក្នុងបន្ទប់នោះមែនទេ មកខាងនេះមក បងមើលក្នុងទីងងឹតអត់ឃើញទេ",
        7107,
    ),
    (
        "dc_ho_neakta_2",
        "neakTa",
        "សូរ៉ា ឆ្លើយនឹងអញមក សងអស់បីនាក់ហើយ នៅសល់តែឈ្មោះឯងទេ",
        7108,
    ),
    # Rooftop / attic room
    (
        "dc_rt_neakta_1",
        "neakTa",
        "សូរ៉ា គ្មានដំបូលខ្ពស់ណាអាចលាក់ឈ្មោះទីបួនពីអញបានឡើយ",
        7109,
    ),
    (
        "dc_rt_ghost_1",
        "ghost",
        "សូរ៉ា ខ្ញុំនៅលើធ្នឹមដំបូលនេះ កំពុងស្ដាប់ឯងដកដង្ហើម",
        7110,
    ),
    (
        "dc_rt_vuthy_1",
        "vuthy",
        "សូរ៉ា បងឡើងមកលើពិដានហើយ កុំងាកចេញ ឆ្លើយនឹងបងមក",
        7111,
    ),
]


def clean_tts(text: str) -> str:
    s = text.strip()
    s = re.sub(r"(?<=[\u1780-\u17ff])\s+(?=[\u1780-\u17ff])", "", s)
    return re.sub(r"\s+", " ", s)


def trim_silence(wav: np.ndarray, sr: int) -> np.ndarray:
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    if wav.size == 0:
        return wav
    peak = float(np.max(np.abs(wav)))
    if peak < 1e-6:
        return wav
    thresh = peak * 0.012
    frame = max(1, int(sr * 0.01))
    n_frames = len(wav) // frame
    if n_frames == 0:
        return wav
    env = np.max(np.abs(wav[: n_frames * frame].reshape(n_frames, frame)), axis=1)
    active = np.flatnonzero(env > thresh)
    if active.size == 0:
        return wav
    start = max(0, int(active[0] * frame - 0.04 * sr))
    end = min(len(wav), int((active[-1] + 1) * frame + 0.12 * sr))
    clipped = wav[start:end].copy()
    fi = min(int(sr * 0.008), len(clipped) // 4)
    fo = min(int(sr * 0.02), len(clipped) // 3)
    if fi > 1:
        clipped[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    if fo > 1:
        clipped[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    return clipped


def measure_lufs(wav_path: Path) -> float:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav_path), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
    )
    matches = re.findall(r"^\s*I:\s*(-?[0-9.]+)\s+LUFS", proc.stderr, re.M)
    if matches and math.isfinite(float(matches[-1])) and float(matches[-1]) > -65.0:
        return float(matches[-1])
    wav, _ = sf.read(str(wav_path), dtype="float32")
    rms = float(np.sqrt(np.mean(wav**2))) + 1e-9
    return 20.0 * math.log10(rms) - 3.0


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        text=True,
    ).strip()
    return float(out)


def master_horror_voice(raw_wav: Path, asset: str, persona: str) -> float:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ogg_path = OUT_DIR / f"{asset}.ogg"
    m4a_path = OUT_DIR / f"{asset}.m4a"

    if persona == "neakTa":
        # Deep cavernous guardian voice: lower pitch, resonant dark chest, ghostly cavern echoes
        fx = (
            "aresample=48000,asetrate=48000*0.84,aresample=48000,atempo=1.08,"
            "highpass=f=68,lowpass=f=5400,"
            "equalizer=f=155:t=q:w=1.1:g=4.0,"
            "equalizer=f=1100:t=q:w=1.4:g=2.2,"
            "acompressor=threshold=-22dB:ratio=2.8:attack=6:release=120:makeup=2.0,"
            "chorus=0.58:0.78:42|76:0.36|0.24:0.22|0.34:1.5|2.1,"
            "aecho=0.84:0.78:75|175|340:0.42|0.26|0.14,"
            "apad=pad_dur=0.55"
        )
        target_lufs = -15.5
    elif persona == "ghost":
        # Chilling icy female whisper from behind the neck: airy sibilance, hollow ghostly smear
        fx = (
            "aresample=48000,asetrate=48000*0.95,aresample=48000,atempo=0.96,"
            "highpass=f=240,lowpass=f=7600,"
            "equalizer=f=3200:t=q:w=1.1:g=3.6,"
            "equalizer=f=480:t=q:w=1.4:g=-2.8,"
            "acompressor=threshold=-26dB:ratio=3.0:attack=5:release=110:makeup=2.2,"
            "chorus=0.54:0.80:28|54:0.32|0.24:0.28|0.40:1.9|2.6,"
            "aecho=0.85:0.76:52|128|260:0.36|0.22|0.11,"
            "apad=pad_dur=0.45"
        )
        target_lufs = -16.0
    else:
        # Vuthy mimic from a dark room: recognizable voice made eerie with hollow shadow room & slight uncanny detune
        fx = (
            "aresample=48000,asetrate=48000*0.97,aresample=48000,atempo=0.97,"
            "highpass=f=160,lowpass=f=4800,"
            "equalizer=f=950:t=q:w=1.3:g=2.4,"
            "equalizer=f=2400:t=q:w=1.4:g=1.8,"
            "acompressor=threshold=-23dB:ratio=2.6:attack=6:release=110:makeup=1.8,"
            "chorus=0.62:0.74:34|66:0.28|0.18:0.20|0.30:1.4|2.0,"
            "aecho=0.86:0.78:68|158|310:0.38|0.22|0.12,"
            "apad=pad_dur=0.45"
        )
        target_lufs = -16.0

    with tempfile.TemporaryDirectory(prefix="ep1-dc-") as td:
        shaped = Path(td) / "shaped.wav"
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(raw_wav),
                "-af", f"{fx},aformat=channel_layouts=mono",
                "-c:a", "pcm_f32le", str(shaped),
            ],
            check=True,
        )
        cur = measure_lufs(shaped)
        gain_db = max(-16.0, min(18.0, target_lufs - cur))
        chain = f"volume={gain_db:.2f}dB,alimiter=limit=0.86:attack=4:release=70:level=0"
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(shaped), "-af", chain,
                "-c:a", "libopus", "-b:a", "96k", "-application", "audio",
                str(ogg_path),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(shaped), "-af", chain,
                "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
                str(m4a_path),
            ],
            check=True,
        )
    return ffprobe_duration(ogg_path)


def main() -> None:
    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    t0 = time.time()
    print(f"Loading VoxPocket-TTS-Khmer on {dev}...", flush=True)
    model = VoxCPM.from_pretrained(
        hf_model_id=str(MODEL_SNAPSHOT),
        load_denoiser=False,
        optimize=False,
        device=dev,
    )
    sr = model.tts_model.sample_rate
    print(f"Loaded in {time.time() - t0:.1f}s (sr={sr})", flush=True)

    prompts = {}
    for persona, cfg in CAST.items():
        prompts[persona] = model.tts_model.build_prompt_cache(
            prompt_text=clean_tts(cfg["ref_text"]),
            prompt_wav_path=str(cfg["ref"]),
        )
        print(f"  cached prompt: {persona}", flush=True)

    with tempfile.TemporaryDirectory(prefix="ep1-dc-raw-") as raw_td:
        for line_id, persona, km_text, seed in LINES:
            asset = f"vo_dark_call_{line_id}"
            tts_text = clean_tts(km_text)
            best_wav = None
            for attempt in range(3):
                s = seed + attempt * 71
                torch.manual_seed(s)
                if torch.backends.mps.is_available():
                    torch.mps.manual_seed(s)
                wav_t, _, _ = model.tts_model.generate_with_prompt_cache(
                    target_text=tts_text,
                    prompt_cache=prompts[persona],
                    min_len=2,
                    max_len=1600,
                    inference_timesteps=22,
                    cfg_value=1.95 if persona == "ghost" else 2.05,
                    retry_badcase=True,
                    retry_badcase_max_times=3,
                    retry_badcase_ratio_threshold=6.0,
                )
                wav = trim_silence(wav_t.squeeze(0).detach().cpu().numpy(), sr)
                dur = len(wav) / sr
                rms = float(np.sqrt(np.mean(wav**2))) if wav.size else 0.0
                if rms > 0.004 and 1.2 <= dur <= 7.5:
                    best_wav = wav
                    break
                best_wav = wav
            assert best_wav is not None
            raw_path = Path(raw_td) / f"{asset}.wav"
            sf.write(str(raw_path), best_wav, sr)
            final_dur = master_horror_voice(raw_path, asset, persona)
            print(f"  {asset}: persona={persona:<7} dur={final_dur:.2f}s", flush=True)

    print(f"All 11 dark-call horror voices mastered in {time.time() - t0:.1f}s!", flush=True)


if __name__ == "__main__":
    main()
