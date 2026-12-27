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
from .twitch_bot_cards import card_forget
from .twitch_bot_friends import friends_forget, friends_text
from .twitch_bot_client import AUTH, CLIENT_ID, DEVICE_GRANT, SCOPES, NotReady, Twitch, log, save_login
from .twitch_bot_extras import Extras, add_quote, clean_login, count, drop_quote, pick_quote
from .twitch_bot_cinema import LONGEST as CINEMA_LONGEST, Cinema, cinema_next, cinema_start, cinema_stop
from .twitch_bot_birthday import birthday_answer, birthday_due, birthday_forget, cake_step
from .twitch_bot_chaos import chaos_press, chaos_step, zombies_hear
from .twitch_bot_donations import watch_donations
from .twitch_bot_escalation import escalate, escalation_step, escalation_text, said, sub_points
from .twitch_bot_marelle import marelle_start
from .twitch_bot_of import of_start, of_step
from .twitch_bot_raid import raid_start, raid_step
from .twitch_bot_clock import clock_add, clock_pause, clock_start, clock_step, clock_stop, length_of
from .twitch_bot_credits import credits_prepare
from .twitch_bot_discord import link as link_discord, unlink as unlink_discord, watch_discord
from .twitch_bot_flock import Combo, Flock, Line, bus as flock_bus, emotes_in, protect, watch_flock, good_morning, good_night, zilla_start, zilla_stop
from .twitch_bot_hats import answer as hat_answer, claim, earn, forget as forget_hats, thank, typed, won_text
from .twitch_bot_quiet import Quiet
from .twitch_bot_recap import raid_text, recap_add, recap_drop, recap_forget, recap_game, recap_text, star_text
from .twitch_bot_rewards import SHIELDS, RewardSync
from .twitch_bot_party import REST, party_left, party_start, party_stop, seconds_of, watch_party
from .twitch_bot_show import SAME_PERSON, Raffle, RaffleProblem, goal_add, raffle_draw, raffle_start, raffle_stop, watch_song, wish
from .twitch_bot_spotify import SongProblem, Spotify, title
from .twitch_bot_stats import BOTS, Stats, on_follow, on_moderation, on_notice, some
from .twitch_bot_trips import trip_forget, trip_step
from .twitch_bot_tts import TtsProblem, forbidden, speak
from .twitch_bot_video import VideoProblem, settle_clips, share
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
ADS = {"trailer": "kanaltrailer", "kanaltrailer": "kanaltrailer", "marelle": "marelle-trailer", "afterplay": "after-play",
       "doku": "tierdoku", "tierdoku": "tierdoku", "news": "gacker-tv", "nachrichten": "gacker-tv", "gackertv": "gacker-tv"}
