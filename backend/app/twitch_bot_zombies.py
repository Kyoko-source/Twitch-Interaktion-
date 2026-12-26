"""Zombie attack: the stream becomes a shooter, and the chat shoots by typing the words over the zombies without a mistake.

The game lies in the show of twitch_bot_chaos.py ("game"), all times are seconds since it began. The bot adds zombies once a
second (as many as the chat can handle) and hears the words; the picture is frontend/src/stream/chaos-zombies.js.
Zombies need long for their way, because viewers see the stream some seconds late."""
from __future__ import annotations

import copy
import random
import unicodedata
from typing import Any

START, STOP, END = 4.5, 64.5, 12.0   # the attack begins, is over, time for the result; as in chaos-zombies.js and zombies.py
LENGTH = STOP + END
LAST, BOSS = 55.0, 43.0              # no new zombies after this; the boss comes
LIFE, HEAL = 100, 30
KINDS = {"walker": (18.0, 12), "runner": (13.0, 10), "hen": (15.0, 8), "brute": (21.0, 22), "boss": (21.0, 45), "kit": (12.0, 0)}   # seconds of the way, damage

SHORT = ("Hirn Ei Huhn Grab Biss Blut Gift Axt Maul Zahn Mond Nacht Angst Knall Bumm Matsch Keks Pizza Wurst Kaffee Skill Lag Noob Combo Loot Boss Level Panik Alarm "
         "Rotz Pups Sumpf Geist Gruft Sarg Schrei Kralle Socke Hose Toast Gurke Banane Kuchen Nudel Pommes Ketchup Stinker Flucht Finger Knochen Augen Nase Bauch").split()
MIDDLE = ("Zombie Gehirn Friedhof Monster Vampir Schleim Kettensaege Gackern Spiegelei Eierkopf Laserstrahl Untoter Skelett Explosion Munition Nachladen Headshot Speedrun "
          "Mitternacht Albtraum Zauberei Gummiente Klopapier Bratpfanne Staubsauger Blumenkohl Gurkensalat Wackelpudding Klobrille Popcorn Einhorn Dinosaurier Gartenzwerg "
          "Schnitzel Tiefkuehlpizza Kartoffel Mausefalle Fledermaus Gespenst Vollmond Werwolf Quarantaene Hamster Waschlappen Pinguin Stinkefuss Luftgitarre Toaster Kompost").split()
LONG = ("Zombieapokalypse Gehirnerschuetterung Friedhofsgemuese Hirnfresser Untotenparty Weltuntergang Monsterjagd Fleischwunde Geisterstunde Knochenmuehle Kettenreaktion "
        "Gruselkabinett Laserschwertkampf Schleimspur Eierschalensollbruchstelle Panzerknacker Donnerwetter Katastrophenalarm Nachtgespenst Verfolgungswahn Mitternachtssnack "
        "Raketenwerfer Notausgang Blutwurstbrot Gackerkommando").split()
BOSS_WORDS = [["Kevin", "geh", "nach", "Hause"], ["Du", "kommst", "hier", "nicht", "rein"], ["Hirn", "ist", "leider", "ausverkauft"], ["Friss", "lieber", "deinen", "Spinat"]]
KIT_WORDS = "Pflaster Verbandskasten Erste-Hilfe Heiltrank".split()
UMLAUTS = {"Kettensaege": "Kettensäge", "Tiefkuehlpizza": "Tiefkühlpizza", "Quarantaene": "Quarantäne", "Stinkefuss": "Stinkefuß", "Gehirnerschuetterung": "Gehirnerschütterung",
           "Friedhofsgemuese": "Friedhofsgemüse", "Knochenmuehle": "Knochenmühle"}


def begin(best: int = 0) -> dict[str, Any]:
    """zombies: n, kind, words (several for the boss), at, walk (seconds), x (-1 left to 1 right); hits: [n, second, name, points];
    misses: [second, name, word]; bites: [n, second]; over: when it ended."""
    return {"zombies": [], "hits": [], "misses": [], "bites": [], "hp": LIFE, "over": None, "won": False, "best": best}


def plain(text: str) -> str:
    """Capital letters do not matter, and neither do the invisible characters that chat programs add. ä may be written ae."""
    seen = "".join(c for c in unicodedata.normalize("NFC", text) if unicodedata.category(c) not in ("Cf", "Cn", "Co", "Cc"))
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue")):
        seen = seen.casefold().replace(a, b)
    return " ".join(seen.split())


def alive(game: dict[str, Any]) -> list[dict[str, Any]]:
    gone = {n for n, _ in game["bites"]}
    return [z for z in game["zombies"] if z["n"] not in gone and sum(hit[0] == z["n"] for hit in game["hits"]) < len(z["words"])]


