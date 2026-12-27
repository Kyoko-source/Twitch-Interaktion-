"""What the bot keeps visible on stream besides its counters: the current song, the goal everybody
fills together by writing, and the raffle. The overlay gets all of it from overlay().
"""
from __future__ import annotations

import secrets
import sqlite3
import time
from typing import Any, Callable

from .twitch_bot_client import log
from .twitch_bot_flock import combo_on_stream, flock_on_stream
from .twitch_bot_hats import hunt_on_stream, worn
from .twitch_bot_party import on_stream
from .twitch_bot_spotify import SongProblem, Spotify, uris
from .twitch_bot_birthday import cake_on_stream
from .twitch_bot_chaos import chaos_on_stream
from .twitch_bot_escalation import escalation_on_stream
from .twitch_bot_raid import raid_on_stream
from .twitch_bot_trips import trip_on_stream
from .twitch_bot_vote import vote_on_stream
from .twitch_bot_quiet import talk_on_stream
from .twitch_bot_recap import recap_add
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_clock import clock_on_stream
from .twitch_bot_store import Store

SAME_PERSON = 3     # seconds until another message of the same person counts for the goal
FRESH = 45          # seconds after which a song that was not confirmed again disappears
REEL = 8            # seconds the drawing takes on stream; only then the chat learns the name
DRAWN = 40          # seconds the overlay is told about a drawing
CROWD = 12          # seconds between two lists of newcomers in the chat
COVERS = "https://i.scdn.co/image/"


class RaffleProblem(ValueError):
    """Carries a message for the user."""


# ---- Goal ----

def goal_add(store: Store, target: int) -> bool:
    """One more message; True if the goal has just been reached. Every broadcast starts at 0."""
    with store.db() as db:
        goal, stream = store._get(db, "goal"), store._get(db, "live").get("id", "")
        if stream and stream != goal.get("stream"):
            goal = {"stream": stream, "rounds": goal.get("rounds", 0)}
        n = goal.get("n", 0) + 1
        full = n >= target
        store._set(db, "goal", {**goal, "n": 0 if full else n, "rounds": goal.get("rounds", 0) + full})
        return full


def goal_reset(store: Store) -> None:
    store.edit("goal", lambda goal: goal.update(n=0))


# ---- Raffle ----

def raffle_start(store: Store, prize: str) -> None:
    prize = " ".join(prize.split())[:80]

    def start(raffle: dict[str, Any]) -> None:
        if raffle.get("open"):
            raise RaffleProblem("Es läuft schon eine Verlosung. Beende sie zuerst.")
        raffle.clear()
        raffle.update(id=secrets.token_hex(4), open=True, prize=prize, entries={}, out=[])
    store.edit("raffle", start)


def raffle_join(store: Store, user: str, name: str) -> bool:
    """True if somebody is newly in."""
    def join(raffle: dict[str, Any]) -> bool:
        if not raffle.get("open") or user in raffle["entries"]:
            return False
        raffle["entries"][user] = name[:30]
        return True
    return store.edit("raffle", join)


def raffle_draw(store: Store) -> str:
    """Draws one name. Drawing again leaves out everybody who was drawn before."""
    def draw(raffle: dict[str, Any]) -> str:
        if not raffle.get("id"):
            raise RaffleProblem("Es läuft gerade keine Verlosung.")
        if time.time() - raffle.get("drawn", 0) < REEL + 2:
            raise RaffleProblem("Einen Moment, es wird gerade gezogen.")
        left = [user for user in raffle["entries"] if user not in raffle["out"]]
        if not left:
            raise RaffleProblem("Es ist niemand mehr im Topf." if raffle["out"] else "Es macht noch niemand mit.")
        winner = secrets.choice(left)
        raffle["out"].append(winner)
        raffle.update(open=False, winner=raffle["entries"][winner], drawn=time.time(), told=False, round=len(raffle["out"]))
        return raffle["winner"]
    return store.edit("raffle", draw)


def raffle_stop(store: Store) -> None:
    store.set("raffle", {})


class Raffle:
    """The chat side: announces what happened, wherever it was started (chat or program)."""

    def __init__(self, store: Store, say: Callable[[str], None], clock: Callable[[], float]):
        self.store, self.say, self.clock = store, say, clock
        self.new: list[str] = []
        self.last_crowd = float("-inf")

    def join(self, user: str, name: str) -> None:
        if raffle_join(self.store, user, name):
            self.new.append(name)
            self.crowd()

    def crowd(self) -> None:
        """Names newcomers together, so many at once do not flood the chat."""
        if not self.new or self.clock() - self.last_crowd < CROWD:
            return
        count = len(self.store.get("raffle").get("entries", {}))
        names, more = ", ".join(self.new[:8]), len(self.new) - 8
        self.new, self.last_crowd = [], self.clock()
        self.say(f"🎟️ Dabei: {names}{f' und {more} mehr' if more > 0 else ''} ({count} im Topf)")

    def tick(self) -> None:
        raffle = self.store.get("raffle")
        if raffle.get("open"):
            if not raffle.get("announced"):
                self.store.edit("raffle", lambda r: r.update(announced=True) if r.get("id") == raffle["id"] else None)
                prize = f": {raffle['prize']}" if raffle["prize"] else ""
                self.say(f"🎟️ Verlosung{prize}! Schreib !los und du bist dabei.")
            self.crowd()
        else:
            self.new.clear()
        if raffle.get("winner") and not raffle.get("told") and time.time() - raffle["drawn"] >= REEL:
            self.store.edit("raffle", lambda r: r.update(told=True) if r.get("drawn") == raffle["drawn"] else None)
            prize = f" {raffle['prize']}" if raffle["prize"] else ""
            self.say(f"🎉 @{raffle['winner']} gewinnt{prize}! Herzlichen Glückwunsch!")
            recap_add(self.store, f"🎟️ {raffle['winner']} gewinnt{prize}")


