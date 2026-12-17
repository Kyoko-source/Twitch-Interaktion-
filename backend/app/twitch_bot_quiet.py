"""When the chat has gone quiet, the bot asks something or starts a little poll ("1" or "2" in the chat).

Only while the stream is running. If nobody answers, it waits longer each time, so it never talks alone.
"""
from __future__ import annotations

import math
import random
import re
import secrets
import time
from typing import Any, Callable

from .twitch_bot_ads import ad_now
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_flock import asleep
from .twitch_bot_hats import running
from .twitch_bot_party import party_left
from .twitch_bot_recap import recap_add
from .twitch_bot_stats import BOTS, some
from .twitch_bot_store import Store

ASK, POLL = 45, 90   # seconds on stream
RESULT = 10          # seconds the result of a poll stays
MOST = 50            # own questions

QUESTIONS = [
    "Was war heute euer schönster Moment?", "Was habt ihr heute gegessen?", "Welches Spiel könntet ihr immer wieder spielen?",
    "Welches Lied geht euch gerade nicht aus dem Kopf?", "Von wo schaut ihr gerade zu?", "Welche Serie muss man unbedingt gesehen haben?",
    "Was war das erste Spiel, das ihr je gespielt habt?", "Welche Superkraft hättet ihr gern?", "Was würdet ihr auf eine einsame Insel mitnehmen?",
    "Welcher Film hat euch am meisten erschreckt?", "Was macht ihr, während ihr hier zuschaut?", "Wie heißen eure Haustiere?",
    "Welches Essen geht für euch gar nicht?", "Wovor hattet ihr als Kind Angst?", "Was ist euer unnützestes Talent?",
    "Wie seid ihr auf diesen Kanal gekommen?", "Was steht bei euch dieses Jahr noch an?", "Welches Spiel soll hier unbedingt mal laufen?",
    "Was würdet ihr mit einer Million Euro als Erstes kaufen?", "Welches Emote beschreibt euren Tag?", "In welcher Spielwelt würdet ihr gern Urlaub machen?",
    "Was ist das Peinlichste, das euch in einem Spiel passiert ist?", "Welchen Snack habt ihr gerade neben euch?", "Wenn euer Huhn reden könnte, was würde es sagen?",
]
POLLS = [
    ("Ananas auf Pizza?", "Na klar", "Niemals"), ("Hund oder Katze?", "Hund", "Katze"), ("Kaffee oder Tee?", "Kaffee", "Tee"),
    ("Süß oder salzig?", "Süß", "Salzig"), ("Sommer oder Winter?", "Sommer", "Winter"), ("Seid ihr Frühaufsteher oder Nachteulen?", "Frühaufsteher", "Nachteule"),
    ("Horror oder Komödie?", "Horror", "Komödie"), ("Controller oder Tastatur?", "Controller", "Tastatur"), ("Pommes mit Ketchup oder Mayo?", "Ketchup", "Mayo"),
    ("Was kommt zuerst in die Schüssel?", "Müsli", "Milch"), ("Meer oder Berge?", "Meer", "Berge"), ("Lieber fliegen oder unsichtbar sein?", "Fliegen", "Unsichtbar"),
    ("Schokolade oder Gummibärchen?", "Schokolade", "Gummibärchen"), ("Was war zuerst da?", "Das Huhn", "Das Ei"), ("Serie oder Film?", "Serie", "Film"),
    ("Pizza oder Döner?", "Pizza", "Döner"), ("Zombies greifen an: Was macht ihr?", "Kämpfen", "Wegrennen"), ("Lieber ins Mittelalter oder in die Zukunft?", "Mittelalter", "Zukunft"),
    ("Socken im Bett?", "Ja, immer", "Auf keinen Fall"), ("Würdet ihr allein in ein Spukhaus gehen?", "Klar", "Nie im Leben"), ("Nutella mit oder ohne Butter?", "Mit", "Ohne"),
    ("Antwortet ihr sofort auf Nachrichten?", "Sofort", "Irgendwann"), ("Gute oder schlechte Nachricht zuerst?", "Die gute", "Die schlechte"), ("Schafft ihr heute noch etwas Sinnvolles?", "Na klar", "Zuschauen reicht"),
]


def put_question(quiet: dict[str, Any], text: str, one: str, two: str) -> None:
    text, one, two = (" ".join(x.split()) for x in (text, one, two))
    if not text:
        raise ValueError("Die Frage fehlt noch.")
    if bool(one) != bool(two):
        raise ValueError("Für eine Abstimmung brauchst du beide Antworten. Sonst lass beide leer.")
    if len(quiet["own"]) >= MOST:
        raise ValueError(f"Mehr als {MOST} eigene Fragen gehen nicht.")
    if any(q["text"].lower() == text.lower() for q in quiet["own"]):
        raise ValueError("Diese Frage gibt es schon.")
    quiet["own"].append({"id": secrets.token_hex(4), "text": text[:120], "options": [one[:30], two[:30]] if one else []})


