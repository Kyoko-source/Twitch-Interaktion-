"""Makes the loud sounds of the chicken hunter and the ion beam: frontend/public/audio/stream/*.mp3
    python tools/stream-sounds/make.py      (needs numpy, scipy and ffmpeg)
m1-garand.ogg is a real recording, public domain: commons.wikimedia.org, "Manic Digger - M1GarandGun-SoundBible.com-1519788442.ogg".
polizei-*.ogg are spoken by the bot's own voice (Piper, Thorsten). Everything else is calculated here.
    python tools/stream-sounds/make.py heli sek      makes only these
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

R = 48000
HERE, OUT = Path(__file__).parent, Path(__file__).parents[2] / "frontend/public/audio/stream"
rng = np.random.default_rng(7)
time = lambda s: np.arange(int(s * R)) / R
band = lambda x, kind, f: sosfilt(butter(2, f, kind, fs=R, output="sos"), x)
noise = lambda s: rng.standard_normal(int(s * R))


def put(base, part, at=0.0, gain=1.0):
    start = int(at * R)
    base[start:start + len(part)] += part[:max(0, len(base) - start)] * gain


def sweep(f0, f1, s, shape=np.sin):
    f = f0 * (f1 / f0) ** (time(s) / s)
    return shape(2 * np.pi * np.cumsum(f) / R)


saw = lambda p: 2 * ((p / (2 * np.pi)) % 1) - 1


def outside(s, dark):
    """Echo of an open field: a few far walls, then a long soft tail."""
    tail = band(noise(s), "lowpass", dark) * np.exp(-time(s) * 2.4)
    tail *= np.minimum(1, time(s) / 0.05)
    tail /= np.sqrt(np.sum(tail ** 2))
    for at, loud in ((0.19, 0.5), (0.34, 0.38), (0.58, 0.28), (0.93, 0.18)):
        put(tail, band(noise(0.05), "lowpass", dark) * np.exp(-time(0.05) * 60) * 0.03, at, loud)
    return tail


def save(name, left, right, drive=1.0):
    both = np.stack([left, right])
    both = np.tanh(both / np.abs(both).max() * drive)
    fade = int(0.08 * R)
    both[:, -fade:] *= np.linspace(1, 0, fade)
    both *= 0.97 / np.abs(both).max()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(R), "-ac", "2", "-i", "-", "-b:a", "192k", str(OUT / f"{name}.mp3")],
                   input=both.T.astype("<f4").tobytes(), check=True)


def record(name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(HERE / name), "-ac", "1", "-ar", str(R), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


def shot():
    gun = record("m1-garand.ogg")
    deep = np.interp(np.arange(0, len(gun) - 1, 0.62), np.arange(len(gun)), gun)   # the same shot from a far bigger rifle
    dry = np.zeros(int(3.4 * R))
    put(dry, gun); put(dry, band(deep, "lowpass", 2200), 0, 0.8)
    put(dry, sweep(105, 36, 0.5) * np.exp(-time(0.5) * 9), 0.004, 0.6)
    put(dry, band(noise(0.02), "highpass", 2500) * np.exp(-time(0.02) * 260), 0.002, 0.4)
    sides = [np.tanh(dry * 2.2) + fftconvolve(dry, outside(2.8, 2600))[:len(dry)] * 0.55 for _ in range(2)]
    save("shot", *sides, drive=1.7)


def charge():
    t, s = time(1.4), 1.4
    grow = (t / s) ** 1.6
    hum = sum(sweep(70 * d, 620 * d, s, saw) for d in (1, 1.008, 1.5)) / 3
    sides = []
    for k in (0, 1):
        pulse = 0.6 + 0.4 * np.sin(2 * np.pi * np.cumsum(6 + 34 * t / s) / R + k)
        air = band(noise(s), "bandpass", (900, 5000)) * grow ** 2
        sides.append((band(hum, "lowpass", 3200) * 0.8 + sweep(320, 2900, s) * 0.35 + air * 0.35) * grow * pulse)
    save("charge", *sides, drive=1.5)


def ion():
    s, hold = 4.0, 2.15
    t = time(s)
    on = np.minimum(1, t / 0.02) * np.where(t < hold, 1, np.exp(-(t - hold) * 5))
    drop = np.where(t < hold, 1, np.exp(-(t - hold) * 1.6))   # falls in pitch when the beam goes out
    sides = []
    for k in (0, 1):
        phase = lambda f: 2 * np.pi * np.cumsum(f * drop * (1 + 0.012 * np.sin(2 * np.pi * 23 * t + k))) / R
        roar = sum(saw(phase(f)) for f in (55, 55.6, 110.4, 164.2)) / 4
        glow = sum(np.sin(phase(f) + 2.5 * np.sin(phase(f * 0.501))) for f in (440, 663, 1325)) / 3
        wind = band(noise(s), "bandpass", (180, 2600)) * 0.5 + band(noise(s), "highpass", 4500) * 0.14
        spark = np.zeros(len(t))
        for at in rng.uniform(0, hold, 90):
            put(spark, band(noise(0.03), "highpass", 1800) * np.exp(-time(0.03) * 150), at, rng.uniform(0.2, 0.8))
        x = (band(roar, "lowpass", 2400) * 0.9 + glow * 0.32 + wind * 0.75 + spark * 0.5) * on * (0.88 + 0.12 * np.sin(2 * np.pi * 11 * t + k))
        put(x, sweep(150, 28, 1.1) * np.exp(-time(1.1) * 3.2), 0, 1.5)                                  # it hits
        put(x, band(noise(0.7), "lowpass", 900) * np.exp(-time(0.7) * 6), 0, 1.3)
        put(x, band(noise(1.5), "lowpass", 500) * np.exp(-time(1.5) * 3), hold, 0.6)
        sides.append(x + fftconvolve(x, outside(1.6, 3000))[:len(x)] * 0.25)
    save("ion", *sides, drive=2.0)


def shield():
    s = 1.3
    t = time(s)
    sides = []
    for k in (0, 1):
        ring = sum(np.sin(2 * np.pi * f * (1 + k * 0.003) * t + 1.2 * np.sin(2 * np.pi * 7 * t)) * np.exp(-t * d) for f, d in ((620, 4), (933, 5), (1512, 6), (2450, 9)))
        x = ring * 0.3 + sweep(2600, 260, s) * np.exp(-t * 7) * 0.5
        put(x, band(noise(0.06), "highpass", 2000) * np.exp(-time(0.06) * 70), 0, 0.5)
        put(x, sweep(180, 60, 0.3) * np.exp(-time(0.3) * 10), 0, 0.8)
        sides.append(x)
    save("shield", *sides, drive=1.3)


def cannon():
    s = 4.2
    dry = np.zeros(int(s * R))
    put(dry, band(noise(0.03), "highpass", 1500) * np.exp(-time(0.03) * 160), 0, 1.0)                 # crack of the gun
    put(dry, sweep(130, 24, 1.0) * np.exp(-time(1.0) * 4.5), 0, 2.2)
    put(dry, band(noise(0.9), "lowpass", 1400) * np.exp(-time(0.9) * 7), 0, 1.4)
    put(dry, sweep(95, 20, 1.6) * np.exp(-time(1.6) * 2.6), 0.16, 2.4)                                # and the hit
    put(dry, band(noise(2.2), "lowpass", 700) * np.exp(-time(2.2) * 2.4), 0.16, 2.2)
    for at in rng.uniform(0.5, 2.4, 40):                                                              # dirt comes down
        put(dry, band(noise(0.05), "bandpass", (300, 2500)) * np.exp(-time(0.05) * 90), at, rng.uniform(0.1, 0.45) * (2.8 - at) / 2.3)
    sides = [np.tanh(dry * 1.5) + fftconvolve(dry, outside(3.2, 1800))[:len(dry)] * 0.5 for _ in range(2)]
    save("cannon", *sides, drive=2.2)


def nuke():
    s = 6.5
    sides = []
    for _ in range(2):
        dry = np.zeros(int(s * R))
        put(dry, band(noise(0.05), "highpass", 1200) * np.exp(-time(0.05) * 90), 0, 1.4)                   # crack
        put(dry, sweep(170, 18, 2.4) * np.exp(-time(2.4) * 1.7), 0, 3.0)                                   # the big blow
        put(dry, band(noise(1.6), "lowpass", 1800) * np.exp(-time(1.6) * 4), 0, 2.0)
        put(dry, band(noise(5.5), "lowpass", 320) * np.exp(-time(5.5) * 0.75), 0.1, 3.2)                   # rumbles on
        for at in np.sort(rng.exponential(0.9, 110)):                                                      # everything that comes down is wet
            if at < s - 0.6:
                d, f = rng.uniform(0.05, 0.16), rng.uniform(250, 900)
                put(dry, band(noise(d), "bandpass", (f, f * 2.4)) * np.exp(-time(d) * 30), at + 0.25, rng.uniform(0.3, 1.3) * np.exp(-at * 0.45))
        sides.append(np.tanh(dry * 1.6) + fftconvolve(dry, outside(4.5, 1200))[:len(dry)] * 0.5)
    save("nuke", *sides, drive=2.4)


def heli():
    """From left to right in 5 seconds (FLY in flock-swat.js), and its machine gun all the way."""
    s = 6.2
    t = time(s)
    near = np.exp(-((t - 2.5) / 1.7) ** 2) * 0.85 + 0.15
    near *= np.minimum(1, t / 0.3) * np.clip((s - t) / 1.2, 0, 1)
    chop = np.zeros(len(t))
    for at in np.arange(0, s - 0.2, 1 / 11.5):
        put(chop, band(noise(0.085), "lowpass", 420) * np.exp(-time(0.085) * 32), at, 3.2)
        put(chop, sweep(92, 38, 0.085) * np.exp(-time(0.085) * 22), at, 1.0)
    pitch = 1 - 0.07 * np.tanh((t - 2.5) * 1.5)   # Doppler
    whine = sum(np.sin(2 * np.pi * np.cumsum(f * pitch) / R) for f in (640, 967, 1290)) / 3
    motor = (chop + whine * 0.08 + band(noise(s), "bandpass", (200, 1800)) * 0.16) * near
    gun = record("m1-garand.ogg")
    start = int(np.argmax(np.abs(gun) > 0.1 * np.abs(gun).max()))
    one = gun[start:start + int(0.16 * R)] / np.abs(gun).max()
    one = one * np.exp(-time(0.16)[:len(one)] * 17)
    guns = np.zeros(len(t))
    for at in np.arange(0.45, 4.45, 0.068):
        put(guns, one, at + rng.uniform(0, 0.006), rng.uniform(0.8, 1.0))
        put(guns, sweep(140, 55, 0.06) * np.exp(-time(0.06) * 40), at, 0.5)
    right = np.clip(t / 5, 0, 1)
    sides = []
    for pan in (np.cos(right * np.pi / 2), np.sin(right * np.pi / 2)):
        dry = motor * (0.45 + 0.55 * pan) + guns * (0.4 + 0.6 * pan) * 1.25
        sides.append(dry + fftconvolve(dry, outside(1.6, 2400))[:len(dry)] * 0.3)
    save("heli", *sides, drive=1.6)


def sek():
    """Forty officers shout the same thing, some of them through a megaphone, and boots."""
    s = 4.6
    voices = [record(f"polizei-{i}.ogg") for i in range(3)]
    voices = [v / np.abs(v).max() for v in voices]
    sides = [np.zeros(int(s * R)) for _ in range(2)]

    def shout(v, at, fast, pan, loud, horn=False):
        v = np.interp(np.arange(0, len(v) - 1, fast), np.arange(len(v)), v)
        v = np.tanh(band(v, "highpass", 260) * (9 if horn else 4))
        v = band(v, "bandpass", (500, 3400)) * 1.3 if horn else v
        put(sides[0], v, at, loud * np.cos(pan * np.pi / 2)); put(sides[1], v, at, loud * np.sin(pan * np.pi / 2))

    for start in (0.12, 1.95):   # everybody twice
        shout(voices[0], start, 1.12, 0.5, 0.95, horn=True)
        for n in range(15):
            shout(voices[0 if n % 3 else 2], start + rng.uniform(0, 0.16), rng.uniform(0.98, 1.3), n % 2 * 0.8 + 0.1, rng.uniform(0.1, 0.22))
    for at in rng.uniform(0, 2.1, 110):
        step = band(noise(0.06), "lowpass", 500) * np.exp(-time(0.06) * 70)
        for side in sides:
            put(side, step, at, rng.uniform(0.2, 0.9))
    sides = [x + fftconvolve(x, outside(1.2, 3000))[:len(x)] * 0.18 for x in sides]
    save("sek", *sides, drive=1.6)


def roar():
    """A chicken the size of a house: a cluck, far too deep, with a lot of air."""
    s = 2.6
    t = time(s)
    sides = []
    for k in (0, 1):
        f = np.interp(t, [0, 0.25, 0.7, 1.5, s], [95, 190, 235, 150, 52]) * (1 + 0.05 * np.sin(2 * np.pi * 27 * t + k) + 0.12 * band(noise(s), "lowpass", 40))
        phase = 2 * np.pi * np.cumsum(f) / R
        throat = sum(saw(phase * m) for m in (0.5, 1, 1.503, 2.01)) / 4
        air = band(noise(s), "bandpass", (300, 2600)) * (0.6 + 0.4 * np.sin(phase * 0.5))
        x = band(throat, "bandpass", (70, 2800)) + air * 0.45 + np.sin(phase * 0.25) * 0.5
        x *= np.minimum(1, t / 0.07) * np.interp(t, [0, 1.6, s], [1, 0.8, 0])
        sides.append(np.tanh(x * 2.4) + fftconvolve(x, outside(2.2, 1800))[:len(x)] * 0.4)
    save("roar", *sides, drive=2.0)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for make in (shot, charge, ion, shield, cannon, nuke, heli, sek, roar):
        if len(sys.argv) < 2 or make.__name__ in sys.argv[1:]:
            make()
