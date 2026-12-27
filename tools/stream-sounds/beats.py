"""What the music of the big shows is built from (raid.py, escalation.py): 150 BPM, chords, and the louder instruments."""
import numpy as np

from battle import brass, choir, shape, voices
from make import R, band, noise, saw, sweep, time

BEAT = 60 / 150
BAR = 4 * BEAT
NOTE = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}


def hz(n, up=0):
    return 440 * 2 ** ((NOTE[n[:-1]] + 12 * int(n[-1]) - 57 + up) / 12)


def triad(root, kind, octave, up=0):
    third = 3 if kind == "minor" else 4
    base = NOTE[root] + 12 * octave - 57 + up
    return [440 * 2 ** ((base + k) / 12) for k in (0, third, 7)]


def siren(s, low=500, high=1100, rate=0.8):
    t = time(s)
    f = low + (high - low) * (0.5 - 0.5 * np.cos(2 * np.pi * t / rate))
    ph = 2 * np.pi * np.cumsum(f) / R
    return np.tanh((np.sin(ph) + 0.4 * saw(ph)) * 1.4) * shape(s, 0.05, 0.3)


def sawbass(f, s):   # hard, dirty 16th bass
    x = voices(f, s, 3, 0.01)
    return np.tanh(band(x, "lowpass", 900) * 3) * shape(s, 0.003, 0.02)


def lead(f, s):
    x = voices(f, s + 0.05, 5, 0.012, 0.004)
    return band(x, "lowpass", 6000) * shape(s + 0.05, 0.005, 0.06)


def hat(s=0.05):
    return band(noise(s), "highpass", 7000) * np.exp(-time(s) * 70)


def riser(s, f0=200, f1=6000):
    t = time(s)
    return (band(noise(s), "bandpass", (f0, f1)) * 0.6 + sweep(f0 / 2, f1 / 4, s) * 0.3) * (t / s) ** 2.2


def stab(f, s=0.3):   # big chord hit: brass + choir in one
    x, y = brass(f, s), choir(f, s) * 0.5
    n = max(len(x), len(y)); return np.pad(x, (0, n - len(x))) + np.pad(y, (0, n - len(y)))


def chime(f, s=2.5):
    t = time(s)
    return sum(np.sin(2 * np.pi * f * k * t) * g * np.exp(-t * (2.0 + 2 * k)) for k, g in ((1, 1), (2, 0.4), (3, 0.15), (4.2, 0.06))) * np.minimum(1, t / 0.004)


def boom(s=2.5):
    return np.tanh(sweep(80, 28, s) * np.exp(-time(s) * 1.8) * 1.6 + band(noise(s), "lowpass", 180) * np.exp(-time(s) * 5) * 0.8)
