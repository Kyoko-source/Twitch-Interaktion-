"""The chickens on stream: everybody who writes gets one. They dance, jump, fight duels, fall asleep,
arrive by bus with a raid, and now and then a fox comes for one of them. After a timeout the police
takes the chicken away. Two of them can marry, a new sub is carried through the picture like a star, and
a UFO borrows one now and then. Also the emote combo.

The chat side (Flock, Combo) only writes down what happened; one thread (watch_flock) runs the clock:
it sends the fox, ends it and tells the chat. The overlay gets flock_on_stream() and combo_on_stream(),
the picture itself is made in frontend/src/stream/flock.js.
"""
from __future__ import annotations

import math
import random
import re
import secrets
import sqlite3
import time
from typing import Any, Callable

import requests

from .twitch_bot_client import TIMEOUT, NotReady, Twitch, log
from . import twitch_bot_hats as hat_shop
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_friends import bond
from .twitch_bot_ads import ad_now
from .twitch_bot_hat_art import HATS
from .twitch_bot_recap import recap_add
from .twitch_bot_stats import BOTS, some
from .twitch_bot_store import Store
from . import twitch_bot_zilla as zilla_fight

LEAVES = 900        # seconds a chicken sleeps until it goes home
LURKS = 28800       # seconds a chicken stays under its blanket after "!lurk", unless its owner writes again
DUEL = 9            # seconds a duel takes on stream
DUEL_AGAIN = 45     # seconds until the same person may start the next one
FOX = 25            # seconds the chat has to chase the fox away (the stream arrives a few seconds late)
FOX_END = 10        # seconds the overlay still hears how it ended
CAUGHT = 120        # seconds without a chicken, and of the real timeout
BUS = 25            # seconds the overlay is told about a bus or the police
SNIPE = 14          # seconds the hunter takes for one chicken
SHOT = 30           # seconds until the chicken is back
BANG = 7            # seconds until he has aimed and shot; then comes the timeout
BEAM = 14           # the same if a mod was the target: shield, phone call, and the ion beam hits whoever sent him
SMALL_MEAL, MEAL = 100, 19   # up to so many bits the chickens only eat, for so many seconds; above that they burst (flock-events.js)
BEAM_ALL = 24       # seconds this longer story takes
DEAD = 10           # seconds of real timeout for being shot
SHIELD_FAILS = 0.1  # how often the shield of a mod or the streamer does not hold, and the hunter hits after all
SWAT = 7            # seconds until the helicopter has shot whoever aimed at a chick
SHOW = {"wedding": 17, "star": 17, "ufo": 15, "affair": 13, "revenge": 24, "funeral": 16, "bits": 29, "nuke": 26, "night": 28, "train": 25, "swat": 21, "zilla": zilla_fight.INTRO + zilla_fight.LONGEST + zilla_fight.END}   # seconds these scenes take; one after the other
SHOW_WAIT = 90      # seconds a scene may have to wait, otherwise it is left out
GRILL = 90          # seconds the grill burns, if nobody overdoes it
FIRE = 24           # seconds from the fire until the firefighter has put it out and is gone
SHOTS = 5           # shots in a row, each one too soon after the one before, and the train comes
SHIELD = 1200       # seconds a chicken is safe from the fox or the UFO, bought with channel points
ALIEN = 600         # seconds a chicken stays green after the UFO
EGG = 20            # messages from the chat until an egg hatches
EGG_SAME = 5        # seconds until the next message of the same person warms it again
EGG_AGAIN = 300     # seconds between two eggs of a couple
KIDS = 3            # chicks per couple
GROWN = 3600        # seconds until a chick has grown as big as it gets
NIGHT = 15          # seconds after "Gute Nacht" until everybody sits in the bus
MORNING = 900       # seconds after which they come back on their own
ANSWER = 60         # seconds for the answer to "!heirate"
FORGIVEN = 300      # seconds the betrayed one has for "!rache"
ASK_AGAIN = 120     # seconds until the same person may ask again
COMBO_GAP = 8       # seconds without the emote until a combo is over
COMBO_END = 8       # seconds the result stays on stream
COMBO_PEOPLE = 2    # nobody makes a combo alone
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿⭐]️?[\U0001F3FB-\U0001F3FF]?")


# ---- Chickens ----

def asleep(flock: dict[str, Any], now: float) -> bool:
    """They said good night and left."""
    return bool(flock.get("night")) and now < flock["night"] + MORNING


def visible(flock: dict[str, Any], rules: dict[str, Any], now: float) -> dict[str, dict[str, Any]]:
    """The chickens on stream, whoever wrote last first."""
    if asleep(flock, now) and now >= flock["night"] + NIGHT:
        return {}
    here = [(u, b) for u, b in flock.get("birds", {}).items() if now - b["at"] < (LURKS if b.get("lurk") else rules["sleep"] * 60 + LEAVES) and not b.get("gone_at", 0) <= now < b.get("gone", 0) and not b.get("jail")]
    return dict(sorted(here, key=lambda x: -x[1]["at"])[:rules["max"]])


def awake(bird: dict[str, Any], rules: dict[str, Any], now: float) -> bool:
    return not bird.get("lurk") and now - bird["at"] < rules["sleep"] * 60


def fox_open(flock: dict[str, Any], now: float) -> bool:
    fox = flock.get("fox") or {}
    return bool(fox) and not fox["end"] and now - fox["at"] < FOX


def shielded(flock: dict[str, Any], user: str, what: str, now: float) -> bool:
    """what: "fox" or "ufo"."""
    return flock.get("shields", {}).get(user, {}).get(what, 0) > now


def protect(store: Store, what: str, user: str, name: str, now: float) -> bool:
    """Channel points: 20 minutes of protection, also for a chicken that only comes later. Buying again adds 20 more.
    False if it would be for nothing, then the points go back."""
    rules = store.settings()["flock"]
    if not user or not rules["on"] or not rules["shield"] or not rules[what]:
        return False

    def put(flock: dict[str, Any]) -> bool:
        if what == "fox" and flock.get("birds", {}).get(user, {}).get("safe"):
            flock["bought"] = [*flock.get("bought", []), {"name": name[:30], "what": "mod", "at": now}]
            return False   # the fox never takes a mod
        every = {u: s for u, s in flock.get("shields", {}).items() if max(s.get("fox", 0), s.get("ufo", 0)) > now}
        mine = every.setdefault(user, {})
        mine[what] = max(now, mine.get(what, 0)) + SHIELD
        flock["shields"] = every
        flock["bought"] = [*flock.get("bought", []), {"name": name[:30], "what": what, "at": now, "minutes": round((mine[what] - now) / 60)}]
        return True
    return store.edit("flock", put)


def boos_needed(birds: int) -> int:
    return min(5, max(1, math.ceil(birds / 4)))


def busy(bird: dict[str, Any], now: float) -> bool:
    """In the middle of a scene: nobody else may take this chicken."""
    return bird.get("busy", 0) > now


def find_bird(birds: dict[str, dict[str, Any]], wanted: str) -> tuple[str, str | None]:
    """What was asked for, and whose chicken that is."""
    login = wanted.split(" ")[0].lstrip("@").lower()
    return login, next((u for u, b in birds.items() if login and login in (b["login"], b["name"].lower())), None)


def couple_of(flock: dict[str, Any], user: str) -> dict[str, Any] | None:
    return next((c for c in flock.get("couples", []) if user in c["users"]), None)


