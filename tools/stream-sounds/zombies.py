"""The music of the zombie attack (frontend/src/stream/chaos-zombies.js), all calculated here, so nobody else has rights to it.
    python tools/stream-sounds/zombies.py        (needs numpy, scipy and ffmpeg) -> frontend/public/audio/stream/zombies.mp3
160 BPM, one bar = 1.5 s, as in twitch_bot_zombies.py:
  0.0 alarm, build-up    4.5 the attack: metal guitars, 16th bass    25.5 higher and with choir
 43.5 the boss: half as fast and twice as heavy, then everything    64.5 last hit, fades out until 67.5
"""
import numpy as np

from battle import Mix, braam, brass, choir, crash, guitar, hall, kick, shape, snare, taiko, voices
from make import R, band, noise, save, saw, sweep, time

BEAT, BAR, L = 60 / 160, 1.5, 67.5
E1 = 41.2
N = lambda k, octave=0: E1 * 2 ** (k / 12 + octave)   # half tones over E
T = lambda bar, beat=0: bar * BAR + beat * BEAT


def siren(s, low=420, high=880, rate=1.5):
    t = time(s); f = low + (high - low) * (0.5 - 0.5 * np.cos(2 * np.pi * t / rate)); ph = 2 * np.pi * np.cumsum(f) / R
    return np.tanh((np.sin(ph) + 0.4 * saw(ph)) * 1.4) * shape(s, 0.1, 0.3)


def acid(f, s, open_):   # hard electronic bass
    x = voices(f, s, 3, 0.01); return np.tanh(band(x, "lowpass", open_) * 3) * shape(s, 0.003, 0.02)


def lead(f, s):
    return band(voices(f, s + 0.05, 5, 0.012, 0.004), "lowpass", 5500) * shape(s + 0.05, 0.005, 0.06)


def hat(s=0.05):
    return band(noise(s), "highpass", 7000) * np.exp(-time(s) * 70)


def riser(s, f0=200, f1=7000):
    t = time(s); return (band(noise(s), "bandpass", (f0, f1)) * 0.6 + sweep(f0 / 2, f1 / 4, s) * 0.3) * (t / s) ** 2.2


def boom(s=2.5):
    return np.tanh(sweep(80, 28, s) * np.exp(-time(s) * 1.8) * 1.6 + band(noise(s), "lowpass", 180) * np.exp(-time(s) * 5) * 0.8)


music, drums, fx = Mix(L), Mix(L), Mix(L)


def hit(at, g=1.0, k=0):
    drums.add(boom(), at, g); drums.add(taiko(1.5), at, g); drums.add(crash(3), at, 0.45 * g, 0.3); drums.add(crash(3), at + 0.01, 0.45 * g, 0.7)
    for n in (0, 7): music.add(braam(N(n + k, 1), 2.2), at, 0.3 * g)


# ---- 0 - 4.5: alarm ----
fx.add(siren(4.3), 0, 0.4, 0.4); music.add(braam(N(0, 1), 1.4), 0, 0.6); music.add(braam(N(1, 1), 1.4), T(1), 0.6); music.add(braam(N(3, 1), 1.2), T(2), 0.6)
for b in range(3):
    for i in range(4): drums.add(taiko(1.2), T(b, i), 0.5 + 0.15 * b)
t = T(1)
while t < T(3) - 0.05:
    k = (t - T(1)) / T(2); drums.add(snare(0.16), t, 0.12 + 0.6 * k * k); t += 1 / (5 + 25 * k)
fx.add(riser(3.0), T(1), 0.6)

# ---- the riff: E minor with the evil half tone, two bars ----
RIFF = [0, None, 0, 0, 6, None, 5, 0, 0, None, 0, 0, 3, None, 1, 0]          # 8ths over two bars
ROOTS = [0, 0, -4, -2, 0, 0, 3, 1]                                          # per pair of bars
TUNE = [(0, 12, 1.5), (1.5, 15, 0.5), (2, 13, 1), (3, 12, 1), (4, 7, 1.5), (5.5, 10, 0.5), (6, 11, 2)]   # beat, half tone, beats


