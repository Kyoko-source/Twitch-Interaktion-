"""Twitch chat bot: viewers fire the Stream Control effects and sounds from the chat.

Runs as its own container (service "bot"), so neither it nor the website can take the other down.
It reads the chat over EventSub and is operated entirely from the chat by moderators.
Keep it simple on purpose: one rule for viewers ("!" plus a name) and one !hilfe.

    python -m app.twitch_bot login           one-time sign-in of the bot account (prints a code)
    python -m app.twitch_bot channel NAME    the channel whose chat it serves
    python -m app.twitch_bot                 run
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import sys
import threading
import time
from collections import deque
from typing import Any, Callable

import requests
from websockets.sync.client import connect

from . import stream_control
from .twitch_bot_client import AUTH, CLIENT_ID, DEVICE_GRANT, SCOPES, NotReady, Twitch, log, save_login
from .twitch_bot_extras import Extras, add_quote, clean_login, count, drop_quote, pick_quote
from .twitch_bot_store import Store, plain, put_command

SOUND_LIST = os.getenv("TWITCH_BOT_SOUNDS", "http://frontend/stream-media/sounds/sounds.json")
EVENTSUB = "wss://eventsub.wss.twitch.tv/ws"

# chat word -> (effect, seconds, emoji). Seconds and emoji as in frontend/src/stream/effects.js.
EFFECTS: dict[str, tuple[str, int, str]] = {
    "konfetti": ("confetti-cannon", 8, "🎉"), "konfettiregen": ("confetti-rain", 12, "🎊"), "feuerwerk": ("fireworks", 12, "🎆"),
    "ballons": ("balloons", 12, "🎈"), "goldregen": ("gold-rain", 10, "🪙"), "geldregen": ("money-rain", 10, "💸"),
    "sterne": ("stars", 10, "✨"), "herzen": ("hearts", 10, "💖"), "applaus": ("applause", 7, "👏"),
    "disco": ("disco", 15, "🪩"), "regenbogen": ("rainbow", 10, "🌈"), "hype": ("hype", 7, "🔥"),
    "noir": ("noir-rain", 25, "🌧️"), "gewitter": ("thunderstorm", 20, "⛈️"), "schnee": ("snow", 25, "❄️"),
    "nebel": ("fog", 20, "🌫️"), "sandsturm": ("sandstorm", 15, "🏜️"), "herbst": ("autumn", 20, "🍂"),
    "kirschblüten": ("sakura", 20, "🌸"), "unterwasser": ("underwater", 15, "🐠"), "feuer": ("fire", 12, "🔥"),
    "eiszeit": ("frost", 15, "🧊"), "sonnenuntergang": ("sunset", 15, "🌅"), "nachtsicht": ("night-vision", 15, "🟢"),
    "vhs": ("vhs", 15, "📼"), "glitch": ("glitch", 5, "📺"), "matrix": ("matrix", 12, "💾"),
    "altfilm": ("old-film", 15, "🎞️"), "tvaus": ("crt-off", 4, "📴"), "bass": ("shockwave", 6, "💥"),
    "riss": ("glass-crack", 6, "🪟"), "spotlight": ("spotlight", 10, "🔦"), "schwindel": ("dizzy", 6, "💫"),
    "hypnose": ("hypno", 8, "🌀"), "hühner": ("chicken-run", 10, "🐔"), "eier": ("egg-rain", 10, "🥚"),
    "federn": ("feathers", 10, "🪶"), "popcorn": ("popcorn", 8, "🍿"), "pizza": ("pizza", 10, "🍕"),
    "lachen": ("laugh", 6, "😂"), "horror": ("horror", 12, "👻"), "brille": ("sunglasses", 6, "😎"),
    "gg": ("gg", 5, "🏆"), "rip": ("rip", 6, "🪦"), "f": ("respect", 5, "🫡"),
    "clutch": ("clutch", 5, "⚡"), "fail": ("fail", 5, "🎺"), "wow": ("wow", 5, "😮"),
    "countdown": ("countdown", 5, "⏱️"),
}
ADS = {"marelle": "marelle-trailer", "afterplay": "after-play"}
WHO = {"alle": 0, "subs": 1, "vips": 2, "mods": 3}
WHO_TEXT = {"alle": "alle", "subs": "Subs, VIPs und Mods", "vips": "VIPs und Mods", "mods": "nur Mods"}
GAP = 10   # seconds between two effects, whoever fires them
RESERVED = {"hilfe", "effekte", "sounds", "sound", "bot", "befehl", "stopp", "stop", "werbung", "zitat", "so", "erlauben"}


WORDS = {plain(word): value for word, value in EFFECTS.items()}


def find(word: str, sounds: list[dict]) -> tuple[str, int, str | None] | None:
    """The effect or sound with exactly this name, as arguments for the stream."""
    if word in WORDS:
        return (*WORDS[word][:2], None)
    return next((("sound", 10, s["id"]) for s in sounds if plain(s["label"]) == word), None)


def taken(sounds: list[dict]) -> set[str]:
    """Names an own command cannot have."""
    return {*WORDS, *RESERVED, *(plain(s["label"]) for s in sounds)}


def split_lines(intro: str, words: list[str], limit: int = 450) -> list[str]:
    lines, line = [], intro
    for word in words:
        if len(line) + len(word) + 1 > limit:
            lines.append(line)
            line = ""
        line = f"{line} {word}".strip()
    return [*lines, line]


def rank(badges: list[dict]) -> int:
    have = {b.get("set_id") for b in badges}
    if have & {"broadcaster", "moderator", "lead_moderator"}:
        return 3
    if "vip" in have:
        return 2
    return 1 if have & {"subscriber", "founder"} else 0


# ---- Commands ----

class Commands:
    """Turns chat messages into effects and answers. Knows nothing about the network."""

    def __init__(self, store: Store, fire: Callable[..., Any], say: Callable[[str], None],
                 sounds: Callable[[], list[dict]], clock: Callable[[], float] = time.monotonic,
                 delete: Callable[[str], bool] = lambda _: False, shoutout: Callable[[str], str] = lambda _: ""):
        self.store, self.fire_event, self.say, self.sounds, self.clock = store, fire, say, sounds, clock
        self.settings, self.who = store.settings(), ""
        self.shoutout, self.extras = shoutout, Extras(store, self.play, say, delete, clock)
        self.last_effect = float("-inf")
        self.last_by_user: dict[str, float] = {}
        self.last_info: dict[str, float] = {}

    def message(self, message: dict[str, Any]) -> None:
        """Every chat message, command or not."""
        settings = self.store.settings()
        if settings["on"] and self.extras.protect(settings, message):
            return
        self.extras.arrive(settings, message)
        if message["text"].startswith("!"):
            self.handle(message["user"], message["text"], message["level"], message["name"])

    def play(self, word: str, who: str, sign: str = "") -> bool:
        """An effect or sound that did not come from a command: greeting, entrance, channel points."""
        action = find(word, self.sounds())
        if action:
            self.fire_event(action[0], action[1], sound=action[2])
            self.store.add_log(who, f"{sign}{word}")
        return bool(action)

    def handle(self, user_id: str, text: str, level: int, name: str = "") -> None:
        match = re.match(r"!(\S+)\s*(.*)", text.replace("\U000e0000", "").strip(), re.S)
        if not match:
            return
        word, rest = plain(match[1]), match[2].strip()
        self.settings, self.who = self.store.settings(), name   # may have changed in the program
        if level >= 3 and self.moderate(word, rest):
            return
        if not self.settings["on"]:
            return
        if word == "effekte":
            self.info(word, level, lambda: split_lines("Effekte:", [f"!{w}" for w in EFFECTS if plain(w) not in self.settings["off"]]))
        elif word == "sounds" or (word == "sound" and not rest):
            self.info("sounds", level, self.sound_lines)
        elif word == "hilfe":
            self.info("hilfe", level, self.help_lines)
        elif word == "sound":
            self.sound(user_id, rest, level)
        elif word == "zitat":
            self.info(word, level, lambda: [pick_quote(self.settings, rest)])
        elif word in self.settings["counters"]:
            self.info(word, level, lambda: [self.counter_text(self.settings["counters"][word])])
        elif word in self.settings["off"]:
            return   # switched off in the program
        elif word in WORDS:
            if self.allowed(user_id, level):
                self.fire(*WORDS[word][:2], label=word)
        elif word in self.settings["commands"]:
            self.own(word, user_id, level, name)
        elif any(plain(s["label"]) == word for s in self.sounds()):
            self.sound(user_id, word, level)

    def fire(self, effect: str, seconds: int, label: str = "", **extra: Any) -> None:
        self.fire_event(effect, seconds, **extra)
        if label:
            self.store.add_log(self.who, f"!{label}")

    def own(self, word: str, user_id: str, level: int, name: str) -> None:
        """A command made by the mods: leading !names are fired, the rest is written."""
        words, actions = self.settings["commands"][word].split(), []
        while words and words[0].startswith("!") and len(actions) < 3 and (action := find(plain(words[0]), self.sounds())):
            actions.append(action)
            words.pop(0)
        text = " ".join(words).replace("{name}", name)
        if not actions:
            self.info(word, level, lambda: [text])
        elif self.allowed(user_id, level):
            for n, (effect, seconds, sound) in enumerate(actions):
                self.fire(effect, seconds, label="" if n else word, sound=sound)
            if text:
                self.say(text)

    def help_lines(self) -> list[str]:
        s = self.settings
        own = [f"!{name}" for name in [*sorted(s["commands"]), *s["counters"], *(["zitat"] if s["quotes"] else [])]]
        return split_lines("Schreib ! und einen Namen, zum Beispiel !konfetti oder !pizza. Alle Namen: !effekte und !sounds"
                           + (" · Außerdem:" if own else ""), own)

    @staticmethod
    def counter_text(counter: dict[str, Any]) -> str:
        return f"{counter['emoji']} {counter['label']}: {counter['value']}"

    def info(self, key: str, level: int, lines: Callable[[], list[str]]) -> None:
        """Text answers at most every 10 seconds each, so nobody can make the bot flood the chat."""
        now = self.clock()
        if level < 3 and now - self.last_info.get(key, float("-inf")) < 10:
            return
        self.last_info[key] = now
        for line in lines():
            self.say(line)

    def allowed(self, user_id: str, level: int) -> bool:
        now = self.clock()
        if level < 3:
            if level < WHO[self.settings["who"]]:
                return False
            wait = max(self.last_effect + GAP, self.last_by_user.get(user_id, float("-inf")) + self.settings["pause"]) - now
            if wait > 0:
                self.info("wait", 0, lambda: [f"Kurz Pause, der nächste Effekt geht in {int(wait) + 1} Sekunden."])
                return False
        self.last_effect = self.last_by_user[user_id] = now
        if len(self.last_by_user) > 5000:
            limit = now - self.settings["pause"]
            self.last_by_user = {u: t for u, t in self.last_by_user.items() if t > limit}
        return True

    def sound_lines(self) -> list[str]:
        names = [f"!{plain(s['label'])}" for s in self.sounds() if plain(s["label"]) not in self.settings["off"]]
        return split_lines("Sounds:", names) if names else ["Gerade sind keine Sounds da."]

    def sound(self, user_id: str, wanted: str, level: int) -> None:
        key = plain(wanted)
        if not key:
            return
        named = [(n, s) for s in self.sounds() if (n := plain(s["label"])) not in self.settings["off"]]
        hits = [s for n, s in named if n == key] or [s for n, s in named if n.startswith(key)] or [s for n, s in named if key in n]
        if not hits:
            self.info("unknown", level, lambda: ["Den Sound kenne ich nicht. Alle Sounds: !sounds"])
        elif self.allowed(user_id, level):
            self.fire("sound", 10, label=plain(hits[0]["label"]), sound=hits[0]["id"])

    def moderate(self, word: str, rest: str) -> bool:
        """Moderator commands; True if the message was one."""
        if word in ("stopp", "stop"):
            self.fire("stop", 10)
        elif word == "werbung":
            video = ADS.get(plain(rest))
            if video:
                self.fire("ad", 10, video=video)
            else:
                self.say("So geht's: !werbung marelle oder !werbung afterplay")
        elif word == "befehl":
            self.edit_command(rest)
        elif word == "bot":
            self.configure(rest.lower().split())
        elif word in self.settings["counters"]:
            self.count(word, rest)
        elif word == "zitat" and rest.split(" ")[0].lower() in ("neu", "weg"):
            self.edit_quote(rest)
        elif word in ("so", "erlauben"):
            self.for_user(word, rest)
        else:
            return False
        return True

    def count(self, name: str, rest: str) -> None:
        """!tode counts up, !tode - down, !tode 5 sets it."""
        if rest.isascii() and rest.isdigit():
            change: dict[str, int] = {"value": int(rest[:7])}
        else:
            change = {"add": -1 if rest == "-" else 1}
        s = self.store.change(lambda s: count(s, name, **change) if name in s["counters"] else None)
        if name in s["counters"]:
            self.say(self.counter_text(s["counters"][name]))

    def edit_quote(self, rest: str) -> None:
        action, _, text = rest.partition(" ")
        answer: list[str] = []

        def edit(s: dict[str, Any]) -> None:
            if action.lower() == "neu":
                answer.append(f"Zitat {add_quote(s, text)} gespeichert.")
            elif text.strip().isdigit() and drop_quote(s, int(text)):
                answer.append(f"Zitat {text.strip()} gelöscht.")
            else:
                answer.append("So geht's: !zitat neu TEXT oder !zitat weg NUMMER")
        try:
            self.store.change(edit)
        except ValueError as error:
            answer = [str(error)]
        self.say(answer[0])

    def for_user(self, word: str, rest: str) -> None:
        try:
            login = clean_login(rest)
        except ValueError:
            self.say(f"So geht's: !{word} NAME")
            return
        if word == "so":
            self.say(self.shoutout(login))
        else:
            self.extras.permits[login] = self.clock() + 60
            self.say(f"@{login} darf jetzt eine Minute lang Links schicken.")

    def edit_command(self, rest: str) -> None:
        commands = self.settings["commands"]
        action, _, tail = rest.partition(" ")
        name, _, text = tail.strip().partition(" ")
        name, text = plain(name), text.strip()
        if action == "neu" and name and text:
            try:
                self.store.change(lambda s: put_command(s, name, text, taken(self.sounds())))
                self.say(f"Gespeichert: !{name}")
            except ValueError as error:
                self.say(str(error))
        elif action == "weg" and name in commands:
            self.store.change(lambda s: s["commands"].pop(name, None))
            self.say(f"Gelöscht: !{name}")
        else:
            self.say("So geht's: !befehl neu discord Komm vorbei: LINK · mit Effekt und Sound: "
                     "!befehl neu sieg !konfetti !tuturu GG {name}! · löschen: !befehl weg sieg")

    def configure(self, words: list[str]) -> None:
        new: dict[str, Any] = {}
        if words in (["an"], ["aus"]):
            new["on"] = words == ["an"]
        elif len(words) == 1 and words[0] in WHO:
            new["who"] = words[0]
        elif len(words) == 2 and words[0] == "pause" and words[1].isascii() and words[1].isdigit():
            new["pause"] = min(int(words[1]), 3600)
        elif words:
            self.say("So geht's: !bot an · !bot aus · !bot alle / subs / vips / mods (wer darf) · !bot pause 60 (Sekunden pro Person)")
            return
        s = self.store.change(lambda old: old.update(new)) if new else self.settings
        self.say(f"Bot ist {'an' if s['on'] else 'aus'}. Effekte dürfen: {WHO_TEXT[s['who']]}, jede Person alle {s['pause']} Sekunden.")


# ---- Connections ----

_sounds: tuple[float, list[dict]] = (float("-inf"), [])


def sound_list() -> list[dict]:
    """The soundboard's list, so newly uploaded sounds work in the chat within a minute."""
    global _sounds
    if time.monotonic() - _sounds[0] > 60:
        try:
            r = requests.get(SOUND_LIST, timeout=5)
            r.raise_for_status()
            _sounds = (time.monotonic(), r.json())
        except (requests.RequestException, ValueError) as error:
            log(f"Soundliste nicht erreichbar: {error}")
            _sounds = (time.monotonic(), _sounds[1])
    return _sounds[1]