def settle(game: dict[str, Any], t: float) -> None:
    """Whoever has arrived bites; the end of the game."""
    if game["over"] is not None:
        return
    for z in sorted(alive(game), key=lambda z: z["at"] + z["walk"]):
        there = z["at"] + z["walk"]
        if there > min(t, STOP):
            break
        game["bites"].append([z["n"], round(there, 2)])
        game["hp"] = max(0, game["hp"] - KINDS[z["kind"]][1])
        if not game["hp"]:
            game["over"] = round(there, 2)
            return
    if t >= STOP:
        game.update(over=STOP, won=True)


def spawn(game: dict[str, Any], t: float, dice: random.Random) -> None:
    """The more the chat shoots, the more come."""
    if game["over"] is not None or not START - 1.5 <= t <= LAST:
        return
    now, came = alive(game), {z["kind"] for z in game["zombies"]}
    fast = sum(hit[1] > t - 10 for hit in game["hits"])
    want = min(10, 3 + t / 25 + fast * 0.7)
    kinds = []
    if t >= BOSS and "boss" not in came:
        kinds = ["boss"]
    elif game["hp"] <= 50 and "kit" not in came:
        kinds = ["kit"]
    else:
        for _ in range(min(3 if fast > 8 else 2, int(want) - len(now))):
            kinds.append(dice.choices(["walker", "runner", "hen", "brute"], [5, 1 + t / 15, 2, t / 18])[0])
    for kind in kinds:
        used = {plain(w) for z in game["zombies"] for w in z["words"]}
        if kind == "boss":
            words = dice.choice(BOSS_WORDS)[:]
        else:
            pool = KIT_WORDS if kind == "kit" else LONG if kind == "brute" else SHORT if kind in ("runner", "hen") or t < 15 else MIDDLE
            words = [dice.choice([w for w in pool if plain(w) not in used] or list(pool))]
        taken = [z["x"] for z in now] or [9]
        x = 0.0 if kind == "boss" else max((dice.uniform(-1, 1) for _ in range(12)), key=lambda x: min(abs(x - other) for other in taken))
        z = {"n": len(game["zombies"]), "kind": kind, "words": [UMLAUTS.get(w, w) for w in words], "at": round(t + dice.uniform(0, 0.8), 2),
             "walk": round(KINDS[kind][0] * (1.08 - 0.003 * t if kind not in ("boss", "kit") else 1), 2), "x": round(x, 3)}
        game["zombies"].append(z); now.append(z)


def near(a: str, b: str) -> bool:
    """One wrong, missing, additional or swapped letter."""
    if a == b or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        wrong = [i for i in range(len(a)) if a[i] != b[i]]
        return len(wrong) == 1 or len(wrong) == 2 and wrong[1] == wrong[0] + 1 and a[wrong[0]] == b[wrong[1]] and a[wrong[1]] == b[wrong[0]]
    short, long = sorted((a, b), key=len)
    return any(long[:i] + long[i + 1:] == short for i in range(len(long)))


def shoot(game: dict[str, Any], name: str, text: str, t: float) -> str:
    """A message of the chat: "hit", "miss" (nearly right) or ""."""
    settle(game, t)
    said = plain(text)
    if game["over"] is not None or not said or len(said) > 40:
        return ""
    there = sorted((z for z in alive(game) if z["at"] <= t), key=lambda z: z["at"] + z["walk"])
    words = [(z, z["words"][sum(hit[0] == z["n"] for hit in game["hits"])]) for z in there]
    for z, word in words:
        if plain(word) == said:
            game["hits"].append([z["n"], round(t, 2), name, 10 * len(word) * (2 if z["kind"] == "boss" else 1)])
            if z["kind"] == "kit":
                game["hp"] = min(LIFE, game["hp"] + HEAL)
            return "hit"
    for _, word in words:
        if len(said) >= 4 and near(plain(word), said) and len(game["misses"]) < 60:
            game["misses"].append([round(t, 2), name, text.strip()[:30]])
            return "miss"
    return ""


def step(game: dict[str, Any], t: float, dice: random.Random) -> None:
    settle(game, t)
    spawn(game, t, dice)


def kills(game: dict[str, Any]) -> int:
    done = [sum(hit[0] == z["n"] for hit in game["hits"]) >= len(z["words"]) for z in game["zombies"] if z["kind"] != "kit"]
    return sum(done)


def on_stream(game: dict[str, Any], t: float) -> dict[str, Any]:
    fresh = copy.deepcopy(game)   # the bot steps only once a second
    settle(fresh, t)
    return fresh
