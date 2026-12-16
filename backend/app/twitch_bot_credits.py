"""Credits: at the end of the stream the names of everybody who took part roll over the screen.

Taken from the statistics of the newest broadcast. Whoever wrote !vergissmich or was banned is not in it.
"""
from __future__ import annotations

import time
from datetime import datetime
from typing import Any

from .twitch_bot_stats import TZ, Stats, some
from .twitch_bot_store import Store
from .twitch_bot_tts import forbidden

SHOWN = 300   # seconds in which an overlay may fetch them
CROWD = 200   # names


def collect(store: Store) -> dict[str, Any] | None:
    """None if no broadcast has been counted yet."""
    stats = Stats(store)
    with stats.db() as db:
        row = db.execute("SELECT id, start, title, game FROM streams ORDER BY start DESC LIMIT 1").fetchone()
        if not row:
            return None
        stream, settings = row[0], store._settings(db)
        banned = {r[0].lower() for r in db.execute("SELECT target FROM mod_log WHERE stream=? AND action='Gebannt'", (stream,))}
        bot = {"", "bot", "twitch", store._get(db, "status").get("login", "").lower()}
        fine = lambda name: name.lower() not in banned and not forbidden(name, settings["tts"]["blocked"])
        people = [p for p in stats._people(db, "stream=?", (stream,), "messages", CROWD) if fine(p["name"]) and p["name"] != "unbekannt"]
        found = lambda kind, limit=60: [(r[0], r[1]) for r in db.execute(
            "SELECT name, SUM(n) FROM stat WHERE stream=? AND kind=? AND name != '' GROUP BY name ORDER BY SUM(n) DESC, name LIMIT ?", (stream, kind, limit)) if fine(r[0])]
        names = lambda kind: [name for name, _ in found(kind)]
        favourites = sorted(found("effect", 5) + found("sound", 5), key=lambda x: -x[1])[:3]
        mods = [r[0] for r in db.execute("SELECT mod, COUNT(*) FROM mod_log WHERE stream=? GROUP BY mod ORDER BY 2 DESC", (stream,)) if r[0].lower() not in bot]
        total = stats._totals(db, "stream=?", (stream,))
        sections = [
            ("💜 Neue Follower", names("follow")), ("⭐ Subs", names("sub")),
            ("🎁 Haben Subs verschenkt", [f"{name} · {n}" for name, n in found("gift")]), ("🚌 Raids von", names("raid")),
            ("🏆 Fleißigste im Chat", [f"{p['name']} · {some(p['messages'], 'Nachricht', 'Nachrichten')}" for p in people[:5]]),
            ("🐔 Sieger der Hühner-Duelle", [f"{name} · {n}×" for name, n in found("duel", 5)]),
            ("✨ Am liebsten ausgelöst", [f"{name} · {n}×" for name, n in favourites]),
            ("🛡️ Aufgepasst haben", mods), ("🎬 Im Chat dabei", [p["name"] for p in people]),
        ]
    numbers = [(total["messages"], "Nachrichten"), (total["chatters"], "Leute im Chat"), (total["effects"] + total["sounds"], "Effekte und Sounds"), (total["songs"], "Songwünsche")]
    return {"channel": settings["channel"], "title": row[2], "game": row[3], "date": datetime.fromtimestamp(row[1], TZ).strftime("%d.%m.%Y"),
            "sections": [{"title": title, "names": entries} for title, entries in sections if entries],
            "numbers": [{"n": n, "label": label} for n, label in numbers if n], **settings["credits"]}


def credits_prepare(store: Store) -> bool:
    """Writes down what the overlay is going to show; False if there is nothing yet."""
    data = collect(store)
    if data:
        store.set("credits", {"at": time.time(), "data": data})
    return bool(data)


def credits_now(store: Store) -> dict[str, Any] | None:
    """Only while they are on stream: the names are public there, and nowhere else."""
    saved = store.get("credits")
    return saved["data"] if saved and time.time() - saved["at"] < SHOWN else None
