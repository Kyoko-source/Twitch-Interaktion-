"""Audio for the brutal-mode yard (5.9.0): station, passing trains, Ferris wheel.

Writes games/kinderparadies/assets/yard-v590/:
  train-roll.ogg     seamless loop: rumble, wind and the double clack of the
                     bogies over rail joints, played from the front, middle and
                     rear of every passing train
  train-horn.ogg     two-tone warning horn before the train runs through
  train-brake.ogg    squealing brakes and air release (anomaly: the train stops)
  station-chime.ogg  three-tone platform gong before each run-through
  wheel-hum.ogg      seamless loop: drive motor, gear whine, slow metal creaks
  fair-organ.ogg     seamless loop: a slow, detuned music-box waltz from the
                     wheel's loudspeakers, wobbling like an old tape
Everything is synthesised here (numpy + ffmpeg). No third-party audio.
Run: python tools/make-after-play-yard-audio-v590.py
"""
import hashlib
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'games/kinderparadies/assets/yard-v590'
OUT.mkdir(parents=True, exist_ok=True)
FF = shutil.which('ffmpeg')
assert FF
RATE = 32000
rng = np.random.default_rng(590)
report = {}


def band(x, low, high, order=8):
    # Circular FFT filter: a periodic input stays periodic, so loops stay seamless.
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    resp = 1. / np.sqrt(1 + (f / high) ** order)
    if low > 0:
        resp = resp * (f * f / (f * f + low * low))
    return np.fft.irfft(np.fft.rfft(x) * resp, len(x))


def colored(n, slope):
    # Periodic noise with a 1/f^slope power spectrum.
    spec = np.fft.rfft(rng.normal(0, 1, n))
    f = np.fft.rfftfreq(n, 1 / RATE)
    f[0] = f[1]
    x = np.fft.irfft(spec / f ** (slope / 2), n)
    return x / np.max(np.abs(x))


def place(dst, src, at, gain, wrap=True):
    start = int(round(at * RATE))
    idx = (start + np.arange(len(src)))
    if wrap:
        idx %= len(dst)
        np.add.at(dst, idx, src * gain)
    else:
        keep = idx < len(dst)
        dst[idx[keep]] += src[keep] * gain


def circular_tail(x, taps):
    out = x.copy()
    for delay, gain, damp in taps:
        s = np.roll(x, int(round(delay * RATE)))
        if damp:
            s = band(s, 0, damp)
        out += s * gain
    return out


def write(name, x, peak_db, loop=False, edge=.02):
    x = band(x, 22, 13000)
    if not loop:
        fade = min(len(x) // 4, round(edge * RATE))
        x[:fade] *= np.linspace(0, 1, fade)
        x[-fade:] *= np.linspace(1, 0, fade)
    x = x * 10 ** (peak_db / 20) / max(1e-4, np.max(np.abs(x)))
    path = OUT / (name + '.ogg')
    subprocess.run([FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                    '-c:a', 'libvorbis', '-q:a', '5', str(path)], input=x.astype('<f4').tobytes(), check=True)
    report[name] = {'seconds': round(len(x) / RATE, 3), 'peak_dbfs': peak_db, 'loop': loop,
                    'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}


def clack(strength, bright):
    # A wheel hitting a rail joint: a hard transient plus a short steel ring.
    n = int(.16 * RATE)
    t = np.arange(n) / RATE
    hit = rng.normal(0, 1, n) * np.exp(-t * 90)
    ring = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t * d) * a
               for f, d, a in [(bright, 38, .5), (bright * 2.37, 55, .3), (bright * 3.9, 70, .18), (95, 25, .9)])
    return (band(hit, 120, 5200, 4) * 1.4 + ring) * strength


