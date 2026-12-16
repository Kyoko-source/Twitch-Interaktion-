"""The bot's extras: counters, quotes, regular messages, greetings and chat protection.

Everything here is optional and switched on in the control program. The edit functions are shared
by chat and program and raise ValueError with a message for the user.
"""
from __future__ import annotations

import random
import re
import secrets
import time
from collections import deque
from typing import Any, Callable

from .twitch_bot_stats import BOTS, Stats
from .twitch_bot_store import Store, plain

Settings = dict[str, Any]
TLDS = "com|de|net|org|gg|tv|io|link|xyz|ru|info|shop|app|live|eu|ch|online|site|club|store|dev|page|top|click|stream"
# Short endings that also appear in normal writing ("ok.so") only count with something behind the slash.
LINK = re.compile(rf"(?:https?://|www\.)([^\s/]+)|(?<![\w@.-])((?:[a-z0-9-]+\.)+(?:{TLDS}))(?![\w-])|(?<![\w@.-])((?:[a-z0-9-]+\.)+[a-z]{{2,}})/\S", re.I)


# ---- Editing ----

def _free_name(s: Settings, name: str, taken: set[str], old: str = "") -> str:
    name = plain(name)
    if not name or len(name) > 30:
        raise ValueError("Der Name braucht 1 bis 30 Buchstaben oder Zahlen.")
    if name != old and (name in taken or name in s["commands"] or name in s["counters"]):
        raise ValueError(f"!{name} ist schon vergeben.")
    return name


def put_counter(s: Settings, label: str, emoji: str, taken: set[str], old: str = "") -> None:
    label, old = " ".join(label.split()), plain(old)
    name = _free_name(s, label, taken, old)
    if old not in s["counters"] and len(s["counters"]) >= 10:
        raise ValueError("Mehr als 10 Zähler gehen nicht.")
    before = s["counters"].pop(old, {"value": 0, "show": True})
    s["counters"][name] = {**before, "label": label, "emoji": emoji.strip() or "🔢"}


def count(s: Settings, name: str, add: int = 0, value: int | None = None) -> dict[str, Any]:
    counter = s["counters"][name]
    counter["value"] = max(0, min(999_999, counter["value"] + add if value is None else value))
    return counter


def add_quote(s: Settings, text: str) -> int:
    text = " ".join(text.split())
    if not text or len(text) > 400:
        raise ValueError("Ein Zitat braucht 1 bis 400 Zeichen.")
    if len(s["quotes"]) >= 500:
        raise ValueError("Mehr als 500 Zitate gehen nicht.")
    number = max((q["n"] for q in s["quotes"]), default=0) + 1
    s["quotes"].append({"n": number, "text": text, "at": int(time.time())})
    return number


def drop_quote(s: Settings, number: int) -> bool:
    before = len(s["quotes"])
    s["quotes"] = [q for q in s["quotes"] if q["n"] != number]
    return len(s["quotes"]) < before


def put_timer(s: Settings, text: str, minutes: int, on: bool, timer_id: str = "") -> None:
    text = " ".join(text.split())
    if not text or len(text) > 450:
        raise ValueError("Die Nachricht braucht 1 bis 450 Zeichen.")
    new = {"id": timer_id or secrets.token_hex(4), "text": text, "minutes": minutes, "on": on}
    if timer_id in {t["id"] for t in s["timers"]}:
        s["timers"] = [new if t["id"] == timer_id else t for t in s["timers"]]
    elif len(s["timers"]) >= 10:
        raise ValueError("Mehr als 10 Nachrichten gehen nicht.")
    else:
        s["timers"].append(new)


def clean_login(name: str) -> str:
    """"@Mia", "mia" or a twitch.tv link -> "mia"."""
    name = name.strip().lower().rstrip("/").rsplit("/", 1)[-1].lstrip("@")
    if not re.fullmatch(r"[a-z0-9_]{2,25}", name):
        raise ValueError("Das ist kein Twitch-Name.")
    return name


def clean_domain(text: str) -> str:
    domain = re.sub(r"^(https?://)?(www\.)?", "", text.strip().lower()).split("/")[0]
    if not re.fullmatch(r"([a-z0-9-]+\.)+[a-z]{2,}", domain):
        raise ValueError(f"„{text.strip()}“ ist keine Internetadresse.")
    return domain


# ---- Running ----

def foreign_link(text: str, allowed: list[str]) -> bool:
    for match in LINK.finditer(text):
        host = next(g for g in match.groups() if g).lower().split("@")[-1].split(":")[0].removeprefix("www.").rstrip(".,!?)")
        if not any(host == d or host.endswith(f".{d}") for d in allowed):
            return True
    return False


