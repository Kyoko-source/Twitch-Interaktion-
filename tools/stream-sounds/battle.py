"""The music and the big sounds of the fight against Huhnzilla, all calculated here, so nobody else has rights to them.
    python tools/stream-sounds/battle.py            (needs numpy, scipy and ffmpeg)
    python tools/stream-sounds/battle.py battle     makes only this one
battle.mp3: 4 bars while the monster grows, then 32 bars that go round without a seam. The overlay (audio.js, BATTLE) jumps
from 6 + BAR * 34 seconds back to 6 + BAR * 2. Another song: replace the file and these two numbers.
"""
import sys

import numpy as np
from scipy.signal import fftconvolve

from make import OUT, R, band, noise, outside, put, record, rng, save, saw, sweep, time

BEAT = 60 / 160
BAR = 4 * BEAT
NOTES = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "A": 9, "Bb": 10, "B": 11}
CHORDS = {"Dm": "D F A", "Bb": "Bb D F", "F": "F A C", "C": "C E G", "Gm": "G Bb D", "A": "A C# E", "D": "D F# A", "G": "G B D"}


def hz(name):
    return 440 * 2 ** ((NOTES[name[:-1]] + 12 * int(name[-1]) - 57) / 12)


def shape(s, attack, release):
    t = time(s)
    return np.minimum(1, t / attack) * np.clip((s - t) / release, 0, 1)


class Mix:
    def __init__(self, s):
        self.sides = [np.zeros(int(s * R)) for _ in range(2)]

    def add(self, part, at, gain=1.0, pan=0.5):
        for side, loud in zip(self.sides, (np.cos(pan * np.pi / 2), np.sin(pan * np.pi / 2))):
            if 0 <= int(at * R) < len(side):
                put(side, part, at, gain * loud * 1.414)


def voices(f, s, n=5, wide=0.006, vibrato=0.0):
    t = time(s)
    wave = np.zeros(len(t))
    for d in np.linspace(-wide, wide, n):
        shake = 1 + vibrato * np.sin(2 * np.pi * rng.uniform(4.8, 5.8) * t + rng.uniform(0, 6)) * np.minimum(1, t / 0.4)
        wave += saw(2 * np.pi * np.cumsum(f * (1 + d) * shake) / R + rng.uniform(0, 6))
    return wave / n ** 0.6


def strings(f, s=0.1):   # short and hard
    return band(voices(f, s + 0.09, 4), "lowpass", 3800) * np.exp(-time(s + 0.09) * 15) * np.minimum(1, time(s + 0.09) / 0.004)


def brass(f, s, bright=1.0):
    x = voices(f, s + 0.12, 5, 0.004, 0.004)
    t = time(s + 0.12)
    open_ = np.minimum(1, t / 0.05) * (0.55 + 0.45 * np.exp(-t * 3))
    return np.tanh((band(x, "lowpass", f * 2.2) + band(x, "lowpass", min(9000, f * 9)) * open_ * bright) * 0.8) * shape(s + 0.12, 0.018, 0.13)


def choir(f, s):
    x = voices(f, s + 0.3, 7, 0.011, 0.009) + band(noise(s + 0.3), "bandpass", (1500, 5000)) * 0.05
    x = sum(band(x, "bandpass", (a, b)) * g for a, b, g in ((f * 0.9, f * 1.2, 0.7), (620, 900, 1.5), (1050, 1350, 0.9), (2500, 3100, 0.45)))
    return x * shape(s + 0.3, 0.14, 0.32)


def guitar(f, s, muted):
    x = sum(voices(f * k, s + 0.05, 2, 0.003) for k in (1, 1.4983, 2))
    x = np.tanh(band(x, "highpass", 130) * 5)
    x = band(band(x, "lowpass", 2400 if muted else 4600), "highpass", 80)
    return x * (np.exp(-time(s + 0.05) * 13) if muted else shape(s + 0.05, 0.003, 0.05))


