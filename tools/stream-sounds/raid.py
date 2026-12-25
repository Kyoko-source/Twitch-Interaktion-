"""The music of the raid show (frontend/src/stream/RaidShow.jsx), all calculated here, so nobody else has rights to it.
    python tools/stream-sounds/raid.py        (needs numpy, scipy and ffmpeg) -> frontend/public/audio/stream/raid.mp3
150 BPM, one bar = 1.6 s. The picture follows these times (RaidShow.jsx, PARTS):
  0.0  alarm (siren)           3.2  countdown builds up, 3 - 2 - 1 at 4.8 / 6.4 / 8.0
  9.2  half a second of nothing 9.6  DROP: the name of the raider
 22.4  one step higher          28.8  higher still, everything at once
 33.6  sudden silence           34.4  warm "Willkommen", until 40.0
"""
import numpy as np

from battle import Mix, braam, brass, choir, crash, hall, kick, shape, snare, taiko, voices
from make import R, band, noise, put, save, saw, sweep, time

BEAT = 60 / 150
BAR = 4 * BEAT
L = 40.0
NOTE = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}


def hz(n, up=0):
    return 440 * 2 ** ((NOTE[n[:-1]] + 12 * int(n[-1]) - 57 + up) / 12)


T = lambda bar, beat=0: bar * BAR + beat * BEAT
DROP, UP1, UP2, CUT, CALM = T(6), T(14), T(18), T(21), T(21.5)
PROG = [("D", "minor"), ("Bb", "major"), ("F", "major"), ("C", "major")]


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


music, drums, fx = Mix(L), Mix(L), Mix(L)

# ---- 0 - 3.2: ALARM ----
fx.add(siren(T(2)), 0, 0.55, 0.35); fx.add(siren(T(2), 450, 950, 0.8), 0.2, 0.4, 0.65)
music.add(band(voices(hz("D1"), T(6), 4, 0.01), "lowpass", 300) * shape(T(6), 0.6, 0.2), 0, 0.6)   # low drone up to the drop
for b in range(2):
    drums.add(taiko(1.3), T(b), 0.9); drums.add(taiko(1.3), T(b, 2), 0.7)
    music.add(braam(hz("D2"), BAR * 0.9), T(b), 0.45)

# ---- 3.2 - 9.2: COUNTDOWN BUILD ----
t, end = T(2), DROP - 0.4
while t < end:   # snare roll from 4 to 32 hits a second
    k = (t - T(2)) / (end - T(2))
    drums.add(snare(0.18), t, 0.15 + 0.6 * k * k, 0.45 + 0.1 * np.sin(t * 40)); t += 1 / (4 + 28 * k ** 1.6)
fx.add(riser(end - T(2)), T(2), 0.7)
for i, at in enumerate((T(3), T(4), T(5))):   # 3 - 2 - 1
    drums.add(boom(1.4), at, 0.9); drums.add(taiko(1.4), at, 1.0); music.add(stab(hz("D3", i * 2), BEAT * 1.5), at, 0.5)
    music.add(stab(hz("A3", i * 2), BEAT * 1.5), at, 0.4)
for b in range(2, 6):   # a rising lead arpeggio, faster each bar
    n = [2, 4, 8, 16][b - 2]
    for i in range(int(n * 4 / 4)):
        f = hz("D4", (i % 4) * 3 + (b - 2) * 2)
        music.add(lead(f, BAR / n * 0.9), T(b) + i * BAR / n, 0.12 + 0.03 * (b - 2), 0.3 + 0.4 * (i % 2))
    for i in range(4): drums.add(kick(), T(b, i), 0.35 + 0.15 * (b - 2))

