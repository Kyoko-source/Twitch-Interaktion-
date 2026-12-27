"""Chaos on stream: chickens steal the facecam, pinball with it, a chicken cleans the screen, advert windows, a fake crash, and a red button
that nobody may press (!drücken).

One show at a time, kept under "chaos" in the store. The pictures are frontend/src/stream/chaos-scene.js.
The theft and the pinball move the real camera in Streamlabs, together with the control program (tools/bot-program/Giant.cs):
  1. "asked": the program reads here every second and reports where the camera is (?cam=)
  2. the server works out the whole way of the camera from that (moves()) and when it begins
  3. the program moves the camera along it, the overlay draws the chickens or the table around it
Because the way comes from here, a new idea with the camera needs no new program.
"""
from __future__ import annotations

import math
import random
import re
import secrets
from typing import Any, Callable

from .twitch_bot_giant import giant_busy, giant_start
from .twitch_bot_pinball import LENGTH as PINBALL, game
from .twitch_bot_store import Store
from . import twitch_bot_zombies as zombies

LENGTH = {"crash": 16.0, "button": 60.0, "pressed": 6.0, "end": 13.0, "theft": 20.0, "brave": 4.0, "clean": 17.0, "pinball": PINBALL, "popups": 21.0, "zombies": zombies.LENGTH, "quake": 7.0, "marelle": 13.0, "of": 36.0}   # seconds, as in chaos-scene.js
CAMERA = ("theft", "pinball", "quake", "marelle")   # these need the control program; an earthquake also goes without
LEAD = 2.5          # seconds between the report of the program and the start, so that both sides know about it
PATIENCE = 7.0      # seconds the program has to report the camera
QUICK = 4.0         # the same for an earthquake
REVEAL = 4.6        # seconds after the press until its consequence starts
SEEN = 12 * 3600    # the button only uses the camera if the program has answered recently
RATE = 20           # places of the camera per second
W, H, FLOOR, HEN = 1920.0, 1080.0, 1066.0, 112.0   # as in chaos-scene.js; HEN: how high a chicken carries

# what the button may do: (what, text on stream, weight). A plain word is an effect of the bot.
FATES = [("konfetti", "Konfetti!", 3), ("feuerwerk", "Feuerwerk!", 3), ("huehner", "Hühner-Invasion!", 3), ("eier", "Eierregen!", 2), ("geldregen", "Alle werden reich!", 2),
         ("disco", "Disco!", 2), ("horror", "Oh nein. Horror.", 2), ("riss", "Der Bildschirm ist kaputt!", 2), ("schwindel", "Alles dreht sich!", 1),
         ("!nothing", "Es passiert … nichts.", 2), ("!crash", "Uups. Systemfehler.", 3), ("!end", "Weltuntergang!", 3),
         ("!giant", "Riesen-Marelle!", 3), ("!theft", "Hühner klauen Marelle!", 3), ("!pinball", "Marelle-Flipper!", 3), ("!clean", "Frühjahrsputz!", 3),
         ("!popups", "Eine kurze Werbung!", 3), ("!zombies", "Zombie-Angriff!", 2)]


