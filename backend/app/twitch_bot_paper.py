"""Der Hühnerbote: every Sunday evening a little newspaper on Discord with the chicken of the week, records, weddings,
birthdays and the best story. A week in which nothing happened has no issue."""
from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta
from typing import Any

from .twitch_bot_birthday import day_text, next_one, table as birthday_table
from .twitch_bot_discord_web import GOLD, DiscordProblem, Send, nonce, picture, safe
from .twitch_bot_hats import person
from .twitch_bot_recap import long
from .twitch_bot_stats import BOTS, TZ, Stats, some
from .twitch_bot_store import Store
from .twitch_bot_trips import best_story

SUNDAY, HOUR = 6, 18
WEEK = 7 * 86400
THIS_WEEK = "stream IN (SELECT id FROM streams WHERE start >= ?)"   # whole broadcasts, so that none is counted twice


def chicken_of_the_week(db: sqlite3.Connection, store: Store, since: float, last: str) -> tuple[str, str, int] | None:
    """Who wrote most. Not the same chicken twice in a row, if there is another one."""
    skip = (*BOTS, store._settings(db)["channel"].lower(), store._get(db, "status").get("login", "").lower())
    rows = db.execute(f"""SELECT p.user, n.name, SUM(p.messages) FROM person p JOIN person_name n ON n.user = p.user WHERE p.{THIS_WEEK} AND n.login NOT IN ({','.join('?' * len(skip))})
        GROUP BY p.user HAVING SUM(p.messages) > 0 ORDER BY 3 DESC, 2 LIMIT 2""", (since, *skip)).fetchall()
    return next((r for r in rows if r[0] != last), rows[0] if rows else None)


def records(db: sqlite3.Connection, since: float) -> list[str]:
    """Best values of all broadcasts that were set this week."""
    found = []
    for text, sql in (("Längster Stream: {}", "SELECT end - start, start FROM streams"), ("Meiste Zuschauer auf einmal: {}", "SELECT peak, start FROM streams"),
                      ("Meiste Nachrichten in einem Stream: {}", "SELECT (SELECT COALESCE(SUM(n), 0) FROM stat WHERE stream = s.id AND kind = 'message'), start FROM streams s")):
        rows = db.execute(sql).fetchall()
        new, old = max((v for v, at in rows if at >= since), default=0), max((v for v, at in rows if at < since), default=0)
        if old and new > old:   # the very first broadcasts are no record
            found.append("📈 " + text.format(long(new) if "Längster" in text else new))
    return found


def issue(store: Store, now: float) -> dict[str, Any] | None:
    """The whole message, or nothing if nothing happened."""
    today, since = datetime.fromtimestamp(now, TZ).date(), now - WEEK
    stats, flock = Stats(store), store.get("flock")
    with stats.db() as db:
        total = stats._totals(db, THIS_WEEK, (since,))
        star = chicken_of_the_week(db, store, since, store._get(db, "paper").get("star", ""))
        best = records(db, since)
        games = [g for (g,) in db.execute("SELECT game FROM streams WHERE start >= ? AND game != '' GROUP BY game ORDER BY MIN(start)", (since,))]
    story = best_story(store, since)
    if not total["streams"] and not star and not story:
        return None
    fields = []
    if star:
        fields.append(("🏅 Huhn der Woche", f"**{safe(star[1])}** mit {some(star[2], 'Nachricht', 'Nachrichten')}!"))
    if total["streams"]:
        fields.append(("📺 Im Stream", f"{some(total['streams'], 'Stream', 'Streams')}, zusammen {long(total['minutes'] * 60)} {some(total['messages'], 'Nachricht', 'Nachrichten')} von {some(total['chatters'], 'Person', 'Leuten')}."
                       + (f"\n🎮 {safe(', '.join(games))}" if games else "")))
    if best:
        fields.append(("🏆 Neue Rekorde", "\n".join(best)))
    couples = flock.get("couples", [])
    family = [f"💒 {safe(c['names'][0])} und {safe(c['names'][1])} haben geheiratet" for c in couples if since <= c["at"] <= now]
    family += [f"🐣 {safe(k['name'])} ist geschlüpft, das Küken von {safe(c['names'][0])} und {safe(c['names'][1])}" for c in couples for k in c.get("kids", []) if since <= k.get("at", 0) <= now]
    if family:
        fields.append(("💍 Aus dem Stall", "\n".join(family[:10])))
    with birthday_table(store) as db:
        days = sorted((next_one(d, m, today), name, d, m) for name, d, m in db.execute("SELECT name, day, month FROM birthday WHERE day > 0"))
    soon = [f"🎂 {safe(name)} am {day_text(d, m)}" for at, name, d, m in days if at <= today + timedelta(days=7)]
    if soon:
        fields.append(("🎈 Geburtstage bis nächsten Sonntag", "\n".join(soon[:10])))
    if story:
        fields.append(("🎒 Die Reise-Geschichte der Woche", story))
    return {"star": star[0] if star else "", "message": {"allowed_mentions": {"parse": []}, "embeds": [{
        "color": GOLD, "title": "🗞️ Der Hühnerbote", "description": f"Die Zeitung aus dem Hühnerstall · Ausgabe vom {today.strftime('%d.%m.%Y')}",
        "fields": [{"name": name, "value": value[:1000]} for name, value in fields], **({"image": {"url": picture(person(store, star[0])["worn"])}} if star else {}),
        "footer": {"text": "Nächste Ausgabe: Sonntag um 18 Uhr"}}]}}


def print_paper(store: Store, send: Send, now: float, key: str = "") -> None:
    """key: the week, for the real issue. Without it, it is only a look at how it would be now."""
    saved, rules, paper = store.get("discord"), store.settings()["discord"], issue(store, now)
    if not saved or not rules["channel"]:
        raise DiscordProblem("Wähle zuerst einen Kanal aus.")
    if paper:
        send(saved["token"], "POST", f"channels/{rules['channel']}/messages", {**paper["message"], **(nonce(f"paper-{key}") if key else {})})
    elif not key:
        raise DiscordProblem("Diese Woche ist noch nichts passiert, über das die Zeitung schreiben könnte.")
    if key:
        store.set("paper", {"week": key, "star": paper["star"] if paper else store.get("paper").get("star", "")})


def look_at_paper(store: Store, send: Send, now: float) -> None:
    here, rules = datetime.fromtimestamp(now, TZ), store.settings()["discord"]
    key = here.strftime("%G-%V")
    if rules["paper"] and rules["channel"] and here.weekday() == SUNDAY and here.hour >= HOUR and store.get("paper").get("week") != key:
        print_paper(store, send, now, key)
