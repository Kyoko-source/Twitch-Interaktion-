"""!verpasst: what has happened in this broadcast so far, for everybody who comes later.

The bot cannot see the game. It writes down by itself what it takes part in (raids, subs, weddings, ...),
and mods add the rest with "!notiz TEXT". Chat texts are never stored.
"""
from __future__ import annotations

import secrets
import time
from typing import Any

from .twitch_bot_stats import Stats, some
from .twitch_bot_store import Store

MOST = 60      # entries per broadcast
LIMIT = 470    # characters, Twitch takes 500


def recap_add(store: Store, text: str, note: bool = False, now: float | None = None) -> bool:
    """Writes something down; False while the channel is off air."""
    now = now or time.time()
    with store.db() as db:
        stream, recap = store._get(db, "live").get("id", ""), store._get(db, "recap")
        if not stream:
            return False
        if recap.get("stream") != stream:
            recap = {"stream": stream, "items": []}
        items = [*recap["items"], {"id": secrets.token_hex(4), "at": now, "text": " ".join(text.split())[:160], "note": note}]
        if len(items) > MOST:
            items.remove(next((i for i in items if not i["note"]), items[0]))
        store._set(db, "recap", {**recap, "items": items})
        return True


def recap_drop(store: Store, item: str = "") -> bool:
    """Takes back one entry, or the newest note."""
    def drop(recap: dict[str, Any]) -> bool:
        items = recap.get("items", [])
        found = next((i for i in reversed(items) if (i["id"] == item if item else i["note"])), None)
        if found:
            items.remove(found)
        return bool(found)
    return store.edit("recap", drop)


def recap_forget(store: Store, name: str) -> None:
    """!vergissmich"""
    if name:
        store.edit("recap", lambda r: r.update(items=[i for i in r["items"] if name not in i["text"]]) if r.get("items") else None)


def recap_items(store: Store) -> list[dict[str, Any]]:
    """Only of the running broadcast."""
    recap, live = store.get("recap"), store.get("live").get("id", "")
    return recap.get("items", []) if live and recap.get("stream") == live else []


def recap_game(store: Store, now: float | None = None) -> None:
    """Notices when the game changes."""
    with Stats(store).db() as db:
        stream, recap = store._get(db, "live").get("id", ""), store._get(db, "recap")
        row = db.execute("SELECT game FROM streams WHERE id=?", (stream,)).fetchone() if stream else None
        if not row or not row[0]:
            return
        before = recap.get("game", "") if recap.get("stream") == stream else ""
        if before == row[0]:
            return
        if recap.get("stream") != stream:
            recap = {"stream": stream, "items": []}
        store._set(db, "recap", {**recap, "game": row[0]})
    if before:
        recap_add(store, f"🎮 Neues Spiel: {row[0]}", now=now)


def long(seconds: float) -> str:
    minutes = max(1, int(seconds // 60))
    return " ".join(x for x in (f"{minutes // 60} Std." if minutes >= 60 else "", f"{minutes % 60} Min." if minutes % 60 else "") if x)


def recap_text(store: Store, name: str, now: float | None = None) -> str:
    now, live = now or time.time(), store.get("live").get("id", "")
    with Stats(store).db() as db:
        row = db.execute("SELECT start, game FROM streams WHERE id=?", (live,)).fetchone() if live else None
    if not row:
        return f"@{name} gerade läuft kein Stream, du hast also nichts verpasst. 😄"
    text = f"@{name} der Stream läuft seit {long(now - row[0])}" + (f", gerade: {row[1]}." if row[1] else ".")
    counters = [f"{c['emoji']} {c['label']}: {c['value']}" for c in store.settings()["counters"].values() if c["show"] and c["value"]]
    if counters:
        text += f" {' · '.join(counters[:3])}."
    items = recap_items(store)
    if not items:
        return f"{text} Sonst ist noch nichts Besonderes passiert, du kommst genau richtig! 💜"
    # What a mod wrote down matters most, then whatever is newest; shown in the order it happened.
    text, chosen = f"{text} Das war los:", []
    room = LIMIT - len(text)
    for n, item in sorted(enumerate(items), key=lambda x: (x[1]["note"], x[0]), reverse=True):
        line = f"{'📌 ' if item['note'] else ''}{item['text']} (vor {long(now - item['at'])})"
        if len(chosen) < 8 and len(line) + 3 <= room:
            room -= len(line) + 3
            chosen.append((n, line))
    return f"{text} {' · '.join(line for _, line in sorted(chosen))}"


def recap_overview(store: Store) -> dict[str, Any]:
    """For the control program, newest first."""
    return {"live": bool(store.get("live").get("id")), "items": recap_items(store)[::-1]}


def star_text(name: str, what: str) -> str:
    return f"⭐ {name} {what.rstrip('!')}"


def raid_text(name: str, people: int) -> str:
    return f"🚌 Raid von {name} mit {some(people, 'Person', 'Leuten')}"
