"""Grain and hats for the chickens. Whoever writes earns grain, bits and subs bring some more, and the shop
sells hats for it: in the panel below the stream (tools/hat-extension) or with "!kaufen NAME".

Five secret hats cannot be bought. Now and then one flies through the stream. Whoever is the only one to write
"!claim" gets it. If there are more, a sentence appears on stream, and the first of them to type it without a
mistake wins. The sentence is never written in the chat, otherwise copying would be enough.
"""
from __future__ import annotations

import base64
import binascii
import json
import random
import secrets
import sqlite3
import time
import unicodedata
from contextlib import contextmanager
from typing import Any, Callable, Iterator

from jose import JWTError, jwt

from .twitch_bot_hat_art import HATS, RARITY, SECRET, SHOP
from .twitch_bot_recap import recap_add
from .twitch_bot_stats import BOTS, some
from .twitch_bot_store import Store, plain

EARN = 30           # seconds until the next message of the same person earns grain again
FLY = 30            # seconds a secret hat flies and can be claimed
LATE = 8            # seconds for everybody else, once a second person wants it
READY = 7           # seconds the stream announces the sentence
TYPE = 60           # seconds to type it
SHOWN = 10          # seconds the result stays on stream
SENTENCES = (       # nothing a phone changes by itself: no quotes, no dashes, no three dots
    "Mein Huhn trägt heute den schönsten Hut.", "Sieben Hühner tanzen nachts auf dem Dach.", "Der Fuchs klaut leider immer meine Socken.",
    "Ohne Körner geht hier gar nichts!", "Wer zuletzt gackert, gackert am besten.", "Das Ei war zuerst da, ganz sicher.",
    "Im Hühnerstall brennt noch Licht.", "Zwei Hähne streiten um ein Würstchen.", "Heute gibt es Pizza für alle Hühner.",
    "Bitte nicht auf die Küken treten!", "Frau Henne fährt gern Traktor.", "Mein Hut, der hat drei Ecken.",
    "Das UFO parkt schon wieder falsch.", "Ich wollte nur kurz Körner kaufen.", "Gackern ist auch eine Sprache.",
    "Der Bauer schläft, die Hühner feiern.", "Ein Huhn im Anzug sieht immer gut aus.", "Warum riecht es hier nach Toast?",
    "Fünf frische Eier liegen im Nest.", "Der Panzer braucht dringend neues Öl.", "Kein Huhn bleibt heute allein zurück.",
    "Schnell, bevor der Fuchs aufwacht!", "Auf dem Misthaufen ist die Aussicht toll.", "Dieser Hut gehört zu meinem Schnabel.",
    "Hühner können fliegen, nur nicht weit.", "Morgen fange ich wirklich mit Sport an.", "Die Polizei sucht ein Huhn mit Brille.",
    "Wer hat an der Uhr gedreht?", "Ein Küken passt in jede Tasse.", "Bei Regen trägt das Huhn Gummistiefel.")


