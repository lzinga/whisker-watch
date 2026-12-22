"""Rebuild the place recordings from the Freesound HQ previews in .test/recordings.
Run from the repository root with Python, NumPy and FFmpeg.
"""
from pathlib import Path
import shutil
import subprocess
import numpy as np

ffmpeg = shutil.which("ffmpeg") or next(Path(".test/audio-tools").rglob("ffmpeg*.exe"))
rate = 32000
out = Path("public/audio/places")
out.mkdir(parents=True, exist_ok=True)


def prepare(name, clip, start, duration, low, high, loop=False):
    source = Path(f".test/recordings/{clip}.mp3")
    raw = subprocess.check_output([
        ffmpeg, "-v", "error", "-ss", str(start), "-t", str(duration), "-i", source,
        "-af", f"highpass=f={low},lowpass=f={high}", "-f", "f32le", "-ar", str(rate),
        "-ac", "2", "-"
    ])
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    if loop:
        # Blend the endpoints at equal power, leaving a contiguous cut in the middle.
        n = rate
        phase = np.linspace(0, np.pi/2, n)[:, None]
        x[:n] = x[:n]*np.sin(phase) + x[-n:]*np.cos(phase)
        x = np.roll(x[:-n], 3*rate, axis=0)
    else:
        head = int(rate*(0.65 if name == "coaster" else 0.04))
        x[:head] *= np.linspace(0, 1, head)[:, None]
        x[-rate:] *= np.linspace(1, 0, rate)[:, None]
    # Ease isolated bird calls and splashes down before matching average levels.
    x = np.tanh(0.24*x/np.sqrt(np.mean(x*x)))
    x *= min(0.87/np.max(np.abs(x)), 0.126/np.sqrt(np.mean(x*x)))
    subprocess.run([
        ffmpeg, "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "2",
        "-i", "-", "-codec:a", "libmp3lame", "-b:a", "112k", out/(name+".mp3")
    ], input=x.tobytes(), check=True)
    print(name, len(x)/rate, "sec", round(10*np.log10(np.mean(x*x)), 1), "dB RMS")


prepare("crickets", 482118, 5.3, 11.8, 1200, 6200, True)
prepare("lake", 568819, 70, 24, 125, 7100, True)
prepare("draft", 815100, 46, 25, 70, 2600, True)
prepare("coaster", 438679, 29.8, 8.1, 85, 7200)
prepare("chimes", 119543, 0.93, 5.3, 580, 9000)