def choices(rules: dict[str, Any]) -> list[dict[str, Any]]:
    ready = [{"text": q, "options": []} for q in QUESTIONS] + [{"text": q, "options": [a, b]} for q, a, b in POLLS]
    mine = [{"text": q["text"], "options": q["options"]} for q in rules["own"]]
    found = [q for q in [*mine, *(ready if rules["builtin"] else [])] if rules["polls"] or not q["options"]]
    return found or [q for q in ready if rules["polls"] or not q["options"]]


def talk_open(talk: dict[str, Any], now: float) -> bool:
    return bool(talk) and now < talk["until"] + (RESULT if talk["options"] else 0)


def talk_start(store: Store, rules: dict[str, Any], now: float) -> bool:
    """Asks something that has not been asked for the longest time. The chat hears about it from tick()."""
    among = choices(rules)

    def start(talk: dict[str, Any]) -> bool:
        if talk_open(talk, now) or (talk and talk["options"] and not talk["done"] and now < talk["until"] + 60):
            return False
        used = talk.get("used", [])
        fresh = [q for q in among if q["text"] not in used]
        if not fresh:
            used = used[-1:]
            fresh = [q for q in among if q["text"] not in used] or among
        picked = random.choice(fresh)
        talk.clear()
        talk.update(id=secrets.token_hex(4), **picked, at=now, until=now + (POLL if picked["options"] else ASK), votes={}, told=False, done=False, used=[*used, picked["text"]][-200:])
        return True
    return store.edit("talk", start)


def tally(talk: dict[str, Any]) -> list[int]:
    votes = list(talk["votes"].values())
    return [votes.count(n) for n in range(len(talk["options"]))]


def talk_on_stream(talk: dict[str, Any], now: float) -> dict[str, Any] | None:
    if not talk_open(talk, now):
        return None
    return {"id": talk["id"], "text": talk["text"], "options": talk["options"], "counts": tally(talk), "left": max(0, math.ceil(talk["until"] - now)) if talk["options"] else 0}


class Quiet:
    """The chat side. Knows how long nobody has written anything."""

    def __init__(self, store: Store, say: Callable[[str], None], now: Callable[[], float] = time.time):
        self.store, self.say, self.now = store, say, now
        self.last, self.alone, self.stream = now(), 0, ""

    def heard(self, message: dict[str, Any]) -> None:
        if message["login"].lower() in BOTS:
            return
        self.last, self.alone = self.now(), 0
        vote = re.fullmatch(r"!?\s*([12])[.)]?", message["text"].replace("\U000e0000", "").strip())
        if vote:
            now = self.now()
            self.store.edit("talk", lambda t: t["votes"].update({message["user"]: int(vote[1]) - 1}) if t and t["options"] and now < t["until"] else None)

    def busy(self) -> bool:
        """Something else has the stream for itself right now."""
        now = self.now()
        return bool(ad_now(self.store) or cinema_on_stream(self.store.get("cinema")) or self.store.get("raffle").get("open") or party_left(self.store) > 0
                    or running(self.store.get("hunt"), now) or asleep(self.store.get("flock"), now))

    def tick(self, s: dict[str, Any]) -> None:
        now, talk = self.now(), self.store.get("talk")
        if talk and not talk["told"]:
            self.store.edit("talk", lambda t: t.update(told=True) if t["id"] == talk["id"] else None)
            if s["on"] and now < talk["until"]:
                self.say(f"📊 {talk['text']} Schreib 1 für „{talk['options'][0]}“ oder 2 für „{talk['options'][1]}“!" if talk["options"] else f"💬 {talk['text']}")
        elif talk and talk["options"] and not talk["done"] and now >= talk["until"]:
            self.finish(talk["id"], s["on"] and now < talk["until"] + 120)
        rules, stream = s["quiet"], self.store.get("live").get("id", "")
        if stream != self.stream:   # on air since a moment ago: everybody is still arriving
            self.stream, self.last, self.alone = stream, now, 0
        if not s["on"] or not rules["on"] or not stream or now - self.last < rules["minutes"] * 60 * 2 ** min(self.alone, 3) or self.busy():
            return
        if talk_start(self.store, rules, now):
            self.last, self.alone = now, self.alone + 1
            self.tick(s)   # say it at once

    def finish(self, key: str, aloud: bool) -> None:
        def close(talk: dict[str, Any]) -> dict[str, Any]:
            if talk["id"] == key:
                talk["done"] = True
            return dict(talk)
        talk = self.store.edit("talk", close)
        (a, b), (one, two) = tally(talk), talk["options"]
        if talk["id"] != key or not aloud or not a + b:
            return
        end = "Unentschieden!" if a == b else f"„{one if a > b else two}“ gewinnt!"
        self.say(f"📊 {talk['text']} {one}: {some(a, 'Stimme', 'Stimmen')}, {two}: {some(b, 'Stimme', 'Stimmen')}. {end}")
        recap_add(self.store, f"📊 {talk['text']} {end}", now=self.now())
