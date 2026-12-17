"""Roles on Discord that come and go by themselves: regulars, hat collectors, and whoever won the most duels this month.

The bot makes the three roles itself, without any rights, and only ever touches these. It needs the right
"Manage Roles", which is part of the invitation since this exists; older invitations have to be opened once more.
"""
from __future__ import annotations

import time
from datetime import datetime
from typing import Any

from .twitch_bot_discord_web import DiscordProblem, Send, links
from .twitch_bot_hats import person
from .twitch_bot_stats import TZ, Stats
from .twitch_bot_store import Store

EVERY = 600                     # seconds between two looks
RECENT, NEEDED = 10, 5          # regulars were in the chat in 5 of the last 10 broadcasts
HATS_NEEDED, WINS_NEEDED = 5, 3
MISSING = 86400                 # seconds until somebody who was not on the server is tried again
ROLES = {"regular": ("💜 Stammgast", 0x9146FF), "hats": ("🎩 Hut-Sammler", 0xFFC93C), "duel": ("⚔️ Duell-Sieger", 0xE0564F)}


def deserved(store: Store, now: float) -> dict[str, set[str]]:
    """Discord number of everybody who should have each role. Only people who linked their chicken."""
    with links(store) as db:
        people = {user: discord for discord, user in db.execute("SELECT discord, user FROM discord_link")}
    month = datetime.fromtimestamp(now, TZ).strftime("%Y-%m-01")
    with Stats(store).db() as db:
        streams = [s for (s,) in db.execute("SELECT id FROM streams ORDER BY start DESC LIMIT ?", (RECENT,))]
        marks = ",".join("?" * len(streams))
        regular = {u for (u,) in db.execute(f"SELECT user FROM person WHERE messages > 0 AND stream IN ({marks}) GROUP BY user HAVING COUNT(DISTINCT stream) >= ?", (*streams, NEEDED))}
        wins = db.execute("""SELECT n.user, SUM(s.n) FROM stat s JOIN person_name n ON n.name = s.name WHERE s.kind='duel' AND s.day >= ?
                             GROUP BY n.user HAVING SUM(s.n) >= ? ORDER BY 2 DESC""", (month, WINS_NEEDED)).fetchall()
    return {"regular": {d for u, d in people.items() if u in regular}, "hats": {d for u, d in people.items() if len(person(store, u)["owned"]) >= HATS_NEEDED},
            "duel": {people[u] for u, n in wins if n == wins[0][1] and u in people}}


def sync_roles(store: Store, send: Send, now: float) -> None:
    saved, guild = store.get("discord"), store.settings()["discord"]["guild"]
    if not saved or not guild:
        raise DiscordProblem("Wähle zuerst einen Kanal aus.")
    known = store.get("discord_roles")
    if known.get("guild") != guild:
        known = {"guild": guild, "ids": {}, "have": {}, "missing": {}}
    ask = lambda method, path, body=None: send(saved["token"], method, f"guilds/{guild}/{path}", body)
    try:
        there = {r["id"] for r in ask("GET", "roles")}
        for key, (name, color) in ROLES.items():
            if known["ids"].get(key) not in there:
                known["ids"][key] = ask("POST", "roles", {"name": name, "color": color, "hoist": False, "mentionable": False, "permissions": "0"})["id"]
                known["have"][key] = []
        for key, wanted in deserved(store, now).items():
            role, have = known["ids"][key], known["have"].setdefault(key, [])
            for who in [*(wanted - set(have)), *(set(have) - wanted)]:
                if who in wanted and now - known["missing"].get(who, 0) < MISSING:
                    continue
                try:
                    ask("PUT" if who in wanted else "DELETE", f"members/{who}/roles/{role}")
                except DiscordProblem as problem:
                    if problem.status != 404:
                        raise
                    known["missing"][who] = now   # not on the server any more
                    if who not in have:
                        continue
                have.append(who) if who in wanted else have.remove(who)
    except DiscordProblem as problem:
        if problem.status == 403:
            raise DiscordProblem("Der Bot darf noch keine Rollen vergeben. Öffne den Einladungslink noch einmal im Browser, wähle euren Server und bestätige. "
                                 "Danach hier noch mal einschalten.", 403) from problem
        raise
    finally:
        store.set("discord_roles", known)


def look_at_roles(store: Store, send: Send, now: float | None = None) -> None:
    now = now or time.time()
    if store.settings()["discord"]["roles"] and now - store.get("discord_roles_at").get("at", 0) >= EVERY:
        store.set("discord_roles_at", {"at": now})
        sync_roles(store, send, now)


def roles_overview(store: Store) -> dict[str, Any]:
    have = store.get("discord_roles").get("have", {})
    return {key: len(have.get(key, [])) for key in ROLES}
