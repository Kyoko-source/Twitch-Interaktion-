"""After Play 6.0.0: the security pager for the vitals HUD.

Reads the owner's pager artwork from the media folder and writes a copy whose
LCD is empty (the baked "18.4 C / 112 BPM / 72 %" is painted out), so the game
can draw live values on it. The LCD background keeps its shading: text pixels
are replaced by the surrounding glass, estimated from the untouched pixels.

    python tools/make-after-play-pager-v600.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SOURCE = Path.home() / "Desktop/Medien After Play und Stream/03 After Play Bilder/security-pager.png"
TARGET = Path(__file__).resolve().parents[1] / "games/kinderparadies/assets/pager-v600/security-pager-blank.png"
# Measured LCD glass (x0, y0, x1, y1) in the 1752 x 897 source.
LCD = (197, 266, 1551, 608)
BLOCK = 12


def main() -> None:
    image = Image.open(SOURCE).convert("RGBA")
    rgba = np.asarray(image).astype(np.float32)
    x0, y0, x1, y1 = LCD
    glass = rgba[y0:y1, x0:x1, :3]
    # Ink is far darker than the lit glass around it.
    luma = glass @ np.array([.3, .59, .11], np.float32)
    local = np.asarray(Image.fromarray(luma.astype(np.uint8)).filter(ImageFilter.MaxFilter(9))).astype(np.float32)
    ink = luma < local * .78
    ink = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    h, w = luma.shape
    bh, bw = (h + BLOCK - 1) // BLOCK, (w + BLOCK - 1) // BLOCK
    sums = np.zeros((bh, bw, 3), np.float32)
    counts = np.zeros((bh, bw), np.float32)
    for by in range(bh):
        for bx in range(bw):
            sl = (slice(by * BLOCK, (by + 1) * BLOCK), slice(bx * BLOCK, (bx + 1) * BLOCK))
            keep = ~ink[sl]
            if keep.sum() > 6:
                sums[by, bx] = glass[sl][keep].sum(0)
                counts[by, bx] = keep.sum()
    # Fill blocks that were all ink from their neighbours, ring by ring.
    filled = counts > 0
    means = np.where(filled[..., None], sums / np.maximum(counts, 1)[..., None], 0)
    while not filled.all():
        grown = means.copy()
        newly = filled.copy()
        for by, bx in zip(*np.where(~filled)):
            near = [(by + dy, bx + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)
                    if 0 <= by + dy < bh and 0 <= bx + dx < bw and filled[by + dy, bx + dx]]
            if near:
                grown[by, bx] = np.mean([means[p] for p in near], 0)
                newly[by, bx] = True
        means, filled = grown, newly
    small = Image.fromarray(np.clip(means, 0, 255).astype(np.uint8))
    background = np.asarray(small.resize((bw * BLOCK, bh * BLOCK), Image.BICUBIC).filter(ImageFilter.GaussianBlur(BLOCK)))[:h, :w].astype(np.float32)
    # Keep the glass grain: the original's fine detail where there was no ink.
    grain = glass - np.asarray(Image.fromarray(glass.astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32)
    grain = np.where(ink[..., None], np.random.default_rng(600).normal(0, 2.2, glass.shape), grain)
    soft = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))).astype(np.float32)[..., None] / 255
    clean = glass * (1 - soft) + (background + grain) * soft
    out = rgba.copy()
    out[y0:y1, x0:x1, :3] = clean
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA").save(TARGET, optimize=True)
    print("wrote", TARGET, "ink pixels:", int(ink.sum()))


if __name__ == "__main__":
    main()
