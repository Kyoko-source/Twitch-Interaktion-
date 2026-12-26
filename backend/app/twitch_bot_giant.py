"""Riesen Marelle: the facecam fills the picture for a moment and turns around twice.

The camera is a source in Streamlabs, so the control program on the streaming PC moves it (tools/bot-program/Giant.cs).
It hears about the button here: it asks every second for adverts anyway (/api/stream-control/ad).
"""
from __future__ import annotations

import secrets

from .twitch_bot_store import Store

FRESH = 6    # seconds the program has to notice the button; later nobody expects it any more
BUSY = 8     # seconds until the next one: up to a second to notice it, five for the show


def giant_start(store: Store, now: float) -> bool:
    """False if one is still running."""
    def start(giant: dict) -> bool:
        if 0 <= now - giant.get("at", 0) < BUSY:
            return False
        giant.update(id=secrets.token_hex(4), at=now)
        return True
    return store.edit("giant", start)


def giant_now(store: Store, now: float) -> str | None:
    giant = store.get("giant")
    return giant["id"] if giant and 0 <= now - giant["at"] < FRESH else None


def giant_busy(store: Store, now: float) -> bool:
    return 0 <= now - store.get("giant").get("at", 0) < BUSY