def bass(f, s):
    return np.tanh((np.sin(2 * np.pi * f * time(s)) + band(voices(f, s, 2), "lowpass", 420) * 0.6) * 1.6) * shape(s, 0.004, 0.03)


def taiko(size=1.0):
    s = 0.8
    x = sweep(125 / size, 44 / size, s) * np.exp(-time(s) * 6) * 1.5 + band(noise(s), "lowpass", 900) * np.exp(-time(s) * 22) * 0.9
    put(x, band(noise(0.01), "highpass", 1200) * np.exp(-time(0.01) * 300), 0, 0.5)
    return np.tanh(x * 1.6)


def kick():
    x = sweep(170, 45, 0.28) * np.exp(-time(0.28) * 13) * 1.5
    put(x, band(noise(0.012), "highpass", 2500) * np.exp(-time(0.012) * 260), 0, 0.6)
    return np.tanh(x * 1.5)


def snare(s=0.3):
    return np.tanh(band(noise(s), "bandpass", (900, 7500)) * np.exp(-time(s) * 16) * 1.3 + sweep(260, 170, s) * np.exp(-time(s) * 22) * 0.9)


def crash(s=2.6):
    return band(noise(s), "highpass", 3800) * np.exp(-time(s) * 2.2) * 0.8


def braam(f, s):
    """The horn of doom."""
    x = sum(voices(f * k, s, 6, 0.008) * g for k, g in ((1, 1), (2, 0.8), (0.5, 0.8), (3, 0.3)))
    t = time(s)
    return np.tanh((band(x, "lowpass", 500) + band(x, "lowpass", 3800) * np.exp(-t * 1.4)) * 1.3) * shape(s, 0.02, s * 0.6)


def hall(mix, wet=0.3, s=2.4):
    for n, side in enumerate(mix.sides):
        tail = band(band(noise(s), "lowpass", 5200), "highpass", 180) * np.exp(-time(s) * 2.9) * np.minimum(1, time(s) / 0.02)
        mix.sides[n] = side + fftconvolve(side, tail / np.sqrt(np.sum(tail ** 2)))[:len(side)] * wet


THEME = ["D4:1 A4:2 G4:.5 F4:.5", "F4:1.5 D4:.5 F4:1 G4:1", "A4:2 C5:1 A4:1", "G4:3 E4:.5 F4:.5", "D4:1 A4:2 Bb4:.5 A4:.5", "D5:2 C5:1 Bb4:1", "Bb4:1.5 A4:.5 G4:1 Bb4:1", "A4:2 C#5:2"]
SONG = ["D5:3 F5:1", "E5:3 C5:1", "F5:2 E5:1 D5:1", "A4:4", "Bb4:2 D5:2", "F5:2 D5:2", "E5:3 F5:.5 E5:.5", "C#5:2 E5:2"]
A, B = "Dm Bb F C Dm Bb Gm A".split(), "Bb C Dm Dm Gm Bb A A".split()


def tune(mix, line, at, play, gain, pan, octave=1.0):
    for one in line.split():
        note, beats = one.split(":")
        s = float(beats) * BEAT
        mix.add(play(hz(note) * octave, s * 0.96), at, gain, pan)
        at += s


