"""Friendship between the people in the chat, made by what their chickens do with each other.

A sausage from somebody's grill, a shot together or a wedding brings two people closer; a bullet from the hunter,
a duel or an affair drives them apart. Each pair has points, the points make a level (from "Erzfeinde" to "Beste Freunde"),
and whenever two people reach a new level, the chat hears about it. On Discord "/freunde" and "/freundschaften" show it,
and the big moments (best friends, arch enemies) are also posted in the channel of the bot.
"""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from typing import Any, Iterator

from .twitch_bot_discord_web import GREEN, PURPLE, Send, safe
from .twitch_bot_stats import BOTS
from .twitch_bot_store import Store

POINTS = {"wurst": 3, "prost": 2, "hochzeit": 15, "affaere": 4, "duell": -1, "snipe": -4, "rache": -6, "fremd": -10}
MOST = 60   # points go no further, in either direction, so that a pair can always change
# (lowest points of the level, emoji, name, what the chat hears when two people get there)
LEVELS = ((-999, "😡", "Erzfeinde", "sind jetzt Erzfeinde"), (-29, "😠", "Feinde", "sind jetzt Feinde"), (-11, "😒", "Mögen sich nicht", "können sich nicht mehr leiden"),
          (-7, "🙂", "Kennen sich", ""), (4, "😊", "Kumpels", "sind jetzt Kumpels"), (12, "🤝", "Freunde", "sind jetzt Freunde"), (30, "💛", "Beste Freunde", "sind jetzt beste Freunde"))
BIG = {0, 6}   # these levels are also posted on Discord


def level(points: int) -> int:
    return max(n for n, (low, *_) in enumerate(LEVELS) if points >= low)


def label(points: int) -> str:
    return f"{LEVELS[level(points)][1]} {LEVELS[level(points)][2]}"