WHO = {"alle": 0, "follower": 0.5, "subs": 1, "vips": 2, "mods": 3}
WHO_TEXT = {"alle": "alle", "follower": "Follower, Subs, VIPs und Mods", "subs": "Subs, VIPs und Mods", "vips": "VIPs und Mods", "mods": "nur Mods"}
FOLLOWS = 3600   # seconds until the bot asks Twitch again whether somebody still follows
SONG_MINUTES = 10   # longer songs are not accepted
SKIP_AGAIN = 5   # seconds in which a second !skip does nothing
SONG_AGAIN = 1800   # seconds until the same song may be wished for again
TTS_PAUSE = 30   # seconds per person between two !tts
GAP = 10   # seconds between two effects, whoever fires them
RESERVED = {"hilfe", "effekte", "sounds", "sound", "bot", "befehl", "stopp", "stop", "werbung", "zitat", "so", "erlauben", "song", "skip", "tts",
            "stats", "top", "vergissmich", "zaehlmich", "ziel", "los", "verlosung", "party", "kino", "timer", "abspann",
            "tanz", "spring", "duell", "buh", "snipe", "heirate", "scheidung", "ja", "nein",
            "fremdgehen", "rache", "liebe", "lurk", "ei", "nuklear", "gutenacht", "trinken", "grillen", "wurst", "freunde",
            "koerner", "huete", "hut", "kaufen", "claim", "geburtstag", "verpasst", "notiz", "verbinden",
            "huhnzilla", "ducken", "springen", "laser", "stampfen", "druecken", "pegel", "marelle", "runter", "deckung", "huepfen", "hoch", "of"}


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
                 delete: Callable[[str], bool] = lambda _: False, shoutout: Callable[[str], str] = lambda _: "",
                 songs: Spotify | None = None, follows: Callable[[str], bool] = lambda _: False):
        self.store, self.fire_event, self.say, self.sounds, self.clock = store, fire, say, sounds, clock
        self.settings, self.who = store.settings(), ""
        self.login = self.user = ""
        self.ask_follows, self.followers = follows, {}   # user -> when Twitch last said yes
        self.stats, self.raffle = Stats(store), Raffle(store, say, clock)
        self.flock, self.combo = Flock(store, say), Combo(store)
        self.quiet = Quiet(store, say)
        self.last_goal: dict[str, float] = {}     # user -> when a message last counted for the goal
        self.shoutout, self.extras = shoutout, Extras(store, self.play, say, delete, clock, stats=self.stats)
        self.songs = songs
        self.last_song: dict[str, float] = {}     # user -> when the next wish is allowed
        self.last_tts: dict[str, float] = {}
        self.wished: dict[str, float] = {}        # song -> when it was wished for
        self.last_effect = self.last_skip = float("-inf")
        self.last_by_user: dict[str, float] = {}
        self.last_info: dict[str, float] = {}

    def message(self, message: dict[str, Any]) -> None:
        """Every chat message, command or not."""
        settings = self.store.settings()
        if settings["on"] and message["login"].lower() not in BOTS and zombies_hear(self.store, message["name"], message["text"], time.time()):
            self.stats.add("command", "Zombie-Wort")   # first of all, every moment counts
        self.stats.message(message["user"], message["login"], message["name"])
        self.stats.add("bits", n=message.get("bits", 0))
        stage = 0
        if settings["on"] and message.get("bits"):
            stage = escalate(self.store, settings["escalation"], message["name"], message["bits"], "bits", message["bits"], time.time())
        paid = message.get("reward") in settings["rewards"]   # texts and links for our own rewards also appear in the chat
        message["combo"] = settings["combo"]["on"]
        dodges = settings["on"] and settings["flock"]["on"] and self.flock.zilla(message["user"], message["text"])   # also before the spam filter, which does not like capitals and repetitions
        if settings["on"] and not paid and not dodges and self.extras.protect(settings, message):
            return
        self.extras.arrive(settings, message)
        self.quiet.heard(message)
        if settings["on"] and settings["birthdays"]["on"]:
            self.celebrate(message["user"], message["login"], message["name"])
        if settings["on"] and settings["flock"]["on"]:
            self.flock.seen(settings["flock"], message)
            if dodges:
                return
            if message.get("bits") and settings["flock"]["bits"] and not stage:   # the show of a new stage celebrates it already
                self.flock.feed(message["name"], message["bits"])
            if self.flock.answer(settings["flock"], message["user"], message["text"]):
                return
            if settings["hats"]["on"]:
                earn(self.store, settings["hats"], message, self.flock.now())
                hat = typed(self.store, message["user"], message["text"], self.flock.now())
                if hat:
                    self.say(won_text(message["name"], hat))
                    return
        if settings["on"] and settings["combo"]["on"] and message.get("emotes") and message["login"].lower() not in BOTS:
            self.combo.seen(settings["combo"], message["user"], message["emotes"])
        if settings["on"] and settings["goal"]["on"] and message["login"].lower() not in BOTS:
            self.fill_goal(settings["goal"], message["user"])
        self.login = message["login"]
        if message["text"].startswith("!"):
            self.handle(message["user"], message["text"], message["level"], message["name"])

    def celebrate(self, user: str, login: str, name: str) -> None:
        if birthday_due(self.store, user, login, name, self.quiet.now()):
            self.say(f"🎂 @{name} hat heute Geburtstag! Alles Gute! 🎉🎈 Wünscht alle ganz viel Glück! 💜")
            recap_add(self.store, f"🎂 {name} hat Geburtstag", now=self.quiet.now())

    def play(self, word: str, who: str, sign: str = "") -> bool:
        """An effect or sound that did not come from a command: greeting, entrance, channel points."""
        action = find(word, self.sounds())
        if action:
            self.show(action[0], action[1], sound=action[2])
            self.store.add_log(who, f"{sign}{word}")
        return bool(action)

    def fill_goal(self, goal: dict[str, Any], user: str) -> None:
        """Every message fills the bar, but nobody fills it alone by hammering the enter key."""
        now = self.clock()
        if now - self.last_goal.get(user, float("-inf")) < SAME_PERSON:
            return
        self.last_goal = {**{u: t for u, t in self.last_goal.items() if now - t < SAME_PERSON}, user: now}
        if goal_add(self.store, goal["target"]):
            action = find(goal["action"], self.sounds())
            if action:
                self.show(action[0], max(action[1], 20), sound=action[2])
            self.say(f"🎯 Geschafft! {goal['target']} Nachrichten zusammen: {goal['label']}. Ihr seid super! 🎆")
            recap_add(self.store, f"🎯 Ziel geschafft: {goal['label']}")

    def show(self, effect: str, seconds: int, **extra: Any) -> None:
        self.fire_event(effect, seconds, **extra)
        count_event(self.stats, effect, extra.get("sound"), self.sounds())

    def handle(self, user_id: str, text: str, level: int, name: str = "") -> None:
        match = re.match(r"!(\S+)\s*(.*)", text.replace("\U000e0000", "").strip(), re.S)
        if not match:
            return
        word, rest = plain(match[1]), match[2].strip()
        self.settings, self.who, self.user = self.store.settings(), name, user_id   # may have changed in the program
        if level >= 3 and self.moderate(word, rest):
            self.stats.mod(name, "Befehl", detail=f"!{word} {rest}")
            return
        if not self.settings["on"]:
            return
        points_only = level < 3 and not self.settings["fx"]["chat"]
        if points_only and word in ("effekte", "sounds", "sound"):
            self.info("effekte", level, lambda: ["Effekte und Sounds gibt es hier über die Kanalpunkte."])
        elif word == "effekte":
            self.info(word, level, lambda: split_lines("Effekte:", [f"!{w}" for w in EFFECTS if plain(w) not in self.settings["off"]]))
        elif word == "sounds" or (word == "sound" and not rest):
            self.info("sounds", level, self.sound_lines)
        elif word == "hilfe":
            self.info("hilfe", level, self.help_lines)
        elif word == "sound":
            self.sound(user_id, rest, level)
        elif word == "zitat":
            self.info(word, level, lambda: [pick_quote(self.settings, rest)])
        elif word == "druecken":
            if chaos_press(self.store, name, time.time()):
                self.stats.add("command", "!drücken")
                self.say(f"🔴 @{name} hat gedrückt! Ich hab doch gesagt: NICHT DRÜCKEN! 😱")
        elif word == "pegel" and self.settings["escalation"]["on"]:
            self.info(word, level, lambda: [escalation_text(self.store, self.settings["escalation"])])
        elif word == "marelle" and self.settings["marelle"]["on"]:
            self.marelle(level, name)
        elif word == "of" and self.settings["of"]["on"]:
            self.of(user_id, level, name)
        elif word == "los":
            self.enter_raffle(user_id, level, name)
        elif word == "party":
            self.party(user_id, rest, level)
        elif word in ("tanz", "spring", "duell", "buh", "snipe", "heirate", "scheidung", "fremdgehen", "rache", "liebe", "ei", "nuklear", "trinken", "grillen", "wurst", "freunde") and self.settings["flock"]["on"]:
            self.chicken(word, user_id, rest, level)
        elif word == "lurk" and self.settings["flock"]["on"]:
            self.flock.lurk(user_id)
            own = self.settings["commands"].get("lurk", "")   # from before this was a command of the bot
            self.info(f"lurk {user_id}", level, lambda: [own.replace("{name}", name) or f"💤 {name} kuschelt sich in die Decke. Viel Spaß beim Lurken!"])
        elif word in ("koerner", "huete", "hut", "kaufen", "claim") and self.settings["flock"]["on"] and self.settings["hats"]["on"]:
            self.hat(word, user_id, rest, level)
        elif word == "geburtstag" and self.settings["birthdays"]["on"]:
            self.info(f"geburtstag {user_id} {rest}", level, lambda: [f"@{name} {birthday_answer(self.store, user_id, name, rest)}"])
            self.celebrate(user_id, self.login, name)   # in case it is today
        elif word == "verbinden" and self.store.get("discord"):
            if rest and link_discord(self.store, user_id, name, rest):
                self.say(f"🐔 @{name} dein Huhn ist jetzt mit Discord verbunden. Schreib dort /huhn!")
            else:
                self.info(f"verbinden {user_id}", level, lambda: [f"@{name} " + ("der Code stimmt nicht oder ist abgelaufen. Auf Discord bekommst du mit /verbinden einen neuen."
                                                                                if rest else "schreib auf unserem Discord /verbinden, dann bekommst du einen Code.")])
        elif word == "verpasst" and self.settings["recap"]["on"]:
            self.info(f"verpasst {user_id}", level, lambda: [recap_text(self.store, name)])
        elif word == "ziel":
            self.info(word, level, self.goal_lines)
        elif word == "stats":
            answer = lambda: [self.stats.about(user_id, name)]
            self.info(f"stats {user_id}", level, answer)
        elif word == "top":
            self.info(word, level, lambda: [self.stats.top()])
        elif word == "vergissmich":
            self.stats.forget(user_id)
            self.flock.forget(user_id)
            forget_hats(self.store, user_id)
            birthday_forget(self.store, user_id)
            recap_forget(self.store, name)
            unlink_discord(self.store, user=user_id)
            trip_forget(self.store, user_id)
            friends_forget(self.store, user_id)
            card_forget(self.store, user_id, name)
            self.info(f"forget {user_id}", level, lambda: [f"@{name} deine Zahlen, Körner, Hüte, Karten und dein Geburtstag sind gelöscht, und ich zähle dich nicht mehr mit. Mit !zählmich geht es wieder los."])
        elif word == "zaehlmich":
            if self.stats.remember(user_id):
                self.say(f"@{name} ab jetzt zähle ich dich wieder mit.")
        elif word == "tts":
            self.tts(user_id, rest, level)
        elif word == "song":
            self.song(user_id, rest, level)
        elif word in self.settings["counters"]:
            self.info(word, level, lambda: [self.counter_text(self.settings["counters"][word])])
        elif word in self.settings["off"]:
            return   # switched off in the program
        elif points_only and find(word, self.sounds()):
            return
        elif word in WORDS:
            if self.allowed(user_id, level):
                self.fire(*WORDS[word][:2], label=word)
        elif word in self.settings["commands"]:
            self.own(word, user_id, level, name)
        elif any(plain(s["label"]) == word for s in self.sounds()):
            self.sound(user_id, word, level)

    def fire(self, effect: str, seconds: int, label: str = "", **extra: Any) -> None:
        self.show(effect, seconds, **extra)
        if label:
            self.stats.did(self.user, self.login, self.who)
            self.store.add_log(self.who, f"!{label}")

    def own(self, word: str, user_id: str, level: int, name: str) -> None:
        """A command made by the mods: leading !names are fired, the rest is written."""
        words, actions = self.settings["commands"][word].split(), []
        while words and words[0].startswith("!") and len(actions) < 3 and (action := find(plain(words[0]), self.sounds())):
            actions.append(action)
            words.pop(0)
        text = " ".join(words).replace("{name}", name)
        self.stats.add("command", f"!{word}")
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
        return split_lines(("Schreib ! und einen Namen, zum Beispiel !konfetti oder !pizza. Alle Namen: !effekte und !sounds" if s["fx"]["chat"]
                            else "Effekte und Sounds gibt es über die Kanalpunkte.")
                           + (" · Lied wünschen: !song TITEL" if s["songs"]["on"] and self.songs and self.songs.connected() else "")
                           + (" · Dein Huhn: !tanz, !spring, !duell @NAME, !snipe @NAME, !heirate @NAME" + (", !trinken" if s["flock"]["drink"] else "") + (", !grillen, !wurst" if s["flock"]["grill"] else "") + (", !freunde" if s["flock"]["friends"] else "") if s["flock"]["on"] else "")
                           + (" · Hüte fürs Huhn: !körner und !hüte" if s["flock"]["on"] and s["hats"]["on"] else "")
                           + (" · Was war los? !verpasst" if s["recap"]["on"] else "")
                           + (" · Torte zum Geburtstag: !geburtstag 14.3." if s["birthdays"]["on"] else "")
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

    def may(self, user_id: str, level: int, who: str) -> bool:
        """Whether somebody belongs to the group that is allowed to do this."""
        if level >= WHO[who]:
            return True
        if who != "follower":
            return False
        now = self.clock()
        if now - self.followers.get(user_id, float("-inf")) < FOLLOWS:
            return True
        try:
            if self.ask_follows(user_id):
                self.followers = {**{u: t for u, t in self.followers.items() if now - t < FOLLOWS}, user_id: now}
                return True
        except (requests.RequestException, NotReady) as error:
            log(f"Nicht erfahren, ob jemand folgt: {error}")
            return False
        self.info("follow", 0, lambda: [f"@{self.who} das dürfen nur Follower. Folge dem Kanal, dann geht es sofort."])
        return False

    def allowed(self, user_id: str, level: int) -> bool:
        now = self.clock()
        if level < 3:
            if not self.may(user_id, level, self.settings["who"]):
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

    def marelle(self, level: int, name: str) -> None:
        """!marelle: Rüdiger explains who that is."""
        problem = marelle_start(self.store, name, force=level >= 3)
        if not problem:
            self.stats.add("command", "!marelle")
        elif problem != "busy":
            self.info("marelle", level, lambda: [f"@{name} Marelle wurde gerade erst erklärt. In {problem} Sekunden wieder."])

    def of(self, user_id: str, level: int, name: str) -> None:
        """!of: the SEK comes for whoever typed it."""
        problem = of_start(self.store, name, "" if level >= 3 else user_id, time.time(), force=level >= 3)
        if not problem:
            self.stats.add("command", "!of")
        elif problem != "busy":
            self.info("of", level, lambda: [f"@{name} das SEK macht gerade Pause. In {problem} Sekunden kommt es auch zu dir. 🚔"])

    def read_aloud(self, who: str, text: str) -> None:
        speak(self.store, text, who)
        self.stats.add("tts")
        self.store.add_log(who, f"🗣️ {' '.join(text.split())}")

    def tts(self, user_id: str, text: str, level: int) -> None:
        """!tts TEXT is read aloud on stream."""
        now = self.clock()
        if level < 3:
            if not self.may(user_id, level, self.settings["tts"]["who"]):
                return
            wait = self.last_tts.get(user_id, float("-inf")) + TTS_PAUSE - now
            if wait > 0:
                self.info("tts-wait", 0, lambda: [f"@{self.who} ich lese dir in {int(wait) + 1} Sekunden wieder etwas vor."])
                return
            self.last_tts = {**{u: t for u, t in self.last_tts.items() if now - t < TTS_PAUSE}, user_id: now}
        try:
            self.read_aloud(self.who, text)
            self.stats.did(user_id, self.login, self.who)
        except TtsProblem as problem:
            answer = f"@{self.who} {problem}"
            self.info(f"tts {problem}", level, lambda: [answer])

    def song(self, user_id: str, wanted: str, level: int) -> None:
        """!song NAME puts a song into the Spotify queue, !song alone says what is playing."""
        rules, now = self.settings["songs"], self.clock()
        if not self.songs or not rules["on"] or not self.songs.connected():
            self.info("song-off", level, lambda: ["Songwünsche sind gerade aus."])
            return
        try:
            if not wanted:
                self.info("song", level, self.playing)
                return
            if level < 3:
                if not self.may(user_id, level, rules["who"]):
                    return
                wait = self.last_song.get(user_id, float("-inf")) - now
                if wait > 0:
                    self.info("song-wait", 0, lambda: [f"@{self.who} dein nächster Songwunsch geht in {int(wait) + 1} Sekunden."])
                    return
                self.last_song[user_id] = now + 5   # a song that was not found does not cost the whole pause
            track = self.songs.find(wanted)
            if track["duration_ms"] > SONG_MINUTES * 60000:
                raise SongProblem(f"Das ist zu lang, höchstens {SONG_MINUTES} Minuten.")
            self.wished = {uri: at for uri, at in self.wished.items() if now - at < SONG_AGAIN}
            if track["uri"] in self.wished and level < 3:
                raise SongProblem(f"{title(track)} wurde gerade erst gewünscht.")
            self.songs.add(track)
            self.wished[track["uri"]] = now
            wish(self.store, track, self.who)
            self.last_song = {**{u: t for u, t in self.last_song.items() if t > now}, user_id: now + rules["pause"]}
            self.store.add_log(self.who, f"🎵 {title(track)}")
            self.stats.add("song", title(track))
            self.stats.did(user_id, self.login, self.who)
            self.say(f"🎵 {title(track)} ist in der Warteschlange, {self.who}!")
        except SongProblem as problem:
            text = f"@{self.who} {problem}"
            self.info(f"song {problem}", level, lambda: [text])

    def enter_raffle(self, user_id: str, level: int, name: str) -> None:
        if not self.store.get("raffle").get("open"):
            self.info("los", level, lambda: ["Gerade läuft keine Verlosung."])
        elif self.login.lower() == self.settings["channel"].lower():
            self.say("Wer verlost, macht nicht mit. 😄")
        elif self.may(user_id, level, self.settings["raffle"]["who"]):
            self.raffle.join(user_id, name)

    def party(self, user_id: str, rest: str, level: int) -> None:
        """!party, !party 90, !party 2m, !party stopp"""
        rules = self.settings["party"]
        if not self.may(user_id, level, rules["who"]):
            return
        left = party_left(self.store)
        if rest.lower() in ("stopp", "stop", "aus"):
            if level >= 3 and left > 0:
                party_stop(self.store)
                self.say("Party vorbei. 😴")
            return
        if level < 3:
            wait = left if left > 0 else self.store.get("party_last").get("end", 0) + REST - time.time()
            if wait > 0:
                self.info("party-wait", 0, lambda: ["Die Party läuft doch schon! 🪩" if left > 0 else f"Alle müssen kurz verschnaufen. Die nächste Party geht in {some(int(wait // 60) + 1, 'Minute', 'Minuten')}."])
                return
        seconds = seconds_of(rest) if rest else rules["seconds"]
        if not seconds:
            self.info("party-help", level, lambda: ["So geht's: !party 60 (Sekunden) oder !party 2m, höchstens 10 Minuten · !party stopp"])
            return
        party_start(self.store, seconds)
        self.stats.add("effect", "🪩 Party")
        self.stats.did(user_id, self.login, self.who)
        self.store.add_log(self.who, f"🪩 !party {seconds}")
        if level >= 3:
            self.stats.mod(self.who, "Befehl", detail=f"!party {rest}")
        length = some(seconds // 60, "Minute", "Minuten") if seconds % 60 == 0 else some(seconds, "Sekunde", "Sekunden")
        recap_add(self.store, f"🪩 Party von {self.who}")
        self.say(f"🪩 PARTY! {length} lang! 🎉 Alle tanzen! 💃🕺")

    def chicken(self, word: str, user_id: str, rest: str, level: int) -> None:
        """What people do with their chicken on stream."""
        if word not in ("liebe", "freunde", "tanz", "spring", "buh") and self.flock.zilla_runs():
            self.info(f"huhnzilla {user_id}", level, lambda: [f"@{self.who} jetzt nicht, HUHNZILLA greift an! 🦖"])
        elif word == "buh":
            self.flock.boo(user_id, self.who)
        elif word == "liebe":
            self.info(f"liebe {user_id}", level, lambda: [self.flock.love(user_id, self.who, rest)])
        elif word == "freunde":
            if self.settings["flock"]["friends"]:
                self.info(f"freunde {user_id}", level, lambda: [friends_text(self.store, user_id, self.who)])
        elif word in ("snipe", "heirate", "scheidung", "fremdgehen", "rache", "ei", "nuklear", "trinken", "grillen", "wurst"):
            rules = self.settings["flock"]
            if word in ("grillen", "wurst"):
                if not rules["grill"]:
                    return
                problem = self.flock.grill(rules, user_id, self.who) if word == "grillen" else self.flock.sausage(user_id, self.who)
            elif word == "trinken":
                if not rules["drink"]:
                    return
                problem = self.flock.drink(rules, user_id, self.who, rest)
            elif word == "nuklear":
                if not rules["nuke"]:
                    return
                problem = self.flock.nuke(rules, user_id, self.who)
            elif word == "scheidung":
                problem = self.flock.divorce(user_id)
            elif word in ("rache", "ei"):
                problem = (self.flock.revenge if word == "rache" else self.flock.lay)(rules, user_id)
            else:
                problem = {"snipe": self.flock.snipe, "heirate": self.flock.propose, "fremdgehen": self.flock.cheat}[word](rules, user_id, self.who, rest)
            if problem:
                answer = f"@{self.who} {problem}"
                self.info(f"{word} {user_id}", level, lambda: [answer])
        elif word == "duell":
            problem = self.flock.duel(self.settings["flock"], user_id, rest)
            if problem:
                answer = f"@{self.who} {problem}"
                self.info(f"duell {user_id}", level, lambda: [answer])
            else:
                self.stats.add("duel", self.store.get("flock")["duel"]["won"])
        else:
            self.flock.act(user_id, word)

    def hat(self, word: str, user_id: str, rest: str, level: int) -> None:
        """Grain, the shop, and a secret hat that flies by."""
        if word == "claim":
            text = claim(self.store, user_id, self.who, self.flock.now())
            if text:
                self.info(f"claim {user_id}", level, lambda: [f"@{self.who} {text}"])
        elif word == "huete":
            self.info(word, level, lambda: split_lines("", hat_answer(self.store, word, user_id, rest).split(" ")))
        elif word == "kaufen":   # never held back, the grain is gone
            self.say(f"@{self.who} {hat_answer(self.store, word, user_id, rest)}")
        else:
            self.info(f"{word} {user_id}", level, lambda: [f"@{self.who} {hat_answer(self.store, word, user_id, rest)}"])

    def goal_lines(self) -> list[str]:
        goal = self.settings["goal"]
        return [f"🎯 {goal['label']}: {self.store.get('goal').get('n', 0)} von {goal['target']} Nachrichten" if goal["on"] else "Gerade gibt es kein gemeinsames Ziel."]

    def lead_raffle(self, rest: str) -> None:
        action, _, prize = rest.partition(" ")
        try:
            if action.lower() == "start":
                raffle_start(self.store, prize)
            elif action.lower() == "ziehen":
                raffle_draw(self.store)
            elif action.lower() in ("stopp", "stop"):
                raffle_stop(self.store)
                self.say("Die Verlosung ist beendet.")
            else:
                self.say("So geht's: !verlosung start PREIS · !verlosung ziehen · !verlosung stopp")
        except RaffleProblem as problem:
            self.say(str(problem))
        self.raffle.tick()

    def playing(self) -> list[str]:
        song = self.songs.now()
        return [f"🎵 Gerade läuft: {song}" if song else "Gerade läuft nichts."]

    def moderate(self, word: str, rest: str) -> bool:
        """Moderator commands; True if the message was one."""
        if word in ("stopp", "stop"):
            self.fire("stop", 10)
        elif word == "werbung":
            video = ADS.get(plain(rest))
            if video:
                self.fire("ad", 10, video=video)
            elif plain(rest) in ("stopp", "stop", "aus"):
                self.fire("ad-stop", 10)
            else:
                self.say("So geht's: !werbung trailer, doku, news, marelle oder afterplay · !werbung stopp")
        elif word == "kino":
            self.cinema(plain(rest))
        elif word == "timer":
            self.timer(rest)
        elif word == "abspann":
            if plain(rest) in ("stopp", "stop", "aus"):
                self.fire("credits-stop", 10)
            elif credits_prepare(self.store):
                self.fire("credits", 10)
            else:
                self.say("Für den Abspann muss der Stream erst einmal gelaufen sein.")
        elif word == "skip":
            if self.clock() - self.last_skip < SKIP_AGAIN:
                return True   # two mods at once, or impatience: only one song
            try:
                if not self.songs or not self.songs.connected():
                    raise SongProblem("Spotify ist noch nicht verbunden.")
                now = self.songs.skip(frozenset(self.wished))
                self.last_skip = self.clock()
                self.say(f"⏭️ Übersprungen.{f' Jetzt läuft: {now}' if now else ''}")
            except SongProblem as problem:
                self.say(str(problem))
        elif word == "gutenacht" and self.settings["flock"]["on"]:
            if plain(rest) in ("stopp", "stop", "aus"):
                good_morning(self.store)
                self.say("☀️ Die Hühner sind wieder wach!")
            elif good_night(self.store, time.time()):
                self.say("🌙 Gute Nacht! Die Hühner packen ihre Koffer. Danke, dass ihr da wart! 💜")
            else:
                self.say("Psst, die Hühner schlafen schon. 🤫 Mit !gutenacht stopp kommen sie zurück.")
        elif word == "huhnzilla" and self.settings["flock"]["on"]:
            if plain(rest) in ("stopp", "stop", "aus"):
                zilla_stop(self.store)
                self.say("🦖 Huhnzilla ist wieder ein ganz normales Huhn.")
            elif not zilla_start(self.store, self.settings["flock"], self.flock.now(), force=True):
                self.say("🦖 Gerade ist schon zu viel los. Versuch es gleich noch einmal.")
        elif word == "verlosung":
            self.lead_raffle(rest)
        elif word == "notiz" and self.settings["recap"]["on"]:
            self.note(rest)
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

    def note(self, rest: str) -> None:
        """!notiz TEXT, !notiz weg"""
        if plain(rest) == "weg":
            self.say("Die letzte Notiz ist gelöscht." if recap_drop(self.store) else "Es gibt noch keine Notiz.")
        elif rest:
            self.say("📌 Gemerkt! Das steht jetzt in !verpasst." if recap_add(self.store, rest, note=True) else "Notizen gehen nur, während der Stream läuft.")
        else:
            self.say("So geht's: !notiz Marelle hat den Schlüssel gefunden · !notiz weg")

    def cinema(self, rest: str) -> None:
        """!kino, !kino 10, !kino weiter, !kino stopp"""
        if rest in ("stopp", "stop", "aus"):
            cinema_stop(self.store)
        elif rest in ("weiter", "skip"):
            cinema_next(self.store)
        elif not rest or rest.isdigit():
            minutes = min(int(rest[:4]), CINEMA_LONGEST) if rest else self.settings["cinema"]["minutes"]
            cinema_start(self.store, minutes)
            self.say(f"🍿 Clip-Kino! {f'{minutes} Minuten' if minutes > 1 else 'Eine Minute' if minutes else 'Jetzt laufen'} eure besten Clips.")
        else:
            self.say("So geht's: !kino · !kino 10 (Minuten) · !kino weiter · !kino stopp")

    def timer(self, rest: str) -> None:
        """!timer 10, !timer 5:30 Pause, !timer hoch, !timer +2, !timer pause, !timer weiter, !timer stopp"""
        first, _, label = rest.strip().partition(" ")
        word = plain(first)
        if word in ("stopp", "stop", "aus"):
            clock_stop(self.store)
        elif first and word in ("pause", "weiter"):
            if not clock_pause(self.store, word == "pause"):
                self.say("Gerade läuft kein Timer." if word == "pause" else "Gerade ist kein Timer angehalten.")
        elif word == "hoch":
            clock_start(self.store, "up", 0, label)
        elif first[:1] in ("+", "-") and (more := length_of(first[1:])):
            if not clock_add(self.store, more if first[0] == "+" else -more):
                self.say("Gerade läuft kein Timer.")
        elif seconds := length_of(first):
            clock_start(self.store, "down", seconds, label)
        else:
            self.say("So geht's: !timer 10 (Minuten) · !timer 5:30 Pause · !timer hoch · !timer +2 · !timer pause · !timer weiter · !timer stopp")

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
            self.say("So geht's: !bot an · !bot aus · !bot alle / follower / subs / vips / mods (wer darf) · !bot pause 60 (Sekunden pro Person)")
            return
        s = self.store.change(lambda old: old.update(new)) if new else self.settings
        self.say(f"Bot ist {'an' if s['on'] else 'aus'}. Effekte dürfen: {WHO_TEXT[s['who']]}, jede Person alle {s['pause']} Sekunden.")


def count_event(stats: Stats, effect: str, sound: str | None, sounds: list[dict]) -> None:
    """Counts an effect or sound under the name viewers know."""
    if effect == "sound":
        stats.add("sound", next((s["label"] for s in sounds if s["id"] == sound), sound or ""))
    else:
        word = next((f"{e[2]} {w[:1].upper()}{w[1:]}" for w, e in EFFECTS.items() if e[0] == effect), "")
        if word:   # not "stop" and the ads
            stats.add("effect", word)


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
        "name": event.get("chatter_user_name") or "", "reward": event.get("channel_points_custom_reward_id"), "level": rank(event.get("badges") or []), "text": body["text"],
        "sub": bool({b.get("set_id") for b in event.get("badges") or []} & {"subscriber", "founder"}), "emotes": emotes_in(body.get("fragments") or []),
        "bits": int((event.get("cheer") or {}).get("bits") or 0),
        # without emotes, whose names are often all capitals
        "words": "".join(f.get("text", "") for f in body["fragments"] if f.get("type") != "emote") if "fragments" in body else body["text"]})


