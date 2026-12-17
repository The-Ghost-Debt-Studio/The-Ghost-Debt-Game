"""Builds the white-dress woman's two footstep loops (S1-072), heard instead of a moan
wherever she moves: creaking teak boards in the house, slow quiet steps under it.

Both are 4.8 s and seamless (whatever rings past the end folds back onto the start), so the
game can loop them on a spatial sound at her position.

    uv run --python 3.11 --with numpy --with soundfile --with scipy \
        python tools/audio/make-ep1-ghost-steps.py

Needs ffmpeg. Sources: the house wood-haunt slices already in public/assets/ep1/audio (CC0);
soundreality's "Footsteps walking boots parquet 1" from Pixabay (Pixabay Content License), kept
in art-source/audio/library/pixabay.
"""

import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/assets/ep1/audio"
LIB = ROOT / "art-source/audio/library"
SR = 48000
L = int(4.8 * SR)
TMP = Path(tempfile.mkdtemp())


def load(path: Path) -> np.ndarray:
    wav = TMP / (path.stem + ".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(path), "-ac", "1", "-ar", str(SR), "-c:a", "pcm_f32le", str(wav)], check=True)
    return sf.read(wav, dtype="float32")[0]


def lp(x, f):
    return sosfilt(butter(4, f, "low", fs=SR, output="sos"), x).astype(np.float32)


def hp(x, f):
    return sosfilt(butter(2, f, "high", fs=SR, output="sos"), x).astype(np.float32)


def fade(x, a, b):
    x = x.copy()
    na, nb = int(a * SR), int(b * SR)
    x[:na] *= np.linspace(0, 1, na)
    x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


def peak(x):
    return float(np.max(np.abs(x))) or 1.0


def loop(parts):
    """Places (clip, start s, gain) in a 4.8 s cycle; tails past the end wrap to the start."""
    buf = np.zeros(L * 3, np.float32)
    for x, at, gain in parts:
        i = int(at * SR)
        buf[i : i + len(x)] += x * gain
    return buf[:L] + buf[L : 2 * L] + buf[2 * L :]


def house():
    wood = lambda n: load(OUT / f"sfx_ep1_house_wood_haunt_{n}.ogg")
    return loop([(wood(1), 0.0, 1.0), (wood(4), 2.4, 0.9)]), -3


def under():
    boots = load(LIB / "pixabay/soundreality-footsteps-walking-boots-parquet-1-420135.mp3")

    def step(at, length=0.62):
        s = boots[int((at - 0.03) * SR) : int((at - 0.03 + length) * SR)]
        return fade(s, 0.004, 0.18) / peak(s)

    # Four clean steps from the walk (one every 0.72 s there), spaced slower and uneven here:
    # never a march, the last one lighter, as if she stops to listen.
    steps = [step(t) for t in (3.31, 6.22, 9.81, 14.16)]
    plan = [(0.10, 0, 1.0), (1.42, 1, 0.82), (2.55, 2, 0.92), (3.95, 3, 0.7)]
    out = loop([(steps[i], at, gain) for at, i, gain in plan])
    # Heard through the floor and the stilts: the top softened, the boom kept small.
    # Mastered well below the house loop so she is heard, never loud.
    return lp(hp(out, 80), 5200), -10


for name, (x, db) in (("ghost_steps_house", house()), ("ghost_steps_under", under())):
    x = x * (10 ** (db / 20) / peak(x))
    wav = TMP / f"{name}.wav"
    sf.write(wav, x, SR, subtype="FLOAT")
    stem = OUT / f"sfx_ep1_{name}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "libopus", "-b:a", "96k", "-ac", "1", f"{stem}.ogg"], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "aac", "-b:a", "128k", "-ac", "1", "-movflags", "+faststart", f"{stem}.m4a"], check=True)
    print("wrote", stem.name)
