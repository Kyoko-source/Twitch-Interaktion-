"""HUHNZILLA: somebody's chicken eats a radioactive grain and grows until it fills half the picture. Then it attacks again
and again, and everybody has a few seconds to write the right word: "!ducken" under the laser, "!springen" over the
stomp. Too late or wrong, and that chicken is down until the end. As long as somebody is standing, tanks, helicopters and
jets keep shooting, and its life runs out round by round. If all chickens are down, it wins.

Everything here only changes the state `zilla` inside of the flock; twitch_bot_flock.py starts it and runs the clock, the
picture is made in frontend/src/stream/flock-zilla.js. Nobody gets a timeout, they have to be able to write.
"""
from __future__ import annotations

import random
import secrets
from typing import Any

from .twitch_bot_store import plain

INTRO = 10          # seconds until it has eaten and grown
END = 13            # seconds the overlay takes for the end
LONGEST = 200       # no fight lasts longer, whatever happens
QUICKER = 0.5       # every round leaves so much less time …
FASTEST = 5         # … but never less than this (the stream reaches the viewers a few seconds late)
REST = 5            # seconds from one attack to the next announcement
HURT = (13, 7)      # life it loses per round: always, and what is added if everybody who was standing still is
BOOST = 8           # life that bits or a sub cost it
DRAIN = 4           # life per second, so that the bar sinks slowly
LIVES = 100
DODGE = {"ducken": "laser", "duck": "laser", "ducke": "laser", "springen": "stampf", "spring": "stampf", "springe": "stampf", "jump": "stampf"}
MOVES = {"laser": "laser", "stampfen": "stampf", "stampf": "stampf"}
CALLS = {"laser": ("🔥 LASER!", "!ducken"), "stampf": ("🦶 STAMPFER!", "!springen")}


def new(user: str, name: str, at: float) -> dict[str, Any]:
    return {"id": secrets.token_hex(4), "at": at, "user": user, "name": name, "hp": LIVES, "debt": 0, "round": 0, "call": {}, "last": {}, "ok": {},
            "down": {}, "quick": {}, "next": at + INTRO, "wish": "", "boosts": 0, "looked": at, "end": "", "ended": 0, "told": False}


def running(zilla: dict[str, Any] | None, now: float) -> bool:
    """Also while it still waits for another scene to end."""
    return bool(zilla) and now < (zilla["ended"] + END if zilla["end"] else zilla["at"] + LONGEST + 30)


def fighting(zilla: dict[str, Any] | None, now: float) -> bool:
    return running(zilla, now) and not zilla["end"] and now >= zilla["at"]


def answer(zilla: dict[str, Any], user: str, text: str, now: float) -> bool:
    """Whether this message belonged to the fight: somebody dodges, or the monster chooses its next attack."""
    word = plain(text.strip().lstrip("!").rstrip("!. "))
    if user == zilla["user"]:
        if word in MOVES:
            zilla["wish"] = MOVES[word]
        return word in MOVES or word in DODGE
    if word not in DODGE:
        return False
    call = zilla["call"]
    if call and now < call["until"] and user not in zilla["down"]:
        if DODGE[word] == call["what"]:
            zilla["ok"].setdefault(user, now - call["at"])
        else:
            zilla["ok"].pop(user, None)   # the wrong way
    return True


def boost(zilla: dict[str, Any]) -> None:
    """Bits or a sub: the ion beam."""
    zilla["debt"] += BOOST
    zilla["boosts"] += 1


def step(zilla: dict[str, Any], people: dict[str, str], seconds: int, now: float) -> str:
    """One look at the clock. people: the chickens that fight, Twitch number -> name. Returns what the chat has to be told."""
    if not fighting(zilla, now) or now < zilla["at"] + INTRO:
        return ""
    drop = min(zilla["debt"], DRAIN * max(0, min(3, now - zilla["looked"])))
    zilla.update(hp=max(0, round(zilla["hp"] - drop, 2)), debt=zilla["debt"] - drop, looked=now)
    call = zilla["call"]
    if call and now >= call["until"]:
        standing = {u: n for u, n in people.items() if u not in zilla["down"]}
        hit = {u: n for u, n in standing.items() if u not in zilla["ok"]}
        for user in standing.keys() - hit.keys():
            n, total = zilla["quick"].get(user, (0, 0))
            zilla["quick"][user] = (n + 1, total + zilla["ok"][user])
        zilla["down"].update(hit)
        zilla["last"] = {"id": call["id"], "what": call["what"], "at": now, "hit": list(hit.values())}
        share = 1 - len(hit) / len(standing) if standing else 1
        zilla.update(call={}, ok={}, next=now + REST)
        if people and len(hit) == len(standing):
            zilla.update(end="huhnzilla", ended=now)
            return ""
        zilla["debt"] += HURT[0] + HURT[1] * share
        return f"💥 Erwischt: {', '.join(list(hit.values())[:12])}{' und mehr' if len(hit) > 12 else ''}" if hit else ""
    if zilla["hp"] <= 0 or now > zilla["at"] + LONGEST:
        zilla.update(end="chat", ended=now, call={})
        return ""
    if not call and now >= zilla["next"]:
        what = zilla["wish"] or random.choice(("laser", "stampf"))
        left = max(FASTEST, seconds - zilla["round"] * QUICKER)
        zilla.update(call={"id": secrets.token_hex(4), "what": what, "at": now, "until": now + left, "long": left}, round=zilla["round"] + 1, wish="", ok={})
        return f"{CALLS[what][0]} Schnell, schreibt {CALLS[what][1]}"
    return ""


def best(zilla: dict[str, Any]) -> str:
    """Who is still standing and dodged most often, and among those the fastest."""
    left = [(-n, total, u) for u, (n, total) in zilla["quick"].items() if u not in zilla["down"]]
    return min(left)[2] if left else ""


def on_stream(zilla: dict[str, Any] | None, names: dict[str, str], music: int, now: float) -> dict[str, Any] | None:
    if not running(zilla, now) or now < zilla["at"]:
        return None
    call, last = zilla["call"], zilla["last"]
    return {"id": zilla["id"], "age": now - zilla["at"], "name": zilla["name"], "hp": zilla["hp"], "end": zilla["end"], "best": names.get(best(zilla), "") if zilla["end"] == "chat" else "",
            "call": {"id": call["id"], "what": call["what"], "left": max(0, call["until"] - now), "long": call["long"]} if call else None,
            "last": {"id": last["id"], "what": last["what"], "hit": last["hit"]} if last else None,
            "ready": [names[u] for u in zilla["ok"] if u in names], "down": list(zilla["down"].values()), "boosts": zilla["boosts"], "music": music}
