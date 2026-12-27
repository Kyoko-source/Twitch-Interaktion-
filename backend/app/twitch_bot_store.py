"""What the chat bot and its control program share: settings, own commands, the last chat commands,
the bot's status and the program's sign-ins. One small SQLite file, because two containers write it."""
from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable, Iterator

DEFAULTS: dict[str, Any] = {"channel": "", "on": True, "who": "alle", "pause": 60, "off": [], "commands": {},
                            "counters": {"tode": {"label": "Tode", "emoji": "💀", "value": 0, "show": True}}, "corner": "oben-links",
                            "quotes": [], "timers": [], "welcome": {"on": False, "text": "Willkommen im Stream, {name}! 💜", "action": ""},
                            "entrances": {}, "guard": {"links": False, "spam": False, "allowed": ["twitch.tv", "my-aviary.de"]},
                            "rewards": {}, "songs": {"on": True, "who": "alle", "pause": 120, "show": False, "corner": "unten-links"},
                            "goal": {"on": False, "target": 300, "label": "Gemeinsames Ziel", "action": "feuerwerk", "place": "oben"}, "raffle": {"who": "alle"},
                            "party": {"who": "mods", "seconds": 60, "volume": 80, "filter": "mittel",
                                      "parts": ["ball", "beams", "sparkles", "word", "chickens", "music"], "palette": "bunt", "tempo": "normal"},
                            # percent of the normal size on stream
                            "sizes": {"counters": 100, "song": 100, "goal": 100, "raffle": 100, "draw": 100, "video": 100, "words": 100, "effects": 100, "combo": 100, "flock": 100, "clock": 100, "escalation": 100},
                            "combo": {"on": False, "start": 5},   # start: messages until it appears
                            # sleep, fox_minutes and ufo_minutes in minutes (twitch_bot_flock.py)
                            "flock": {"on": False, "max": 20, "sleep": 5, "fox": True, "fox_minutes": 20, "timeout": True, "police": True, "snipe_pause": 60, "nuke": True, "nuke_pause": 10, "drink": True, "drink_pause": 5, "drink_fast": 30, "train_pause": 10, "grill": True, "grill_pause": 10, "grill_fire": 5, "friends": True,
                                      "star": True, "funeral": True, "bits": True, "karaoke": True, "ufo": True, "ufo_minutes": 30, "zilla": True, "zilla_minutes": 90, "zilla_seconds": 9, "zilla_music": 60,
                                      "shield": True},   # channel points protect a chicken from the fox or the UFO
                            # minutes 0: until stopped; hidden: clip id -> title (twitch_bot_cinema.py)
                            "cinema": {"minutes": 10, "mute": True, "hidden": {}},
                            "clock": {"mode": "down", "seconds": 600, "label": "", "place": "oben-rechts", "action": "konfetti"},
                            "credits": {"ending": "Danke, dass ihr da wart! 💜", "speed": "normal"},
                            "tts": {"on": True, "who": "mods", "voice": "thorsten", "volume": 80, "blocked": []},
                            "video": {"on": True, "seconds": 30, "volume": 50, "small": False},
                            # how viewers fire effects and sounds; cooldowns: seconds per reward (twitch_bot_rewards.py)
                            "fx": {"chat": True, "points": False, "cooldowns": {}}, "stats": {"summary": True},
                            # grain for a message, for 100 bits and for a sub; minutes: how often a secret hat flies by (twitch_bot_hats.py)
                            "hats": {"on": False, "message": 5, "bits": 100, "sub": 250, "secret": True, "minutes": 90},
                            # cake on stream (twitch_bot_birthday.py), !verpasst (twitch_bot_recap.py), questions when the chat is quiet (twitch_bot_quiet.py)
                            "birthdays": {"on": True}, "recap": {"on": True}, "marelle": {"on": True, "pause": 120, "x": 50, "y": 45, "size": 50}, "of": {"on": True, "pause": 300, "timeout": True}, "raid": {"on": True, "volume": 80},   # raid show (twitch_bot_raid.py)
                            # points until stage 10 and for a sub; cool: minutes without anything until it sinks by one, 0 is never (twitch_bot_escalation.py)
                            "escalation": {"on": False, "full": 2500, "sub": 250, "cool": 10, "side": "links", "always": True, "volume": 80},
                             "quiet": {"on": False, "minutes": 5, "polls": True, "builtin": True, "own": []},
                            # place: name of the server and channel; ping: "", "here", "everyone" or the number of a role (twitch_bot_discord.py);
                            # trips, cards, roles, paper: twitch_bot_trips.py, _cards.py, _roles.py, _paper.py; game: the channel of the card game (twitch_bot_game.py), "" = everywhere
                            "discord": {"announce": False, "report": True, "guild": "", "channel": "", "place": "", "ping": "",
                                        "trips": True, "cards": True, "friends": True, "roles": False, "paper": False, "crop": [0, 0, 18.3, 22.2],
                                        "game": "", "game_place": ""}, "people": []}   # people: former bot accounts, may still use the program