def fight(bar0, bars, up, level):
    for b in range(bar0, bar0 + bars, 2):
        root = ROOTS[(b - bar0) // 2 % 8] + up
        for i, step in enumerate(RIFF):
            if step is None: continue
            f = N(root + step, 1); muted = step == 0
            for side in (0.12, 0.88): music.add(guitar(f * (1.003 if side > 0.5 else 1), BEAT / 2 * (0.9 if muted else 1.3), muted), T(b, i / 2), 0.34, side)
        for i in range(32):   # 16th bass, opens and closes
            music.add(acid(N(root, 0 if i % 4 == 0 else 1), BEAT / 4 * 0.9, 500 + 900 * (0.5 - 0.5 * np.cos(i / 32 * 2 * np.pi)) * level), T(b, i / 4), 0.3)
        for i in range(8):
            drums.add(kick(), T(b, i), 1.0); drums.add(kick(), T(b, i + 0.75), 0.55)
            if i % 2: drums.add(snare(0.3), T(b, i), 0.85)
        for i in range(32): drums.add(hat(), T(b, i / 4), 0.32 if i % 2 == 0 else 0.18, 0.3 + 0.4 * (i % 2))
        drums.add(crash(2.2), T(b), 0.32, 0.35)
        if level >= 2:
            for beat, n, s in TUNE: music.add(brass(N(n + root, 2), BEAT * s), T(b, beat), 0.2, 0.4); music.add(lead(N(n + root, 3), BEAT * s), T(b, beat), 0.12, 0.65)
            for n in (0, 3, 7): music.add(choir(N(root + n, 3), BAR * 1.95), T(b), 0.12)
        else:
            for i in range(16): music.add(lead(N(root + (0, 3, 7, 12)[i % 4], 3), BEAT / 2 * 0.7), T(b, i / 2), 0.06, 0.2 + 0.6 * (i % 2))
        if level == 3:
            for i in range(16): drums.add(taiko(1.1), T(b, i / 2), 0.4, 0.3 + 0.4 * (i % 2))
            fx.add(siren(BAR * 2, 600, 1200, 0.75), T(b), 0.07, 0.25)


hit(T(3), 1.3); fight(3, 14, 0, 1)
fx.add(riser(BAR), T(16), 0.4); hit(T(17), 1.2); fight(17, 10, 0, 2)
# ---- 40.5: two bars of threat, then the boss ----
hit(T(27), 1.0, 1)
for i in range(8): drums.add(taiko(1.6), T(27, i), 0.7 + 0.04 * i)
music.add(braam(N(1, 1), BAR * 1.9), T(27), 0.6); fx.add(riser(BAR * 2), T(27), 0.6)
hit(T(29), 1.5)
for b in range(29, 33):   # half as fast, twice as heavy
    for beat, n in ((0, 0), (1.5, 1), (2.5, 0), (3, 6 if b % 2 else 3)):
        for side in (0.1, 0.9): music.add(guitar(N(n, 1), BEAT * 1.2, False), T(b, beat), 0.45, side)
        music.add(braam(N(n, 1), BEAT * 1.3), T(b, beat), 0.3)
    drums.add(kick(), T(b), 1.1); drums.add(boom(1.2), T(b), 0.7); drums.add(snare(0.4), T(b, 2), 1.1); drums.add(taiko(1.7), T(b, 2), 0.8); drums.add(kick(), T(b, 3.5), 0.9)
    for n in (0, 3, 7): music.add(choir(N(n, 2), BAR * 0.95), T(b), 0.16)
t = T(32)
while t < T(33) - 0.03:
    k = (t - T(32)) / BAR; drums.add(snare(0.15), t, 0.3 + 0.5 * k); t += 1 / (8 + 24 * k)
hit(T(33), 1.4); fight(33, 10, 2, 3)
hit(T(43), 1.6)
for n in (0, 7, 12, 16): music.add(brass(N(n, 1), 2.4), T(43), 0.25)

hall(music, 0.18, 1.8); hall(drums, 0.1, 1.2); hall(fx, 0.2, 1.8)
sides = [music.sides[k] * 0.9 + drums.sides[k] + fx.sides[k] * 0.8 for k in range(2)]
c, f = int(T(3) * R), int(0.02 * R); q = int(0.18 * R)   # a breath of nothing before the attack
for s in sides:
    s[c - q - f:c - q] *= np.linspace(1, 0, f); s[c - q:c - 30] = 0
    s[-int(1.5 * R):] *= np.linspace(1, 0, int(1.5 * R)) ** 2
peak = max(np.abs(s).max() for s in sides)
save("zombies", *[s / peak for s in sides], drive=1.8)
print("zombies.mp3", L, "s")