def receive(socket: Any, timeout: float) -> dict[str, Any]:
    return json.loads(socket.recv(timeout=timeout))


def on_chat(event: dict[str, Any], twitch: Twitch, commands: Commands) -> None:
    if event["chatter_user_id"] == twitch.user_id:
        return
    source = event.get("source_broadcaster_user_id")
    if source and source != twitch.channel_id:
        return   # shared chat: written in the other streamer's channel
    body = event["message"]
    commands.message({
        "id": event.get("message_id", ""), "user": event["chatter_user_id"], "login": event.get("chatter_user_login") or "",
        "name": event.get("chatter_user_name") or "", "level": rank(event.get("badges") or []), "text": body["text"],
        # without emotes, whose names are often all capitals
        "words": "".join(f.get("text", "") for f in body["fragments"] if f.get("type") != "emote") if "fragments" in body else body["text"]})


def on_redemption(event: dict[str, Any], twitch: Twitch, commands: Commands) -> None:
    """Channel points: plays the reward, or gives the points back if that is not possible."""
    settings, reward = commands.store.settings(), event["reward"]["id"]
    mine = settings["rewards"].get(reward)
    if mine:
        done = settings["on"] and commands.play(mine["action"], event.get("user_name") or "", "🎁 ")
        twitch.settle(reward, event["id"], done)


