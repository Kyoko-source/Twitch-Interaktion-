"""The bot's statistics: what happens in the chat and on stream, per broadcast and per day.

Kept in the bot's own database and only shown in the control program. Chat texts are never stored,
only numbers, who wrote how much, and what the mods did. "!vergissmich" deletes a viewer's numbers.
"""
from __future__ import annotations

import math
import sqlite3
import time
from collections import Counter
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from typing import Any, Callable, Iterator
from zoneinfo import ZoneInfo

from .twitch_bot_store import Store

TZ = ZoneInfo("Europe/Berlin")
BOTS = {"nightbot", "streamelements", "streamlabs", "moobot", "fossabot", "soundalerts", "sery_bot", "wizebot", "creatisbot", "commanderroot"}
BUCKET = 300               # seconds per point of the curve
OFFLINE = 120              # seconds off air until a broadcast counts as over
AGAIN = 900                # back on air within this time: still the same broadcast
KEEP_MODS = 180            # days
# Counted names that are shown as "most popular" lists.
LISTS = ("effect", "sound", "song", "reward", "command", "video", "raid")
NAMED = ("follow", "sub", "gift", "duel")   # counted with the name of the viewer, for the credits
TOTALS = {"message": "messages", "new": "new", "effect": "effects", "sound": "sounds", "song": "songs", "tts": "tts", "video": "videos",
          "reward": "rewards", "command": "commands", "mod": "mods", "follow": "follows", "sub": "subs", "gift": "gifts", "bits": "bits", "raid": "raids"}
TABLES = """
CREATE TABLE IF NOT EXISTS stat (day TEXT, stream TEXT, kind TEXT, name TEXT, n INTEGER NOT NULL, PRIMARY KEY(day, stream, kind, name));
CREATE TABLE IF NOT EXISTS person (day TEXT, stream TEXT, user TEXT, messages INTEGER NOT NULL, actions INTEGER NOT NULL, PRIMARY KEY(day, stream, user));
CREATE TABLE IF NOT EXISTS person_name (user TEXT PRIMARY KEY, login TEXT NOT NULL, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS moment (stream TEXT, at INTEGER, messages INTEGER NOT NULL DEFAULT 0, viewers INTEGER, PRIMARY KEY(stream, at));
CREATE TABLE IF NOT EXISTS streams (id TEXT PRIMARY KEY, day TEXT NOT NULL, start REAL NOT NULL, end REAL NOT NULL, peak INTEGER NOT NULL DEFAULT 0,
    sum INTEGER NOT NULL DEFAULT 0, samples INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL DEFAULT '', game TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS mod_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at REAL NOT NULL, day TEXT NOT NULL, stream TEXT NOT NULL,
    mod TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS forgotten (user TEXT PRIMARY KEY);
""".split(";")


def day_of(at: float) -> str:
    return datetime.fromtimestamp(at, TZ).strftime("%Y-%m-%d")


def seconds_of(stamp: str) -> float:
    """Twitch's "2026-12-16T18:00:00.123456789Z" -> seconds since 1970."""
    return datetime.fromisoformat(stamp[:19] + "+00:00").timestamp()