# ---- 9.6 - 33.6: DROP, then higher, then everything ----
def groove(bar0, bars, up, level):
    """level 1: drop, 2: one step higher with more, 3: everything."""
    for b in range(bar0, bar0 + bars):
        root, kind = PROG[(b - bar0) % 4]
        bass = hz(root + "1", up)
        while bass > 75: bass /= 2
        for i in range(4):   # four on the floor, a taiko on every beat
            drums.add(kick(), T(b, i), 1.0); drums.add(taiko(1.2), T(b, i), 0.45 + 0.15 * level, 0.5)
            drums.add(snare(0.3), T(b, i), 0.0 if i % 2 == 0 and level < 2 else 0.55, 0.55)
        for i in range(16 if level < 3 else 32):   # hats
            step = BEAT / 4 if level < 3 else BEAT / 8
            drums.add(hat(), T(b) + i * step, 0.25 if i % 2 else 0.4, 0.25 + 0.5 * (i % 2))
        for i in range(16):   # offbeat saw bass
            if i % 4: music.add(sawbass(bass * 2, BEAT / 4 * 0.9), T(b, i / 4), 0.45)
        music.add(sawbass(bass, BEAT * 0.9), T(b), 0.5)
        chord = triad(root, kind, 3, up)
        for i, beat in enumerate((0, 0.75, 1.5, 2.5, 3)):   # brass riff
            for f in chord: music.add(brass(f, BEAT * 0.55), T(b, beat), 0.16 + 0.05 * level, 0.3 + 0.4 * (i % 2))
        for f in triad(root, kind, 4, up): music.add(choir(f, BAR * 0.95), T(b), 0.1 + 0.06 * level)
        if level >= 2:
            for f in triad(root, kind, 5, up): music.add(choir(f, BAR * 0.95), T(b), 0.07 * level)
            for i in range(8): music.add(lead(triad(root, kind, 5, up)[i % 3], BEAT / 2 * 0.8), T(b, i / 2), 0.08 * level, 0.2 + 0.6 * (i % 2))
        if (b - bar0) % 2 == 0:
            drums.add(crash(2.4), T(b), 0.4); music.add(braam(bass * 2, BAR * 1.8), T(b), 0.35 + 0.1 * level)
        if level == 3: fx.add(siren(BAR, 700, 1500, 0.4), T(b), 0.12, 0.2 + 0.6 * (b % 2))


def hit(at, g=1.0, up=0):
    drums.add(boom(), at, g); drums.add(taiko(1.5), at, g); drums.add(crash(3), at, 0.5 * g, 0.3); drums.add(crash(3), at + 0.01, 0.5 * g, 0.7)
    for f in triad("D", "minor", 2, up): music.add(braam(f, 2.4), at, 0.3 * g)


hit(DROP, 1.3)
groove(6, 8, 0, 1)
fx.add(riser(BAR * 2), UP1 - BAR * 2, 0.5)
hit(UP1, 1.2, 2)
groove(14, 4, 2, 2)
t = UP2 - BAR
while t < UP2:   # short roll into the maximum
    k = (t - (UP2 - BAR)) / BAR; drums.add(snare(0.15), t, 0.3 + 0.5 * k); t += 1 / (8 + 24 * k)
hit(UP2, 1.4, 5)
groove(18, 3, 5, 3)
fx.add(riser(BAR * 1.5, 400, 9000), CUT - BAR * 1.5, 0.6)

# ---- 34.4 - 40: Willkommen ----
for i, n in enumerate("D5 F5 A5 D6".split()): music.add(chime(hz(n)), CALM + i * 0.22, 0.35, 0.3 + 0.13 * i)
for f in triad("D", "major", 3) + triad("D", "major", 4): music.add(choir(f, 5.0), CALM + 0.3, 0.12)
music.add(chime(hz("A5"), 3), CALM + 2.0, 0.25); music.add(chime(hz("F#5"), 3), CALM + 2.4, 0.25); music.add(chime(hz("D5"), 3.2), CALM + 2.8, 0.3)

hall(music, 0.25, 2.2); hall(drums, 0.12, 1.4); hall(fx, 0.2, 1.8)
sides = [music.sides[k] * 0.9 + drums.sides[k] * 1.0 + fx.sides[k] * 0.8 for k in range(2)]
c0, c1, f = int((DROP - 0.4) * R), int(DROP * R) - 30, int(0.02 * R)   # the half second of nothing before the drop
for s in sides:
    s[c0 - f:c0] *= np.linspace(1, 0, f); s[c0:c1] *= 0.0
    a, b = int(CUT * R), int(CALM * R)   # and the sudden silence at the end of the escalation
    s[a - f:a] *= np.linspace(1, 0, f); s[a:b] = 0
    s[-int(1.5 * R):] *= np.linspace(1, 0, int(1.5 * R)) ** 2
peak = max(np.abs(s).max() for s in sides)
save("raid", *[s / peak for s in sides], drive=1.8)
print("raid.mp3", L, "s")