def on_redemption(event: dict[str, Any], twitch: Twitch, commands: Commands) -> None:
    """Channel points: plays the reward, or gives the points back if that is not possible."""
    settings, reward = commands.store.settings(), event["reward"]["id"]
    mine = settings["rewards"].get(reward)
    if mine:
        who, done, later = event.get("user_name") or "", False, False
        if settings["on"] and mine["action"] in ("tts", "video"):
            text = event.get("user_input") or ""
            try:
                if mine["action"] == "tts":
                    commands.read_aloud(who, text)
                else:
                    name = share(commands.store, text, {"reward": reward, "redemption": event["id"]})
                    commands.store.add_log(who, f"🎬 {name}")
                    commands.stats.add("video", name)
                    later = True   # the points are only taken once the video has really played
                done = True
            except (TtsProblem, VideoProblem) as problem:
                log(f"Nicht eingelöst, Punkte zurück: {problem}")
        elif settings["on"] and mine["action"] in SHIELDS:
            done = protect(commands.store, SHIELDS[mine["action"]][0], event.get("user_id") or "", who, time.time())
            if done:
                commands.store.add_log(who, mine["title"])
        elif settings["on"]:
            done = commands.play(mine["action"], who, "🎁 ")
        if done:
            commands.stats.add("reward", mine["title"])
            commands.stats.did(event.get("user_id") or "", event.get("user_login") or "", who)
        if not later:
            twitch.settle(reward, event["id"], done)