@contextmanager
def table(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        db.execute("CREATE TABLE IF NOT EXISTS friend (a TEXT NOT NULL, b TEXT NOT NULL, a_name TEXT NOT NULL, b_name TEXT NOT NULL,"
                   " points INTEGER NOT NULL DEFAULT 0, at REAL NOT NULL, PRIMARY KEY(a, b))")
        yield db


def bond(store: Store, one: tuple[str, str], two: tuple[str, str], why: str, now: float) -> str:
    """Two people (Twitch number, name) did something together. Returns what the chat should hear, or nothing."""
    (a, a_name), (b, b_name) = sorted((one, two))
    if a == b or not a or not b or not store.settings()["flock"]["friends"] or {a_name.lower(), b_name.lower()} & BOTS:
        return ""
    with table(store) as db:
        found = db.execute("SELECT points FROM friend WHERE a=? AND b=?", (a, b)).fetchone()
        before = found[0] if found else 0
        after = max(-MOST, min(MOST, before + POINTS[why]))
        db.execute("INSERT INTO friend VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(a, b) DO UPDATE SET a_name=excluded.a_name, b_name=excluded.b_name, points=excluded.points, at=excluded.at",
                   (a, b, a_name[:30], b_name[:30], after, now))
    new = level(after)
    if new == level(before) or not LEVELS[new][3]:
        return ""
    if new in BIG:
        store.edit("friend_news", lambda news: news.setdefault("items", []).append({"emoji": LEVELS[new][1], "text": f"{a_name} und {b_name} {LEVELS[new][3]}!", "good": new > 3}))
    return f"{LEVELS[new][1]} {a_name} und {b_name} {LEVELS[new][3]}!"


def friends_of(store: Store, user: str) -> list[tuple[str, int]]:
    """(name, points) of everybody this person has something to do with, the best friends first."""
    with table(store) as db:
        rows = db.execute("SELECT CASE WHEN a=? THEN b_name ELSE a_name END, points FROM friend WHERE (a=? OR b=?) AND points != 0 ORDER BY points DESC",
                          (user, user, user)).fetchall()
    return [(name, points) for name, points in rows]


def friends_text(store: Store, user: str, name: str) -> str:
    """"!freunde" in the chat."""
    found = friends_of(store, user)
    good, bad = [f for f in found if level(f[1]) > 3][:3], [f for f in found if level(f[1]) < 3][-2:][::-1]
    if not good and not bad:
        return f"@{name} dein Huhn hat noch keine Freunde und keine Feinde. Hol dir eine Wurst beim Grillen oder trink einen mit jemandem: !trinken NAME 🍻"
    parts = [f"{LEVELS[level(p)][1]} {n} ({LEVELS[level(p)][2]})" for n, p in [*good, *bad]]
    return f"@{name} " + " · ".join(parts)


def everybody(store: Store, n: int = 8) -> tuple[list[tuple[str, str, int]], list[tuple[str, str, int]]]:
    """The closest pairs and the worst enemies."""
    with table(store) as db:
        best = db.execute("SELECT a_name, b_name, points FROM friend WHERE points >= 4 ORDER BY points DESC, at DESC LIMIT ?", (n,)).fetchall()
        worst = db.execute("SELECT a_name, b_name, points FROM friend WHERE points <= -8 ORDER BY points, at DESC LIMIT ?", (n,)).fetchall()
    return best, worst


def friends_forget(store: Store, user: str) -> None:
    with table(store) as db:
        db.execute("DELETE FROM friend WHERE a=? OR b=?", (user, user))


def friends_overview(store: Store) -> dict[str, Any]:
    with table(store) as db:
        pairs = db.execute("SELECT COUNT(*), COALESCE(SUM(points >= 4), 0), COALESCE(SUM(points <= -8), 0) FROM friend WHERE points != 0").fetchone()
    return {"pairs": pairs[0], "friends": pairs[1], "enemies": pairs[2]}


# ---- Discord ----

def friends_embed(name: str, found: list[tuple[str, int]]) -> dict[str, Any]:
    """"/freunde": one person, everybody it has something to do with."""
    good, bad = [f for f in found if level(f[1]) > 3], [f for f in found if level(f[1]) < 3][::-1]
    line = lambda f: f"{LEVELS[level(f[1])][1]} **{safe(f[0])}** · {LEVELS[level(f[1])][2]}"
    fields = [{"name": "Freunde", "value": "\n".join(map(line, good[:10])) or "Noch niemand", "inline": True},
              {"name": "Feinde", "value": "\n".join(map(line, bad[:10])) or "Niemand 😇", "inline": True}]
    return {"color": PURPLE, "title": f"🐔 Die Freunde von {safe(name)}", "fields": fields,
            "footer": {"text": "Freundschaft gibt es für Würste vom Grill, !trinken NAME und Hochzeiten. Feinde macht man sich mit !snipe, !duell und Fremdgehen."}}


def network_embed(store: Store) -> dict[str, Any]:
    """"/freundschaften": who is close to whom in the whole chat."""
    best, worst = everybody(store)
    pair = lambda r: f"{LEVELS[level(r[2])][1]} **{safe(r[0])}** & **{safe(r[1])}** · {LEVELS[level(r[2])][2]}"
    return {"color": PURPLE, "title": "🐔 Wer mit wem?", "fields": [
        {"name": "Die besten Freunde", "value": "\n".join(map(pair, best)) or "Noch niemand"},
        {"name": "Die größten Feinde", "value": "\n".join(map(pair, worst)) or "Noch niemand. Wie friedlich! 🕊️"}]}


def tell_friends(store: Store, token: str, send: Send) -> None:
    """New best friends and arch enemies go to the channel of the bot."""
    rules = store.settings()["discord"]
    news = store.edit("friend_news", lambda n: n.pop("items", None))
    if not news or not rules["channel"] or not rules["friends"]:
        return
    for item in news[:5]:
        send(token, "POST", f"channels/{rules['channel']}/messages", {"allowed_mentions": {"parse": []}, "embeds": [{
            "color": GREEN if item["good"] else 0xE23B3B, "title": f"{item['emoji']} {safe(item['text'])}",
            "description": "Wer mit wem befreundet ist: `/freundschaften`"}]})