def serve(twitch: Twitch) -> None:
    """One connection, until it breaks (raises) and keep() starts over. The bot account listens to
    the chat, the channel's own sign-in to its channel points."""
    store, chat = twitch.store, twitch.who == "bot"
    channel = store.settings()["channel"]
    twitch.login()
    twitch.find_channel(channel)
    if not chat and twitch.user_id != twitch.channel_id:
        raise NotReady("Für Kanalpunkte muss der Kanal selbst verbunden sein.")
    commands = Commands(store, stream_control.add_event, twitch.say, sound_list, delete=twitch.delete, shoutout=twitch.shoutout)
    handle = on_chat if chat else on_redemption
    url, first = EVENTSUB, True
    seen: deque[str] = deque(maxlen=200)
    while url:
        with connect(url, open_timeout=15) as socket:
            session = receive(socket, 15)["payload"]["session"]
            if first:   # after a requested reconnect the subscription moves along by itself
                twitch.subscribe(session["id"])
                log(f"Verbunden mit {'dem Chat' if chat else 'den Kanalpunkten'} von {channel}.")
            first = False
            url = listen(socket, (session.get("keepalive_timeout_seconds") or 10) + 10, seen, twitch, commands, handle)


def listen(socket: Any, silence: float, seen: deque[str], twitch: Twitch, commands: Commands, handle: Callable[..., None]) -> str:
    """Handles messages until Twitch asks to move to another address; returns that address."""
    alive = float("-inf")
    while True:
        message = receive(socket, silence)   # TimeoutError: the connection is dead
        kind, payload = message["metadata"]["message_type"], message["payload"]
        if time.monotonic() - alive > 9:   # Twitch sends at least a sign of life every 10 seconds
            alive = time.monotonic()
            if twitch.replaced():
                raise NotReady("Neue Anmeldung, verbinde neu.")
            report(twitch, True)
            if twitch.who == "bot":
                commands.extras.tick(commands.store.settings())
        if kind == "session_reconnect":
            return payload["session"]["reconnect_url"]
        if kind == "revocation":
            raise NotReady(f"Twitch hat den Zugriff beendet: {payload['subscription']['status']}")
        if kind == "notification" and message["metadata"]["message_id"] not in seen:
            seen.append(message["metadata"]["message_id"])
            try:
                handle(payload["event"], twitch, commands)
            except Exception as error:   # one odd message must not end the bot
                log(f"Fehler bei einer Nachricht: {type(error).__name__}: {error}")
        if time.monotonic() - twitch.validated > 3600:
            twitch.login()