def new_star(event: dict[str, Any]) -> tuple[str, str, str] | None:
    """Who is celebrated for a sub: name, what for, Twitch number. The single gifts of a bundle are not."""
    kind = event.get("notice_type")
    info = event.get(kind or "") or {}
    hidden = bool(event.get("chatter_is_anonymous"))
    name, user = ("Jemand", "") if hidden else (event.get("chatter_user_name") or "Jemand", event.get("chatter_user_id") or "")
    if kind == "sub":
        return name, "ist jetzt Sub!", user
    if kind == "resub":
        return name, f"ist seit {some(int(info.get('cumulative_months') or 1), 'Monat', 'Monaten')} Sub!", user
    if kind == "community_sub_gift":
        return name, f"verschenkt {some(int(info.get('total') or 1), 'Sub', 'Subs')}!", user
    if kind == "sub_gift" and not info.get("community_gift_id"):
        return info.get("recipient_user_name") or "Jemand", f"ist jetzt Sub, geschenkt von {name}!", info.get("recipient_user_id") or ""
    return None


def on_other(kind: str, event: dict[str, Any], twitch: Twitch, commands: Commands) -> bool:
    """What only the statistics want to know; True if this was it."""
    if kind == "channel.follow":
        on_follow(event, commands.stats)
    elif kind == "channel.chat.notification":
        on_notice(event, commands.stats)
        settings = commands.store.settings()
        if event.get("notice_type") == "raid":
            recap_add(commands.store, raid_text(event["raid"].get("user_name") or "", int(event["raid"].get("viewer_count") or 0)))
        elif (star := new_star(event)) and (not star[2] or commands.stats.public(star[2], star[0])):
            recap_add(commands.store, star_text(star[0], star[1]))
        stage = 0
        if settings["on"]:
            who, points, kind_of, n = sub_points(event, settings["escalation"]["sub"])
            stage = escalate(commands.store, settings["escalation"], who, points, kind_of, n, time.time())
        flock_on = settings["on"] and settings["flock"]["on"]
        if event.get("notice_type") == "raid" and settings["on"] and settings["raid"]["on"]:   # the raid show; the bus comes after it
            r = event["raid"]
            raid_start(commands.store, r.get("user_name") or "", int(r.get("viewer_count") or 0), r.get("profile_image_url") or "", time.time(), bus=flock_on)
        if flock_on:
            thank(commands.store, settings["hats"], event)
            if event.get("notice_type") == "raid" and not settings["raid"]["on"]:
                commands.flock.raid(event["raid"].get("user_name") or "", int(event["raid"].get("viewer_count") or 0))
            elif settings["flock"]["star"] and not stage and (star := new_star(event)):
                commands.flock.star(*star)
    elif kind == "channel.moderate":
        on_moderation(event, commands.stats, twitch.user_id)
        settings, action = commands.store.settings(), event.get("action")
        if action in ("timeout", "ban") and settings["on"] and settings["flock"]["on"] and settings["flock"]["police"]:
            commands.flock.arrest(settings["flock"], (event.get(action) or {}).get("user_id") or "")
    else:
        return False
    return True


