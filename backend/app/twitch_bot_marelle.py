"""!marelle: the facecam fills the picture, a red circle goes around the face, and the reporter chicken Rüdiger Rührei points at it with a
stick: "Das ... Das ist Marelle. Was tippst du so dumme Befehle in den Chat, NAME!" Picture: frontend/src/stream/chaos-marelle.js.

It is one of the shows of twitch_bot_chaos.py, because the control program moves the camera. His sentence is a finished recording
(marelle-das.mp3, marelle-2.mp3), only the name is spoken here.
"""
from __future__ import annotations

import math
import time

from .twitch_bot_chaos import chaos_start
from .twitch_bot_escalation import crowded, playing
from .twitch_bot_store import Store
from .twitch_bot_tts import TtsProblem, clean, forbidden, record

LONGEST = 2.8   # seconds a spoken name may take


def marelle_start(store: Store, name: str, force: bool = False) -> str:
    """Returns "" if it begins, "busy" if something else fills the picture, otherwise the seconds until it may come again."""
    settings, now = store.settings(), time.time()
    rules = settings["marelle"]
    if crowded(store, now) or playing(store.get("escalation"), now):
        return "busy"
    wait = store.get("marelle").get("at", 0) + rules["pause"] - now
    if wait > 0 and not force:
        return str(math.ceil(wait))
    name, voice = " ".join((name or "").split())[:25], ""
    if forbidden(name, settings["tts"]["blocked"]):
        name = ""
    spoken = clean(name.replace("_", " "))
    if spoken:
        try:
            voice, seconds = record(store, spoken + "!", "thorsten", timeout=6)
            if seconds > LONGEST:
                voice = ""
        except TtsProblem:
            pass   # then the name is only written there
    if not chaos_start(store, "marelle", time.time(), name=name, voice=voice, face=[rules["x"], rules["y"], rules["size"]]):
        return "busy"
    store.set("marelle", {"at": time.time()})
    return ""