def section(mix, at, chords, kind):
    """Eight bars. kind: 0 the theme, 1 the theme with the choir, 2 wide and slow, 3 everything."""
    low, high, deep, mid = taiko(1.25), taiko(0.75), kick(), snare()
    for n, chord in enumerate(chords):
        t, notes = at + n * BAR, CHORDS[chord].split()
        root, fifth = hz(notes[0] + "2"), hz(notes[0] + "2") * 1.4983
        while root > 78:
            root, fifth = root / 2, fifth / 2
        up = [hz(x + "4") for x in notes]
        for i in range(16):   # strings run all the time
            f = [up[0], up[0], up[2], up[0], up[1], up[0], up[2], up[1]][i % 8] * (0.5 if kind == 2 else 1)
            mix.add(strings(f), t + i * BEAT / 4, 0.30 if i % 4 == 0 else 0.2, 0.25)
            if kind in (1, 3):
                mix.add(strings(f * 2), t + i * BEAT / 4, 0.12, 0.72)
        if kind == 2:
            mix.add(guitar(root * 2, BAR * 0.97, False), t, 0.16, 0.2); mix.add(guitar(root * 2.005, BAR * 0.97, False), t, 0.16, 0.8)
            mix.add(bass(root, BAR * 0.95), t, 0.5)
        else:
            for i in range(4):   # gallop
                for k, s in ((0, 0.5), (0.5, 0.25), (0.75, 0.25)):
                    loud = 0.2 if k == 0 else 0.15
                    for pan, off in ((0.08, 1), (0.92, 1.004)):
                        mix.add(guitar(root * 2 * off, s * BEAT, not (kind == 3 and k == 0)), t + (i + k) * BEAT, loud, pan)
                    mix.add(bass(root, s * BEAT * 0.9), t + (i + k) * BEAT, 0.45)
        for i, f in enumerate((root * 2, fifth * 2, root * 4)):   # low brass under it
            mix.add(brass(f, BAR * (0.96 if kind else 0.45), 0.8), t, 0.15, 0.35 + i * 0.15)
        if kind:
            for i, f in enumerate(up):
                mix.add(choir(f, BAR), t, 0.16 if kind != 2 else 0.22, 0.2 + i * 0.3)
                mix.add(choir(f * 2, BAR), t, 0.07, 0.8 - i * 0.3)
        # drums
        hits = {0: "L..hL.h.L.hhL.hh", 1: "L.hhL.h.L.hhLhhh", 2: "L.....h.L...h.hh", 3: "LhhhL.hhLhhhLhhh"}[kind]
        for i, hit in enumerate(hits):
            if hit == "L":
                mix.add(low, t + i * BEAT / 4, 0.62, 0.45)
            elif hit == "h":
                mix.add(high, t + i * BEAT / 4, rng.uniform(0.2, 0.32), 0.65)
        for i in ((8,) if kind == 2 else (4, 12)):
            mix.add(mid, t + i * BEAT / 4, 0.5)
        for i in (range(16) if kind == 3 else (0, 2, 3, 8, 10, 11) if kind != 2 else (0, 7)):
            mix.add(deep, t + i * BEAT / 4, 0.34)
        if n % 4 == 0:
            mix.add(crash(), t, 0.34, 0.7); mix.add(braam(root * 2, BAR * 1.6), t, 0.22)
        if n % 8 == 7:
            for i in range(8, 16):   # into the next part
                mix.add(mid, t + i * BEAT / 4, 0.14 + (i - 8) * 0.05, 0.3 + i * 0.03); mix.add(high, t + i * BEAT / 4, 0.3)
        if kind == 2:
            tune(mix, SONG[n], t, choir, 0.36, 0.5); tune(mix, SONG[n], t, brass, 0.16, 0.4, 0.5)
        else:
            tune(mix, THEME[n], t, brass, 0.3, 0.42); tune(mix, THEME[n], t, brass, 0.15, 0.6, 0.5)
            if kind in (1, 3):
                tune(mix, THEME[n], t, brass, 0.2, 0.6, 2)
            if kind == 3:
                tune(mix, THEME[n], t, choir, 0.2, 0.5, 2)