def chat_tick(twitch: Twitch, commands: Commands) -> None:
    commands.extras.tick(twitch.store.settings())
    commands.raffle.tick()
    commands.quiet.tick(twitch.store.settings())
    recap_game(twitch.store)
    try:
        summary = commands.stats.tick(twitch.live)
    except (requests.RequestException, NotReady) as error:
        log(f"Nicht erfahren, ob der Stream läuft: {error}")
        return
    if summary:
        commands.say(summary)


def channel_tick(twitch: Twitch, commands: Commands, rewards: RewardSync) -> None:
    rewards.tick()
    commands.stats.flush()
    settle_clips(twitch)


def serve(twitch: Twitch) -> None:
    """One connection, until it breaks (raises) and keep() starts over. The bot account listens to
    the chat, the channel's own sign-in to its channel points."""
    store, chat = twitch.store, twitch.who == "bot"
    channel = store.settings()["channel"]
    twitch.login()
    twitch.find_channel(channel)
    if not chat and twitch.user_id != twitch.channel_id:
        raise NotReady("Für Kanalpunkte muss der Kanal selbst verbunden sein.")
    store.set("channel_id", {"id": twitch.channel_id})   # the hat shop only works in this channel
    commands = Commands(store, stream_control.add_event, twitch.say, sound_list, delete=twitch.delete, shoutout=twitch.shoutout, songs=Spotify(store), follows=twitch.follows)
    handle = on_chat if chat else on_redemption
    rewards = RewardSync(twitch, EFFECTS, sound_list)
    tick = (lambda: chat_tick(twitch, commands)) if chat else (lambda: channel_tick(twitch, commands, rewards))
    url, first = EVENTSUB, True
    seen: deque[str] = deque(maxlen=200)
    while url:
        with connect(url, open_timeout=15) as socket:
            session = receive(socket, 15)["payload"]["session"]
            if first:   # after a requested reconnect the subscription moves along by itself
                twitch.subscribe(session["id"])
                log(f"Verbunden mit {'dem Chat' if chat else 'den Kanalpunkten'} von {channel}.")
            first = False
            url = listen(socket, (session.get("keepalive_timeout_seconds") or 10) + 10, seen, twitch, commands, handle, tick)