def report(twitch: Twitch, connected: bool, reason: str = "") -> None:
    if twitch.who == "bot":
        twitch.store.set_status(connected, twitch.name, reason, twitch.scopes if connected else None)
    else:
        twitch.store.set("points", {"connected": connected, "reason": reason, "at": time.time()})


def keep(who: str) -> None:
    """Keeps one connection alive forever."""
    twitch, last, wait = Twitch(Store(), who), "", 5
    while True:
        started = time.monotonic()
        try:
            serve(twitch)
        except NotReady as error:
            reason, limit = str(error), 15
        except Exception as error:   # network, Twitch or a bug: say so and try again
            reason, limit = f"Verbindung weg: {type(error).__name__}", 120
        if reason != last:
            log(reason)
        last = reason
        try:
            report(twitch, False, reason)
        except sqlite3.Error as error:
            log(f"Status nicht gespeichert: {error}")
        wait = 5 if time.monotonic() - started > 60 else min(wait * 2, limit)
        if wait == 5:
            last = ""
        time.sleep(wait)


def sign_in() -> None:
    scopes = SCOPES["bot"]
    r = requests.post(f"{AUTH}/device", data={"client_id": CLIENT_ID, "scopes": scopes}, timeout=15)
    r.raise_for_status()
    device = r.json()
    log(f"Als Bot-Konto öffnen: {device['verification_uri']}\nCode: {device['user_code']}")
    end = time.monotonic() + device["expires_in"]
    while time.monotonic() < end:
        time.sleep(device["interval"])
        r = requests.post(f"{AUTH}/token", timeout=15, data={
            "client_id": CLIENT_ID, "scopes": scopes, "device_code": device["device_code"], "grant_type": DEVICE_GRANT})
        if r.ok:
            save_login(Store(), "bot", r.json())
            log("Angemeldet.")
            return
    sys.exit("Der Code ist abgelaufen.")


if __name__ == "__main__":
    if sys.argv[1:2] == ["login"]:
        sign_in()
    elif sys.argv[1:2] == ["channel"] and len(sys.argv) == 3:
        Store().change(lambda s: s.update(channel=sys.argv[2].lower().lstrip("@").strip()))
        log("Kanal gespeichert.")
    else:
        threading.Thread(target=keep, args=("channel",), daemon=True).start()
        keep("bot")