# ---- Current song ----

def wish(store: Store, track: dict[str, Any], by: str) -> None:
    """Remembers who wished for a song, so the overlay can name them."""
    now = time.time()

    def add(wishes: dict[str, Any]) -> None:
        for uri in [u for u, w in wishes.items() if now - w["at"] > 10800]:
            del wishes[uri]
        wishes[track["uri"]] = {"by": by, "at": now}
    store.edit("wishes", add)


def look_at_song(store: Store, spotify: Spotify) -> float:
    """Writes down what is playing; returns how many seconds to wait until the next look."""
    s = store.settings()
    if not (s["songs"]["show"] or (s["flock"]["on"] and s["flock"]["karaoke"])) or not spotify.connected():
        if store.get("song"):
            store.set("song", {})
        return 10
    answer = spotify.call("GET", "me/player/currently-playing")
    item, before = answer.get("item") or {}, store.get("song")
    if not answer.get("is_playing") or not item.get("artists"):
        if before:
            store.set("song", {})
        return 10
    ids, wishes = uris(item), store.get("wishes")
    if before and before["uri"] not in ids and before["uri"] in wishes:   # played, so the next time it is nobody's wish
        store.edit("wishes", lambda w: w.pop(before["uri"], None))
    covers = [i["url"] for i in (item.get("album") or {}).get("images") or [] if str(i.get("url", "")).startswith(COVERS)]
    mine = next((u for u in ids if u in wishes), "")
    store.set("song", {"uri": mine or item["uri"], "title": item["name"][:120], "artist": ", ".join(a["name"] for a in item["artists"][:3])[:120],
                       "cover": covers[len(covers) // 2] if covers else "", "by": wishes[mine]["by"] if mine else "", "at": time.time()})
    return 5


def watch_song(store: Store) -> None:
    """Runs forever in its own thread, so a slow Spotify never holds up the chat."""
    spotify, last = Spotify(store), ""
    while True:
        try:
            wait, problem = look_at_song(store, spotify), ""
        except (SongProblem, sqlite3.Error) as error:
            wait, problem = 60, str(error)
        except Exception as error:   # never let the overlay end the bot
            wait, problem = 60, f"{type(error).__name__}: {error}"
        if problem and problem != last:
            log(f"Aktuelles Lied nicht erfahren: {problem}")
        last = problem
        time.sleep(wait)


# ---- Overlay ----

def overlay(store: Store) -> dict[str, Any]:
    """Public, like everything on stream: only what is visible there anyway."""
    now = time.time()
    with store.db() as db:
        s = store._settings(db)
        song, goal, raffle, party, combo, flock = (store._get(db, key) for key in ("song", "goal", "raffle", "party", "combo", "flock"))
        cinema, clock, cake, talk, trip, vote, raid = (store._get(db, key) for key in ("cinema", "clock", "cake", "talk", "trip_show", "game_vote", "raid_show"))
    hats = s["hats"]["on"] and s["flock"]["on"]
    answer: dict[str, Any] = {"hunt": hunt_on_stream(store.get("hunt"), now) if hats else None, "song": None, "goal": None, "raffle": None, "party": on_stream(party, s["party"]),
                              "combo": combo_on_stream(combo, s["combo"], now), "flock": flock_on_stream(flock, s["flock"], now, song if song and now - song["at"] < FRESH else None,
                                                                                                       worn(store, flock.get("birds", {})) if hats else None),
                              "cinema": cinema_on_stream(cinema), "clock": clock_on_stream(clock, s["clock"], now), "cake": cake_on_stream(cake, now), "talk": talk_on_stream(talk, now),
                              "trip": trip_on_stream(trip, now), "vote": vote_on_stream(vote, now), "raid": raid_on_stream(raid, s["raid"], now), "chaos": chaos_on_stream(store.get("chaos"), now),
                              "escalation": escalation_on_stream(store.get("escalation"), s["escalation"], now)}
    if s["songs"]["show"] and song and now - song["at"] < FRESH:
        answer["song"] = {**{k: song[k] for k in ("title", "artist", "cover", "by")}, "corner": s["songs"]["corner"]}
    if s["goal"]["on"]:
        answer["goal"] = {"n": min(goal.get("n", 0), s["goal"]["target"]), "target": s["goal"]["target"], "label": s["goal"]["label"],
                          "place": s["goal"]["place"], "rounds": goal.get("rounds", 0)}
    if raffle.get("open"):
        answer["raffle"] = {"id": raffle["id"], "prize": raffle["prize"], "count": len(raffle["entries"])}
    elif raffle.get("winner") and now - raffle["drawn"] < DRAWN:
        names = list(raffle["entries"].values())
        answer["raffle"] = {"id": f"{raffle['id']}-{raffle['round']}", "prize": raffle["prize"], "count": len(names), "winner": raffle["winner"],
                            "age": now - raffle["drawn"], "names": names[:40]}
    return answer