# ---------------------------------------------------------------- train roll
JOINT = .82                       # 18 m rail sections at ~22 m/s
L = JOINT * 8
n = round(L * RATE)
t = np.arange(n) / RATE
roll = colored(n, 2.0) * .9 + band(colored(n, 1.0), 60, 400) * .5
roll *= 1 + .25 * np.sin(2 * np.pi * t / L * 8)          # the wheel-set beat
wind = band(rng.normal(0, 1, n), 500, 3500, 4) * .22
x = roll + wind
for k in range(8):
    base = k * JOINT
    for offset, gain in [(0., 1.), (.11, .85), (.41, .7), (.52, .6)]:
        place(x, clack(gain * rng.uniform(.8, 1.1), rng.uniform(680, 820)), base + offset, .55)
# Occasional flange squeal.
sq = np.sin(2 * np.pi * (2950 + 40 * np.sin(2 * np.pi * t / L * 2)) * t) * np.clip(np.sin(2 * np.pi * t / L * 2), 0, 1) ** 6
x += sq * .05
write('train-roll', circular_tail(x, [(.031, .25, 2500), (.067, .15, 1800)]), -2.5, loop=True)

# ---------------------------------------------------------------- horn
L = 1.6
n = round(L * RATE)
t = np.arange(n) / RATE
env = np.clip(t / .06, 0, 1) * np.clip((L - t) / .25, 0, 1)
horn = np.zeros(n)
for f0, start, stop in [(311., 0., .72), (370., .62, 1.6)]:
    on = np.clip((t - start) / .04, 0, 1) * np.clip((stop - t) / .08, 0, 1)
    vib = 1 + .004 * np.sin(2 * np.pi * 5.5 * t)
    tone = sum(np.sign(np.sin(2 * np.pi * f0 * h * vib * t)) * .9 ** h / h ** .6 for h in range(1, 7))
    horn += band(tone, 180, 3200, 4) * on
horn = np.tanh(horn * 1.6) * env
write('train-horn', circular_tail(horn, [(.09, .25, 2200), (.21, .15, 1400), (.38, .08, 900)]), -1.5, edge=.04)

# ---------------------------------------------------------------- brakes
L = 7.0
n = round(L * RATE)
t = np.arange(n) / RATE
squeal = np.zeros(n)
for f0, a in [(2380., .5), (3140., .35), (1720., .25)]:
    wob = np.cumsum(2 * np.pi * (f0 + 35 * np.sin(2 * np.pi * 1.7 * t) + 20 * rng.normal(0, 1, n).cumsum() / RATE ** .5) / RATE)
    squeal += np.sin(wob) * a
squeal *= np.clip(t / .5, 0, 1) * np.clip((4.6 - t) / .5, 0, 1)
rumble = colored(n, 2.0) * np.clip((4.8 - t) / 4.8, 0, 1) * .8
air = band(rng.normal(0, 1, n), 1800, 9000, 4) * np.exp(-np.clip(t - 5.1, 0, None) * 2.2) * (t > 5.1) * .6
write('train-brake', squeal * .45 + rumble + air, -3.)

# ---------------------------------------------------------------- station gong
L = 3.4
n = round(L * RATE)
t = np.arange(n) / RATE
gong = np.zeros(n)
for i, f0 in enumerate([784., 659.3, 523.3]):
    s = np.clip(t - i * .42, 0, None)
    on = (t >= i * .42)
    gong += on * sum(np.sin(2 * np.pi * f0 * r * s) * np.exp(-s * d) * a for r, d, a in [(1, 1.6, 1.), (2.01, 3., .3), (3.02, 5., .12)])
write('station-chime', circular_tail(gong, [(.13, .3, 3000), (.29, .2, 2000)]), -4.)

