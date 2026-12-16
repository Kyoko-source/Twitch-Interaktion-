"""Party mode: disco, changing colours over the picture and loud Spotify music for a while.

Chat and program only write down that there is a party. watch_party() in the bot turns Spotify up
and down again; the old volume is saved first, so even a restart in the middle cannot lose it.
"""
from __future__ import annotations

import re
import secrets
import sqlite3
import time
from typing import Any

from .twitch_bot_client import log
from .twitch_bot_spotify import SongProblem, Spotify
from .twitch_bot_store import Store

SHORTEST, LONGEST = 10, 600     # seconds
REST = 300                      # seconds between two parties started by viewers
GIVE_UP = 600                   # seconds after the end in which the bot still tries to turn the music down
LENGTH = re.compile(r"(?:(\d{1,3})\s*(?:m|min|minuten?)\b)?\s*(?:(\d{1,4})\s*(?:s|sek|sekunden?)?)?", re.I)


def seconds_of(text: str) -> int | None:
    """"90", "2m", "2 min", "1:30" and "1m 30s" -> seconds; None if it is something else."""
    text = text.strip()
    clock = re.fullmatch(r"(\d{1,2}):(\d{2})", text)
    match = clock or LENGTH.fullmatch(text)
    if not match or not (match[1] or match[2]):
        return None
    return max(SHORTEST, min(LONGEST, int(match[1] or 0) * 60 + int(match[2] or 0)))


def party_start(store: Store, seconds: int) -> None:
    """Starts a party, or gives the running one a new length."""
    now = time.time()

    def start(party: dict[str, Any]) -> None:
        party.update(id=secrets.token_hex(4), start=now, until=now + max(SHORTEST, min(LONGEST, seconds)))
    store.edit("party", start)


def party_stop(store: Store) -> None:
    store.edit("party", lambda party: party.update(until=min(party["until"], time.time())) if party else None)


def party_left(store: Store) -> float:
    return store.get("party").get("until", 0) - time.time()


def loudness(spotify: Spotify) -> int | None:
    """Volume of the device that is playing; None if there is nothing to turn up."""
    answer = spotify.call("GET", "me/player")
    device = answer.get("device") or {}
    return device.get("volume_percent") if answer.get("is_playing") and device.get("supports_volume", True) else None


def look_at_party(store: Store, spotify: Spotify) -> float:
    """One step of the music; returns how many seconds to wait until the next."""
    party, now = store.get("party"), time.time()
    if not party:
        return 1
    put = lambda **more: store.edit("party", lambda p: p.update(more) if p else None)
    if now < party["until"]:
        if not party.get("checked"):
            before, problem, loud = None, "", store.settings()["party"]["volume"]
            if "music" not in store.settings()["party"]["parts"]:
                put(checked=True, music=True, problem="")   # leave the music alone, and bring none along
                return 0.5
            try:
                if spotify.connected() and spotify.sees_queue():
                    before = loudness(spotify)
                    if before is not None and before < loud:
                        put(before=before, loud=loud)   # first remember, then turn up
                        spotify.call("PUT", "me/player/volume", volume_percent=loud)
            except SongProblem as error:
                problem = f"Spotify ließ sich nicht lauter stellen: {error}"
                log(problem)
            put(checked=True, music=before is not None, problem=problem)
        return 0.5
    if party.get("before") is not None and now - party["until"] < GIVE_UP:
        try:
            if loudness_now(spotify) in (party["loud"], None):   # somebody who changed it by hand meanwhile is right
                spotify.call("PUT", "me/player/volume", volume_percent=party["before"])
        except SongProblem as error:
            log(f"Spotify noch nicht wieder leiser: {error}")
            return 5
    store.edit("party", lambda p: p.clear() if p.get("until") == party["until"] else None)   # unless a new one has just begun
    store.set("party_last", {"end": now})
    return 1


def loudness_now(spotify: Spotify) -> int | None:
    return (spotify.call("GET", "me/player").get("device") or {}).get("volume_percent")


def watch_party(store: Store) -> None:
    """Runs forever in its own thread."""
    spotify = Spotify(store)
    while True:
        try:
            wait = look_at_party(store, spotify)
        except sqlite3.Error as error:
            log(f"Party: {error}")
            wait = 5
        except Exception as error:   # never let the music end the bot
            log(f"Party: {type(error).__name__}: {error}")
            wait = 10
        time.sleep(wait)


def on_stream(party: dict[str, Any], rules: dict[str, Any]) -> dict[str, Any] | None:
    """What the overlay needs. Waits a moment until it is known whether Spotify plays, otherwise the disco brings its own beat."""
    now = time.time()
    if not party or now >= party["until"] or (not party.get("checked") and now - party["start"] < 5):
        return None
    return {"id": party["id"], "left": round(party["until"] - now, 1), "beat": not party.get("music"), **{key: rules[key] for key in ("filter", "parts", "palette", "tempo")}}