GROUPS = ("cinema", "clock", "credits", "combo", "flock", "party", "sizes", "songs", "goal", "raffle", "tts", "video", "fx", "stats", "hats", "birthdays", "recap", "quiet", "discord", "raid", "escalation", "marelle", "of")   # fixed fields inside, so new ones get their default
MAX_COMMANDS = 50
SESSION_DAYS = 180


def plain(text: str) -> str:
    """Hühner, HUEHNER and huehner are the same word."""
    text = text.lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        text = text.replace(a, b)
    return re.sub(r"[^a-z0-9]", "", text)


class Store:
    def __init__(self, folder: Path | None = None):
        self.folder = folder or Path(os.getenv("TWITCH_BOT_DATA", "/data"))
        self.path = self.folder / "twitch_bot.sqlite3"

    @contextmanager
    def db(self) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        try:
            db.execute("BEGIN IMMEDIATE")
            db.execute("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at REAL NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, login TEXT NOT NULL, created REAL NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS seen (user TEXT PRIMARY KEY, first REAL NOT NULL, entered REAL NOT NULL DEFAULT 0)")
            yield db
            db.execute("COMMIT")
        except BaseException:
            if db.in_transaction:
                db.execute("ROLLBACK")
            raise
        finally:
            db.close()

    @staticmethod
    def _get(db: sqlite3.Connection, key: str) -> dict[str, Any]:
        found = db.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
        return json.loads(found[0]) if found else {}

    @staticmethod
    def _set(db: sqlite3.Connection, key: str, value: dict[str, Any]) -> None:
        db.execute("INSERT OR REPLACE INTO kv(key, value) VALUES (?, ?)", (key, json.dumps(value, ensure_ascii=False)))

    def _settings(self, db: sqlite3.Connection) -> dict[str, Any]:
        saved = self._get(db, "settings")
        if not saved:
            try:   # the bot's first version kept a JSON file
                saved = json.loads((self.folder / "twitch_bot.json").read_text("utf-8"))
            except (FileNotFoundError, ValueError):
                saved = {}
        start = json.loads(json.dumps(DEFAULTS))
        return {**start, **{k: {**start[k], **v} if k in GROUPS else v for k, v in saved.items() if k in DEFAULTS}}

    def settings(self) -> dict[str, Any]:
        with self.db() as db:
            return self._settings(db)

    def change(self, edit: Callable[[dict[str, Any]], None]) -> dict[str, Any]:
        """Edits the settings in one step, so chat and program never overwrite each other."""
        with self.db() as db:
            settings = self._settings(db)
            edit(settings)
            self._set(db, "settings", settings)
            return settings

    def get(self, key: str) -> dict[str, Any]:
        with self.db() as db:
            return self._get(db, key)

    def set(self, key: str, value: dict[str, Any]) -> None:
        with self.db() as db:
            self._set(db, key, value)

    def edit(self, key: str, change: Callable[[dict[str, Any]], Any]) -> Any:
        """Reads, changes and saves one entry in one step; returns what change returns."""
        with self.db() as db:
            value = self._get(db, key)
            answer = change(value)
            self._set(db, key, value)
            return answer

    def meet(self, user: str) -> bool:
        """Remembers a chatter; True the very first time."""
        with self.db() as db:
            return db.execute("INSERT OR IGNORE INTO seen(user, first) VALUES (?, ?)", (user, time.time())).rowcount == 1

    def enter(self, user: str, pause: float) -> bool:
        with self.db() as db:
            return db.execute("UPDATE seen SET entered=? WHERE user=? AND entered < ?", (time.time(), user, time.time() - pause)).rowcount == 1

    def status(self) -> dict[str, Any]:
        with self.db() as db:
            return self._get(db, "status")

    def set_status(self, connected: bool, login: str = "", reason: str = "", scopes: set[str] | None = None) -> None:
        with self.db() as db:
            old = self._get(db, "status")
            self._set(db, "status", {"connected": connected, "login": login or old.get("login", ""), "reason": reason, "at": time.time(),
                                   "scopes": sorted(scopes) if scopes is not None else old.get("scopes", [])})

    def add_log(self, name: str, text: str) -> None:
        with self.db() as db:
            cur = db.execute("INSERT INTO log(at, name, text) VALUES (?, ?, ?)", (time.time(), name[:40], text[:80]))
            db.execute("DELETE FROM log WHERE id <= ?", (cur.lastrowid - 30,))

    def recent(self) -> list[dict[str, Any]]:
        with self.db() as db:
            return [{"at": r[0], "name": r[1], "text": r[2]} for r in db.execute("SELECT at, name, text FROM log ORDER BY id DESC")]

    def open_session(self, login: str) -> str:
        token = secrets.token_urlsafe(32)
        with self.db() as db:
            db.execute("DELETE FROM sessions WHERE created < ?", (time.time() - SESSION_DAYS * 86400,))
            db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (hashlib.sha256(token.encode()).hexdigest(), login, time.time()))
        return token

    def session(self, token: str) -> str | None:
        with self.db() as db:
            found = db.execute("SELECT login FROM sessions WHERE hash=? AND created >= ?",
                               (hashlib.sha256(token.encode()).hexdigest(), time.time() - SESSION_DAYS * 86400)).fetchone()
        return found[0] if found else None

    def close_session(self, token: str) -> None:
        with self.db() as db:
            db.execute("DELETE FROM sessions WHERE hash=?", (hashlib.sha256(token.encode()).hexdigest(),))


def put_command(settings: dict[str, Any], name: str, text: str, taken: set[str], old: str = "") -> str:
    """Adds, changes or renames an own command; ValueError carries a message for the user."""
    name, text, old = plain(name), " ".join(text.split()), plain(old)
    commands = settings["commands"]
    if not name:
        raise ValueError("Der Befehl braucht einen Namen aus Buchstaben oder Zahlen.")
    if len(name) > 30:
        raise ValueError("Der Name darf höchstens 30 Zeichen haben.")
    if name in taken or name in settings["counters"]:
        raise ValueError(f"!{name} ist schon vergeben.")
    if not text:
        raise ValueError("Der Befehl macht noch nichts.")
    if len(text) > 450:
        raise ValueError("Der Text ist zu lang, höchstens 450 Zeichen.")
    if old and old != name and name in commands:
        raise ValueError(f"!{name} gibt es schon.")
    if name not in commands and old not in commands and len(commands) >= MAX_COMMANDS:
        raise ValueError(f"Mehr als {MAX_COMMANDS} eigene Befehle gehen nicht.")
    if old and old != name:
        commands.pop(old, None)
    commands[name] = text
    return name