# ---------------------------------------------------------------- wheel hum
L = 9.6
n = round(L * RATE)
t = np.arange(n) / RATE
cycles = lambda f: np.round(f * L) / L       # keep every partial periodic
hum = sum(np.sin(2 * np.pi * cycles(f) * t) * a for f, a in [(50, .5), (100, .7), (150, .25), (300, .12)])
whine = np.sin(2 * np.pi * cycles(410) * t + 2 * np.sin(2 * np.pi * cycles(.625) * t)) * .12
grind = band(rng.normal(0, 1, n), 200, 1400, 4) * .18 * (1 + .5 * np.sin(2 * np.pi * t / L * 4))
x = hum + whine + grind
for at in [1.3, 4.9, 7.7]:
    m = int(.9 * RATE)
    s = np.arange(m) / RATE
    f = 140 + 90 * s + rng.uniform(-20, 20)
    creak = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.sign(np.sin(2 * np.pi * 23 * s)) * np.sin(np.pi * s / .9) ** 2
    place(x, band(creak, 120, 2400, 4), at, .35)
write('wheel-hum', circular_tail(x, [(.05, .2, 1500)]), -6., loop=True)

# ---------------------------------------------------------------- fair organ
BPM = 84
beat = 60 / BPM
# A minor waltz, eight bars of three beats, played twice with a variation.
melody = [
    ('E5', 2), ('A5', 1), ('C6', 2), ('B5', 1), ('A5', 3), ('E5', 3),
    ('F5', 2), ('A5', 1), ('D6', 2), ('C6', 1), ('B5', 3), ('G#5', 3),
    ('E5', 2), ('A5', 1), ('C6', 2), ('E6', 1), ('D6', 2), ('C6', 1), ('B5', 3),
    ('A5', 2), ('G#5', 1), ('B5', 2), ('A5', 1), ('A5', 6),
]
bass = ['A3', 'A3', 'D3', 'E3', 'A3', 'F3', 'E3', 'A3']
NOTES = {'C': -9, 'C#': -8, 'D': -7, 'D#': -6, 'E': -5, 'F': -4, 'F#': -3, 'G': -2, 'G#': -1, 'A': 0, 'A#': 1, 'B': 2}


def hz(name):
    return 440. * 2 ** ((NOTES[name[:-1]] + 12 * (int(name[-1]) - 4)) / 12)


bars = 8
L = bars * 3 * beat * 2
n = round(L * RATE)
t = np.arange(n) / RATE
tape = 1 + .006 * np.sin(2 * np.pi * t / L * 9) + .003 * np.sin(2 * np.pi * t / L * 23)
phase_t = np.cumsum(tape) / RATE           # warbling playback clock
x = np.zeros(n)


def tine(f, dur, amp):
    m = int(min(dur + 1.6, 3.5) * RATE)
    s = np.arange(m) / RATE
    detune = 1 + rng.uniform(-.004, .004)
    v = sum(np.sin(2 * np.pi * f * detune * r * s) * np.exp(-s * d) * a for r, d, a in [(1, 2.2, 1.), (3.98, 7., .35), (6.9, 11., .12)])
    return v * amp * np.clip(s / .004, 0, 1)


for rep in range(2):
    cursor = rep * bars * 3 * beat
    for name, beats in melody:
        place(x, tine(hz(name), beats * beat, .55 if rep == 0 else .5), cursor, 1.)
        if rep == 1 and beats >= 2:      # the second pass gains a lower ghost voice
            place(x, tine(hz(name) / 2, beats * beat, .22), cursor + .02, 1.)
        cursor += beats * beat
    for bar, root in enumerate(bass):
        at = rep * bars * 3 * beat + bar * 3 * beat
        place(x, tine(hz(root), beat, .45), at, 1.)
        for k in (1, 2):
            third = hz(root) * (1.19 if root in ('A3', 'D3', 'E3') else 1.26)
            place(x, tine(third * 2, beat, .18) + tine(hz(root) * 3, beat, .14), at + k * beat, 1.)
# Read the score back through the wobbling tape clock.
x = np.interp((phase_t * RATE) % n, np.arange(n), x, period=n)
hiss = band(rng.normal(0, 1, n), 2000, 9000, 4) * .025
write('fair-organ', circular_tail(x, [(.11, .3, 2600), (.23, .22, 1900), (.41, .14, 1200)]) + hiss, -7., loop=True)

(OUT / 'audio-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
print(json.dumps(report, indent=1))