def listen(socket: Any, silence: float, seen: deque[str], twitch: Twitch, commands: Commands, handle: Callable[..., None],
           tick: Callable[[], None] = lambda: None) -> str:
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
            tick()
        if kind == "session_reconnect":
            return payload["session"]["reconnect_url"]
        if kind == "revocation":
            raise NotReady(f"Twitch hat den Zugriff beendet: {payload['subscription']['status']}")
        if kind == "notification" and message["metadata"]["message_id"] not in seen:
            seen.append(message["metadata"]["message_id"])
            try:
                if not on_other(payload.get("subscription", {}).get("type", ""), payload["event"], twitch, commands):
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


def watch_extras(store: Store) -> None:
    """Clip cinema and timer, one step a second in their own thread."""
    cinema, line, last = Cinema(Twitch(store)), Line(store), ""

    def fire(action: str) -> None:
        found = find(plain(action), sound_list())
        if found:
            stream_control.add_event(found[0], found[1], sound=found[2])
    while True:
        problem = ""
        for step in (cinema.step, lambda: clock_step(store, fire), lambda: cake_step(store, time.time()), lambda: trip_step(store, time.time()),
                     lambda: raid_step(store, time.time(), lambda name, people: raid_bus(store, name, people)),
                     lambda: chaos_step(store, time.time(), fire), lambda: of_step(store, time.time(), line.timeout),
                     lambda: escalation_step(store, store.settings()["escalation"], time.time(), line.say)):
            try:
                step()
            except Exception as error:   # never let an extra end the bot
                problem = f"{type(error).__name__}: {error}"
        if problem and problem != last:
            log(f"Kino, Timer oder Torte: {problem}")
        last = problem
        time.sleep(1)


def donated(store: Store, one: dict[str, Any]) -> None:
    settings = store.settings()
    if forbidden(one["name"], settings["tts"]["blocked"]):   # anybody may choose any name there
        one = {**one, "name": "Jemand"}
    store.add_log(one["name"], f"💶 {said('euro', one['points'])}")
    if settings["on"]:
        escalate(store, settings["escalation"], one["name"], one["points"], "euro", one["points"], time.time())


def raid_bus(store: Store, name: str, people: int) -> None:
    """After the raid show: the chickens' raid bus, if they are still on."""
    settings = store.settings()
    if settings["on"] and settings["flock"]["on"]:
        flock_bus(store, name, people, time.time())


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
        threading.Thread(target=watch_party, args=(Store(),), daemon=True).start()
        threading.Thread(target=watch_flock, args=(Store(),), daemon=True).start()
        threading.Thread(target=watch_extras, args=(Store(),), daemon=True).start()
        threading.Thread(target=watch_donations, args=(Store(), lambda one: donated(Store(), one)), daemon=True).start()
        threading.Thread(target=watch_discord, args=(Store(),), daemon=True).start()
        threading.Thread(target=watch_song, args=(Store(),), daemon=True).start()
        keep("bot")