def battle():
    long, over = 32 * BAR, 4.5
    body = Mix(long + over)
    for kind, chords in enumerate((A, A, B, A)):
        section(body, kind * 8 * BAR, chords, kind)
    hall(body)
    cut = int(long * R)
    intro = Mix(4 * BAR + over)
    for bar, chord in enumerate(("D", "D", "Bb", "A")):
        t, f = bar * BAR, hz(chord + "1") * (1 if chord == "D" else 0.5 if chord == "Bb" else 1)
        intro.add(braam(f * 2, BAR * 0.98), t, 0.34 + bar * 0.05); intro.add(taiko(1.4), t, 0.8); intro.add(crash(1.5), t, 0.12 + bar * 0.05)
        for i in range(16):
            rise = (bar * 16 + i) / 64
            intro.add(strings(hz("D4") * (1.0595 if i % 4 == 2 else 1) * (2 if bar > 1 else 1)), t + i * BEAT / 4, 0.08 + rise * 0.26, 0.3)
            if i % (4 if bar < 2 else 2 if bar < 3 else 1) == 0:
                intro.add(taiko(0.9), t + i * BEAT / 4, 0.15 + rise * 0.4, 0.6)
            if bar == 3:
                intro.add(snare(), t + i * BEAT / 4, 0.08 + i * 0.03)
        for k, x in enumerate(("D4", "F4", "A4") if bar < 2 else ("D4", "F4", "Bb4") if bar == 2 else ("E4", "A4", "C#5")):
            intro.add(choir(hz(x), BAR), t, 0.1 + bar * 0.05, 0.2 + k * 0.3)
    up = 4 * BAR
    intro.add(band(noise(up), "bandpass", (700, 7000)) * (time(up) / up) ** 3, 0, 0.3)
    hall(intro)
    start, sides = int(up * R), []
    for body_, intro_ in zip(body.sides, intro.sides):
        turn = body_[:cut].copy(); turn[:len(body_) - cut] += body_[cut:]   # as it sounds the second time round
        x = np.concatenate([np.zeros(start), body_[:cut], turn[:int(2.5 * BAR * R)]])
        x[:len(intro_)] += intro_
        x = band(x, "highpass", 32)
        sides.append(x - band(x, "lowpass", 260) * 0.42 + band(x, "bandpass", (420, 2600)) * 0.75 + band(x, "highpass", 2200) * 2.2)   # the tune on top of the drums
    save("battle", *sides, drive=2.6)


def victory():
    m = Mix(7.5)
    at = 0.0
    for note, beats in (("A4", 0.67), ("A4", 0.67), ("A4", 0.66), ("D5", 2), ("F#5", 1), ("E5", 1), ("F#5", 1), ("A5", 5)):
        s = beats * BEAT
        for octave, gain in ((1, 0.34), (0.5, 0.26), (2, 0.1)):
            m.add(brass(hz(note) * octave, s * 0.95), at, gain, 0.35 + octave * 0.12)
        m.add(snare(), at, 0.35)
        at += s
    for start, chord, beats in ((2, "D", 2), (4, "Bb", 1.5), (5.5, "C", 1.5), (7, "D", 6)):
        t = start * BEAT
        for i, x in enumerate(CHORDS[chord].split()):
            m.add(choir(hz(x + "4"), beats * BEAT), t, 0.32, 0.2 + i * 0.3); m.add(brass(hz(x + "3"), beats * BEAT), t, 0.2, 0.8 - i * 0.3)
        m.add(bass(hz(chord.replace("#", "") + "2") / 2, beats * BEAT), t, 0.5); m.add(taiko(1.4), t, 1.0); m.add(crash(), t, 0.5)
    for i in range(12):
        m.add(taiko(0.8), (4 + i / 4) * BEAT, 0.15 + i * 0.03, 0.6)
    hall(m, 0.4)
    save("victory", *m.sides, drive=1.7)


def defeat():
    m = Mix(7.5)
    for n, (chord, note) in enumerate((("Dm", "D5"), ("Bb", "Bb4"), ("Gm", "G4"), ("A", "A4"))):
        t = n * 0.95
        s = 0.9 if n < 3 else 4.0
        root = hz(CHORDS[chord].split()[0] + "2") / 2
        m.add(braam(root * 2, s * 1.3), t, 0.5); m.add(taiko(1.6), t, 1.1); m.add(taiko(1.0), t + 0.7, 0.5); m.add(brass(hz(note) / 2, s), t, 0.3)
        for i, x in enumerate(CHORDS[chord].split()):
            m.add(choir(hz(x + "4"), s), t, 0.28, 0.2 + i * 0.3); m.add(choir(hz(x + "3"), s), t, 0.2, 0.8 - i * 0.3)
    m.add(crash(), 2.85, 0.7)
    hall(m, 0.5)
    save("defeat", *m.sides, drive=1.9)


