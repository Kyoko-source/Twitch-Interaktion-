"""After Play 6.0.0: the paramedic's face, alive and after the crash (needs PIL).

Painted on the credited scan texture's relief (Lee Perry-Smith, CC BY 3.0, via
the clown derivative), like the visitors' faces. Run before
model-after-play-paramedic-v600.py:
    python tools/paint-after-play-paramedic-v600.py
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'games/kinderparadies/assets'
OUT = ASSETS / 'ambulance-v600'
OUT.mkdir(parents=True, exist_ok=True)
SIZE = 1536


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fractal(rng, base, octaves=5):
    total = np.zeros((SIZE, SIZE), np.float32); amp = 1.
    for o in range(octaves):
        cells = base * 2 ** o
        layer = Image.fromarray((rng.random((cells, cells)) * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC)
        total += np.asarray(layer, np.float32) / 255 * amp; amp *= .55
    total -= total.min(); return total / total.max()


def blend(col, mask, colour, k=1.):
    m = (mask * k)[..., None]
    return col * (1 - m) + np.array(colour, np.float32) * m


def paint(dead):
    rng = np.random.default_rng(600 + dead)
    src = Image.open(ASSETS / 'detail-v310/clown-skin-albedo.png').convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)
    base = np.asarray(src, np.float32) / 255
    luma = base.mean(axis=2)
    soft = np.asarray(Image.fromarray((luma * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(20)), np.float32) / 255
    relief = ((luma / soft.clip(.05)) ** 1.6).clip(.55, 1.35)[..., None]
    axis = (np.arange(SIZE, dtype=np.float32) + .5) / SIZE
    u, v = np.meshgrid(axis, axis)
    n1, n2, pores = fractal(rng, 5), fractal(rng, 28), fractal(rng, 140, 2)
    tone = np.array((.70, .52, .42) if not dead else (.60, .55, .52), np.float32)
    col = tone * relief * (.9 + .16 * n1[..., None]) * (.96 + .08 * pores[..., None])
    # Warm cheeks, nose and ears; a little redness after a long night shift.
    for cu, cv, r, k in ((.36, .40, .07, .25), (.64, .40, .07, .25), (.5, .37, .035, .2)):
        flush = 1 - smooth(.2, 1., np.sqrt(((u - cu) / r) ** 2 + ((v - cv) / r) ** 2))
        col = blend(col, flush, (.72, .36, .32), k * (.25 if dead else 1))
    # Short dark stubble over jaw, chin and upper lip.
    jaw = smooth(.43, .48, v) * (1 - smooth(.60, .66, v)) * (1 - smooth(.20, .27, np.abs(u - .5)))
    lip_gap = 1 - smooth(.6, 1.1, np.sqrt(((u - .5) / .06) ** 2 + ((v - .468) / .02) ** 2))
    stubble = jaw * (1 - lip_gap) * smooth(.45, .85, fractal(rng, 260, 2))
    col = blend(col, stubble, (.22, .16, .13), .38)
    # Eyebrows: dark, slightly ragged.
    for cu, side in ((.424, -1), (.579, 1)):
        x = (u - cu) * side
        arch = .236 - .010 * np.cos(np.clip(x / .055, -1.4, 1.4))
        brow = (1 - smooth(.0, .011, np.abs(v - arch))) * (1 - smooth(.04, .065, np.abs(x + .005)))
        col = blend(col, brow * smooth(.25, .7, n2), (.10, .075, .06), .9)
        # Tired shadows under the eyes.
        under = 1 - smooth(.3, 1., np.sqrt(((u - cu) / .05) ** 2 + ((v - .302) / .02) ** 2))
        col = blend(col, under, (.38, .26, .26), .35 if not dead else .6)
    # Lips.
    lips = 1 - smooth(.55, 1.05, np.sqrt(((u - .5) / .045) ** 2 + ((v - .468) / .016) ** 2))
    col = blend(col, lips, (.55, .30, .28) if not dead else (.42, .34, .36), .6)
    if dead:
        # Grey-blue in the face, blood from a head wound over the right brow,
        # down the cheek and out of the nose and mouth.
        col = blend(col, smooth(.3, .8, n1), (.42, .45, .50), .25)
        blood = np.zeros_like(u)
        wound = 1 - smooth(.3, 1., np.sqrt(((u - .60) / .045) ** 2 + ((v - .17) / .03) ** 2) + (n2 - .5) * .6)
        blood = np.maximum(blood, wound)
        for x0 in rng.uniform(.56, .66, 9):
            lane = np.abs(u - x0 - np.sin(v * 31 + x0 * 40) * .006 - (v - .17) * .08)
            end = .32 + rng.random() * .3
            blood = np.maximum(blood, (1 - smooth(.002, .007, lane)) * smooth(.15, .2, v) * (1 - smooth(end - .05, end, v)))
        for x0 in (.493, .507):
            lane = np.abs(u - x0 - (v - .42) * .02)
            blood = np.maximum(blood, (1 - smooth(.003, .009, lane)) * smooth(.40, .43, v) * (1 - smooth(.6, .7, v)))
        corner = 1 - smooth(.4, 1., np.sqrt(((u - .535) / .02) ** 2 + ((v - .50) / .06) ** 2))
        blood = np.maximum(blood, corner * .9)
        col = blend(col, blood, (.26, .02, .025), .88)
        col = blend(col, blood * smooth(.6, .9, n2), (.12, .01, .012), .7)
    name = 'paramedic-face-dead.png' if dead else 'paramedic-face.png'
    Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).save(OUT / name, optimize=True)
    return OUT / name


for state in (False, True):
    print(paint(state))