def some(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


class Stats:
    """Collects in memory and writes every few seconds (flush), so a busy chat does not mean a busy disk."""

    def __init__(self, store: Store, now: Callable[[], float] = time.time):
        self.store, self.now = store, now
        self.counts: Counter[tuple[str, str]] = Counter()
        self.people: dict[str, list[Any]] = {}   # user -> [login, name, messages, actions]
        self.last_poll = float("-inf")

    @contextmanager
    def db(self) -> Iterator[sqlite3.Connection]:
        with self.store.db() as db:
            for table in TABLES:
                db.execute(table)
            yield db

    # ---- Counting ----

    def add(self, kind: str, name: str = "", n: int = 1) -> None:
        if n:
            self.counts[(kind, name[:100])] += n

    def message(self, user: str, login: str, name: str) -> None:
        if login.lower() in BOTS:
            return
        self.add("message")
        self._person(user, login, name)[2] += 1

    def did(self, user: str, login: str, name: str) -> None:
        """Somebody fired an effect, wished for a song, ..."""
        if user:
            self._person(user, login, name)[3] += 1

    def _person(self, user: str, login: str, name: str) -> list[Any]:
        person = self.people.setdefault(user, [login, name, 0, 0])
        if login and name:
            person[:2] = [login, name]
        return person

    def mod(self, mod: str, action: str, target: str = "", detail: str = "") -> None:
        now = self.now()
        self.add("mod", action)
        with self.db() as db:
            db.execute("INSERT INTO mod_log(at, day, stream, mod, action, target, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
                       (now, day_of(now), self._live(db), mod[:40], action, target[:40], " ".join(detail.split())[:120]))

    def _live(self, db: sqlite3.Connection) -> str:
        return self.store._get(db, "live").get("id", "")

    def flush(self) -> None:
        if not self.counts and not self.people:
            return
        now = self.now()
        day = day_of(now)
        with self.db() as db:
            stream = self._live(db)
            if not self.store._get(db, "stats"):
                self.store._set(db, "stats", {"since": now})
            for (kind, name), n in self.counts.items():
                db.execute("INSERT INTO stat VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n", (day, stream, kind, name, n))
            for user, (login, name, messages, actions) in self.people.items():
                if db.execute("SELECT 1 FROM forgotten WHERE user=?", (user,)).fetchone():
                    continue
                db.execute("INSERT INTO person VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET messages = messages + excluded.messages, actions = actions + excluded.actions",
                           (day, stream, user, messages, actions))
                if login and name:
                    db.execute("INSERT OR REPLACE INTO person_name VALUES (?, ?, ?)", (user, login.lower(), name))
            written = self.counts[("message", "")]
            if stream and written:
                db.execute("INSERT INTO moment(stream, at, messages) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET messages = messages + excluded.messages",
                           (stream, int(now // BUCKET * BUCKET), written))
        self.counts.clear()
        self.people.clear()

    def public(self, user: str, name: str) -> str:
        """The name as it may be shown on stream; nothing for whoever does not want to be counted."""
        with self.db() as db:
            return "" if db.execute("SELECT 1 FROM forgotten WHERE user=?", (user,)).fetchone() else name

    def forget(self, user: str) -> None:
        self.flush()
        with self.db() as db:
            known = db.execute("SELECT name FROM person_name WHERE user=?", (user,)).fetchone()
            if known:   # still counts as a follower, but without the name
                args = (known[0], *NAMED)
                rows = db.execute("SELECT day, stream, kind, n FROM stat WHERE name=? AND kind IN (?, ?, ?, ?)", args).fetchall()
                db.execute("DELETE FROM stat WHERE name=? AND kind IN (?, ?, ?, ?)", args)
                for day, stream, kind, n in rows:
                    db.execute("INSERT INTO stat VALUES (?, ?, ?, '', ?) ON CONFLICT DO UPDATE SET n = n + excluded.n", (day, stream, kind, n))
            db.execute("DELETE FROM person WHERE user=?", (user,))
            db.execute("DELETE FROM person_name WHERE user=?", (user,))
            db.execute("INSERT OR IGNORE INTO forgotten VALUES (?)", (user,))

    def remember(self, user: str) -> bool:
        with self.db() as db:
            return db.execute("DELETE FROM forgotten WHERE user=?", (user,)).rowcount == 1

    # ---- Broadcasts ----

    def tick(self, look: Callable[[], dict[str, Any] | None]) -> str:
        """Writes down what was counted and looks once a minute whether the channel is live.
        Returns the summary when a broadcast has just ended."""
        self.flush()
        now = self.now()
        if now - self.last_poll < 60:
            return ""
        self.last_poll = now
        return self.on_air(look())

    def on_air(self, found: dict[str, Any] | None) -> str:
        now = self.now()
        with self.db() as db:
            live = self.store._get(db, "live")
            if found:
                if live.get("twitch") != found["id"]:
                    last = db.execute("SELECT id, end FROM streams ORDER BY end DESC LIMIT 1").fetchone()
                    start = seconds_of(found["started_at"])
                    if last and start - last[1] < AGAIN:   # only a short break
                        live = {"id": last[0], "twitch": found["id"]}
                    else:
                        live = {"id": found["id"], "twitch": found["id"]}
                        db.execute("INSERT OR IGNORE INTO streams(id, day, start, end) VALUES (?, ?, ?, ?)", (found["id"], day_of(start), start, now))
                        db.execute("DELETE FROM mod_log WHERE at < ?", (now - KEEP_MODS * 86400,))
                        if not self.store._get(db, "stats"):
                            self.store._set(db, "stats", {"since": now})
                    self.store._set(db, "live", live)
                viewers = int(found.get("viewer_count") or 0)
                db.execute("UPDATE streams SET end=?, peak=MAX(peak, ?), sum=sum+?, samples=samples+1, title=?, game=? WHERE id=?",
                           (now, viewers, viewers, found.get("title") or "", found.get("game_name") or "", live["id"]))
                db.execute("INSERT INTO moment(stream, at, viewers) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET viewers = MAX(COALESCE(viewers, 0), excluded.viewers)",
                           (live["id"], int(now // BUCKET * BUCKET), viewers))
                return ""
            if not live:
                return ""
            row = db.execute("SELECT start, end FROM streams WHERE id=?", (live["id"],)).fetchone()
            if row and now - row[1] < OFFLINE:
                return ""
            self.store._set(db, "live", {})
            worth = row and row[1] - row[0] >= 600 and now - row[1] < AGAIN
        return self.summary(live["id"]) if worth else ""

    def summary(self, stream: str) -> str:
        with self.db() as db:
            s = self.store._settings(db)
            total = self._totals(db, "stream=?", (stream,))
            if not s["stats"]["summary"] or not s["on"] or not total["messages"]:
                return ""
            best = self._people(db, "stream=?", (stream,), "messages", 1)
            liked = db.execute("SELECT name FROM stat WHERE stream=? AND kind IN ('effect', 'sound') GROUP BY name ORDER BY SUM(n) DESC LIMIT 1", (stream,)).fetchone()
        new, fired = total["new"], total["effects"] + total["sounds"]
        text = f"📊 Das war der Stream: {some(total['messages'], 'Nachricht', 'Nachrichten')} von {some(total['chatters'], 'Person', 'Leuten')}"
        text += f", {new} davon zum ersten Mal hier." if new else "."
        text += f" {some(fired, 'Effekt oder Sound', 'Effekte und Sounds')}, am beliebtesten: {liked[0]}." if fired and liked else ""
        text += f" Am meisten geschrieben hat {best[0]['name']}." if best else ""
        text += f" {some(total['follows'], 'neuer Follower', 'neue Follower')}." if total["follows"] else ""
        return text + " Danke, dass ihr da wart! 💜"

    # ---- Answers in the chat ----

    def about(self, user: str, name: str) -> str:
        self.flush()
        with self.db() as db:
            if db.execute("SELECT 1 FROM forgotten WHERE user=?", (user,)).fetchone():
                return f"@{name} dich zähle ich nicht mit. Mit !zählmich fange ich wieder an."
            messages, actions, streams = db.execute(
                "SELECT COALESCE(SUM(messages), 0), COALESCE(SUM(actions), 0), COUNT(DISTINCT NULLIF(stream, '')) FROM person WHERE user=?", (user,)).fetchone()
        return (f"@{name} du hast {some(messages, 'Nachricht', 'Nachrichten')} geschrieben, {actions}-mal etwas im Stream ausgelöst"
                f" und warst in {some(streams, 'Stream', 'Streams')} im Chat dabei.")

    def top(self) -> str:
        self.flush()
        month = day_of(self.now())[:8] + "01"
        with self.db() as db:
            best = self._people(db, "day >= ?", (month,), "messages", 5)
        if not best:
            return "Diesen Monat hat noch niemand etwas geschrieben."
        return "Meiste Nachrichten diesen Monat: " + " · ".join(f"{n}. {p['name']} ({p['messages']})" for n, p in enumerate(best, 1))

    # ---- Reading, for the control program ----

    @staticmethod
    def _totals(db: sqlite3.Connection, where: str, args: tuple) -> dict[str, int]:
        found = dict(db.execute(f"SELECT kind, SUM(n) FROM stat WHERE {where} GROUP BY kind", args).fetchall())
        total = {key: found.get(kind, 0) for kind, key in TOTALS.items()}
        total["chatters"] = db.execute(f"SELECT COUNT(DISTINCT user) FROM person WHERE {where} AND messages > 0", args).fetchone()[0]
        streams, minutes, peak, seen, samples = db.execute(
            f"SELECT COUNT(*), SUM(end - start) / 60, MAX(peak), SUM(sum), SUM(samples) FROM (SELECT *, id AS stream FROM streams) WHERE {where}", args).fetchone()
        return {**total, "streams": streams, "minutes": round(minutes or 0), "peak": peak or 0, "average": round((seen or 0) / samples) if samples else 0}

    def _people(self, db: sqlite3.Connection, where: str, args: tuple, by: str, limit: int) -> list[dict[str, Any]]:
        """The most active viewers, without the streamer and the bot itself."""
        own = (self.store._settings(db)["channel"].lower(), self.store._get(db, "status").get("login", "").lower())
        rows = db.execute(f"""SELECT COALESCE(NULLIF(n.name, ''), 'unbekannt'), SUM(p.messages), SUM(p.actions) FROM person p LEFT JOIN person_name n ON n.user = p.user
            WHERE {where} AND COALESCE(n.login, '') NOT IN (?, ?) GROUP BY p.user HAVING SUM(p.{by}) > 0 ORDER BY SUM(p.{by}) DESC, 1 LIMIT ?""", (*args, *own, limit))
        return [{"name": r[0], "messages": r[1], "actions": r[2]} for r in rows]

    def overview(self, span: str, stream: str = "") -> dict[str, Any]:
        """span: "stream" (the newest, or the given one), "7", "30" (days) or "all"."""
        now = self.now()
        today = date.fromisoformat(day_of(now))
        with self.db() as db:
            live, since = self._live(db), self.store._get(db, "stats").get("since", 0)
            streams = [{"id": r[0], "start": r[1], "end": r[2], "title": r[3], "game": r[4], "live": r[0] == live}
                       for r in db.execute("SELECT id, start, end, title, game FROM streams ORDER BY start DESC LIMIT 100")]
            before, curve, first = None, [], today
            if span == "stream" and not streams:
                span = "7"
            if span == "stream":
                at = next((n for n, s in enumerate(streams) if s["id"] == stream), 0)
                chosen = streams[at]
                where, args = "stream=?", (chosen["id"],)
                if at + 1 < len(streams):
                    before = self._totals(db, where, (streams[at + 1]["id"],))
                points = {r[0]: (r[1], r[2]) for r in db.execute("SELECT at, messages, viewers FROM moment WHERE stream=?", args)}
                if points:
                    curve = [{"at": t, "messages": points.get(t, (0, None))[0], "viewers": points.get(t, (0, None))[1]}
                             for t in range(min(points), max(points) + 1, BUCKET)]
            else:
                chosen = None
                if span == "all":
                    where, args = "day >= ?", ("",)
                    first = max(date.fromisoformat(day_of(since or now)), today - timedelta(days=89))
                else:
                    days = int(span)
                    first = today - timedelta(days=days - 1)
                    where, args = "day BETWEEN ? AND ?", (first.isoformat(), today.isoformat())
                    earlier = first - timedelta(days=days)
                    if since and day_of(since) <= earlier.isoformat():   # only a fair comparison if it was counted the whole time
                        before = self._totals(db, where, (earlier.isoformat(), (first - timedelta(days=1)).isoformat()))
                written = dict(db.execute("SELECT day, SUM(n) FROM stat WHERE kind='message' AND day >= ? GROUP BY day", (first.isoformat(),)).fetchall())
                curve = [{"day": d, "messages": written.get(d, 0)} for d in ((first + timedelta(days=n)).isoformat() for n in range((today - first).days + 1))]
            top = {kind: [{"name": r[0], "n": r[1]} for r in db.execute(
                f"SELECT name, SUM(n) FROM stat WHERE {where} AND kind=? GROUP BY name ORDER BY SUM(n) DESC, name LIMIT 8", (*args, kind))] for kind in LISTS}
            return {
                "now": now, "since": since, "range": span, "stream": chosen["id"] if chosen else "", "streams": streams,
                "totals": self._totals(db, where, args), "before": before, "curve": curve, "top": top,
                "writers": self._people(db, where, args, "messages", 10), "doers": self._people(db, where, args, "actions", 10),
                "mods": [{"name": r[0], "n": r[1]} for r in db.execute(f"SELECT mod, COUNT(*) FROM mod_log WHERE {where} GROUP BY mod ORDER BY 2 DESC, 1", args)],
                "log": [dict(zip(("id", "at", "mod", "action", "target", "detail"), r)) for r in db.execute(
                    f"SELECT id, at, mod, action, target, detail FROM mod_log WHERE {where} ORDER BY id DESC LIMIT 300", args)],
                "problem": self.store._get(db, "stats_problem").get("text", ""),
            }


# ---- What Twitch reports besides the chat ----

def on_follow(event: dict[str, Any], stats: Stats) -> None:
    stats.add("follow", stats.public(event.get("user_id") or "", event.get("user_name") or ""))


def on_notice(event: dict[str, Any], stats: Stats) -> None:
    """Subs, gifts and raids. Notices of the other channels in a shared chat have their own names and are left out."""
    kind = event.get("notice_type")
    name = "" if event.get("chatter_is_anonymous") else stats.public(event.get("chatter_user_id") or "", event.get("chatter_user_name") or "")
    if kind in ("sub", "resub"):
        stats.add("sub", name)
    elif kind == "community_sub_gift":
        stats.add("gift", name, n=int(event[kind].get("total") or 1))
    elif kind == "sub_gift" and not event[kind].get("community_gift_id"):   # otherwise already part of the bundle
        stats.add("gift", name)
    elif kind == "raid":
        stats.add("raid", event[kind].get("user_name") or "")


PLAIN = {"clear": "Chat geleert", "emoteonly": "Nur Emotes an", "emoteonlyoff": "Nur Emotes aus", "uniquechat": "Keine Wiederholungen an",
         "uniquechatoff": "Keine Wiederholungen aus", "subscribers": "Nur Subs an", "subscribersoff": "Nur Subs aus", "slowoff": "Langsamer Chat aus",
         "followersoff": "Nur Follower aus", "unban": "Entbannt", "untimeout": "Timeout aufgehoben", "mod": "Zum Mod gemacht", "unmod": "Mod entfernt",
         "vip": "Zum VIP gemacht", "unvip": "VIP entfernt", "unraid": "Raid abgebrochen", "ban": "Gebannt", "timeout": "Timeout", "warn": "Verwarnt",
         "delete": "Nachricht gelöscht", "raid": "Raid gestartet", "slow": "Langsamer Chat an", "followers": "Nur Follower an",
         "add_blocked_term": "Wort gesperrt", "remove_blocked_term": "Wort entsperrt", "add_permitted_term": "Wort erlaubt", "remove_permitted_term": "Wort nicht mehr erlaubt",
         "approve_unban_request": "Entbannung angenommen", "deny_unban_request": "Entbannung abgelehnt"}


def on_moderation(event: dict[str, Any], stats: Stats, bot: str) -> None:
    """Everything mods do in Twitch itself: bans, timeouts, deleted messages, ..."""
    action = event.get("action") or ""
    if action not in PLAIN:
        return   # e.g. shared_chat_ban: happened in another channel
    if action == "delete" and event.get("moderator_user_id") == bot:
        return   # the bot's own chat protection has already written it down
    info = event.get(action) or event.get("unban_request" if "unban_request" in action else "automod_terms" if action.endswith("term") else "") or {}
    detail = info.get("reason") or info.get("moderator_message") or ""
    if action == "timeout" and info.get("expires_at"):
        minutes = max(1, math.ceil((seconds_of(info["expires_at"]) - stats.now()) / 60 - 0.1))
        length = some(minutes, "Minute", "Minuten") if minutes < 120 else some(round(minutes / 60), "Stunde", "Stunden") if minutes < 2880 else some(round(minutes / 1440), "Tag", "Tage")
        detail = f"{length}{f', {detail}' if detail else ''}"
    elif action == "slow":
        detail = f"{info.get('wait_time_seconds')} Sekunden"
    elif action == "raid":
        detail = some(int(info.get("viewer_count") or 0), "Zuschauer", "Zuschauer")
    elif info.get("terms"):
        detail = ", ".join(info["terms"])
    stats.mod(event.get("moderator_user_name") or "Twitch", PLAIN[action], info.get("user_name") or "", detail)
