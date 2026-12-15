"""Twitch chat bot: viewers fire the Stream Control effects and sounds from the chat.

Runs as its own container (service "bot"), so neither it nor the website can take the other down.
It reads the chat over EventSub and is operated entirely from the chat by moderators.
Keep it simple on purpose: one rule for viewers ("!" plus a name) and one !hilfe.

    python -m app.twitch_bot login           one-time sign-in of the bot account (prints a code)
    python -m app.twitch_bot channel NAME    the channel whose chat it serves
    python -m app.twitch_bot                 run

The Twitch app is a public client: there is no client secret, only the bot account's tokens.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from collections import deque
from pathlib import Path
from typing import Any, Callable

import requests
from websockets.exceptions import WebSocketException
from websockets.sync.client import connect

from . import stream_control

CLIENT_ID = os.getenv("TWITCH_BOT_CLIENT_ID", "")
DATA = Path(os.getenv("TWITCH_BOT_DATA", "/data"))
SOUND_LIST = os.getenv("TWITCH_BOT_SOUNDS", "http://frontend/stream-media/sounds/sounds.json")
SCOPES = "user:read:chat user:write:chat"
AUTH = "https://id.twitch.tv/oauth2"
HELIX = "https://api.twitch.tv/helix"
EVENTSUB = "wss://eventsub.wss.twitch.tv/ws"

# chat word -> (effect, seconds). Seconds as in frontend/src/stream/effects.js.
EFFECTS: dict[str, tuple[str, int]] = {
    "konfetti": ("confetti-cannon", 8), "konfettiregen": ("confetti-rain", 12), "feuerwerk": ("fireworks", 12),
    "ballons": ("balloons", 12), "goldregen": ("gold-rain", 10), "geldregen": ("money-rain", 10),
    "sterne": ("stars", 10), "herzen": ("hearts", 10), "applaus": ("applause", 7), "disco": ("disco", 15),
    "regenbogen": ("rainbow", 10), "hype": ("hype", 7),
    "noir": ("noir-rain", 25), "gewitter": ("thunderstorm", 20), "schnee": ("snow", 25), "nebel": ("fog", 20),
    "sandsturm": ("sandstorm", 15), "herbst": ("autumn", 20), "kirschblüten": ("sakura", 20),
    "unterwasser": ("underwater", 15), "feuer": ("fire", 12), "eiszeit": ("frost", 15),
    "sonnenuntergang": ("sunset", 15), "nachtsicht": ("night-vision", 15),
    "vhs": ("vhs", 15), "glitch": ("glitch", 5), "matrix": ("matrix", 12), "altfilm": ("old-film", 15),
    "tvaus": ("crt-off", 4), "bass": ("shockwave", 6), "riss": ("glass-crack", 6), "spotlight": ("spotlight", 10),
    "schwindel": ("dizzy", 6), "hypnose": ("hypno", 8),
    "hühner": ("chicken-run", 10), "eier": ("egg-rain", 10), "federn": ("feathers", 10), "popcorn": ("popcorn", 8),
    "pizza": ("pizza", 10), "lachen": ("laugh", 6), "horror": ("horror", 12), "brille": ("sunglasses", 6),
    "gg": ("gg", 5), "rip": ("rip", 6), "f": ("respect", 5), "clutch": ("clutch", 5), "fail": ("fail", 5),
    "wow": ("wow", 5), "countdown": ("countdown", 5),
}
ADS = {"marelle": "marelle-trailer", "afterplay": "after-play"}
WHO = {"alle": 0, "subs": 1, "vips": 2, "mods": 3}
WHO_TEXT = {"alle": "alle", "subs": "Subs, VIPs und Mods", "vips": "VIPs und Mods", "mods": "nur Mods"}
GAP = 10   # seconds between two effects, whoever fires them
RESERVED = {"hilfe", "effekte", "sounds", "sound", "bot", "befehl", "stopp", "stop", "werbung"}
DEFAULTS: dict[str, Any] = {"channel": "", "on": True, "who": "alle", "pause": 60, "commands": {}}


def plain(text: str) -> str:
    """Hühner, HUEHNER and huehner are the same word."""
    text = text.lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        text = text.replace(a, b)
    return re.sub(r"[^a-z0-9]", "", text)


WORDS = {plain(word): value for word, value in EFFECTS.items()}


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


# ---- Files ----

def read_json(path: Path) -> dict[str, Any]:
    try:
        return json.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        return {}


def write_json(path: Path, value: dict[str, Any]) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.touch(mode=0o600)
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(path)


def settings_file() -> Path:
    return DATA / "twitch_bot.json"


def login_file() -> Path:
    return DATA / "twitch_bot_login.json"


def load_settings() -> dict[str, Any]:
    return {**DEFAULTS, "commands": {}, **read_json(settings_file())}


# ---- Commands ----

class Commands:
    """Turns chat messages into effects and answers. Knows nothing about the network."""

    def __init__(self, settings: dict[str, Any], save: Callable[[dict], None], fire: Callable[..., Any],
                 say: Callable[[str], None], sounds: Callable[[], list[dict]], clock: Callable[[], float] = time.monotonic):
        self.settings, self.save, self.fire, self.say, self.sounds, self.clock = settings, save, fire, say, sounds, clock
        self.last_effect = float("-inf")
        self.last_by_user: dict[str, float] = {}
        self.last_info: dict[str, float] = {}

    def handle(self, user_id: str, text: str, level: int, name: str = "") -> None:
        match = re.match(r"!(\S+)\s*(.*)", text.replace("\U000e0000", "").strip(), re.S)
        if not match:
            return
        word, rest = plain(match[1]), match[2].strip()
        if level >= 3 and self.moderate(word, rest):
            return
        if not self.settings["on"]:
            return
        if word == "effekte":
            self.info(word, level, lambda: split_lines("Effekte:", [f"!{w}" for w in EFFECTS]))
        elif word == "sounds" or (word == "sound" and not rest):
            self.info("sounds", level, self.sound_lines)
        elif word == "hilfe":
            self.info("hilfe", level, self.help_lines)
        elif word == "sound":
            self.sound(user_id, rest, level)
        elif word in WORDS:
            effect, seconds = WORDS[word]
            if self.allowed(user_id, level):
                self.fire(effect, seconds)
        elif word in self.settings["commands"]:
            self.own(word, user_id, level, name)
        elif any(plain(s["label"]) == word for s in self.sounds()):
            self.sound(user_id, word, level)

    def find(self, word: str) -> tuple[str, int, str | None] | None:
        """The effect or sound with exactly this name."""
        if word in WORDS:
            return (*WORDS[word], None)
        return next((("sound", 10, s["id"]) for s in self.sounds() if plain(s["label"]) == word), None)

    def own(self, word: str, user_id: str, level: int, name: str) -> None:
        """A command made by the mods: leading !names are fired, the rest is written."""
        words, actions = self.settings["commands"][word].split(), []
        while words and words[0].startswith("!") and len(actions) < 3 and (action := self.find(plain(words[0]))):
            actions.append(action)
            words.pop(0)
        text = " ".join(words).replace("{name}", name)
        if not actions:
            self.info(word, level, lambda: [text])
        elif self.allowed(user_id, level):
            for effect, seconds, sound in actions:
                self.fire(effect, seconds, sound=sound)
            if text:
                self.say(text)

    def help_lines(self) -> list[str]:
        own = [f"!{name}" for name in sorted(self.settings["commands"])]
        return split_lines("Schreib ! und einen Namen, zum Beispiel !konfetti oder !pizza. Alle Namen: !effekte und !sounds"
                           + (" · Außerdem:" if own else ""), own)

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
        names = [f"!{plain(s['label'])}" for s in self.sounds()]
        return split_lines("Sounds:", names) if names else ["Gerade sind keine Sounds da."]

    def sound(self, user_id: str, wanted: str, level: int) -> None:
        key = plain(wanted)
        if not key:
            return
        named = [(plain(s["label"]), s) for s in self.sounds()]
        hits = [s for n, s in named if n == key] or [s for n, s in named if n.startswith(key)] or [s for n, s in named if key in n]
        if not hits:
            self.info("unknown", level, lambda: ["Den Sound kenne ich nicht. Alle Sounds: !sounds"])
        elif self.allowed(user_id, level):
            self.fire("sound", 10, sound=hits[0]["id"])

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
        else:
            return False
        return True

    def edit_command(self, rest: str) -> None:
        commands = self.settings["commands"]
        action, _, tail = rest.partition(" ")
        name, _, text = tail.strip().partition(" ")
        name, text = plain(name), text.strip()
        if action == "neu" and name and text:
            if name in WORDS or name in RESERVED:
                self.say(f"!{name} ist schon vergeben.")
                return
            if name not in commands and len(commands) >= 50:
                self.say("Mehr als 50 eigene Befehle gehen nicht.")
                return
            commands[name] = text[:450]
            self.save(self.settings)
            self.say(f"Gespeichert: !{name}")
        elif action == "weg" and name in commands:
            del commands[name]
            self.save(self.settings)
            self.say(f"Gelöscht: !{name}")
        else:
            self.say("So geht's: !befehl neu discord Komm vorbei: LINK · mit Effekt und Sound: "
                     "!befehl neu sieg !konfetti !tuturu GG {name}! · löschen: !befehl weg sieg")

    def configure(self, words: list[str]) -> None:
        s = self.settings
        if words in (["an"], ["aus"]):
            s["on"] = words == ["an"]
        elif len(words) == 1 and words[0] in WHO:
            s["who"] = words[0]
        elif len(words) == 2 and words[0] == "pause" and words[1].isascii() and words[1].isdigit():
            s["pause"] = min(int(words[1]), 3600)
        elif words:
            self.say("So geht's: !bot an · !bot aus · !bot alle / subs / vips / mods (wer darf) · !bot pause 60 (Sekunden pro Person)")
            return
        if words:
            self.save(s)
        self.say(f"Bot ist {'an' if s['on'] else 'aus'}. Effekte dürfen: {WHO_TEXT[s['who']]}, jede Person alle {s['pause']} Sekunden.")


# ---- Twitch ----

class NotReady(Exception):
    """Not signed in, no channel, or Twitch said no."""


class Twitch:
    def __init__(self) -> None:
        self.http = requests.Session()
        self.user_id = ""
        self.channel_id = ""
        self.validated = 0.0

    def login(self) -> None:
        """Twitch wants tokens checked at the start and every hour."""
        token = read_json(login_file()).get("access_token")
        if not token:
            raise NotReady("Das Bot-Konto ist noch nicht angemeldet.")
        r = self.http.get(f"{AUTH}/validate", headers={"Authorization": f"OAuth {token}"}, timeout=15)
        if r.status_code == 401:
            self.refresh()
            token = read_json(login_file())["access_token"]
            r = self.http.get(f"{AUTH}/validate", headers={"Authorization": f"OAuth {token}"}, timeout=15)
        r.raise_for_status()
        self.user_id = r.json()["user_id"]
        self.validated = time.monotonic()

    def refresh(self) -> None:
        old = read_json(login_file())
        r = self.http.post(f"{AUTH}/token", timeout=15, data={
            "client_id": CLIENT_ID, "grant_type": "refresh_token", "refresh_token": old.get("refresh_token", "")})
        if r.status_code in (400, 401):
            raise NotReady("Die Anmeldung ist abgelaufen, das Bot-Konto muss sich neu anmelden.")
        r.raise_for_status()
        new = r.json()
        write_json(login_file(), {"access_token": new["access_token"], "refresh_token": new["refresh_token"]})

    def call(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        for attempt in range(2):
            token = read_json(login_file()).get("access_token", "")
            r = self.http.request(method, f"{HELIX}/{path}", timeout=15, **kwargs,
                                  headers={"Authorization": f"Bearer {token}", "Client-Id": CLIENT_ID})
            if r.status_code != 401 or attempt:
                break
            self.refresh()
        if not r.ok:
            raise NotReady(f"Twitch {path.split('?')[0]}: {r.status_code} {r.text[:200]}")
        return r.json() if r.content else {}

    def find_channel(self, name: str) -> None:
        if not name:
            raise NotReady("Es ist noch kein Kanal eingestellt.")
        found = self.call("GET", "users", params={"login": name}).get("data") or []
        if not found:
            raise NotReady(f"Den Kanal {name} gibt es nicht.")
        self.channel_id = found[0]["id"]

    def subscribe(self, session: str) -> None:
        self.call("POST", "eventsub/subscriptions", json={
            "type": "channel.chat.message", "version": "1",
            "condition": {"broadcaster_user_id": self.channel_id, "user_id": self.user_id},
            "transport": {"method": "websocket", "session_id": session}})

    def say(self, text: str) -> None:
        try:
            answer = self.call("POST", "chat/messages", json={
                "broadcaster_id": self.channel_id, "sender_id": self.user_id, "message": text[:500]})
            for item in answer.get("data", []):
                if not item.get("is_sent"):
                    log(f"Nachricht nicht gesendet: {item.get('drop_reason')}")
        except (requests.RequestException, NotReady) as error:
            log(f"Nachricht nicht gesendet: {error}")


def log(text: str) -> None:
    print(text, flush=True)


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
    commands.handle(event["chatter_user_id"], event["message"]["text"], rank(event.get("badges") or []),
                    event.get("chatter_user_name") or "")


def serve(twitch: Twitch) -> None:
    """One connection, until it breaks (raises) and main() starts over."""
    settings = load_settings()
    twitch.login()
    twitch.find_channel(settings["channel"])
    commands = Commands(settings, lambda s: write_json(settings_file(), s), stream_control.add_event, twitch.say, sound_list)
    url, first = EVENTSUB, True
    seen: deque[str] = deque(maxlen=200)
    while url:
        with connect(url, open_timeout=15) as socket:
            session = receive(socket, 15)["payload"]["session"]
            if first:   # after a requested reconnect the subscription moves along by itself
                twitch.subscribe(session["id"])
                log(f"Verbunden mit dem Chat von {settings['channel']}.")
            first = False
            url = listen(socket, (session.get("keepalive_timeout_seconds") or 10) + 10, seen, twitch, commands)


def listen(socket: Any, silence: float, seen: deque[str], twitch: Twitch, commands: Commands) -> str:
    """Handles messages until Twitch asks to move to another address; returns that address."""
    while True:
        message = receive(socket, silence)   # TimeoutError: the connection is dead
        kind, payload = message["metadata"]["message_type"], message["payload"]
        if kind == "session_reconnect":
            return payload["session"]["reconnect_url"]
        if kind == "revocation":
            raise NotReady(f"Twitch hat den Zugriff beendet: {payload['subscription']['status']}")
        if kind == "notification" and message["metadata"]["message_id"] not in seen:
            seen.append(message["metadata"]["message_id"])
            try:
                on_chat(payload["event"], twitch, commands)
            except Exception as error:   # one odd message must not end the bot
                log(f"Fehler bei einer Nachricht: {type(error).__name__}: {error}")
        if time.monotonic() - twitch.validated > 3600:
            twitch.login()


def run() -> None:
    twitch, last, wait = Twitch(), "", 5
    while True:
        started = time.monotonic()
        try:
            serve(twitch)
        except NotReady as error:
            reason, limit = str(error), 15
        except (WebSocketException, requests.RequestException, OSError, KeyError, ValueError) as error:
            reason, limit = f"Verbindung weg: {type(error).__name__}", 120
        if reason != last:
            log(reason)
        last = reason
        wait = 5 if time.monotonic() - started > 60 else min(wait * 2, limit)
        if wait == 5:
            last = ""
        time.sleep(wait)


def sign_in() -> None:
    r = requests.post(f"{AUTH}/device", data={"client_id": CLIENT_ID, "scopes": SCOPES}, timeout=15)
    r.raise_for_status()
    device = r.json()
    log(f"Als Bot-Konto öffnen: {device['verification_uri']}\nCode: {device['user_code']}")
    end = time.monotonic() + device["expires_in"]
    while time.monotonic() < end:
        time.sleep(device["interval"])
        r = requests.post(f"{AUTH}/token", timeout=15, data={
            "client_id": CLIENT_ID, "scopes": SCOPES, "device_code": device["device_code"],
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
        if r.ok:
            token = r.json()
            write_json(login_file(), {"access_token": token["access_token"], "refresh_token": token["refresh_token"]})
            who = requests.get(f"{AUTH}/validate", headers={"Authorization": f"OAuth {token['access_token']}"}, timeout=15).json()
            log(f"Angemeldet als {who.get('login')}.")
            return
    sys.exit("Der Code ist abgelaufen.")


if __name__ == "__main__":
    if not CLIENT_ID:
        sys.exit("TWITCH_BOT_CLIENT_ID fehlt.")
    if sys.argv[1:2] == ["login"]:
        sign_in()
    elif sys.argv[1:2] == ["channel"] and len(sys.argv) == 3:
        write_json(settings_file(), {**load_settings(), "channel": sys.argv[2].lower().lstrip("@").strip()})
        log("Kanal gespeichert.")
    else:
        run()