def blast():
    s = 2.6
    sides = []
    for _ in range(2):
        x = np.zeros(int(s * R))
        put(x, band(noise(0.04), "highpass", 1300) * np.exp(-time(0.04) * 110), 0, 1.5)
        put(x, sweep(165, 26, 1.1) * np.exp(-time(1.1) * 3.6), 0, 2.6)
        put(x, band(noise(1.4), "lowpass", 1900) * np.exp(-time(1.4) * 5), 0, 1.9)
        put(x, band(noise(2.4), "lowpass", 420) * np.exp(-time(2.4) * 2), 0.05, 2.0)
        for at in rng.uniform(0.2, 1.8, 30):   # pieces
            put(x, band(noise(0.04), "bandpass", (500, 4000)) * np.exp(-time(0.04) * 110), at, rng.uniform(0.1, 0.4) * (2 - at) / 2)
        sides.append(np.tanh(x * 1.8) + fftconvolve(x, outside(2.2, 2200))[:len(x)] * 0.4)
    save("blast", *sides, drive=2.6)


def stomp():
    """A foot as big as a house comes down."""
    s = 3.6
    sides = []
    for _ in range(2):
        x = np.zeros(int(s * R))
        put(x, sweep(120, 17, 2.2) * np.exp(-time(2.2) * 1.8), 0, 3.4)
        put(x, sweep(210, 40, 0.3) * np.exp(-time(0.3) * 9), 0, 2.0)
        put(x, band(noise(1.0), "lowpass", 1100) * np.exp(-time(1.0) * 6), 0, 2.4)
        put(x, band(noise(3.2), "lowpass", 260) * np.exp(-time(3.2) * 1.3) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * time(3.2))), 0.05, 3.2)   # the ground goes on
        for at in rng.exponential(0.6, 70):   # stones
            if at < 2.8:
                put(x, band(noise(0.07), "bandpass", (200, 2200)) * np.exp(-time(0.07) * 60), at + 0.1, rng.uniform(0.2, 0.9) * np.exp(-at * 0.7))
        sides.append(np.tanh(x * 1.7) + fftconvolve(x, outside(2.8, 1100))[:len(x)] * 0.45)
    save("stomp", *sides, drive=2.8)


def zap():
    """The laser out of its beak: half a second of breath, then 1.8 seconds of beam."""
    s, on, off = 3.4, 0.5, 2.3
    t = time(s)
    sides = []
    for k in (0, 1):
        beam = np.clip((t - on) / 0.015, 0, 1) * np.where(t < off, 1, np.exp(-(t - off) * 6))
        drop = np.interp(t, [0, on, on + 0.12, off, s], [1, 1, 1.15, 0.92, 0.35])
        wave = lambda f: 2 * np.pi * np.cumsum(f * drop * (1 + 0.02 * np.sin(2 * np.pi * 31 * t + k))) / R
        x = (sum(saw(wave(f)) for f in (73.4, 74.1, 146.8, 220.6)) * 0.35 + sum(np.sin(wave(f) + 3 * np.sin(wave(f * 0.502))) for f in (587, 880, 1480)) * 0.28 + band(noise(s), "bandpass", (500, 7000)) * 0.45) * beam
        breath = np.where(t < on, (t / on) ** 2, 0)
        x += (np.sin(2 * np.pi * np.cumsum(180 + 2600 * np.minimum(1, t / on) ** 2) / R) * 0.5 + band(noise(s), "bandpass", (900, 6000)) * 0.5) * breath
        put(x, sweep(190, 26, 1.2) * np.exp(-time(1.2) * 3), on, 2.2); put(x, band(noise(0.6), "lowpass", 1500) * np.exp(-time(0.6) * 7), on, 1.6)
        sides.append(np.tanh(x * 1.5) + fftconvolve(x, outside(1.8, 3200))[:len(x)] * 0.28)
    save("zap", *sides, drive=2.2)


