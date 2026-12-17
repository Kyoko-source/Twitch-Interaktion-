"""Birthdays: "!geburtstag 14.3." once, and on that day there is a cake on stream with the first message.

Only day and month are stored, never the year. "!geburtstag weg" and "!vergissmich" delete them.
"""
from __future__ import annotations

import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import date, datetime
from typing import Any, Iterator

from .twitch_bot_ads import ad_now
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_stats import BOTS, TZ
from .twitch_bot_store import Store, plain

SHOWN = 15               # seconds a cake stays on stream
AGAIN = 300 * 86400      # seconds until the same person can have another one
LATE = 3600              # a cake that could not be shown for so long is left out
MONTHS = ("jan", "feb", "mae", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez")
NAMES = ("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember")


@contextmanager
def table(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        db.execute("CREATE TABLE IF NOT EXISTS birthday (user TEXT PRIMARY KEY, name TEXT NOT NULL, day INTEGER NOT NULL, month INTEGER NOT NULL, cake REAL NOT NULL DEFAULT 0)")
        yield db


def parse_day(text: str) -> tuple[int, int] | None:
    """"14.3.", "14.03.2001", "14/3" or "14. März" -> (14, 3). A year is ignored."""
    text = text.strip().lower()
    if found := re.fullmatch(r"([0-9]{1,2})\s*[./-]\s*([0-9]{1,2})(?:\s*[./-]\s*(?:[0-9]{2}|[0-9]{4})?)?", text):
        day, month = int(found[1]), int(found[2])
    elif found := re.fullmatch(r"([0-9]{1,2})\.?\s*([a-zäöü]{3,9})\.?(?:\s*[0-9]{4})?", text):
        short = plain(found[2])[:3]
        day, month = int(found[1]), MONTHS.index(short) + 1 if short in MONTHS else {"mrz": 3, "jae": 1}.get(short, 0)
    else:
        return None
    try:
        date(2024, month, day)   # a leap year, so the 29th of February is fine
    except ValueError:
        return None
    return day, month


def day_text(day: int, month: int) -> str:
    return f"{day}. {NAMES[month - 1]}"


def today(now: float) -> date:
    return datetime.fromtimestamp(now, TZ).date()


def next_one(day: int, month: int, start: date) -> date:
    """The next time this birthday is celebrated; the 29th of February on the 28th in normal years."""
    for year in (start.year, start.year + 1):
        try:
            found = date(year, month, day)
        except ValueError:
            found = date(year, 2, 28)
        if found >= start:
            return found
    raise AssertionError("unreachable")


def birthday_answer(store: Store, user: str, name: str, rest: str) -> str:
    """"!geburtstag", "!geburtstag 14.3.", "!geburtstag weg"."""
    with table(store) as db:
        row = db.execute("SELECT day, month FROM birthday WHERE user=? AND day > 0", (user,)).fetchone()
        if not rest:
            return (f"dein Geburtstag ist eingetragen: {day_text(*row)}. 🎂 Löschen: !geburtstag weg" if row
                    else "wann hast du Geburtstag? Schreib zum Beispiel !geburtstag 14.3. und an dem Tag gibt es im Stream eine Torte! 🎂")
        if plain(rest) in ("weg", "loeschen", "aus"):
            db.execute("UPDATE birthday SET day=0, month=0 WHERE user=?", (user,))   # the last cake stays known
            return "dein Geburtstag ist gelöscht."
        found = parse_day(rest)
        if not found:
            return "das Datum verstehe ich nicht. So geht's: !geburtstag 14.3."
        db.execute("INSERT INTO birthday(user, name, day, month) VALUES (?, ?, ?, ?) ON CONFLICT(user) DO UPDATE SET name=excluded.name, day=excluded.day, month=excluded.month",
                   (user, name[:30], *found))
    return f"gemerkt: {day_text(*found)}! 🎂 Schreib an dem Tag in den Chat, dann gibt es eine Torte."


def birthday_forget(store: Store, user: str) -> None:
    with table(store) as db:
        db.execute("DELETE FROM birthday WHERE user=?", (user,))


def birthday_due(store: Store, user: str, login: str, name: str, now: float) -> bool:
    """True once a year: it is the birthday of whoever has just written, and the stream is running."""
    if login.lower() in BOTS:
        return False
    with table(store) as db:
        row = db.execute("SELECT day, month, cake FROM birthday WHERE user=? AND day > 0", (user,)).fetchone()
        start = today(now)
        if not row or now - row[2] < AGAIN or next_one(row[0], row[1], start) != start or not store._get(db, "live").get("id"):
            return False
        cake, key = store._get(db, "cake"), start.isoformat()
        had = cake["users"] if cake.get("day") == key else []   # nobody gets a second one by deleting the first
        if user in had:
            return False
        db.execute("UPDATE birthday SET cake=?, name=? WHERE user=?", (now, name[:30], user))
        store._set(db, "cake", {**cake, "day": key, "users": [*had, user], "queue": [*cake.get("queue", []), {"name": name[:30], "at": now}]})
        return True


def cake_test(store: Store, name: str, now: float) -> None:
    store.edit("cake", lambda c: c.update(queue=[*c.get("queue", []), {"name": name[:30], "at": now}]))


def cake_step(store: Store, now: float) -> None:
    """One cake after the other, and none behind an advert or the clip cinema."""
    cake = store.get("cake")
    if not cake.get("queue") or now < cake.get("show", {}).get("until", 0) + 1 or ad_now(store) or cinema_on_stream(store.get("cinema")):
        return

    def serve(cake: dict[str, Any]) -> None:
        cake["queue"] = [c for c in cake["queue"] if now - c["at"] < LATE]
        if cake["queue"]:
            cake["show"] = {"id": secrets.token_hex(4), "name": cake["queue"].pop(0)["name"], "until": now + SHOWN}
    store.edit("cake", serve)


def cake_on_stream(cake: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = cake.get("show")
    return {"id": show["id"], "name": show["name"]} if show and now < show["until"] else None


def birthday_overview(store: Store, now: float) -> dict[str, Any]:
    """For the control program: how many there are, and the next ones."""
    with table(store) as db:
        rows = db.execute("SELECT name, day, month FROM birthday WHERE day > 0").fetchall()
    start = today(now)
    coming = sorted((next_one(day, month, start), name, day, month) for name, day, month in rows)[:5]
    return {"people": len(rows), "next": [{"name": name, "day": day_text(day, month), "today": at == start} for at, name, day, month in coming]}
