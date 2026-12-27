"""The music of the escalation level (frontend/src/stream/EscalationShow.jsx), all calculated here, so nobody else has rights to it.
    python tools/stream-sounds/escalation.py [stages]     (needs numpy, scipy and ffmpeg) -> frontend/public/audio/stream/escalation-1.mp3 ... -10.mp3
150 BPM, one bar = 1.6 s. Every stage has its own piece: always the same tune, but from stage to stage a harder kick and more around it.
BARS and INTRO must be the same in escalation-scene.js, BARS also in backend/app/twitch_bot_escalation.py.
Stage 10 in bars: 0 countdown, 6 DROP, 14 the names (quiet), 18 it builds up, 22 second drop, 30 short roll, 32 everything at once, 42 silence and thanks, 46 over.
"""
import sys

import numpy as np

from battle import Mix, braam, brass, choir, crash, hall, kick, shape, snare, taiko, voices
from beats import BAR, BEAT, boom, chime, hat, hz, lead, riser, sawbass, siren, stab, triad
from make import R, band, noise, save, sweep, time

BARS = {1: 5, 2: 6, 3: 7, 4: 9, 5: 10, 6: 12, 7: 13, 8: 15, 9: 18, 10: 46}
INTRO = {1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 2, 8: 2, 9: 3, 10: 6}
PROG = [("D", "minor"), ("Bb", "major"), ("F", "major"), ("C", "major")]
TUNE = [["D5", "D5", "F5", "A5", "A5", "G5", "F5", "G5"], ["F5", "F5", "D5", "F5", "Bb5", "A5", "G5", "F5"],
        ["A5", "A5", "C6", "A5", "F5", "G5", "A5", "C6"], ["G5", "G5", "E5", "G5", "C6", "Bb5", "A5", "E5"]]
T = lambda bar, beat=0: bar * BAR + beat * BEAT


def fat(hard):
    """The kick: from a round club kick (0) to a distorted one that fills the whole beat (1)."""
    s = 0.26 + 0.12 * hard
    t = time(s)
    body = np.sin(2 * np.pi * np.cumsum(46 + 210 * np.exp(-t * 34) + 60 * np.exp(-t * 9)) / R)
    body = np.tanh(body * (1.6 + 9 * hard)) * np.minimum(1, (s - t) / 0.05) * np.exp(-t * (5.5 - 4 * hard))
    click = band(noise(0.02), "highpass", 2500) * np.exp(-time(0.02) * 300) * 0.5
    body[:len(click)] += click
    return body


def clap():
    x = band(noise(0.22), "bandpass", (900, 5200))
    t = time(0.22)
    return x * (np.exp(-t * 26) + sum(np.exp(-np.abs(t - d) * 900) for d in (0.0, 0.011, 0.023))) * 0.8


def supersaw(f, s):
    x = voices(f, s + 0.08, 7, 0.013, 0.003) + 0.5 * voices(f * 2, s + 0.08, 5, 0.012)
    return band(x, "highpass", 350) * shape(s + 0.08, 0.004, 0.07)


def duck(mix, start, bars, deep):
    """The music makes room for every kick; that is what makes it pump."""
    t = np.arange(len(mix.sides[0])) / R
    on = (t >= start) & (t < start + bars * BAR)
    gain = np.where(on, 1 - deep * np.exp(-((t - start) % BEAT) * 11), 1)
    for side in mix.sides:
        side *= gain