def warn():
    """Attention, it attacks! Two blows of a giant horn over an alarm."""
    m = Mix(1.7)
    for at, s in ((0, 0.28), (0.38, 1.1)):
        m.add(braam(hz("D2"), s), at, 0.9); m.add(brass(hz("D4"), s * 0.7), at, 0.4); m.add(brass(hz("Eb4"), s * 0.7), at, 0.4); m.add(taiko(1.1), at, 0.9)
    for i in range(4):
        m.add(band(np.sign(np.sin(2 * np.pi * (1175 if i % 2 else 880) * time(0.16))), "lowpass", 3800) * shape(0.16, 0.004, 0.03), 0.1 + i * 0.19, 0.22)
    hall(m, 0.25)
    save("warn", *m.sides, drive=1.8)


def flyby():
    s = 2.6
    t = time(s)
    near = np.exp(-((t - 1.1) / 0.45) ** 2) * 0.85 + 0.15 * shape(s, 0.5, 1.0)
    pitch = 1 - 0.3 * np.tanh((t - 1.1) * 3.5)
    whine = sum(saw(2 * np.pi * np.cumsum(f * pitch) / R) for f in (410, 418, 905)) * 0.1
    sides = []
    for k in (0, 1):
        side = np.clip(0.5 + (t - 1.1) * (1 if k else -1), 0.2, 1)
        sides.append((band(noise(s), "bandpass", (150, 5200)) + band(noise(s), "lowpass", 300) * 1.5 + whine) * near * side)
    save("flyby", *sides, drive=2.4)


def gatling():
    s = 2.9
    gun = record("m1-garand.ogg")
    start = int(np.argmax(np.abs(gun) > 0.1 * np.abs(gun).max()))
    one = gun[start:start + int(0.14 * R)] / np.abs(gun).max()
    one = one * np.exp(-time(0.14)[:len(one)] * 18)
    x = np.zeros(int(s * R))
    for at in np.arange(0, 2.3, 0.052):
        put(x, one, at + rng.uniform(0, 0.004), rng.uniform(0.8, 1)); put(x, sweep(150, 55, 0.05) * np.exp(-time(0.05) * 45), at, 0.6)
    save("gatling", *[x + fftconvolve(x, outside(1.5, 2600))[:len(x)] * 0.35 for _ in range(2)], drive=2.0)


def roar():
    """A chicken the size of a house: three throats, one far too deep, and the air of a storm."""
    s = 3.6
    t = time(s)
    sides = []
    for k in (0, 1):
        f = np.interp(t, [0, 0.18, 0.5, 0.75, 1.1, 2.2, s], [80, 210, 285, 215, 270, 165, 46]) * (1 + 0.07 * np.sin(2 * np.pi * 25 * t + k) + 0.22 * band(noise(s), "lowpass", 45))
        phase = 2 * np.pi * np.cumsum(f) / R
        throat = np.tanh(sum(saw(phase * m + k) * g for m, g in ((0.25, 0.9), (0.5, 1), (1, 1), (1.503, 0.7), (2.01, 0.6), (3.02, 0.35))) * 0.9)
        x = sum(band(throat, "bandpass", (a, b)) * g for a, b, g in ((45, 180, 1.4), (380, 900, 1.2), (1200, 2600, 0.8)))
        x += band(noise(s), "bandpass", (250, 5000)) * (0.5 + 0.5 * np.sin(phase * 0.5)) * 0.65 + np.sin(phase * 0.125) * 0.7
        x *= np.minimum(1, t / 0.05) * np.interp(t, [0, 2.2, s], [1, 0.85, 0])
        put(x, sweep(110, 24, 1.4) * np.exp(-time(1.4) * 2.4), 0, 1.6)
        sides.append(np.tanh(x * 2.2) + fftconvolve(x, outside(2.8, 1800))[:len(x)] * 0.45)
    save("roar", *sides, drive=2.6)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for make in (battle, victory, defeat, blast, stomp, zap, warn, flyby, gatling, roar):
        if len(sys.argv) < 2 or make.__name__ in sys.argv[1:]:
            make()