def how_long(seconds: float) -> str:
    """"3 Tagen und 4 Stunden": the two biggest parts."""
    minutes = int(seconds // 60)
    parts = [some(minutes // 1440, "Tag", "Tagen"), some(minutes // 60 % 24, "Stunde", "Stunden"), some(minutes % 60, "Minute", "Minuten")]
    return " und ".join([p for p in parts if not p.startswith("0 ")][:2]) or "ein paar Sekunden"


def chick_name(one: str, two: str, number: int) -> str:
    """Half of one parent and half of the other; the second chick gets the other halves."""
    a, b = (re.sub(r"[\W\d_]", "", name) or "Huhn" for name in ((two, one) if number == 1 else (one, two)))
    return (a[:math.ceil(len(a) / 2)] + (b[:2] + "chen" if number > 1 else b[len(b) // 2:])).capitalize()[:14]


def warm(flock: dict[str, Any], user: str, now: float) -> list[dict[str, Any]]:
    """A message warms every egg; returns what has hatched."""
    born = []
    for couple in flock.get("couples", []):
        egg = couple.get("egg")
        if not egg or now - egg["by"].get(user, 0) < EGG_SAME:
            continue
        egg["by"] = {**{u: t for u, t in egg["by"].items() if now - t < EGG_SAME}, user: now}
        egg["n"] += 1
        if egg["n"] >= EGG:
            kids = couple.setdefault("kids", [])
            kids.append({"id": egg["id"], "at": now, "name": chick_name(*couple["names"], len(kids))})
            del couple["egg"]
            born.append({"name": kids[-1]["name"], "parents": couple["names"]})
    return born


def find_chick(flock: dict[str, Any], birds: dict[str, dict[str, Any]], login: str) -> dict[str, Any] | None:
    """A chick with this name that can be seen on stream. A person with the same name goes first."""
    here = [c for c in flock.get("couples", []) if any(u in birds for u in c["users"])]
    return next((k for c in here for k in c.get("kids", []) if login and k["name"].lower() == login), None)


def zilla_start(store: Store, rules: dict[str, Any], now: float, force: bool = False) -> str:
    """Somebody who is awake becomes the monster. Returns the name, or nothing if it is a bad moment.
    force: sent by hand; if there are not two chickens, it is one that belongs to nobody."""
    def grow(flock: dict[str, Any]) -> str:
        if zilla_fight.running(flock.get("zilla"), now) or asleep(flock, now) or fox_open(flock, now) or busy_hunter(flock, now) or now - (flock.get("duel") or {}).get("at", 0) < DUEL + 1:
            return ""
        here = visible(flock, rules, now)
        free = [u for u, b in here.items() if awake(b, rules, now) and not busy(b, now)]
        if len(free) < 2 and not force:
            return ""
        user = random.choice(free) if len(free) >= 2 else ""
        name = here[user]["name"] if user else "Testhuhn"
        show = add_show(flock, "zilla", now, [user], name=name)
        if not show:
            return ""
        flock.update(zilla=zilla_fight.new(user, name, show["at"]), king="")
        return name
    return store.edit("flock", grow)


def zilla_stop(store: Store) -> None:
    def leave(flock: dict[str, Any]) -> None:
        flock.update(zilla={}, shows=[s for s in flock.get("shows", []) if s["what"] != "zilla"])
        for bird in flock.get("birds", {}).values():
            bird.pop("busy", None)
    store.edit("flock", leave)


def look_at_zilla(store: Store, rules: dict[str, Any], hats: dict[str, Any], now: float, say: Callable[[str], None]) -> None:
    flock = store.get("flock")
    if rules["zilla"] and its_time(store, "next_zilla", rules["zilla_minutes"], now, awake_birds(store, rules, now) >= 3 and not zilla_fight.running(flock.get("zilla"), now)):
        zilla_start(store, rules, now)
    if not zilla_fight.fighting(store.get("flock").get("zilla"), now):
        return

    def go(flock: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        zilla = flock["zilla"]
        if not zilla["told"]:
            zilla["told"] = True
            return (f"🦖 ALARM! {'@' if zilla['user'] else ''}{zilla['name']} hat ein verstrahltes Korn gefressen und wird zu HUHNZILLA! Passt auf: Gleich müsst ihr blitzschnell schreiben, was im Bild steht, zum Beispiel !ducken oder !springen."
                    + (f" @{zilla['name']} du bestimmst den nächsten Angriff mit !laser oder !stampfen." if zilla["user"] else "")), {}
        people = {u: b["name"] for u, b in visible(flock, rules, now).items() if u != zilla["user"] and not b.get("lurk")}
        text = zilla_fight.step(zilla, people, rules["zilla_seconds"], now)
        if not zilla["end"]:
            return text, {}
        for show in flock.get("shows", []):   # whatever waits behind it may come now
            if show["what"] == "zilla":
                show["long"] = now - show["at"] + zilla_fight.END
        for user in [zilla["user"], *people]:
            if user in flock["birds"]:
                flock["birds"][user]["busy"] = now + zilla_fight.END
        if zilla["end"] == "huhnzilla":
            flock["king"] = zilla["user"]
        return text, {"won": zilla["end"] == "chat", "user": zilla["user"], "name": zilla["name"], "best": zilla_fight.best(zilla), "people": people, "down": list(zilla["down"])}
    text, over = store.edit("flock", go)
    if text:
        say(text)
    if not over:
        return
    give = (lambda user, name, grain: hat_shop.give(store, user, name, grain, now=now)) if hats["on"] else (lambda *_: None)
    if not over["won"]:
        give(over["user"], over["name"], 200)
        say(f"🦖👑 Alle Hühner sind down! HUHNZILLA ({over['name']}) hat gewonnen und trägt jetzt die Krone.")
        recap_add(store, f"🦖 Huhnzilla ({over['name']}) hat alle Hühner besiegt")
        return
    for user, name in over["people"].items():
        give(user, name, 30 if user in over["down"] else 100)
    hero = over["people"].get(over["best"], "")
    if hero and hats["on"]:
        hat_shop.own(store, over["best"], hero, "huhnzilla", note=f"🦖 Huhnzilla ist besiegt, und {hero} trägt den Huhnzilla-Hut")
    else:
        recap_add(store, "🦖 Huhnzilla ist besiegt")
    say("🎉 HUHNZILLA IST BESIEGT! " + (f"Am schnellsten war @{hero}" + (" und bekommt den Huhnzilla-Hut! 🦖🎩" if hats["on"] else "! 🏆") if hero else "")
        + (" Für alle anderen gibt es Körner. 🌾" if hats["on"] else ""))


def yes_or_no(text: str) -> bool | None:
    """"ja", "!ja", "Jaaa!", "@Mia ja ich will" - but not a sentence that only begins like that."""
    words = re.sub(r"[^\w\s]", "", re.sub(r"^@\S+\s+", "", text.replace("\U000e0000", "").strip())).strip().lower()
    return True if re.fullmatch(r"ja+( ich will)?", words) else False if re.fullmatch(r"nein+|nö+", words) else None


class Flock:
    """What the chat does with the chickens."""

    def __init__(self, store: Store, say: Callable[[str], None], now: Callable[[], float] = time.time):
        self.store, self.say, self.now = store, say, now

    def seen(self, rules: dict[str, Any], message: dict[str, Any]) -> None:
        """A message: the chicken appears, or wakes up."""
        if message["login"].lower() in BOTS:
            return
        now = self.now()

        def add(flock: dict[str, Any]) -> list[dict[str, Any]]:
            birds = flock.setdefault("birds", {})
            for user in [u for u, b in birds.items() if now - b["at"] > (LURKS if b.get("lurk") else 7200)]:
                del birds[user]
            bird = {**birds.get(message["user"], {})}
            bird.pop("lurk", None)
            if now - bird.pop("jail", 0) < 3:
                return []   # written just before the timeout; later it means: free again
            level = message["level"]
            hats = [hat for hat, on in (("krone", level >= 3), ("schal", level == 2), ("brille", message.get("sub") or level == 1)) if on]
            birds[message["user"]] = {**bird, "name": message["name"][:30], "login": message["login"].lower(),
                                      "at": now, "hats": hats, "safe": level >= 3}
            return warm(flock, message["user"], now)
        for kid in self.store.edit("flock", add):
            self.say(f"🐣 Das Ei ist geschlüpft! Willkommen, {kid['name']}! Herzlichen Glückwunsch an {kid['parents'][0]} und {kid['parents'][1]}! 🎉")

    def zilla(self, user: str, text: str) -> bool:
        """Whether this message belonged to the fight against Huhnzilla."""
        now = self.now()
        if len(text) > 40 or not zilla_fight.fighting(self.store.get("flock").get("zilla"), now):
            return False
        return self.store.edit("flock", lambda flock: zilla_fight.answer(flock["zilla"], user, text, now))

    def zilla_runs(self) -> bool:
        return zilla_fight.running(self.store.get("flock").get("zilla"), self.now())

    def act(self, user: str, what: str) -> None:
        now = self.now()

        def do(flock: dict[str, Any]) -> None:
            bird = flock.get("birds", {}).get(user)
            if bird and now - bird.get("acted", 0) >= 3:
                bird.update(act=what, acted=now)
        self.store.edit("flock", do)

    def bond(self, pairs: list[tuple[tuple[str, str], tuple[str, str], str]], quiet: bool = False) -> None:
        """Friendship and enmity; the chat hears when two people reach a new level."""
        for one, two, why in pairs:
            text = bond(self.store, one, two, why, self.now())
            if text and not quiet:
                self.say(text)

    def grill(self, rules: dict[str, Any], user: str, name: str) -> str:
        """"!grillen": starts the grill, or makes it hotter. Too hot, and it burns. Returns what is wrong, or nothing."""
        now = self.now()

        def light(flock: dict[str, Any]) -> list[str]:
            birds, grill = visible(flock, rules, now), flock.get("grill") or {}
            if user not in birds:
                return [""]
            if grilling(grill, now):
                if grill["fire"]:
                    return ["der Grill brennt doch schon! 🔥"]
                if now - grill["poked"].get(user, 0) < 3:
                    return [""]
                grill["poked"][user] = now
                grill["heat"] += 1
                if grill["heat"] >= rules["grill_fire"]:
                    grill.update(fire=now, until=now + FIRE)
                    flock["grilled"] = now + FIRE
                    return ["", f"🔥🔥 Zu viele Köche! Der Grill von {grill['name']} brennt! Die Feuerwehr ist unterwegs! 🚒"]
                return ["", f"🥵 Vorsicht, der Grill von {grill['name']} wird verdammt heiß! Noch ein !grillen und er brennt."] if grill["heat"] == rules["grill_fire"] - 1 else [""]
            left = rules["grill_pause"] * 60 - (now - flock.get("grilled", 0))
            if left > 0:
                return [f"die Kohle glüht noch nach. Wieder grillen in {some(math.ceil(left / 60), 'Minute', 'Minuten')}."]
            if busy(birds[user], now):
                return ["dein Huhn hat gerade etwas anderes vor. Warte kurz."]
            flock["grill"] = {"id": secrets.token_hex(4), "user": user, "name": birds[user]["name"], "at": now, "until": now + GRILL, "heat": 0, "poked": {}, "eaters": {}, "fire": 0}
            flock["grilled"] = now + GRILL   # the pause starts when it is over
            return ["", f"🔥 {birds[user]['name']} schmeißt den Grill an! Wer eine Wurst will, schreibt !wurst 🌭"]
        problem, *said = self.store.edit("flock", light)
        for line in said:
            self.say(line)
        if said and said[0].startswith("🔥🔥"):
            recap_add(self.store, said[0].split("!")[1].strip() + " 🔥")
        return problem

    def sausage(self, user: str, name: str) -> str:
        """"!wurst": one from whoever is grilling. Makes friends. Returns what is wrong, or nothing."""
        now = self.now()

        def take(flock: dict[str, Any]) -> list[str]:
            grill = flock.get("grill") or {}
            if not grilling(grill, now):
                return ["gerade grillt niemand. Mit !grillen geht's los. 🔥"]
            if grill["fire"]:
                return ["der Grill brennt! Die Würste sind jetzt Kohle. 🔥"]
            if grill["user"] == user:
                return ["du bist doch der Grillmeister! 😄"]
            if user in grill["eaters"]:
                return ["du hattest schon eine Wurst. Lass den anderen auch was übrig! 😄"]
            me = flock.get("birds", {}).get(user, {}).get("name", name)
            grill["eaters"][user] = me
            return ["", grill["user"], grill["name"], me]
        problem, *found = self.store.edit("flock", take)
        if not problem:
            self.say(f"🌭 {found[2]} holt sich eine Wurst bei {found[1]}. Lecker!")
            self.bond([((user, found[2]), (found[0], found[1]), "wurst")])
        return problem

    def lurk(self, user: str) -> None:
        """Under the blanket until the next message."""
        self.store.edit("flock", lambda flock: flock.get("birds", {}).get(user, {}).update(lurk=True))

    def duel(self, rules: dict[str, Any], user: str, wanted: str) -> str:
        """Starts a duel; returns what is wrong, or nothing."""
        now = self.now()

        def fight(flock: dict[str, Any]) -> str:
            birds = visible(flock, rules, now)
            me = birds.get(user)
            login, other = find_bird(birds, wanted)
            if not me:
                return ""
            if other == user:
                return "gegen dich selbst? Das endet unentschieden. 😄"
            if not other:
                return "so geht's: !duell @NAME. Die Person braucht gerade ein Huhn im Stream." if not login else "diese Person hat gerade kein Huhn im Stream."
            if now - (flock.get("duel") or {}).get("at", 0) < DUEL + 1:
                return "gerade läuft schon ein Duell."
            if now - me.get("fought", 0) < DUEL_AGAIN:
                return f"dein Huhn muss noch {int(DUEL_AGAIN - (now - me['fought'])) + 1} Sekunden verschnaufen."
            if busy(me, now) or busy(birds[other], now):
                return "da hat ein Huhn gerade etwas anderes vor. Warte kurz."
            pair = [user, other]
            winner = secrets.choice(pair)
            loser = pair[winner == user]
            birds[winner]["cup"] = True
            birds[loser].pop("cup", None)
            me["fought"] = now
            me["busy"] = birds[other]["busy"] = now + DUEL + 1
            birds[other]["at"] = max(birds[other]["at"], now - 1)   # wakes up, nobody sleeps through a duel
            flock["duel"] = {"id": secrets.token_hex(4), "at": now, "a": user, "b": other, "winner": winner, "names": [me["name"], birds[other]["name"]],
                             "won": birds[winner]["name"], "lost": birds[loser]["name"], "told": False}
            met[:] = [((user, me["name"]), (other, birds[other]["name"]), "duell")]
            return ""
        met: list[Any] = []
        problem = self.store.edit("flock", fight)
        self.bond(met if not problem else [])
        return problem

    def snipe(self, rules: dict[str, Any], user: str, name: str, wanted: str) -> str:
        """Puts a bounty on somebody's chicken; returns what is wrong, or nothing."""
        now = self.now()

        def hire(flock: dict[str, Any]) -> str:
            birds = visible(flock, rules, now)
            login, prey = find_bird(birds, wanted)
            chick = None if prey else find_chick(flock, birds, login)
            if chick:
                return self.swat(flock, rules, user, name, chick, birds, now)
            if not login:
                return "so geht's: !snipe NAME. Die Person braucht gerade ein Huhn im Stream."
            if not prey:
                return "diese Person hat gerade kein Huhn im Stream."
            if prey == user:
                return "ein Kopfgeld auf dich selbst? So schlimm ist es nicht. 😄"
            if busy_hunter(flock, now):
                return "der Jäger ist gerade beschäftigt."
            duel = flock.get("duel") or {}
            mod = birds[prey]["safe"]
            if duel and now - duel["at"] < DUEL + 1 and {duel["a"], duel["b"]} & ({prey, user} if mod else {prey}):
                return "da läuft gerade ein Duell. Warte kurz."
            if busy(birds[prey], now) or (mod and busy(flock["birds"].get(user, {}), now)):
                return "da hat ein Huhn gerade etwas anderes vor. Warte kurz."
            left = rules["snipe_pause"] - (now - flock.get("sniped", 0))
            if left > 0:
                return f"der Jäger macht noch {math.ceil(left)} Sekunden Pause."
            flock["sniped"] = now
            met[:] = [((user, name), (prey, birds[prey]["name"]), "snipe")]
            me = flock["birds"].get(user, {"safe": True})
            fails = mod and random.random() < SHIELD_FAILS
            if mod and not fails:
                me["gone"] = now + BEAM_ALL + SHOT
                birds[prey]["busy"] = now + BEAM_ALL
                send_hunter(flock, me.get("name", name), birds[prey]["name"], now, "" if me["safe"] else user, shield=True)
                if rules["funeral"]:
                    bury(flock, user, me.get("name", name), now, BEAM_ALL)
                return ""
            birds[prey]["gone"] = now + SHOT
            send_hunter(flock, name, birds[prey]["name"], now, "" if mod else prey, broken=fails)
            if rules["funeral"]:
                bury(flock, prey, birds[prey]["name"], now, SNIPE)
            return ""
        met: list[Any] = []
        problem = self.store.edit("flock", hire)
        self.bond(met if not problem else [])
        shows = self.store.get("flock").get("shows", []) if not problem and not met else []
        if shows:   # it was a chick
            self.say(f"🚨 NOTRUF! {shows[-1]['name']} zielt auf das Küken {shows[-1]['kid']}! Das SEK ist unterwegs! 🚁")
            recap_add(self.store, f"🚁 Das SEK hat {shows[-1]['name']} abgeführt")
        return problem

    def swat(self, flock: dict[str, Any], rules: dict[str, Any], user: str, name: str, chick: dict[str, Any], birds: dict[str, Any], now: float) -> str:
        """"!snipe" with the name of a chick: the helicopter shoots whoever tried it, mods too, and the police takes them away."""
        if user not in birds:
            return "dein Huhn ist gerade nicht da."
        if busy(birds[user], now):
            return "dein Huhn hat gerade etwas anderes vor. Warte kurz."
        if busy_hunter(flock, now):
            return "der Jäger ist gerade beschäftigt."
        left = rules["snipe_pause"] - (now - flock.get("sniped", 0))
        if left > 0:
            return f"der Jäger macht noch {math.ceil(left)} Sekunden Pause."
        show = add_show(flock, "swat", now, [user], name=birds[user]["name"], kid=chick["name"], kid_id=chick["id"])
        if not show:
            return "gerade ist schon viel los. Versuch es gleich noch einmal."
        flock["sniped"] = show["at"]
        flock["swat"] = {"id": show["id"], "at": show["at"], "user": "" if birds[user]["safe"] else user}
        birds[user].update(gone_at=show["at"] + SWAT, gone=show["at"] + SHOW["swat"] + 15)
        return ""

    def nuke(self, rules: dict[str, Any], user: str, name: str) -> str:
        """"!nuklear": any chicken that is awake, even one's own, grows until it explodes. Returns what is wrong, or nothing."""
        now = self.now()

        def press(flock: dict[str, Any]) -> list[str]:
            left = rules["nuke_pause"] * 60 - (now - flock.get("nuked", 0))
            if left > 0:
                return [f"☢️ der Sprengkopf lädt noch. Wieder bereit in {some(math.ceil(left / 60), 'Minute', 'Minuten')}."]
            free = [u for u, b in visible(flock, rules, now).items() if awake(b, rules, now) and not busy(b, now)]
            if not free:
                return ["gerade ist kein Huhn frei."]
            prey = random.choice(free)
            show = add_show(flock, "nuke", now, [prey], name=flock["birds"][prey]["name"])
            if not show:
                return ["gerade ist schon viel los. Versuch es gleich noch einmal."]
            flock["nuked"] = now
            flock["birds"][prey].update(gone_at=show["at"] + 17, gone=show["at"] + SHOW["nuke"])
            return ["", show["name"]]
        problem, *prey = self.store.edit("flock", press)
        if not problem:
            self.say(f"☢️ NUKLEAR-ALARM! {name} hat den roten Knopf gedrückt. Es trifft … {prey[0]}! 🐔💣")
            recap_add(self.store, f"☢️ {prey[0]} ist explodiert")
        return problem

    def drink(self, rules: dict[str, Any], user: str, name: str, wanted: str) -> str:
        """"!trinken", alone or with somebody: a shot. Five of them, each one sooner than drink_fast seconds after the
        one before, and the chicken staggers off, climbs the wall, falls, and then comes the train. Returns what is wrong, or nothing."""
        now = self.now()

        def pour(flock: dict[str, Any]) -> list[str]:
            birds = visible(flock, rules, now)
            me = birds.get(user)
            if not me:
                return [""]
            other = None
            if wanted.strip():
                login, other = find_bird(birds, wanted)
                if other == user:
                    return ["allein geht auch: einfach !trinken."]
                if not other:
                    return ["so geht's: !trinken NAME. Die Person braucht gerade ein Huhn im Stream." if not login else "diese Person hat gerade kein Huhn im Stream."]
            left = rules["drink_pause"] - (now - me.get("drank", 0))
            if left > 0:
                return [f"dein Huhn schluckt noch. Warte {math.ceil(left)} Sekunden."]
            if busy(me, now) or (other and busy(birds[other], now)):
                return ["da hat ein Huhn gerade etwas anderes vor. Warte kurz."]
            said = [f"🥃 {me['name']} und {birds[other]['name']} stoßen an. Prost! 🍻"] if other else []
            met[:] = [((user, me["name"]), (other, birds[other]["name"]), "prost")] if other else []
            for who in [user, *([other] if other else [])]:
                bird = birds[who]
                bird["shots"] = bird.get("shots", 0) + 1 if now - bird.get("drank", 0) < rules["drink_fast"] else 1
                bird.update(drank=now, act="trinken", acted=now, at=max(bird["at"], now - 1))
            for who in [user, *([other] if other else [])]:
                bird = birds[who]
                if bird["shots"] == SHOTS - 1:
                    said.append(f"🥴 {bird['name']} schwankt schon ganz schön … Noch ein Shot wäre keine gute Idee.")
                if bird["shots"] < SHOTS:
                    continue
                if rules["train_pause"] * 60 - (now - flock.get("train_at", 0)) > 0:
                    bird["shots"] = 0
                    said.append(f"🥴 {bird['name']} ist sternhagelvoll und schläft im Stehen ein. Glück gehabt, gerade fährt kein Zug. 😅")
                    continue
                show = add_show(flock, "train", now, [who], name=bird["name"])
                if not show:
                    bird["shots"] = SHOTS - 1   # the next shot tries again
                    continue
                flock["train_at"], bird["shots"] = now, 0
                bird.update(gone_at=show["at"] + 17, gone=show["at"] + SHOW["train"])
                said.append(f"🥴 {bird['name']} hat eindeutig zu viel getrunken … 🚂")
                said.append(f"🚂 {bird['name']} hatte zu viel getrunken")   # for the recap
                break   # one train is enough
            return ["", *said]
        met: list[Any] = []
        problem, *said = self.store.edit("flock", pour)
        for line in said:
            if line.startswith("🚂"):
                recap_add(self.store, line)
            else:
                self.say(line)
        self.bond(met if not problem else [])
        return problem

    def propose(self, rules: dict[str, Any], user: str, name: str, wanted: str) -> str:
        """"!heirate NAME"; returns what is wrong, or nothing."""
        now = self.now()

        def ask(flock: dict[str, Any]) -> str:
            birds = visible(flock, rules, now)
            me, (login, other) = birds.get(user), find_bird(birds, wanted)
            if not login:
                return "so geht's: !heirate NAME. Die Person braucht gerade ein Huhn im Stream."
            if not me:
                return "dein Huhn ist gerade nicht da."
            if other == user:
                return "dich selbst heiraten? Das ist schön, geht aber nicht. 😄"
            if not other:
                return "diese Person hat gerade kein Huhn im Stream."
            mine, theirs = couple_of(flock, user), couple_of(flock, other)
            if mine:
                return f"du bist schon mit {partner(mine, user)} verheiratet. Das geht nur mit !scheidung."
            if theirs:
                return f"{birds[other]['name']} ist schon vergeben. 💔"
            if now - (flock.get("proposal") or {}).get("at", 0) < ANSWER:
                return "gerade wartet schon ein Antrag auf Antwort."
            if now - me.get("asked", 0) < ASK_AGAIN:
                return f"warte noch {int(ASK_AGAIN - (now - me['asked'])) + 1} Sekunden bis zum nächsten Antrag."
            me["asked"] = now
            flock["proposal"] = {"at": now, "users": [user, other], "names": [me["name"], birds[other]["name"]]}
            return ""
        problem = self.store.edit("flock", ask)
        if not problem:
            names = self.store.get("flock")["proposal"]["names"]
            self.say(f"💍 @{names[1]} {names[0]} möchte dich heiraten! Schreib !ja oder !nein. Du hast {ANSWER} Sekunden Zeit.")
        return problem

    def answer(self, rules: dict[str, Any], user: str, text: str) -> bool:
        """Whether this message was the answer to a proposal."""
        yes = yes_or_no(text)
        if yes is None:
            return False
        now = self.now()

        def decide(flock: dict[str, Any]) -> list[str]:
            asked = flock.get("proposal") or {}
            if not asked or asked["users"][1] != user or now - asked["at"] >= ANSWER:
                return []
            flock["proposal"] = {}
            met[:] = asked["users"]
            if yes and all(u in visible(flock, rules, now) for u in asked["users"]):
                show = add_show(flock, "wedding", now, asked["users"], patient=True, names=asked["names"])
                flock.setdefault("couples", []).append({"users": asked["users"], "names": asked["names"], "at": show["at"] + SHOW["wedding"]})
                return ["ja", *asked["names"]]
            return ["weg" if yes else "nein", *asked["names"]]
        met: list[str] = []
        result = self.store.edit("flock", decide)
        if result:
            what, one, two = result
            self.say({"ja": f"💒 {two} sagt JA! Die Hochzeit von {one} und {two} beginnt. 🎉", "nein": f"💔 {two} sagt Nein. Kopf hoch, {one}!",
                      "weg": f"💔 Das Huhn von {one} ist leider nicht mehr da."}[what])
            if what == "ja":
                recap_add(self.store, f"💒 {one} und {two} haben geheiratet")
                self.bond([(*zip(met, (one, two)), "hochzeit")], quiet=True)   # the wedding says enough
        return bool(result)

    def lay(self, rules: dict[str, Any], user: str) -> str:
        """"!ei": a married couple gets an egg, and the chat hatches it. Returns what is wrong, or nothing."""
        now = self.now()

        def nest(flock: dict[str, Any]) -> list[str]:
            birds, couple = visible(flock, rules, now), couple_of(flock, user)
            if not couple or couple["at"] > now:
                return ["dafür musst du erst verheiratet sein. Mit !heirate NAME geht's los. 💍"]
            if couple.get("affair"):
                return ["in eurer Ehe kracht es gerade. Klärt das erst einmal!"]
            if couple.get("egg"):
                return [f"euer Ei braucht noch {some(EGG - couple['egg']['n'], 'Nachricht', 'Nachrichten')} vom Chat."]
            if len(couple.get("kids", [])) >= KIDS:
                return [f"{KIDS} Küken reichen doch wohl! 😄"]
            if not all(u in birds for u in couple["users"]):
                return ["dafür müssen eure beiden Hühner im Stream sein."]
            left = EGG_AGAIN - (now - couple.get("laid", 0))
            if left > 0:
                return [f"das nächste Ei geht erst in {some(math.ceil(left / 60), 'Minute', 'Minuten')}."]
            couple.update(laid=now, egg={"id": secrets.token_hex(4), "n": 0, "by": {}})
            return ["", *couple["names"]]
        problem, *names = self.store.edit("flock", nest)
        if not problem:
            self.say(f"🥚 {names[0]} und {names[1]} haben ein Ei gelegt! Alle zusammen ausbrüten: noch {EGG} Nachrichten im Chat.")
        return problem

    def divorce(self, user: str) -> str:
        def part(flock: dict[str, Any]) -> list[str]:
            couple = couple_of(flock, user)
            if not couple:
                return []
            flock["couples"].remove(couple)
            return couple["names"]
        names = self.store.edit("flock", part)
        if not names:
            return "du bist gar nicht verheiratet."
        self.say(f"💔 {names[0]} und {names[1]} sind geschieden.")
        return ""

    def love(self, user: str, name: str, wanted: str) -> str:
        """How long somebody has been married, and to whom."""
        flock, (login, other) = self.store.get("flock"), ("", None)
        if wanted:
            login, other = find_bird(flock.get("birds", {}), wanted)
            other = other or next((u for c in flock.get("couples", []) for u, n in zip(c["users"], c["names"]) if n.lower() == login), None)
        couple = couple_of(flock, other if login else user)
        if not couple:
            return f"💔 {login[:30]} ist gerade nicht verheiratet." if login else f"💔 @{name} du bist gerade Single. Mit !heirate NAME kannst du das ändern."
        who = couple["names"][couple["users"].index(other if login else user)]
        text = f"💞 {who} ist seit {how_long(self.now() - couple['at'])} mit {partner(couple, other if login else user)} verheiratet."
        kids = [k["name"] for k in couple.get("kids", [])]
        text += f" Küken: {', '.join(kids)} 🐥" if kids else ""
        return text + (f" Aber {couple['affair']['names'][0]} geht gerade fremd! 😱" if couple.get("affair") else "")

    def cheat(self, rules: dict[str, Any], user: str, name: str, wanted: str) -> str:
        """"!fremdgehen NAME"; returns what is wrong, or nothing."""
        now = self.now()

        def leave(flock: dict[str, Any]) -> str:
            birds, couple = visible(flock, rules, now), couple_of(flock, user)
            login, other = find_bird(birds, wanted)
            if not couple or couple["at"] > now:
                return "dafür musst du erst verheiratet sein. 😄"
            if not login:
                return "so geht's: !fremdgehen NAME. Die Person braucht gerade ein Huhn im Stream."
            mate = next(u for u in couple["users"] if u != user)
            if couple.get("affair"):
                return "in eurer Ehe kracht es doch schon!"
            if user not in birds or mate not in birds:
                return "dafür müssen eure beiden Hühner im Stream sein."
            if other in (user, mate):
                return "das zählt nicht als Fremdgehen. 😄"
            if not other:
                return "diese Person hat gerade kein Huhn im Stream."
            trio = [user, mate, other]
            if any(busy(birds[u], now) for u in trio):
                return "da hat ein Huhn gerade etwas anderes vor. Warte kurz."
            names = [birds[u]["name"] for u in trio]
            show = add_show(flock, "affair", now, trio, names=names)
            if not show:
                return "gerade ist im Stream zu viel los. Warte kurz."
            couple["affair"] = {"users": trio, "names": names, "at": show["at"]}
            met[:] = [((user, names[0]), (mate, names[1]), "fremd"), ((user, names[0]), (other, names[2]), "affaere")]
            return ""
        met: list[Any] = []
        problem = self.store.edit("flock", leave)
        self.bond(met if not problem else [])
        if not problem:
            names = couple_of(self.store.get("flock"), user)["affair"]["names"]
            self.say(f"💔 SKANDAL! {names[0]} geht mit {names[2]} fremd! @{names[1]} du hast {FORGIVEN // 60} Minuten Zeit für !rache.")
        return problem

    def revenge(self, rules: dict[str, Any], user: str) -> str:
        """"!rache": a tank comes for the one who cheated, and the marriage is over."""
        now = self.now()

        def strike(flock: dict[str, Any]) -> list[str]:
            couple = couple_of(flock, user)
            affair = couple and couple.get("affair")
            if not affair:
                return ["dich hat niemand betrogen. Zum Glück! 😄"]
            if affair["users"][0] == user:
                return ["du bist doch selbst fremdgegangen! 😳"]
            here = visible(flock, rules, now)
            if affair["users"][0] not in here:
                return [f"das Huhn von {affair['names'][0]} ist gerade nicht da. Versuch es gleich noch einmal."]
            show = add_show(flock, "revenge", now, affair["users"], patient=True, names=[*affair["names"][:2], affair["names"][2] if affair["users"][2] in here else ""])
            flock["birds"][affair["users"][0]].update(gone_at=show["at"] + 5, gone=show["at"] + SHOW["revenge"] + 15)
            flock["couples"].remove(couple)
            if rules["funeral"]:
                bury(flock, affair["users"][0], affair["names"][0], now)
            met[:] = [((user, affair["names"][1]), (affair["users"][0], affair["names"][0]), "rache")]
            return ["", *affair["names"]]
        met: list[Any] = []
        problem, *names = self.store.edit("flock", strike)
        self.bond(met if not problem else [])
        if not problem:
            self.say(f"💥 RACHE! {names[1]} holt den Panzer. Lauf, {names[0]}, lauf!")
        return problem

    def forget(self, user: str) -> None:
        def wipe(flock: dict[str, Any]) -> None:
            flock.get("shields", {}).pop(user, None)
            for couple in flock.get("couples", []):
                if user in (couple.get("affair") or {}).get("users", []):
                    del couple["affair"]
            flock["couples"] = [c for c in flock.get("couples", []) if user not in c["users"]]
            if user in (flock.get("proposal") or {}).get("users", []):
                flock["proposal"] = {}
        self.store.edit("flock", wipe)

    def star(self, name: str, text: str, user: str = "") -> None:
        """A new sub: the chickens carry this person through the picture. During the big fight it is an ion beam instead."""
        if self.boost():
            return
        self.store.edit("flock", lambda flock: add_show(flock, "star", self.now(), [user], name=name[:30], text=text))

    def feed(self, name: str, bits: int) -> None:
        """Bits: it rains grain for everybody. More from the same person before it starts simply adds up."""
        if self.boost():
            return
        now = self.now()

        def rain(flock: dict[str, Any]) -> None:
            waiting = next((s for s in flock.get("shows", []) if s["what"] == "bits" and s["at"] > now and s["name"] == name[:30]), None)
            if waiting:
                waiting["bits"] += bits
            else:
                add_show(flock, "bits", now, [], name=name[:30], bits=bits)
        self.store.edit("flock", rain)

    def boost(self) -> bool:
        now = self.now()
        if not zilla_fight.fighting(self.store.get("flock").get("zilla"), now):
            return False
        self.store.edit("flock", lambda flock: zilla_fight.boost(flock["zilla"]))
        return True

    def boo(self, user: str, name: str) -> None:
        now = self.now()

        def shout(flock: dict[str, Any]) -> list[str]:
            if not fox_open(flock, now):
                return []
            fox = flock["fox"]
            fox["boos"][user] = name[:30]
            if len(fox["boos"]) < fox["need"]:
                return []
            fox.update(end="weg", ended=now)
            return list(fox["boos"].values())
        heroes = self.store.edit("flock", shout)
        if heroes:
            self.say(f"🦊💨 BUH! Der Fuchs haut ab. Gerettet von: {', '.join(heroes)}")

    def arrest(self, rules: dict[str, Any], user: str) -> None:
        """A timeout or ban: the police takes the chicken, until this person writes again."""
        now = self.now()

        def take(flock: dict[str, Any]) -> None:
            bird = flock.get("birds", {}).get(user)
            if not bird or bird.get("gone", 0) > now:
                return   # the fox already has it
            if user in visible(flock, rules, now):
                call_police(flock, bird["name"], now)
            bird["jail"] = now
        self.store.edit("flock", take)

    def raid(self, name: str, people: int) -> None:
        bus(self.store, name, people, self.now())


def partner(couple: dict[str, Any], user: str) -> str:
    return couple["names"][couple["users"][0] == user]


def grilling(grill: dict[str, Any], now: float) -> bool:
    return bool(grill) and now < grill["until"]


def lasts(show: dict[str, Any]) -> float:
    """A fight may be over earlier than planned, and a small meal ends without a bang."""
    if show["what"] == "bits" and show.get("bits", 0) <= SMALL_MEAL:
        return MEAL
    return show.get("long", SHOW[show["what"]])


def add_show(flock: dict[str, Any], what: str, now: float, users: list[str], patient: bool = False, delay: float = 0, **more: Any) -> dict[str, Any] | None:
    """Puts a scene at the end of the queue. None if it would have to wait too long."""
    shows = [s for s in flock.get("shows", []) if now < s["at"] + lasts(s) + 20]
    start = max([now + delay, *(s["at"] + lasts(s) for s in shows)])
    if start - now > SHOW_WAIT and not patient:
        return None
    show = {"id": secrets.token_hex(4), "at": start, "what": what, **more}
    flock["shows"] = [*shows, show]
    for user in users:
        if user in flock.get("birds", {}):
            flock["birds"][user]["busy"] = start + SHOW[what] + 6
    return show


def bury(flock: dict[str, Any], user: str, name: str, now: float, delay: float = 0) -> None:
    """Dancing pallbearers for a chicken that was shot. At the end it climbs out of the coffin again."""
    show = add_show(flock, "funeral", now, [user], delay=delay, name=name)
    if show and user in flock.get("birds", {}):
        flock["birds"][user]["gone"] = show["at"] + SHOW["funeral"] - 3


def ufo(store: Store, rules: dict[str, Any], now: float) -> bool:
    """Sends the UFO for anybody's chicken; nothing bad happens, so mods are not safe from it, only who bought a shield."""
    def pick(flock: dict[str, Any]) -> bool:
        free = [u for u, b in visible(flock, rules, now).items() if awake(b, rules, now) and not busy(b, now)]
        open_ = [u for u in free if not shielded(flock, u, "ufo", now)]
        if free and not open_:
            return False
        user = random.choice(open_) if open_ else ""
        show = add_show(flock, "ufo", now, [user], name=flock["birds"][user]["name"] if user else "Testhuhn", told=not user)
        if show and user:
            flock["birds"][user]["alien"] = show["at"] + SHOW["ufo"]
        return bool(show)
    return store.edit("flock", pick)


def good_night(store: Store, now: float) -> bool:
    """Everybody packs and leaves by bus. False if they are gone already."""
    def leave(flock: dict[str, Any]) -> bool:
        if asleep(flock, now):
            return False
        flock["night"] = add_show(flock, "night", now, [], patient=True)["at"]
        return True
    return store.edit("flock", leave)


def good_morning(store: Store) -> None:
    store.edit("flock", lambda flock: flock.update(night=0, shows=[s for s in flock.get("shows", []) if s["what"] != "night"]))


def bus(store: Store, name: str, people: int, now: float | None = None) -> None:
    store.edit("flock", lambda flock: flock.update(bus={"id": secrets.token_hex(4), "at": now or time.time(), "name": name[:30], "people": max(1, people)}))


def call_police(flock: dict[str, Any], name: str, now: float) -> None:
    flock["police"] = [p for p in flock.get("police", []) if now - p["at"] < BUS] + [{"id": secrets.token_hex(4), "at": now, "name": name}]


def send_hunter(flock: dict[str, Any], name: str, prey: str, now: float, user: str = "", shield: bool = False, broken: bool = False) -> None:
    """user: who gets the timeout; nobody for mods (Twitch would refuse) and tests. shield: the target is a mod.
    broken: a mod as well, but this time the shield does not hold."""
    flock["snipe"] = {"id": secrets.token_hex(4), "at": now, "by": name[:30], "name": prey, "user": user, "shield": shield, "broken": broken}


def busy_hunter(flock: dict[str, Any], now: float) -> bool:
    shot = flock.get("snipe") or {}
    return bool(shot) and now - shot["at"] < (BEAM_ALL if shot.get("shield") else SNIPE)


# ---- Fox ----

def fox_start(store: Store, rules: dict[str, Any], now: float, told: bool = True) -> dict[str, Any] | None:
    """Sends the fox; None if one is already there. With told=False (sent by hand) the clock tells the chat about it."""
    def start(flock: dict[str, Any]) -> dict[str, Any] | None:
        fox = flock.get("fox") or {}
        if (fox and now - fox["at"] < FOX + FOX_END) or zilla_fight.running(flock.get("zilla"), now):
            return None
        birds = sum(1 for b in visible(flock, rules, now).values() if awake(b, rules, now))
        flock["fox"] = {"id": secrets.token_hex(4), "at": now, "need": boos_needed(birds), "boos": {}, "end": "", "told": told}
        return flock["fox"]
    return store.edit("flock", start)


def fox_bites(store: Store, rules: dict[str, Any], now: float) -> dict[str, Any] | None:
    """Time is up: the fox takes a chicken. Never one of a mod, Twitch would not allow that timeout."""
    def bite(flock: dict[str, Any]) -> dict[str, Any] | None:
        fox = flock.get("fox") or {}
        if not fox or fox["end"] or now - fox["at"] < FOX:
            return None
        prey = [u for u, b in visible(flock, rules, now).items() if awake(b, rules, now) and not b["safe"] and not busy(b, now) and not shielded(flock, u, "fox", now)]
        if not prey:
            fox.update(end="leer", ended=now)
            return {}
        user = random.choice(prey)
        bird = flock["birds"][user]
        bird.update(gone=now + CAUGHT)
        fox.update(end="geschnappt", ended=now, victim=user, name=bird["name"])
        return {"user": user, "name": bird["name"]}
    return store.edit("flock", bite)


def warn(fox: dict[str, Any], say: Callable[[str], None]) -> None:
    many = f"{fox['need']} verschiedene Leute müssen" if fox["need"] > 1 else "Eine Person muss"
    say(f"🦊 ACHTUNG, ein Fuchs schleicht sich an! {many} schnell !buh schreiben, sonst schnappt er sich ein Huhn!")


def its_time(store: Store, key: str, minutes: int, now: float, ready: bool) -> bool:
    """For visitors who come by themselves about every so many minutes. If it makes no sense right now, they try again soon."""
    due = store.get("flock").get(key, 0)
    known = due and now - 600 <= due <= now + minutes * 90   # otherwise: first time, after a long break, or the pause was shortened
    if known and now < due:
        return False
    wait = 120 if known and not ready else minutes * 60 * random.uniform(0.6, 1.4)
    store.edit("flock", lambda f: f.update({key: now + wait}))
    return bool(known and ready)


def awake_birds(store: Store, rules: dict[str, Any], now: float) -> int:
    return sum(awake(b, rules, now) for b in visible(store.get("flock"), rules, now).values()) if store.get("live") else 0


def look_at_couples(store: Store, now: float, say: Callable[[str], None]) -> None:
    """Whoever does not take revenge in time has forgiven."""
    def forgive(flock: dict[str, Any]) -> list[list[str]]:
        over = [c for c in flock.get("couples", []) if c.get("affair") and now - c["affair"]["at"] > FORGIVEN]
        return [c.pop("affair")["names"] for c in over]
    if any(c.get("affair") for c in store.get("flock").get("couples", [])):
        for names in store.edit("flock", forgive):
            say(f"🕊️ {names[1]} hat {names[0]} noch einmal verziehen.")


def look_at_ufo(store: Store, rules: dict[str, Any], now: float, say: Callable[[str], None]) -> None:
    for show in store.get("flock").get("shows", []):
        if show["what"] == "ufo" and not show["told"] and show["at"] <= now:
            store.edit("flock", lambda f: [s.update(told=True) for s in f["shows"] if s["id"] == show["id"]])
            say(f"🛸 Ein UFO! Es hat es auf das Huhn von {show['name']} abgesehen …")
    if rules["ufo"] and its_time(store, "next_ufo", rules["ufo_minutes"], now, awake_birds(store, rules, now) >= 2 and not fox_open(store.get("flock"), now)):
        if not ufo(store, rules, now) and any(shielded(store.get("flock"), u, "ufo", now) for u in visible(store.get("flock"), rules, now)):
            say("🛸 Ein UFO kreist über dem Stall, aber alle Hühner sind geschützt. Es fliegt beleidigt weiter. 🛡️")


def look_at_fox(store: Store, rules: dict[str, Any], now: float, say: Callable[[str], None], timeout: Callable[[str], None]) -> None:
    flock = store.get("flock")
    if fox_open(flock, now) and not flock["fox"].get("told", True):
        store.edit("flock", lambda f: f["fox"].update(told=True))
        warn(flock["fox"], say)
    end = fox_bites(store, rules, now) if flock.get("fox") and not flock["fox"]["end"] else None
    if end:
        real = rules["timeout"]
        if real:
            try:
                timeout(end["user"])
                store.set("flock_problem", {})
            except (requests.RequestException, NotReady) as error:
                real = False
                log(f"Kein Timeout vom Fuchs: {error}")
                store.set("flock_problem", {"text": "Der Fuchs konnte keinen Timeout geben. Ist der Bot Mod im Kanal und neu verbunden?"})
        say(f"🦊 Schnapp! Der Fuchs hat das Huhn von @{end['name']} erwischt. " + ("2 Minuten Timeout im Fuchsbau!" if real else "In 2 Minuten ist es wieder da."))
    elif end is not None:
        say("🦊 Der Fuchs findet keine Beute und zieht hungrig weiter.")
    if rules["fox"] and its_time(store, "next_fox", rules["fox_minutes"], now, awake_birds(store, rules, now) >= 2 and not zilla_fight.running(store.get("flock").get("zilla"), now)):
        fox = fox_start(store, rules, now)
        if fox:
            warn(fox, say)


def look_at_shields(store: Store, now: float, say: Callable[[str], None]) -> None:
    """Says who is protected now. Bought over the channel's own line, but only the bot writes in the chat."""
    if not store.get("flock").get("bought"):
        return
    for new in store.edit("flock", lambda flock: flock.pop("bought", [])):
        if now - new["at"] > 60:
            continue
        if new["what"] == "mod":
            say(f"🛡️ @{new['name']} der Fuchs traut sich an Mods sowieso nicht ran. Du hast deine Punkte zurück. 😄")
        else:
            say(f"🛡️ @{new['name']} dein Huhn ist jetzt {new['minutes']} Minuten lang vor dem {'Fuchs 🦊' if new['what'] == 'fox' else 'UFO 🛸'} sicher!")


def look_at_hats(store: Store, rules: dict[str, Any], hats: dict[str, Any], now: float, say: Callable[[str], None]) -> None:
    hat_shop.step(store, now, say)
    if not hats["on"] or not hats["secret"]:
        return
    hidden = cinema_on_stream(store.get("cinema")) or ad_now(store)   # nobody could see it
    if its_time(store, "next_hat", hats["minutes"], now, awake_birds(store, rules, now) >= 2 and not fox_open(store.get("flock"), now) and not hidden):
        hat_shop.launch(store, now, told=False)


def look_at_hunter(store: Store, rules: dict[str, Any], now: float, timeout: Callable[..., None]) -> None:
    """The timeout for whoever was shot, by the hunter, the ion beam or the helicopter, once it has happened on stream."""
    for key in ("snipe", "swat"):
        shot = store.get("flock").get(key) or {}
        after, reason = (SWAT, "Wollte auf ein Küken schießen 🚁") if key == "swat" else (BEAM, "Vom Ionenstrahl getroffen ⚡") if shot.get("shield") else (BANG, "Vom Kopfgeldjäger erwischt 🎯")
        if not shot.get("user") or now - shot["at"] < after:
            continue
        store.edit("flock", lambda flock: flock[key].update(user="") if flock[key]["id"] == shot["id"] else None)
        if not rules["timeout"] or now - shot["at"] > 60:
            continue
        try:
            timeout(shot["user"], DEAD, reason)
            store.set("flock_problem", {})
        except (requests.RequestException, NotReady) as error:
            log(f"Kein Timeout vom Jäger: {error}")
            store.set("flock_problem", {"text": "Der Jäger konnte keinen Timeout geben. Ist der Bot Mod im Kanal und neu verbunden?"})


def look(store: Store, now: float, say: Callable[[str], None], timeout: Callable[..., None]) -> float:
    """One look at the clock; returns how many seconds to wait until the next."""
    s = store.settings()
    if s["combo"]["on"]:
        combo = store.get("combo")
        if combo.get("record") and not combo.get("told") and now - combo["at"] >= COMBO_GAP:
            store.edit("combo", lambda c: c.update(told=True) if c.get("id") == combo["id"] else None)
            say(f"🔥 NEUER REKORD: x{combo['n']} KOMBO mit {combo['emote']['name']} !")
    if not s["on"] or not s["flock"]["on"]:
        if store.get("flock").get("fox"):
            store.edit("flock", lambda flock: flock.update(fox={}))   # nobody can chase it away any more
        return 1 if s["combo"]["on"] else 4
    duel = store.get("flock").get("duel") or {}
    if duel and not duel["told"] and now - duel["at"] >= DUEL - 2:
        store.edit("flock", lambda flock: flock["duel"].update(told=True) if flock["duel"]["id"] == duel["id"] else None)
        if now - duel["at"] < 60:
            say(f"⚔️ {duel['won']} gewinnt das Duell gegen {duel['lost']} und trägt jetzt den Pokal! 🏆")
    look_at_hunter(store, s["flock"], now, timeout)
    look_at_shields(store, now, say)
    look_at_fox(store, s["flock"], now, say, timeout)
    look_at_ufo(store, s["flock"], now, say)
    look_at_couples(store, now, say)
    look_at_zilla(store, s["flock"], s["hats"], now, say)
    look_at_hats(store, s["flock"], s["hats"], now, say)
    return 1


class Line:
    """This thread's own line to Twitch; only connects when there is something to say."""

    def __init__(self, store: Store):
        self.store, self.twitch, self.channel = store, Twitch(store, "bot"), ""

    def ready(self) -> Twitch:
        channel = self.store.settings()["channel"]
        if channel != self.channel or time.monotonic() - self.twitch.validated > 600 or self.twitch.replaced():
            self.twitch.login()
            self.twitch.find_channel(channel)
            self.channel = channel
        return self.twitch

    def say(self, text: str) -> None:
        try:
            self.ready().say(text)
        except (requests.RequestException, NotReady) as error:
            log(f"Nachricht nicht gesendet: {error}")

    def timeout(self, user: str, seconds: int = CAUGHT, reason: str = "Vom Fuchs geschnappt 🦊") -> None:
        twitch = self.ready()
        if TIMEOUT not in twitch.scopes:
            raise NotReady("Dem Bot fehlt das Recht für Timeouts.")
        twitch.timeout(user, seconds, reason)


def watch_flock(store: Store) -> None:
    """Runs forever in its own thread."""
    line = Line(store)
    while True:
        try:
            wait = look(store, time.time(), line.say, line.timeout)
        except sqlite3.Error as error:
            log(f"Hühner: {error}")
            wait = 5
        except Exception as error:   # never let the chickens end the bot
            log(f"Hühner: {type(error).__name__}: {error}")
            wait = 10
        time.sleep(wait)


# ---- Combo ----

def emotes_in(fragments: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Every different emote and emoji of a message."""
    found: dict[str, dict[str, str]] = {}
    for f in fragments:
        if f.get("type") == "emote" and re.fullmatch(r"[\w-]{1,100}", (f.get("emote") or {}).get("id") or ""):
            found[f["emote"]["id"]] = {"id": f["emote"]["id"], "name": f.get("text", "")[:60]}
        elif f.get("type", "text") == "text":
            for emoji in EMOJI.findall(f.get("text", "")):
                found.setdefault(emoji.rstrip("️"), {"id": "", "name": emoji})
    return list(found.values())


class Combo:
    """Counts messages with the same emote. One combo at a time, and it takes more than one person."""

    def __init__(self, store: Store, now: Callable[[], float] = time.time):
        self.store, self.now = store, now
        self.runs: dict[str, dict[str, Any]] = {}
        self.active = ""

    def seen(self, rules: dict[str, Any], user: str, emotes: list[dict[str, str]]) -> None:
        now = self.now()
        self.runs = {key: run for key, run in self.runs.items() if now - run["at"] < COMBO_GAP}
        if self.active not in self.runs:
            self.active = ""
        for emote in emotes:
            key = emote["id"] or emote["name"].rstrip("️")
            run = self.runs.setdefault(key, {"id": secrets.token_hex(4), "n": 0, "people": set()})
            run.update(n=run["n"] + 1, at=now)
            run["people"].add(user)
            if not self.active and run["n"] >= rules["start"] and len(run["people"]) >= COMBO_PEOPLE:
                self.active = key
            if key == self.active:
                self.save(run, emote, now)

    def save(self, run: dict[str, Any], emote: dict[str, str], now: float) -> None:
        with self.store.db() as db:
            best = self.store._get(db, "combo_best")
            record = run["n"] > best.get("n", 0)
            if record:
                self.store._set(db, "combo_best", {"n": run["n"], "name": emote["name"], "at": now})
            self.store._set(db, "combo", {"id": run["id"], "n": run["n"], "emote": emote, "at": now, "record": record})


# ---- Overlay ----

def families(flock: dict[str, Any], birds: dict[str, Any], now: float) -> list[dict[str, Any]]:
    """Eggs and chicks of everybody who is here. After an affair they stay with the one who was betrayed."""
    found = []
    for c in flock.get("couples", []):
        stays = c["affair"]["users"][1:2] if c.get("affair") and c["affair"]["at"] <= now else c["users"]
        near = [birds[u]["name"] for u in stays if u in birds]
        if near and (c.get("egg") or c.get("kids")):
            found.append({"near": near, "parents": c["names"], "egg": {"id": c["egg"]["id"], "n": c["egg"]["n"], "need": EGG} if c.get("egg") else None,
                          "kids": [{"id": k["id"], "name": k["name"], "grown": min(1, (now - k["at"]) / GROWN)} for k in c.get("kids", [])]})
    return found


PLAIN: dict[str, Any] = {"hats": [], "cup": False, "sleeps": False, "lurks": False, "act": "", "acted": 0, "rides": "", "sad": False, "alien": False, "drunk": 0}


def demo(answer: dict[str, Any], show: dict[str, Any], now: float) -> None:
    """The buttons for an egg and for karaoke: two chickens that belong to nobody."""
    age, names = now - show["at"], ["Testhuhn", "Probehenne"]
    if show["what"] == "egg" and age < 45:
        answer["birds"] += [{**PLAIN, "name": name, "mate": names[1 - i]} for i, name in enumerate(names)]
        n = int(max(0, age - 5) * 1.6)
        answer["families"].append({"near": names, "parents": names, "egg": {"id": show["id"], "n": n, "need": EGG} if n < EGG else None,
                                   "kids": [{"id": show["id"], "name": chick_name(*names, 0), "grown": 0}] if n >= EGG else []})
    elif show["what"] == "karaoke" and age < 25:
        answer["birds"].append({**PLAIN, "name": names[0], "mate": ""})
        answer["singer"] = {"name": names[0], "title": "Beispiel-Lied"}


def flock_on_stream(flock: dict[str, Any], rules: dict[str, Any], now: float, song: dict[str, Any] | None = None, worn: dict[str, str] | None = None) -> dict[str, Any] | None:
    """Names instead of Twitch numbers: only what is visible on stream anyway."""
    if not rules["on"]:
        return None
    birds, names = visible(flock, rules, now), flock.get("birds", {})
    mates = {user: birds[other]["name"] for c in flock.get("couples", []) if c["at"] <= now and not c.get("affair") for user, other in (c["users"], c["users"][::-1]) if other in birds}
    affairs = [c["affair"]["users"] for c in flock.get("couples", []) if c.get("affair") and c["affair"]["at"] + SHOW["affair"] - 4 <= now]   # while the scene still runs, the overlay knows better
    rides = {a: birds[b]["name"] for a, _, b in affairs if b in birds}   # on whose back
    sad = {mate for _, mate, _ in affairs}
    answer: dict[str, Any] = {"birds": [{"name": b["name"], "hats": b["hats"], "cup": bool(b.get("cup")), "sleeps": not awake(b, rules, now), "lurks": bool(b.get("lurk")),
                                         "act": b.get("act", "") if now - b.get("acted", 0) < 5 else "", "acted": b.get("acted", 0),
                                         "drunk": b.get("shots", 0) if now - b.get("drank", 0) < rules.get("drink_fast", 30) else 0,
                                         "mate": mates.get(u, ""), "rides": rides.get(u, ""), "sad": u in sad, "alien": 0 <= now - b.get("alien", now + 1) < ALIEN,
                                         "shield": [what for what in ("fox", "ufo") if shielded(flock, u, what, now)]} for u, b in birds.items()],
                              "duel": None, "fox": None, "bus": None, "snipe": None,
                              "police": [{"id": p["id"], "age": now - p["at"], "name": p["name"]} for p in flock.get("police", []) if now - p["at"] < BUS],
                              "shows": [{"age": now - s["at"], **{k: v for k, v in s.items() if k not in ("at", "told", "long")}}
                                        for s in flock.get("shows", []) if 0 <= now - s["at"] < lasts(s)]}
    for bird, user in zip(answer["birds"], birds):
        if user == flock.get("king"):
            bird["king"] = True
        if worn and user in worn:
            bird["hat"] = worn[user]
    answer["wardrobe"] = {hat: HATS[hat]["svg"] for hat in {b["hat"] for b in answer["birds"] if b.get("hat")}}
    answer["families"] = families(flock, birds, now)
    answer["zilla"] = zilla_fight.on_stream(flock.get("zilla"), {u: b["name"] for u, b in birds.items()}, rules["zilla_music"], now)
    grill = flock.get("grill") or {}
    if rules.get("grill", True) and grilling(grill, now):
        answer["grill"] = {"id": grill["id"], "age": now - grill["at"], "name": grill["name"], "heat": grill["heat"], "need": rules.get("grill_fire", 5),
                           "eaters": list(grill["eaters"].values()), "fire": now - grill["fire"] if grill["fire"] and now >= grill["fire"] else None}
    by = (song or {}).get("by", "")[:30]
    if rules["karaoke"] and by:
        known, bird = any(b["name"] == by for b in names.values()), next((b for b in answer["birds"] if b["name"] == by), None)
        if not known:   # wished without ever writing, for example with channel points
            bird = {**PLAIN, "name": by, "mate": ""}
            answer["birds"].append(bird)
        if bird and not bird["lurks"]:
            bird["sleeps"] = False
            answer["singer"] = {"name": by, "title": song["title"]}
    demo(answer, flock.get("demo") or {"what": "", "at": 0}, now)
    shot = flock.get("snipe") or {}
    if busy_hunter(flock, now):
        answer["snipe"] = {"id": shot["id"], "age": now - shot["at"], "by": shot["by"], "name": shot["name"], "shield": bool(shot.get("shield")), "broken": bool(shot.get("broken"))}
    duel, fox, ride = (flock.get(key) or {} for key in ("duel", "fox", "bus"))
    if duel and now - duel["at"] < DUEL:
        answer["duel"] = {"id": duel["id"], "age": now - duel["at"], "a": duel["names"][0], "b": duel["names"][1], "winner": duel["won"]}
    if fox and now - (fox.get("ended") or fox["at"] + FOX) < FOX_END:
        answer["fox"] = {"id": fox["id"], "age": now - fox["at"], "seconds": FOX, "need": fox["need"], "have": len(fox["boos"]), "end": fox["end"],
                         "victim": names.get(fox.get("victim", ""), {}).get("name", "") if fox["end"] == "geschnappt" else ""}
    if ride and now - ride["at"] < BUS:
        answer["bus"] = {"id": ride["id"], "age": now - ride["at"], "name": ride["name"], "people": ride["people"]}
    return answer


def combo_on_stream(combo: dict[str, Any], rules: dict[str, Any], now: float) -> dict[str, Any] | None:
    if not rules["on"] or not combo or now - combo["at"] >= COMBO_GAP + COMBO_END:
        return None
    return {"id": combo["id"], "n": combo["n"], "emote": combo["emote"], "record": combo["record"], "over": now - combo["at"] >= COMBO_GAP}