class Piece:
    def __init__(self, bars):
        self.s = bars * BAR
        self.music, self.drums, self.fx = Mix(self.s), Mix(self.s), Mix(self.s)

    def roll(self, start, bars, loud=0.6):
        t, end = T(start), T(start + bars) - 0.06
        while t < end:
            k = (t - T(start)) / (bars * BAR)
            self.drums.add(snare(0.16), t, loud * (0.2 + 0.8 * k * k), 0.5 + 0.12 * np.sin(t * 40)); t += BEAT / (1 if k < 0.35 else 2 if k < 0.6 else 4 if k < 0.85 else 8)
        self.fx.add(riser(bars * BAR), T(start), loud * 0.9)

    def hit(self, bar, g=1.0, up=0):
        self.drums.add(boom(2.2), T(bar), g); self.drums.add(crash(2.8), T(bar), 0.45 * g, 0.3); self.drums.add(crash(2.8), T(bar) + 0.01, 0.45 * g, 0.7)
        if g > 0.7:
            for f in triad("D", "minor", 2, up): self.music.add(braam(f, 2), T(bar), 0.22 * g)

    def groove(self, start, bars, l, up=0):
        """l: 1 to 10."""
        hard = min(1, max(0, (l - 2) / 7))
        for b in range(start, start + bars):
            root, kind = PROG[(b - start) % 4]
            low = hz(root + "1", up)
            while low > 70: low /= 2
            last = b == start + bars - 1
            for i in range(4):
                self.drums.add(fat(hard), T(b, i), 0.75 + 0.35 * hard)
                if l >= 2 and i % 2: self.drums.add(clap(), T(b, i), 0.35 + 0.35 * hard, 0.45)
                if l >= 7: self.drums.add(taiko(1.1), T(b, i), 0.25 + 0.2 * hard)
            for i in range(8 if l < 5 else 16):
                step = BEAT / (2 if l < 5 else 4)
                self.drums.add(hat(0.05 if i % 2 else 0.03), T(b) + i * step, 0.3 if i % 2 else 0.14, 0.3 + 0.4 * (i % 2))
            if l >= 9 and last:
                for i in range(8): self.drums.add(fat(1), T(b, 2 + i / 4), 0.8)   # the kick rattles into the next part
            for i in range(16):   # bass between the kicks
                if l >= 2 and (i % 4 == 2 if l < 4 else i % 4 != 0): self.music.add(sawbass(low * 2, BEAT / 4 * (1.6 if l < 4 else 0.9)), T(b, i / 4), 0.3 + 0.25 * hard)
            notes = TUNE[(b - start) % 4]
            for i, note in enumerate(notes):
                f = hz(note, up)
                if l <= 3: self.music.add(chime(f, 0.9), T(b, i / 2), 0.2 + 0.04 * l, 0.3 + 0.4 * (i % 2))
                else: self.music.add(supersaw(f, BEAT / 2 * 0.85) if l >= 6 else lead(f, BEAT / 2 * 0.85), T(b, i / 2), 0.13 + 0.016 * l, 0.42 + 0.16 * (i % 2))
                if l >= 8: self.music.add(supersaw(f * 2, BEAT / 2 * 0.6), T(b, i / 2), 0.05, 0.75 - 0.5 * (i % 2))
            if l >= 3:
                for beat in (0.5, 1.5, 2.5, 3.5) if l < 6 else (0, 0.75, 1.5, 2.5, 3.25):   # chords
                    for f in triad(root, kind, 4, up): self.music.add(supersaw(f, BEAT * 0.4), T(b, beat), 0.05 + 0.006 * l, 0.5)
            if l >= 5:
                for f in triad(root, kind, 3, up): self.music.add(brass(f, BEAT * 0.5), T(b), 0.05 + 0.012 * l)
            if l >= 7:
                for f in triad(root, kind, 4, up): self.music.add(choir(f, BAR * 0.95), T(b), 0.04 * (l - 6))
            if l >= 9:
                self.fx.add(siren(BAR, 700, 1500, 0.4), T(b), 0.1, 0.2 + 0.6 * (b % 2))
            if l >= 4 and (b - start) % 4 == 0: self.drums.add(crash(2.2), T(b), 0.25 + 0.03 * l)

    def finish(self, name, silent=()):
        hall(self.music, 0.2, 1.8); hall(self.drums, 0.07, 1.0); hall(self.fx, 0.18, 1.6)
        sides = [self.music.sides[k] * 0.85 + self.drums.sides[k] * 1.1 + self.fx.sides[k] * 0.7 for k in range(2)]
        f = int(0.015 * R)
        for a, b in silent:
            a, b = int(a * R), int(b * R)
            for s in sides: s[a - f:a] *= np.linspace(1, 0, f); s[a:b] = 0
        return name, sides


def stage(l):
    p, bars, intro = Piece(BARS[l]), BARS[l], INTRO[l]
    main = bars - intro - 1
    p.fx.add(riser(intro * BAR, 200, 3000 + l * 500), 0, 0.25 + 0.05 * l)
    if l >= 4: p.roll(0, intro, 0.25 + 0.05 * l)
    if l >= 6: p.fx.add(siren(intro * BAR), 0, 0.05 * (l - 4), 0.4)
    for i in range(intro * 4): p.music.add(chime(hz("D5", (i % 4) * 3), 0.6), T(0, i), 0.15) if l < 4 else p.drums.add(taiko(1.1), T(0, i), 0.1 * l)
    p.hit(intro, 0.25 + 0.1 * l)
    half = main // 2 if l >= 6 else main
    p.groove(intro, half, l)
    if main > half:   # from the middle on one step higher
        p.hit(intro + half, 0.1 * l, 2); p.groove(intro + half, main - half, l, 2)
    duck(p.music, T(intro), main, 0.35 + 0.05 * l)
    end, up = bars - 1, 2 if main > half else 0   # one last chord that rings out
    p.hit(end, 0.3 + 0.09 * l, up)
    for f in triad("D", "minor" if l < 4 else "major", 4, up): p.music.add(supersaw(f, 0.5) if l >= 4 else chime(f, 1.4), T(end), 0.18)
    return p.finish(f"escalation-{l}", [(T(intro) - 0.12, T(intro) - 0.002)] if l >= 5 else [])