def running(chaos: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = chaos.get("show")
    return show if show and now < show["until"] else None


def new(kind: str, now: float, **more: Any) -> dict[str, Any]:
    show = {"id": secrets.token_hex(4), "kind": kind, "at": now, "until": now + LENGTH[kind], **more}
    if kind in CAMERA:
        show.update(asked=now, at=0, until=now + PATIENCE + 1)   # really starts with the report of the program
    return show


def more(kind: str, chaos: dict[str, Any]) -> dict[str, Any]:
    return {"game": zombies.begin(chaos.get("zombies", 0))} if kind == "zombies" else {}


def zombies_hear(store: Store, name: str, text: str, now: float) -> str:
    """Every message of the chat may be a shot. Returns "hit", "miss" or ""."""
    show = running(store.get("chaos"), now)
    if not show or show["kind"] != "zombies":
        return ""

    def shoot(chaos: dict[str, Any]) -> str:
        show = running(chaos, now)
        return zombies.shoot(show["game"], (name or "Jemand")[:25], text, now - show["at"]) if show and show["kind"] == "zombies" else ""
    return store.edit("chaos", shoot)


def zombies_now(store: Store, now: float) -> dict[str, Any] | None:
    show = running(store.get("chaos"), now)
    return {"id": show["id"], "game": zombies.on_stream(show["game"], now - show["at"])} if show and show["kind"] == "zombies" else None


def chaos_start(store: Store, kind: str, now: float, **extra: Any) -> bool:
    """False if something else is still running. extra: what this show has to know."""
    if kind in CAMERA and giant_busy(store, now):
        return False

    def start(chaos: dict[str, Any]) -> bool:
        if running(chaos, now):
            return False
        chaos.update(show=new(kind, now, **more(kind, chaos), **extra), problem="")
        return True
    return store.edit("chaos", start)


def chaos_press(store: Store, name: str, now: float) -> str | None:
    """!drücken: only the first one counts. Returns what will happen, None if there is no button."""
    off, seen = store.settings()["off"], store.get("camera").get("seen", 0)
    able = [f for f in FATES if f[0] not in off and (f[0] not in ("!giant", "!theft", "!pinball") or now - seen < SEEN)]

    def press(chaos: dict[str, Any]) -> str | None:
        show = running(chaos, now)
        if not show or show["kind"] != "button":
            return None
        fates = [f for f in able if f[0] != chaos.get("last")] or able   # not the same twice in a row
        what, text, _ = secrets.SystemRandom().choices(fates, [f[2] for f in fates])[0]
        chaos.update(last=what, show=new("pressed", now, name=(name or "Jemand")[:30], what=what, text=text))
        return text
    return store.edit("chaos", press)


def chaos_step(store: Store, now: float, fire: Callable[[str], None]) -> None:
    """Once a second: the consequence of the button, and what happens if nobody presses it or no camera answers."""
    show = store.get("chaos").get("show")
    if not show or show.get("done"):
        return

    def step(chaos: dict[str, Any]) -> str:
        show = chaos.get("show") or {}
        if show.get("done"):
            return ""
        if show.get("kind") == "zombies":
            game = show["game"]
            zombies.step(game, now - show["at"], random.SystemRandom())
            if game["over"] is not None:
                show.update(done=True, until=show["at"] + game["over"] + zombies.END)
                chaos["zombies"] = max(chaos.get("zombies", 0), zombies.kills(game))
        elif show.get("kind") == "button" and now >= show["until"]:
            chaos["show"] = new("brave", now) if now < show["until"] + 5 else {**show, "done": True}
        elif show.get("kind") == "pressed" and now >= show["at"] + REVEAL:
            show["done"] = True
            what = show["what"]
            if what[1:] in LENGTH:
                chaos["show"] = new(what[1:], now, fate=True, **more(what[1:], chaos))
            return what
        elif show.get("kind") == "quake" and not show["at"] and now >= show["asked"] + QUICK:
            show.update(at=now, until=now + LENGTH["quake"], done=True)   # then only the picture around it shakes
        elif show.get("kind") in CAMERA and not show["at"] and now >= show["asked"] + PATIENCE:
            show.update(done=True, until=0)
            chaos["problem"] = "Das Programm auf dem Streaming-PC hat keine Facecam gemeldet. Ist es offen, in Version 1.6, und ist die Kamera in der Szene zu sehen?"
            return "huehner" if show.get("fate") else ""   # the button promised something with chickens
        return ""
    todo = store.edit("chaos", step)
    if todo == "!giant":
        giant_start(store, now)
    elif todo and not todo.startswith("!"):
        fire(todo)


def chaos_stop(store: Store) -> None:
    """!stopp: the picture is free at once, and the program puts the camera back."""
    store.edit("chaos", lambda c: c["show"].update(until=0, done=True) if c.get("show") else None)


# ---- The camera ----

def camera_report(store: Store, text: str, now: float) -> None:
    """From the program: id of the show, middle, width and height of the camera as parts of the picture."""
    if not re.fullmatch(r"[0-9a-f]{8}(,-?\d{1,2}(\.\d{1,6})?){4}", text):
        return
    show, *numbers = text.split(",")
    x, y, w, h = map(float, numbers)
    if not (-1 <= x <= 2 and -1 <= y <= 2 and 0.01 < w <= 4 and 0.01 < h <= 4):
        return

    def start(chaos: dict[str, Any]) -> bool:
        now_on = running(chaos, now)
        if not now_on or now_on["id"] != show or now_on["kind"] not in CAMERA or now_on["at"]:
            return False
        now_on.update(at=now + LEAD, until=now + LEAD + LENGTH[now_on["kind"]], home=[x, y, w, h])
        if now_on["kind"] == "pinball":
            best, score = chaos.get("best", 0), game((x, y, w, h), show)["score"]
            now_on.update(best=best)   # the record until now; the new one is no secret for long
            chaos["best"] = max(best, score)
        return True
    if store.edit("chaos", start):
        store.set("camera", {"seen": now})


def camera_now(store: Store, now: float) -> dict[str, Any] | None:
    """For the program: where is the camera, or how it has to move; "in": seconds until the start."""
    show = running(store.get("chaos"), now)
    if not show or show["kind"] not in CAMERA:
        return None
    if not show["at"]:
        return {"id": show["id"]}
    if "home" not in show:
        return None
    return {"id": show["id"], "in": round(show["at"] - now, 3), **{k: v for k, v in moves(show).items() if k in ("rate", "way")}}


def moves(show: dict[str, Any]) -> dict[str, Any]:
    """The way of the camera, and what happens on it."""
    if show["kind"] == "pinball":
        return {**game(tuple(show["home"]), show["id"]), "best": show["best"]}
    return {"rate": RATE, "way": {"quake": quake, "marelle": whole}.get(show["kind"], way)(show["home"])}


def soft(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def quake(home: list[float]) -> list[list[float]]:
    """The camera trembles, is shaken harder and harder, and calms down again exactly where it was."""
    def at(t: float) -> list[float]:
        k = soft(t / 3) * (1 - soft((t - 4.6) / 2.2))
        return [round(home[0] + (math.sin(t * 23) + math.sin(t * 37 + 1)) * 13 * k / W, 5), round(home[1] + (math.sin(t * 29 + 2) + math.sin(t * 41)) * 11 * k / H, 5),
                round((math.sin(t * 17) * 5 + math.sin(t * 31) * 2.5) * k, 2), round(1 + 0.05 * k * math.sin(t * 9), 4)]
    return [at(n / RATE) for n in range(int(LENGTH["quake"] * RATE) + 1)]


def whole(home: list[float]) -> list[list[float]]:
    """!marelle: the camera grows until it fills the picture, stays there, and goes home at the end."""
    big = max(1 / home[2], 1 / home[3])

    def at(t: float) -> list[float]:
        k = soft(t / 0.9) * (1 - soft((t - 12.1) / 0.8))
        return [round(home[0] + (0.5 - home[0]) * k, 5), round(home[1] + (0.5 - home[1]) * k, 5), 0, round(1 + (big - 1) * k, 4)]
    return [at(n / RATE) for n in range(int(LENGTH["marelle"] * RATE) + 1)]


def way(home: list[float]) -> list[list[float]]:
    """The way of the stolen camera: [x, y, degrees, size] RATE times a second. x and y: its middle as a part of the picture."""
    hx, hy, w, h = home[0] * W, home[1] * H, home[2] * W, home[3] * H
    small = min(1.0, 0.42 * W / w, 0.5 * H / h)   # a big camera shrinks, otherwise nobody sees the chickens
    pw, ph = w * small, h * small
    carried = FLOOR - HEN - ph / 2
    left, right = pw / 2 + 60, W - pw / 2 - 60
    far = left if hx > W / 2 else right
    tilt = 15.0 if hx > W / 2 else -15.0
    a = math.radians(abs(tilt))
    lies = FLOOR - (pw * math.sin(a) + ph * math.cos(a)) / 2
    middle = W / 2

    def at(t: float) -> tuple[float, float, float, float]:
        if t < 2.0:
            return hx, hy, 0, 1
        if t < 3.4:   # they pull at it until it comes off
            k = (t - 2) / 1.4
            return hx + math.sin(t * 38) * 9 * k, hy + math.sin(t * 31) * 7 * k, math.sin(t * 27) * 5 * k, 1
        if t < 4.2:   # falls onto their heads
            k = ((t - 3.4) / 0.8) ** 2
            return hx, hy + (carried - hy) * k, math.sin(k * 9) * 4 * (1 - k), 1 + (small - 1) * k
        if t < 7.8:   # off with it
            k = (t - 4.2) / 3.6
            return hx + (far - hx) * soft(k), carried - abs(math.sin(t * 9)) * 9, math.sin(t * 4.5) * 3 * min(1, (1 - k) * 4), small
        if t < 10.8:  # everybody wants it: to and fro, wilder and wilder
            k = (t - 7.8) / 3
            return far + (middle - far) * soft(k) + math.sin(k * k * 26) * 110 * math.sin(k * math.pi) ** 0.5, carried - abs(math.sin(t * 13)) * 12 * k, math.sin(k * k * 30) * 8 * k * (1 - soft((k - 0.85) / 0.15)), small
        if t < 11.9:  # dropped: down, one bounce, crooked
            k = t - 10.8
            down = min(1.0, (k / 0.38) ** 2)
            bounce = 60 * math.sin((k - 0.38) / 0.42 * math.pi) if 0.38 < k < 0.8 else 0
            return middle, carried + (lies - carried) * down - bounce, tilt * min(1, k / 0.8), small
        if t < 13.8:
            return middle, lies, tilt, small
        if t < 15.8:  # back up, all four flutter
            k = soft((t - 13.8) / 2)
            return middle + (hx - middle) * k, lies + (hy - lies) * k + math.sin(t * 20) * 5 * math.sin(k * math.pi), tilt - tilt * 1.9 * k, small + (1 - small) * k
        # hangs crooked; three pushes and it is straight
        angle = -0.9 * tilt
        for start, to in ((16.8, -0.4 * tilt), (17.4, 0.35 * tilt), (18.0, 0.0)):
            angle += (to - angle) * soft((t - start) / 0.18)
        return hx, hy, angle, 1
    return [[round(x / W, 5), round(y / H, 5), round(d, 2), round(k, 4)] for x, y, d, k in (at(n / RATE) for n in range(int(LENGTH["theft"] * RATE) + 1))]


# ---- On stream and in the program ----

def chaos_on_stream(chaos: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = running(chaos, now)
    if not show or not show["at"]:
        return None
    answer = {"id": show["id"], "kind": show["kind"], "age": round(now - show["at"], 3)}
    if show["kind"] == "pressed":
        answer.update(name=show["name"], text=show["text"])
    if show["kind"] == "marelle":
        answer.update({k: show.get(k) for k in ("name", "voice", "face")})
    if show["kind"] == "of":
        answer.update(name=show.get("name"), out=bool(show.get("user")))
    if show["kind"] == "zombies":
        answer.update(game=zombies.on_stream(show["game"], now - show["at"]))
    if show["kind"] in CAMERA and "home" in show:
        answer.update(home=show["home"], **moves(show))
    return answer


def chaos_state(store: Store, now: float) -> dict[str, Any]:
    chaos = store.get("chaos")
    show = running(chaos, now)
    return {"now": show["kind"] if show else "", "problem": chaos.get("problem", ""), "best": chaos.get("best", 0), "zombies": chaos.get("zombies", 0)}