class Extras:
    def __init__(self, store: Store, play: Callable[[str, str], bool], say: Callable[[str], None],
                 delete: Callable[[str], bool], clock: Callable[[], float] = time.monotonic, now: Callable[[], float] = time.time,
                 stats: Stats | None = None):
        self.store, self.play, self.say, self.delete, self.clock, self.now = store, play, say, delete, clock, now
        self.stats = stats or Stats(store)
        self.known: set[str] = set()
        self.history: dict[str, deque[tuple[float, str]]] = {}
        self.permits: dict[str, float] = {}
        self.messages = 0
        self.timers: dict[str, tuple[float, int]] = {}
        self.last_timer = self.last_hint = self.last_welcome = float("-inf")

    def protect(self, s: Settings, message: dict[str, Any]) -> bool:
        """True if the message broke a rule and is gone. VIPs and mods may do anything."""
        guard, login = s["guard"], message["login"]
        if message["level"] >= 2:
            return False
        reason = ""
        if guard["links"] and self.permits.get(login, 0) < self.clock() and foreign_link(
                message["text"], [*guard["allowed"], *(["open.spotify.com"] if message["text"].lower().startswith("!song ") else [])]):
            reason = "bitte keine Links. Ein Mod kann dir das mit !erlauben freigeben."
        elif guard["spam"] and self.spam(message):
            reason = "bitte nicht spammen."
        if not reason or not self.delete(message["id"]):
            return False
        self.stats.mod("Bot", "Nachricht gelöscht", message["name"], "Link" if "Links" in reason else "Spam")
        if self.clock() - self.last_hint > 20:
            self.last_hint = self.clock()
            self.say(f"@{message['name']} {reason}")
        return True

    def spam(self, message: dict[str, Any]) -> bool:
        text, now = message.get("words", message["text"]), self.clock()
        if re.search(r"(\S)\1{24,}", text):
            return True
        letters = [c for c in text if c.isalpha()]
        if len(letters) >= 30 and sum(c.isupper() for c in letters) > len(letters) * 0.85:
            return True
        if message.get("combo") and not text.strip():
            return False   # only emotes: that is how a combo is made
        same = " ".join(message["text"].lower().split())
        if same.startswith("!") or len(same) < 4:
            return False   # commands have their own pause, and "gg" is fine
        if len(self.history) > 2000:
            self.history = {u: h for u, h in self.history.items() if h and now - h[-1][0] < 30}
        history = self.history.setdefault(message["user"], deque(maxlen=10))
        history.append((now, same))
        return sum(1 for at, old in history if old == same and now - at < 30) >= 4

    def arrive(self, s: Settings, message: dict[str, Any]) -> None:
        """Greets newcomers and plays the entrance of regulars, at most every 12 hours."""
        self.messages += 1
        user, entrance = message["user"], s["entrances"].get(message["login"])
        if user in self.known and not entrance:
            return
        new = self.store.meet(user)
        self.known.add(user)
        if new and message["login"].lower() not in BOTS:
            self.stats.add("new")
        if not s["on"]:
            return
        if entrance:
            if self.store.enter(user, 12 * 3600):
                self.play(entrance, message["name"])
        elif new and s["welcome"]["on"] and message["level"] == 0 and self.clock() - self.last_welcome > 10:
            self.last_welcome = self.clock()   # a raid must not flood the chat with greetings
            if s["welcome"]["action"]:
                self.play(s["welcome"]["action"], message["name"])
            self.say(s["welcome"]["text"].replace("{name}", message["name"]))

    def tick(self, s: Settings) -> None:
        """Regular messages: only after the chosen time and at least 5 chat messages since the last one."""
        now = self.clock()
        self.timers = {t["id"]: self.timers.get(t["id"], (now, self.messages)) for t in s["timers"] if t["on"]}
        if not s["on"] or now - self.last_timer < 60:
            return
        for timer in s["timers"]:
            if timer["id"] not in self.timers:
                continue
            at, messages = self.timers[timer["id"]]
            if now - at >= timer["minutes"] * 60 and self.messages - messages >= 5:
                self.timers[timer["id"]] = (now, self.messages)
                self.last_timer = now
                self.say(timer["text"])
                return


def quote_text(quote: dict[str, Any]) -> str:
    return f"„{quote['text']}“ (Nr. {quote['n']}, {time.strftime('%d.%m.%Y', time.localtime(quote['at']))})"


def pick_quote(s: Settings, wanted: str) -> str:
    if not s["quotes"]:
        return "Es gibt noch keine Zitate. Mods speichern eins mit: !zitat neu TEXT"
    if wanted.isascii() and wanted.isdigit():
        found = [q for q in s["quotes"] if q["n"] == int(wanted)]
        return quote_text(found[0]) if found else f"Zitat {wanted} gibt es nicht."
    hits = [q for q in s["quotes"] if wanted.lower() in q["text"].lower()]
    return quote_text(random.choice(hits)) if hits else "Dazu habe ich kein Zitat."
