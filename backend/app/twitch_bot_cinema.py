"""Clip cinema: the channel's Twitch clips one after the other, full screen, for breaks.

The bot chooses the clips and keeps the time, so every open overlay shows the same one. The overlay
plays them in Twitch's own clip player. Chat and program only write down what should happen.
"""
from __future__ import annotations

import random
import secrets
import time
from typing import Any

import requests

from .twitch_bot_ads import ad_now
from .twitch_bot_client import NotReady, Twitch, log
from .twitch_bot_store import Store
from .twitch_bot_tts import forbidden

LONGEST = 120       # minutes
MOST = 500          # clips that are looked at
LOADING = 2         # seconds a clip gets on top of its length
RELOAD = 1800       # seconds until the list of clips is fetched again
START, SILENT = 12, 8   # seconds, as in twitch_bot_ads.py


def cinema_start(store: Store, minutes: int) -> None:
    """minutes: 0 means until somebody stops it."""
    now = time.time()
    store.set("cinema", {"id": secrets.token_hex(4), "at": now, "until": now + 60 * min(minutes, LONGEST) if minutes else 0, "seen": 0, "clip": {}})


def cinema_stop(store: Store, problem: str = "") -> None:
    store.edit("cinema", lambda c: c.update(over=True, clip={}, problem=problem) if c else None)


def cinema_next(store: Store) -> None:
    store.edit("cinema", lambda c: c.update(clip={}) if c else None)


def cinema_hide(store: Store) -> None:
    """The clip that is running now is never shown again."""
    clip = store.get("cinema").get("clip")
    if clip:
        store.change(lambda s: s["cinema"]["hidden"].update({clip["id"]: clip["title"]}))
        cinema_next(store)


def cinema_report(store: Store, cinema: str) -> None:
    """The overlay says that it is showing the cinema."""
    store.edit("cinema", lambda c: c.update(seen=time.time()) if c.get("id") == cinema else None)


def cinema_old_address(store: Store, cinema: str) -> None:
    """An overlay that was set up with the server's number: Twitch does not play clips there, so better nothing than an empty picture."""
    if store.get("cinema").get("id") == cinema and not store.get("cinema").get("over"):
        cinema_stop(store, "Deine Overlay-Quelle in Streamlabs hat noch die alte Adresse, dort spielt Twitch keine Clips ab. "
                           "Öffne die Einstellungen der Quelle und trag als URL ein: https://my-aviary.de/stream/control")


def cinema_on_stream(cinema: dict[str, Any]) -> dict[str, Any] | None:
    if not cinema or cinema.get("over"):
        return None
    clip = cinema.get("clip") or {}
    return {"id": cinema["id"], "until": cinema["until"], "clip": {k: clip[k] for k in ("key", "id", "title", "by", "seconds")} if clip else None}


def silence(store: Store) -> dict[str, Any] | None:
    """What has the stream for itself right now, an advert or the cinema: Streamlabs is muted meanwhile."""
    ad, cinema, now = ad_now(store), store.get("cinema"), time.time()
    if ad or not cinema or cinema.get("over") or not store.settings()["cinema"]["mute"]:
        return ad
    alive = now - cinema["seen"] < SILENT if cinema["seen"] else now - cinema["at"] < START
    return {"id": f"kino-{cinema['id']}", "label": "Clip-Kino", "left": 30} if alive else None


class Cinema:
    """Runs in the bot, one step a second."""

    def __init__(self, twitch: Twitch):
        self.twitch, self.store = twitch, twitch.store
        self.clips: list[dict[str, Any]] = []
        self.loaded = float("-inf")

    def step(self) -> None:
        cinema, now = self.store.get("cinema"), time.time()
        if not cinema or cinema.get("over"):
            return
        clip = cinema.get("clip")
        if ad_now(self.store) or self.store.get("video").get("until", 0) > now:   # somebody else's turn, afterwards a new clip
            if clip:
                cinema_next(self.store)
            return
        if clip and now < clip["end"]:
            return
        if cinema["until"] and now >= cinema["until"]:
            cinema_stop(self.store)
            return
        try:
            found = self.pick()
        except (requests.RequestException, NotReady) as error:
            log(f"Clips nicht geladen: {error}")
            cinema_stop(self.store, "Twitch gibt die Clips gerade nicht heraus. Versuch es gleich nochmal.")
            return
        if not found:
            cinema_stop(self.store, "Ich habe keinen Clip gefunden.")
            return
        seconds = float(found.get("duration") or 30)
        new = {"key": secrets.token_hex(4), "id": found["id"], "title": found.get("title") or "", "by": found.get("creator_name") or "",
               "seconds": seconds, "end": time.time() + seconds + LOADING}
        self.store.edit("cinema", lambda c: c.update(clip=new) if c.get("id") == cinema["id"] and not c.get("over") else None)

    def pick(self) -> dict[str, Any] | None:
        """A random clip; nothing comes twice before everything was shown, also over several streams."""
        if time.time() - self.loaded > RELOAD:
            self.clips, self.loaded = self.load(), time.time()
        settings = self.store.settings()
        fine = [c for c in self.clips if c["id"] not in settings["cinema"]["hidden"]
                and not forbidden(f"{c.get('title', '')} {c.get('creator_name', '')}", settings["tts"]["blocked"])]
        if not fine:
            self.loaded = float("-inf")
            return None
        shown = set(self.store.get("cinema_shown").get("ids", []))
        fresh = [c for c in fine if c["id"] not in shown]
        chosen = random.choice(fresh or fine)
        self.store.set("cinema_shown", {"ids": sorted({*(shown if fresh else ()), chosen["id"]})})
        return chosen

    def load(self) -> list[dict[str, Any]]:
        self.twitch.find_channel(self.store.settings()["channel"])
        clips: list[dict[str, Any]] = []
        after = ""
        while len(clips) < MOST:
            answer = self.twitch.call("GET", "clips", params={"broadcaster_id": self.twitch.channel_id, "first": 100, **({"after": after} if after else {})})
            clips += answer.get("data") or []
            after = (answer.get("pagination") or {}).get("cursor") or ""
            if not after:
                break
        return clips
