"""Adverts: our own videos, full screen on stream (the effect "ad" of stream_control.py).

While one is playing, everything else has to be silent. The overlay takes care of its own sounds;
microphone, game and music are muted in Streamlabs by the control program on the streaming PC
(tools/bot-program/AdMute.cs), which asks here every second whether an advert is on.
"""
from __future__ import annotations

import time
from typing import Any

from .twitch_bot_store import Store

START = 12    # seconds the overlay has to report that it shows the advert
SILENT = 8    # seconds without a report until it counts as gone (scene changed, Streamlabs closed)
SPARE = 30    # seconds for loading; nobody can keep the microphone muted longer than that


def ad_start(store: Store, event: int, label: str, length: int) -> None:
    store.set("ad", {"id": event, "label": label, "length": length, "at": time.time(), "seen": 0})


def ad_report(store: Store, event: int, over: bool = False) -> None:
    """The overlay says that it is showing the advert, or that it is over."""
    def change(ad: dict[str, Any]) -> None:
        if ad.get("id") == event and not ad.get("over"):
            ad.update(over=True) if over else ad.update(seen=time.time())
    store.edit("ad", change)


def ad_stop(store: Store) -> None:
    store.edit("ad", lambda ad: ad.update(over=True) if ad else None)


def ad_now(store: Store) -> dict[str, Any] | None:
    """The advert that is on stream right now; left: seconds until it must be over."""
    ad, now = store.get("ad"), time.time()
    if not ad or ad.get("over"):
        return None
    left = ad["at"] + ad["length"] + SPARE - now
    alive = now - ad["seen"] < SILENT if ad["seen"] else now - ad["at"] < START
    return {"id": ad["id"], "label": ad["label"], "left": round(left, 1)} if alive and left > 0 else None
