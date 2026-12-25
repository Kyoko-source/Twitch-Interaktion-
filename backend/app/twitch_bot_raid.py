"""The raid show: someone raids, and for 40 seconds the whole stream belongs to the raider's name (frontend/src/stream/RaidShow.jsx,
music tools/stream-sounds/raid.py). Works without the chickens; if they are on, the raid bus comes after the show.

One show after the other, and none behind an advert or the clip cinema; a raid that waited longer than LATE is left out.
"""
from __future__ import annotations

import secrets
from typing import Any

from .twitch_bot_ads import ad_now
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_store import Store

SHOWN = 40          # seconds, as long as raid.mp3
LATE = 180          # a raid that could not be shown for so long is left out
PICTURES = "https://static-cdn.jtvnw.net/"   # Twitch's own profile pictures, nothing else gets onto the stream


def raid_start(store: Store, name: str, people: int, picture: str, now: float, bus: bool = False) -> None:
    """bus: the chickens are on, so their raid bus comes once the show is over."""
    one = {"name": (name or "Jemand")[:30], "people": max(1, int(people or 1)), "picture": picture if picture.startswith(PICTURES) else "", "at": now, "bus": bus}
    store.edit("raid_show", lambda r: r.update(queue=[*r.get("queue", []), one][-5:]))


def raid_step(store: Store, now: float, bus: Any = None) -> None:
    """Once a second. bus(name, people) sends the chickens' raid bus after a show."""
    raid = store.get("raid_show")
    show = raid.get("show")
    if show and now >= show["until"] and show.get("bus") and not show.get("bus_sent"):
        store.edit("raid_show", lambda r: r["show"].update(bus_sent=True))
        if bus:
            bus(show["name"], show["people"])
    if not raid.get("queue") or (show and now < show["until"] + 2) or ad_now(store) or cinema_on_stream(store.get("cinema")):
        return

    def serve(r: dict[str, Any]) -> None:
        r["queue"] = [q for q in r.get("queue", []) if now - q["at"] < LATE]
        if r["queue"]:
            q = r["queue"].pop(0)
            r["show"] = {"id": secrets.token_hex(4), "name": q["name"], "people": q["people"], "picture": q["picture"], "bus": q["bus"], "at": now, "until": now + SHOWN}
    store.edit("raid_show", serve)


def raid_stop(store: Store) -> None:
    """!stopp or the stop button: the show ends at once (the bus still comes)."""
    def stop(r: dict[str, Any]) -> None:
        if r.get("show"):
            r["show"]["until"] = 0
    store.edit("raid_show", stop)


def raid_on_stream(raid: dict[str, Any], rules: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = raid.get("show")
    if not show or now >= show["until"]:
        return None
    return {"id": show["id"], "name": show["name"], "people": show["people"], "picture": show["picture"], "age": now - show["at"], "volume": rules["volume"]}


def raid_busy(store: Store, now: float) -> bool:
    raid = store.get("raid_show")
    return bool(raid.get("queue")) or bool(raid_on_stream(raid, {"volume": 0}, now))
