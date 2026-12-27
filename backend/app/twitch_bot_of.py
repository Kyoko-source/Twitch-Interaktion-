"""!of: whoever types it gets a little film (frontend/src/stream/chaos-of.js): they search for something embarrassing on KyokoSearch, the
internet breaks down, the SEK blows up the door, a blanket falls over the camera, and then there is a real timeout.

One of the shows of twitch_bot_chaos.py. Mods get the film only, Twitch would refuse the timeout.
"""
from __future__ import annotations

import math
from typing import Any, Callable

from .twitch_bot_chaos import chaos_start
from .twitch_bot_escalation import crowded, playing
from .twitch_bot_store import Store
from .twitch_bot_tts import forbidden

OUT = 32.6       # seconds into the film: the timeout, once the last words are there; as in chaos-of.js
SECONDS = 600    # of the timeout


def of_start(store: Store, name: str, user: str, now: float, force: bool = False) -> str:
    """user: who gets the timeout, "" for mods and tests. Returns "" if it begins, "busy", or the seconds until it may come again."""
    settings = store.settings()
    rules = settings["of"]
    if crowded(store, now) or playing(store.get("escalation"), now):
        return "busy"
    wait = store.get("of").get("at", 0) + rules["pause"] - now
    if wait > 0 and not force:
        return str(math.ceil(wait))
    name = " ".join((name or "").split())[:25]
    if not name or forbidden(name, settings["tts"]["blocked"]):
        name = "Jemand"
    if not chaos_start(store, "of", now, name=name, user=user if rules["timeout"] else ""):
        return "busy"
    store.set("of", {"at": now})
    return ""


def of_step(store: Store, now: float, timeout: Callable[[str, int, str], None]) -> None:
    """Once a second. After !stopp nobody gets a timeout."""
    show = store.get("chaos").get("show") or {}
    if show.get("kind") != "of" or not show.get("user") or not show["at"] + OUT <= now < show["until"]:
        return

    def take(chaos: dict[str, Any]) -> str:
        mine = chaos.get("show") or {}
        return mine.pop("user", "") if mine.get("id") == show["id"] else ""
    user = store.edit("chaos", take)   # first, so that it happens only once
    if user:
        timeout(user, SECONDS, "Beim Suchen erwischt 🚔 (!of)")
