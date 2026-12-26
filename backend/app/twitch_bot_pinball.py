"""Marelle pinball: the facecam is the ball. Works out the whole game in advance, so that the control program (which moves the
camera) and the overlay (which draws the table, frontend/src/stream/chaos-pinball.js) show the same one. See twitch_bot_chaos.py."""
from __future__ import annotations

import math
import random
from functools import lru_cache
from typing import Any

W, H = 1920.0, 1080.0
RATE = 30                       # places of the camera per second
LENGTH = 22.0
LANE, LAUNCH, OVER, BACK = 1.4, 3.0, 16.0, 17.4   # to the start; shot; game over; back at home
BUMPERS = ((960, 270, 500), (540, 450, 100), (1380, 450, 100), (960, 660, 250))   # x, y, points; the same in chaos-pinball.js
ROUND, FLIPPER = 78, 1000       # radius of a bumper, height of the flippers
GRAVITY, FAST = 1000.0, 1050.0
JACKPOT = 10                    # every tenth hit


def soft(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


@lru_cache(maxsize=8)
def game(home: tuple[float, float, float, float], seed: str) -> dict[str, Any]:
    """way: [x, y, degrees, size]; hits: [second, bumper (-1 left, -2 right flipper), points, x, y]; score."""
    dice = random.Random(seed)
    hx, hy, w, h = home[0] * W, home[1] * H, home[2] * W, home[3] * H
    small = min(1.0, 300 / w, 210 / h)
    r = (w + h) * small / 4
    x, y = W - r - 30, FLIPPER - r
    start = (x, y)
    vx = vy = angle = spin = 0.0
    way, hits, count = [], [], 0
    steps, inner = int(LENGTH * RATE), 10
    end: tuple[float, float, float] = (x, y, 0.0)
    for n in range(steps + 1):
        t = n / RATE
        if t < LANE:
            way.append([hx, hy, 0.0, 1.0])
        elif t < LAUNCH:   # shrinks and rolls to the start, then the spring is pulled
            k = soft((t - LANE) / 1.0)
            pull = 26 * soft((t - 2.5) / 0.45)
            way.append([hx + (start[0] - hx) * k, hy + (start[1] - hy) * k + pull, 360 * k % 360, 1 + (small - 1) * k])
        elif t < OVER:
            if not vy and not hits:
                vx, vy = -dice.uniform(180, 330), -1480.0
            for _ in range(inner):
                d = 1 / RATE / inner
                vy += GRAVITY * d
                x += vx * d
                y += vy * d
                angle += spin * d
                if x < r + 20 or x > W - r - 20:
                    x, vx, spin = min(W - r - 20, max(r + 20, x)), -vx * 0.9, vy * 0.25
                if y < r + 20:
                    y, vy = r + 20, abs(vy) * 0.8
                if y > FLIPPER - r and vy > 0:   # a flipper sends it up again, towards the middle
                    y, side = FLIPPER - r, -1 if x < W / 2 else -2
                    vy = -dice.uniform(1080, 1330)
                    aim = dice.choice(BUMPERS)[0] + dice.uniform(-120, 120)
                    vx = max(-620.0, min(620.0, (aim - x) / 0.75))
                    spin = vx * 0.5
                    hits.append([round(t, 3), side, 0, round(x), FLIPPER])
                for i, (bx, by, points) in enumerate(BUMPERS):
                    dx, dy = x - bx, y - by
                    far = math.hypot(dx, dy)
                    if far >= ROUND + r:
                        continue
                    if far < 1:
                        dx, dy, far = 0.0, -1.0, 1.0
                    a = math.atan2(dy, dx) + dice.uniform(-0.25, 0.25)
                    x, y = bx + dx / far * (ROUND + r + 1), by + dy / far * (ROUND + r + 1)
                    vx, vy = math.cos(a) * FAST * 0.8, math.sin(a) * FAST * 0.8
                    spin = dice.uniform(-500, 500)
                    count += 1
                    points = 5000 if count % JACKPOT == 0 else points * (1 + count // 5)
                    hits.append([round(t, 3), i, points, round(bx + dx / far * ROUND), round(by + dy / far * ROUND)])
            way.append([x, y, angle % 360, small])
            end = (x, y, angle % 360 - (360 if angle % 360 > 180 else 0))
        else:
            k = soft((t - OVER) / (BACK - OVER))
            way.append([end[0] + (hx - end[0]) * k, end[1] + (hy - end[1]) * k, end[2] * (1 - k), small + (1 - small) * k])
    # turn the short way round between two places, both sides draw straight lines between them
    last = 0.0
    for place in way:
        place[2] = last + (place[2] - last + 180) % 360 - 180
        last = place[2]
    whole = round(last / 360) * 360
    for place in way[int(BACK * RATE) + 1:]:
        place[2] = whole
    return {"rate": RATE, "way": [[round(a / W, 5), round(b / H, 5), round(c, 1), round(k, 4)] for a, b, c, k in way], "hits": hits, "score": sum(hit[2] for hit in hits)}