def final():
    p = Piece(46)
    p.fx.add(siren(T(2)), 0, 0.5, 0.35); p.fx.add(siren(T(2), 450, 950), 0.2, 0.4, 0.65)
    for i in range(8): p.drums.add(taiko(1.4), T(0, i), 0.9)
    p.roll(2, 4, 0.8)
    for i, bar in enumerate((3, 4, 5)):   # 3 - 2 - 1
        p.drums.add(boom(1.4), T(bar), 0.9); p.music.add(stab(hz("D3", i * 2), BEAT * 1.5), T(bar), 0.5); p.music.add(stab(hz("A3", i * 2), BEAT * 1.5), T(bar), 0.4)
    p.hit(6, 1.3); p.groove(6, 8, 9)
    p.hit(14, 0.8)   # the names: one chord per bar, claps and a heart that beats
    for b in range(14, 18):
        root, kind = PROG[(b - 14) % 4]
        for f in triad(root, kind, 3) + triad(root, kind, 4): p.music.add(choir(f, BAR), T(b), 0.16)
        for i, note in enumerate(TUNE[(b - 14) % 4]): p.music.add(chime(hz(note), 1.4), T(b, i / 2), 0.24, 0.3 + 0.4 * (i % 2))
        for i in (0, 2): p.drums.add(boom(0.9), T(b, i), 0.5); p.drums.add(clap(), T(b, i + 1), 0.4)
    for b in range(18, 22):
        root, kind = PROG[(b - 18) % 4]
        for i in range(8):
            for f in triad(root, kind, 4, (b - 18)): p.music.add(supersaw(f, BEAT / 2 * 0.6), T(b, i / 2), 0.05 + 0.02 * (b - 18))
        for i in range(4): p.drums.add(fat(0.2 * (b - 17)), T(b, i), 0.4 + 0.12 * (b - 18))
    p.roll(18, 4, 0.8)
    p.hit(22, 1.3, 2); p.groove(22, 8, 9, 2)
    p.roll(30, 2, 1.0); p.fx.add(siren(T(2), 600, 1800, 0.4), T(30), 0.4)
    for i in range(16): p.drums.add(fat(1), T(30, i / 2), 0.7)
    p.hit(32, 1.5, 5); p.groove(32, 10, 10, 5)
    for b in range(32, 42):   # twice as many kicks at the very end
        if b >= 38:
            for i in range(4): p.drums.add(fat(1), T(b, i + 0.5), 0.7)
        p.drums.add(crash(1.8), T(b, 2), 0.3, 0.2 + 0.6 * (b % 2))
    for start, bars in ((6, 8), (22, 8), (32, 10)): duck(p.music, T(start), bars, 0.8)
    for i, n in enumerate("D5 F#5 A5 D6".split()): p.music.add(chime(hz(n)), T(42, 1) + i * 0.22, 0.4, 0.3 + 0.13 * i)
    for f in triad("D", "major", 3) + triad("D", "major", 4): p.music.add(choir(f, 4.8), T(42, 1) + 0.3, 0.13)
    for i, n in enumerate("A5 F#5 D5".split()): p.music.add(chime(hz(n), 3), T(43, 1) + i * 0.4, 0.3)
    return p.finish("escalation-10", [(T(6) - 0.4, T(6) - 0.002), (T(22) - 0.2, T(22) - 0.002), (T(32) - 0.2, T(32) - 0.002), (T(42), T(42, 1))])


if __name__ == "__main__":
    for l in map(int, sys.argv[1:] or range(1, 11)):
        name, sides = final() if l == 10 else stage(l)
        fade = int(1.0 * R)
        for s in sides: s[-fade:] *= np.linspace(1, 0, fade)
        peak = max(np.abs(s).max() for s in sides)
        loud = [s / peak * (0.5 + 0.05 * l) for s in sides]
        save(name, *loud, drive=0.8 + 0.14 * l)
        x = sum(sides) / 2 / peak; print(name, BARS[l] * BAR, "s, loudness", round(float(np.sqrt(np.mean(np.tanh(x * (0.8 + 0.14 * l)) ** 2))), 3), flush=True)