@contextmanager
def table(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        db.execute("CREATE TABLE IF NOT EXISTS hat_owner (user TEXT PRIMARY KEY, name TEXT NOT NULL, grain INTEGER NOT NULL DEFAULT 0,"
                   " worn TEXT NOT NULL DEFAULT '', owned TEXT NOT NULL DEFAULT '[]', earned REAL NOT NULL DEFAULT 0)")
        yield db


def _person(db: sqlite3.Connection, user: str) -> dict[str, Any]:
    found = db.execute("SELECT name, grain, worn, owned FROM hat_owner WHERE user=?", (user,)).fetchone() or ("", 0, "", "[]")
    return {"name": found[0], "grain": found[1], "worn": found[2], "owned": [h for h in json.loads(found[3]) if h in HATS]}


def person(store: Store, user: str) -> dict[str, Any]:
    with table(store) as db:
        return _person(db, user)


def give(store: Store, user: str, name: str, grain: int, again: float = 0, now: float | None = None) -> bool:
    """again: seconds that must have passed since the last time (for messages)."""
    now = now or time.time()
    if not user or grain <= 0:
        return False
    with table(store) as db:
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='forgotten'").fetchone() and db.execute("SELECT 1 FROM forgotten WHERE user=?", (user,)).fetchone():
            return False   # "!vergissmich"
        db.execute("INSERT OR IGNORE INTO hat_owner(user, name) VALUES (?, ?)", (user, name[:30]))
        if again:
            return db.execute("UPDATE hat_owner SET name=?, grain=grain+?, earned=? WHERE user=? AND earned <= ?", (name[:30], grain, now, user, now - again)).rowcount == 1
        db.execute("UPDATE hat_owner SET name=?, grain=grain+? WHERE user=?", (name[:30], grain, user))
        return True


def own(store: Store, user: str, name: str, hat: str, note: str = "") -> None:
    """A present: in the wardrobe and on the head at once. note: what "!verpasst" says about it."""
    with table(store) as db:
        db.execute("INSERT OR IGNORE INTO hat_owner(user, name) VALUES (?, ?)", (user, name[:30]))
        owned = _person(db, user)["owned"]
        db.execute("UPDATE hat_owner SET owned=?, worn=? WHERE user=?", (json.dumps([*owned, *([hat] if hat not in owned else [])]), hat, user))
    recap_add(store, note or f"🎩 {name} bekommt einen geheimen Hut: {HATS[hat]['name']}")


def buy(store: Store, user: str, hat: str) -> str:
    """Returns what is wrong, or nothing. A new hat is put on at once."""
    if hat not in SHOP:
        return "Diesen Hut gibt es nicht zu kaufen."
    with table(store) as db:
        me, price = _person(db, user), HATS[hat]["price"]
        if hat in me["owned"]:
            return "Den Hut hast du schon."
        if me["grain"] < price:
            return f"Dir fehlen noch {price - me['grain']} Körner."
        db.execute("UPDATE hat_owner SET grain=grain-?, owned=?, worn=? WHERE user=?", (price, json.dumps([*me["owned"], hat]), hat, user))
    return ""


def wear(store: Store, user: str, hat: str) -> str:
    """"" takes it off."""
    with table(store) as db:
        if hat and hat not in _person(db, user)["owned"]:
            return "Der Hut gehört dir noch nicht."
        db.execute("UPDATE hat_owner SET worn=? WHERE user=?", (hat, user))
    return ""


def forget(store: Store, user: str) -> None:
    with table(store) as db:
        db.execute("DELETE FROM hat_owner WHERE user=?", (user,))


def worn(store: Store, users: Any) -> dict[str, str]:
    """Who on stream wears which hat."""
    wanted = list(users)[:900]
    if not wanted:
        return {}
    with table(store) as db:
        rows = db.execute(f"SELECT user, worn FROM hat_owner WHERE worn != '' AND user IN ({','.join('?' * len(wanted))})", wanted).fetchall()
    return {user: hat for user, hat in rows if hat in HATS}


def find_hat(wanted: str, among: list[str]) -> str:
    key = plain(wanted)
    hits = [h for h in among if plain(HATS[h]["name"]) == key] or [h for h in among if key and plain(HATS[h]["name"]).startswith(key)]
    return hits[0] if len(hits) == 1 else ""


# ---- Chat ----

def earn(store: Store, rules: dict[str, Any], message: dict[str, Any], now: float) -> None:
    if not rules["on"] or message["login"].lower() in BOTS:
        return
    give(store, message["user"], message["name"], rules["message"], EARN, now)
    if message.get("bits"):
        give(store, message["user"], message["name"], max(1, message["bits"] * rules["bits"] // 100) if rules["bits"] else 0)


def thank(store: Store, rules: dict[str, Any], event: dict[str, Any]) -> None:
    """Grain for a sub. Gifts count for whoever paid for them."""
    kind = event.get("notice_type")
    info = event.get(kind or "") or {}
    if not rules["on"] or event.get("chatter_is_anonymous"):
        return
    n = {"sub": 1, "resub": 1, "community_sub_gift": int(info.get("total") or 1), "sub_gift": 0 if info.get("community_gift_id") else 1}.get(kind or "", 0)
    give(store, event.get("chatter_user_id") or "", event.get("chatter_user_name") or "", n * rules["sub"])


def answer(store: Store, word: str, user: str, rest: str) -> str:
    """"!körner", "!hüte", "!kaufen NAME", "!hut NAME", "!hut ab"."""
    if word == "huete":
        return "🎩 Hut-Laden: " + " · ".join(f"{HATS[h]['name']} {HATS[h]['price']}" for h in SHOP) + " Körner. Kaufen: !kaufen NAME"
    me = person(store, user)
    if word == "kaufen":
        hat = find_hat(rest, SHOP)
        if not hat:
            return "so geht's: !kaufen NAME. Alle Hüte: !hüte"
        return buy(store, user, hat) or f"viel Spaß mit deinem neuen Hut: {HATS[hat]['name']}! 🎩"
    if word == "hut" and plain(rest) in ("ab", "aus", "weg"):
        wear(store, user, "")
        return "dein Huhn trägt jetzt keinen Hut mehr."
    if word == "hut" and rest:
        hat = find_hat(rest, me["owned"])
        if not hat:
            return "den Hut hast du nicht. Alle Hüte: !hüte"
        wear(store, user, hat)
        return f"dein Huhn trägt jetzt: {HATS[hat]['name']} 🎩"
    mine = ", ".join(HATS[h]["name"] for h in me["owned"])
    return f"du hast {some(me['grain'], 'Korn', 'Körner')} 🌾" + (f" und diese Hüte: {mine}. Aufsetzen: !hut NAME" if mine else ". Davon gibt es Hüte für dein Huhn: !hüte")


# ---- The secret hats ----

def launch(store: Store, now: float, told: bool = True) -> bool:
    """Sends a secret hat. Hats that nobody has found yet come first. told=False: the clock announces it in the chat."""
    with table(store) as db:
        found = {h for (owned,) in db.execute("SELECT owned FROM hat_owner WHERE owned != '[]'") for h in json.loads(owned)}

    def start(hunt: dict[str, Any]) -> bool:
        if running(hunt, now):
            return False
        hunt.clear()
        hunt.update(id=secrets.token_hex(4), hat=random.choice([h for h in SECRET if h not in found] or SECRET), at=now, until=now + FLY,
                    claims={}, phase="fly", told=told, sentence="", who="")
        return True
    return store.edit("hunt", start)


def running(hunt: dict[str, Any], now: float) -> bool:
    return bool(hunt) and (hunt["phase"] in ("fly", "type") and now < hunt["until"] + 30 or hunt["phase"] in ("won", "gone") and now < hunt["until"])


def claim(store: Store, user: str, name: str, now: float) -> str:
    """Returns an answer for the chat, or nothing."""
    owned = person(store, user)["owned"]

    def grab(hunt: dict[str, Any]) -> str:
        if not running(hunt, now) or hunt["phase"] != "fly" or now >= hunt["until"] or user in hunt["claims"]:
            return ""
        if hunt["hat"] in owned:
            return "diesen Hut hast du schon. Lass ihn den anderen. 😄"
        hunt["claims"][user] = name[:30]
        if len(hunt["claims"]) == 2:
            hunt["until"] = min(hunt["until"], now + LATE)
        return ""
    return store.edit("hunt", grab)


def same(text: str, sentence: str) -> bool:
    return unicodedata.normalize("NFC", text.replace("\U000e0000", "")).strip() == sentence


def typed(store: Store, user: str, text: str, now: float) -> str:
    """The hat somebody has just won by typing the sentence, or nothing."""
    hunt = store.get("hunt")   # nearly every message ends here
    if not hunt or hunt["phase"] != "type" or user not in hunt["claims"] or not same(text, hunt["sentence"]):
        return ""

    def check(hunt: dict[str, Any]) -> str:
        if hunt.get("phase") != "type" or not hunt["show"] <= now < hunt["until"] or not same(text, hunt["sentence"]):
            return ""
        hunt.update(phase="won", who=hunt["claims"][user], until=now + SHOWN)
        return hunt["hat"]
    hat = store.edit("hunt", check)
    if hat:
        own(store, user, hunt["claims"][user], hat)
    return hat


def won_text(name: str, hat: str) -> str:
    return f"🎩 @{name} bekommt den geheimen Hut: {HATS[hat]['name']}! Herzlichen Glückwunsch! 🎉"


def step(store: Store, now: float, say: Callable[[str], None]) -> None:
    """One look at the clock: the claims are closed, or nobody has managed the sentence."""
    hunt = store.get("hunt")
    if not hunt:
        return
    if hunt["phase"] == "fly" and not hunt["told"]:
        store.edit("hunt", lambda h: h.update(told=True))
        say(f"🎩✨ Ein geheimnisvoller Hut fliegt durch den Stream! Schreib schnell !claim, du hast {FLY} Sekunden!")
    if hunt["phase"] not in ("fly", "type") or now < hunt["until"]:
        return

    def close(hunt: dict[str, Any]) -> tuple[str, list[str]]:
        if hunt["phase"] not in ("fly", "type") or now < hunt["until"]:
            return "", []
        people = list(hunt["claims"])
        stale = now > hunt["until"] + 60   # the bot was away meanwhile
        if hunt["phase"] == "type" or not people or stale:
            before = "stale" if stale else hunt["phase"]
            hunt.update(phase="gone", until=now + SHOWN)
            return before, []
        if len(people) == 1:
            hunt.update(phase="won", who=hunt["claims"][people[0]], until=now + SHOWN)
            return "won", people
        hunt.update(phase="type", sentence=random.choice(SENTENCES), show=now + READY, until=now + READY + TYPE)
        return "more", people
    what, people = store.edit("hunt", close)
    if what == "won":
        own(store, people[0], hunt["claims"][people[0]], hunt["hat"])
        say(won_text(hunt["claims"][people[0]], hunt["hat"]))
    elif what == "more":
        say(f"⌨️ {len(people)} Leute wollen den Hut! Schaut in den Stream: Gleich erscheint ein Satz. Wer ihn zuerst fehlerfrei in den Chat schreibt, bekommt den Hut. Mitmachen können: {', '.join(list(hunt['claims'].values())[:8])}{' und mehr' if len(people) > 8 else ''}")
    elif what in ("fly", "type"):
        say("🎩💨 Niemand hat den Hut bekommen. Er fliegt weiter …")


def hunt_on_stream(hunt: dict[str, Any], now: float) -> dict[str, Any] | None:
    """Public: the name of the hat only once it is won, the sentence only once it may be typed."""
    if not running(hunt, now):
        return None
    phase = hunt["phase"]
    out = {"id": hunt["id"], "phase": phase, "left": max(0, round(hunt["until"] - now, 1)), "svg": HATS[hunt["hat"]]["svg"], "claims": len(hunt["claims"]), "sentence": "", "who": "", "hat": ""}
    if phase == "type":
        out.update({"sentence": hunt["sentence"]} if now >= hunt["show"] else {"phase": "ready"})
    if phase == "won":
        out.update(who=hunt["who"], hat=HATS[hunt["hat"]]["name"])
    return out


# ---- Shop below the stream (Twitch extension) ----

class NoEntry(Exception):
    """The message is meant for viewers."""


def viewer(store: Store, token: str) -> str:
    """Checks what Twitch has signed for the panel; returns the viewer's Twitch number, or nothing if they stay anonymous."""
    secret, channel = store.get("hat_panel").get("secret", ""), store.get("channel_id").get("id", "")
    if not secret or not channel:
        raise NoEntry("Der Hut-Laden ist noch nicht eingerichtet.")
    try:
        claims = jwt.decode(token, base64.b64decode(secret), algorithms=["HS256"])
    except (JWTError, ValueError) as error:
        raise NoEntry("Bitte lade die Seite neu.") from error
    if str(claims.get("channel_id")) != channel:
        raise NoEntry("Diesen Laden gibt es nur im Kanal, zu dem der Bot gehört.")
    return str(claims.get("user_id") or "")


def save_panel(store: Store, secret: str) -> None:
    secret = secret.strip()
    try:
        ok = len(base64.b64decode(secret, validate=True)) >= 16
    except (binascii.Error, ValueError):
        ok = False
    if not ok:
        raise ValueError("Das ist kein Extension Secret. Kopier es noch einmal ganz aus der Twitch-Konsole.")
    store.set("hat_panel", {"secret": secret})


def shop(store: Store, user: str) -> dict[str, Any]:
    """Everything the panel shows. Secret hats somebody does not own are only counted."""
    me, rules = person(store, user) if user else {"name": "", "grain": 0, "worn": "", "owned": []}, store.settings()["hats"]
    entry = lambda h: {"id": h, "name": HATS[h]["name"], "rarity": HATS[h]["rarity"], "label": RARITY[HATS[h]["rarity"]], "price": HATS[h]["price"], "svg": HATS[h]["svg"], "own": h in me["owned"]}
    collected = [{**entry(h), "rarity": "legendary"} for h in me["owned"] if HATS[h]["rarity"] in ("card", "trophy")]   # the panel has no shelf of its own for them
    return {"known": bool(user), "name": me["name"], "grain": me["grain"], "worn": me["worn"], "hats": [*(entry(h) for h in SHOP), *collected],
            "found": [entry(h) for h in SECRET if h in me["owned"]], "hidden": sum(h not in me["owned"] for h in SECRET),
            "earn": {k: rules[k] for k in ("message", "bits", "sub")}}


def overview(store: Store) -> dict[str, Any]:
    """For the control program."""
    with table(store) as db:
        people, bought = 0, 0
        for (owned,) in db.execute("SELECT owned FROM hat_owner"):
            people, bought = people + 1, bought + len(json.loads(owned))
    return {"people": people, "bought": bought, "panel": bool(store.get("hat_panel").get("secret")), "flying": running(store.get("hunt"), time.time())}
