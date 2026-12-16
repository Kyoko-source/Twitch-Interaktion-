"""Video share: viewers send a YouTube link, the overlay plays the first seconds of it.

Only the video's ID and start time go on stream, never a link, so nothing but YouTube can be shown.
"""
from __future__ import annotations

import re
import time
from urllib.parse import parse_qs, urlparse

import requests

from . import stream_control
from .twitch_bot_ads import ad_now
from .twitch_bot_client import NotReady, Twitch, log
from .twitch_bot_store import Store
from .twitch_bot_tts import forbidden

CHECK = "https://www.youtube.com/oembed"
MAX_QUEUE = 120   # seconds of videos that may already be waiting
PATIENCE = 45     # seconds after its turn until a video counts as not played
HOSTS = {"youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"}


class VideoProblem(Exception):
    """Carries a message for the user."""


def start_of(text: str) -> int:
    """"43", "43s" and "1h2m3s" -> seconds."""
    match = re.fullmatch(r"(?:(\d{1,2})h)?(?:(\d{1,3})m)?(?:(\d{1,5})s?)?", text)
    return sum(int(n or 0) * size for n, size in zip(match.groups(), (3600, 60, 1))) if match else 0


def parse(text: str) -> tuple[str, int] | None:
    """The first YouTube video in the text as (ID, start in seconds)."""
    for word in text.split():
        try:
            url = urlparse(word if "://" in word else f"https://{word}")
            host, query = (url.hostname or "").removeprefix("www."), parse_qs(url.query)
        except ValueError:
            continue
        parts = [p for p in url.path.split("/") if p]
        if host == "youtu.be" and parts:
            video = parts[0]
        elif host in HOSTS and parts[:1] == ["watch"]:
            video = query.get("v", [""])[0]
        elif host in HOSTS and len(parts) > 1 and parts[0] in ("shorts", "live", "embed"):
            video = parts[1]
        else:
            continue
        if re.fullmatch(r"[A-Za-z0-9_-]{11}", video):
            return video, start_of((query.get("t") or query.get("start") or ["0"])[0])
    return None


def share(store: Store, text: str, paid: dict[str, str] | None = None) -> str:
    """Puts the video on stream and returns its title, or raises VideoProblem.
    paid: the channel-point redemption, which settle_clips() finishes later."""
    rules = store.settings()["video"]
    if not rules["on"]:
        raise VideoProblem("Videos sind gerade aus.")
    found = parse(text)
    if not found:
        raise VideoProblem("Das ist kein YouTube-Link zu einem Video.")
    video, start = found
    now, waiting = time.time(), store.get("video").get("until", 0)
    if waiting - now > MAX_QUEUE:
        raise VideoProblem("Es warten schon viele Videos, bitte später nochmal.")
    try:
        r = requests.get(CHECK, params={"format": "json", "url": f"https://www.youtube.com/watch?v={video}"}, timeout=8)
        if r.status_code in (400, 401, 403, 404):
            raise VideoProblem("Dieses Video gibt es nicht, oder es darf nicht woanders gezeigt werden.")
        r.raise_for_status()
        title = str(r.json().get("title", ""))
    except (requests.RequestException, ValueError):
        raise VideoProblem("YouTube antwortet gerade nicht.")
    if forbidden(title, store.settings()["tts"]["blocked"]):
        raise VideoProblem("Dieses Video zeige ich nicht.")
    until = max(now, waiting) + rules["seconds"] + 3
    store.set("video", {"until": until})
    event = stream_control.add_event("youtube", rules["seconds"], video=f"{video}:{start}")
    if paid:
        store.edit("clips", lambda clips: clips.update({str(event["id"]): {**paid, "title": title, "due": until + PATIENCE}}))
    return title


def settle_clips(twitch: Twitch) -> None:
    """Takes the points for videos that the overlay has played, and gives them back for all others:
    YouTube refused, or the overlay was not open. Waiting for the turn to pass (instead of believing a
    reported failure) means nobody can get a free video by reporting one."""
    store, now = twitch.store, time.time()
    if ad_now(store):   # videos wait until the advert is over
        store.edit("clips", lambda clips: [c.update(due=max(c["due"], now + MAX_QUEUE + PATIENCE)) for c in clips.values()])
    for event, clip in store.get("clips").items():
        played = bool(clip.get("played"))
        if not played and now < clip["due"]:
            continue
        try:
            twitch.settle(clip["reward"], clip["redemption"], played)
        except (NotReady, requests.RequestException) as error:
            log(f"Punkte für ein Video nicht abgerechnet: {error}")
            if getattr(error, "status", 0) not in (400, 404) and now < clip["due"] + 3600:
                continue   # try again; otherwise the reward is gone or a mod has already decided
        else:
            if not played:
                store.add_log("Punkte zurück", f"🎬 {clip['title']}")
        store.edit("clips", lambda clips: clips.pop(event, None))
