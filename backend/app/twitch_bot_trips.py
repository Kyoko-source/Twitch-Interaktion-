"""Trips: "/expedition" on Discord sends a chicken away for a few hours, also while no stream is running.

It comes home with grain, now and then with something rare, and always with a story. Under the story is a button:
the stories with the most votes are shown as a little scene in the next broadcast (frontend/src/stream/Trip.jsx).
"""
from __future__ import annotations

import json
import random
import secrets
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Iterator

from .twitch_bot_ads import ad_now
from .twitch_bot_birthday import cake_on_stream
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_discord_web import GOLD, PURPLE, DiscordProblem, Send, button, change, drawing, picture, reply, row, safe
from .twitch_bot_hat_art import HATS
from .twitch_bot_hats import give, person, running
from .twitch_bot_recap import long
from .twitch_bot_store import Store

SHOWN = 17                      # seconds a scene stays on stream
FIRST, BETWEEN = 480, 1500      # seconds after the start of a broadcast, and between two scenes
PER_STREAM = 4
OLD = 8 * 86400                 # older stories are not shown any more
# hours, least and most grain, chance of something rare
PLACES: dict[str, dict[str, Any]] = {
    "wiese": {"name": "Wiese", "to": "auf die Wiese", "at": "auf der Wiese", "emoji": "🌼", "hours": 2, "grain": (8, 16), "rare": 0.12},
    "wald": {"name": "Wald", "to": "in den Wald", "at": "im Wald", "emoji": "🌲", "hours": 5, "grain": (20, 40), "rare": 0.25},
    "berg": {"name": "Berg", "to": "auf den Berg", "at": "auf dem Berg", "emoji": "⛰️", "hours": 10, "grain": (40, 80), "rare": 0.4},
}
FINDS: dict[str, tuple[str, str, str]] = {   # place, emoji, name
    "klee": ("wiese", "🍀", "Glücksklee"), "murmel": ("wiese", "🔮", "Glasmurmel"), "taler": ("wiese", "🪙", "Goldtaler"), "brille": ("wiese", "🕶️", "Coole Sonnenbrille"),
    "pilz": ("wald", "🍄", "Leuchtpilz"), "schluessel": ("wald", "🗝️", "Rostiger Schlüssel"), "karte": ("wald", "🗺️", "Alte Schatzkarte"), "feder": ("wald", "🪶", "Feder vom Uhu"),
    "kristall": ("berg", "💎", "Bergkristall"), "knochen": ("berg", "🦴", "Dino-Knochen"), "stern": ("berg", "🌠", "Splitter einer Sternschnuppe"), "glocke": ("berg", "🔔", "Glocke vom Yeti"),
}
# (what stands next to the chicken in the scene, the story). Only add at the end, stories are kept by their number.
STORIES: dict[str, tuple[tuple[str, str], ...]] = {
    "wiese": (
        ("🐑", "Es wollte einem Schaf die Haare schneiden. Das Schaf trägt jetzt eine Mütze und redet nicht mehr mit ihm."),
        ("🪵", "Es hat zwei Stunden mit einem Zaunpfahl gestritten. Der Zaunpfahl hat gewonnen."),
        ("🐄", "Es hat sich als Kuh ausgegeben. Fast hätte es geklappt, aber dann sollte es gemolken werden."),
        ("🦋", "Es ist einem Schmetterling nachgelaufen, bis in einen Gartenteich."),
        ("🧺", "Es hat bei einem Picknick den ganzen Kartoffelsalat gegessen und dann so getan, als wäre es eine Vase."),
        ("🐌", "Es hat ein Wettrennen gegen eine Schnecke verloren. Es war zwischendurch eingeschlafen."),
        ("🌻", "Es hat einer Sonnenblume sein ganzes Leben erzählt. Die Sonnenblume hat sich weggedreht."),
        ("⚽", "Es ist mitten in ein Fußballspiel geraten und hat ein Tor geschossen. Leider ins eigene."),
        ("🐴", "Es wollte auf einem Pferd reiten. Es saß falsch herum und hat es erst im nächsten Dorf gemerkt."),
        ("💩", "Es ist in etwas getreten und behauptet bis heute, das sei Schokolade gewesen."),
        ("🥚", "Es hat vor Schreck ein Ei gelegt und so getan, als gehört es jemand anderem."),
        ("🎈", "Es hat einen Luftballon festgehalten und ist kurz weggeflogen. Es nennt sich jetzt Pilot."),
    ),
    "wald": (
        ("🦉", "Es hat einen Uhu gefragt, wie spät es ist. Der Uhu hat drei Stunden lang geantwortet."),
        ("🐻", "Es hat einen Bären geweckt, weil der so laut geschnarcht hat. Danach konnte es plötzlich sehr schnell rennen."),
        ("🌳", "Es hat sich verlaufen und immer wieder denselben Baum gegrüßt. Sie duzen sich jetzt."),
        ("🦊", "Es hat mit dem Fuchs Karten gespielt und seine Socken verloren. Es hatte gar keine Socken."),
        ("🍄", "Es hat einem Pilz ein Geheimnis verraten. Jetzt weiß es der ganze Wald."),
        ("🐿️", "Es hat einem Eichhörnchen eine Nuss geklaut und wurde mit 46 Nüssen beworfen."),
        ("🏕️", "Es hat ein Zelt aufgebaut und sich dabei selbst eingepackt. Ein Igel hat es gerettet."),
        ("🪞", "Es hat in einer Pfütze ein sehr schönes Huhn gesehen und ihm zugezwinkert. Den ganzen Nachmittag lang."),
        ("🐺", "Es wollte wie ein Wolf heulen. Es kam nur ein Gackern raus, und drei Wölfe haben sich kaputtgelacht."),
        ("👻", "Es ist vor einem Geist weggelaufen. Der Geist war eine Plastiktüte."),
        ("🌿", "Es hing kopfüber in einem Busch und hat gesagt, das sei Yoga."),
        ("🔦", "Es hat im Dunkeln laut gesungen, um mutig zu sein. Die Nachbarn im Fuchsbau haben sich beschwert."),
    ),
    "berg": (
        ("🐐", "Es hat mit einer Ziege gewettet, wer höher springt. Im Ziegenstall hängt jetzt ein Foto davon. Als Warnung."),
        ("🛷", "Es ist auf dem Po bis ins Tal gerutscht und hat dabei zwei Skifahrer überholt."),
        ("🧀", "Es hat in einer Berghütte so viel Käse gegessen, dass es nach Hause gerollt ist."),
        ("📣", "Es hat in die Berge gerufen und mit seinem eigenen Echo gestritten. Das Echo hatte das letzte Wort."),
        ("⛄", "Es hat einen Schneemann für den Yeti gehalten und sich vorsichtshalber ergeben."),
        ("🦅", "Es hat einem Adler Flugtipps gegeben. Der Adler war sehr höflich und sehr verwirrt."),
        ("🚠", "Es ist schwarz mit der Seilbahn gefahren und hat sich als Handtasche getarnt."),
        ("🚗", "Es hat den Gipfel erreicht und stolz gegackert. Es war der Parkplatz."),
        ("🪧", "Es ist mit der Zunge an einem Schild festgefroren. Auf dem Schild stand: Bitte nicht lecken."),
        ("🦙", "Ein Lama hat es angespuckt. Es hat zurückgespuckt. Jetzt sind sie beste Freunde."),
        ("❄️", "Es hat eine Lawine ausgelöst, weil es niesen musste. Die Lawine war so groß wie ein Brötchen."),
        ("🥾", "Es hat nur den linken Wanderschuh eingepackt. Beide Füße wollten rein."),
    ),
}


@contextmanager
def table(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        db.execute("CREATE TABLE IF NOT EXISTS trip (user TEXT PRIMARY KEY, name TEXT NOT NULL, discord TEXT NOT NULL, channel TEXT NOT NULL, place TEXT NOT NULL, back REAL NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS trip_story (id TEXT PRIMARY KEY, user TEXT NOT NULL, name TEXT NOT NULL, place TEXT NOT NULL, story INTEGER NOT NULL,"
                   " at REAL NOT NULL, votes TEXT NOT NULL DEFAULT '[]', shown INTEGER NOT NULL DEFAULT 0)")
        db.execute("CREATE TABLE IF NOT EXISTS trip_find (user TEXT NOT NULL, find TEXT NOT NULL, PRIMARY KEY(user, find))")
        yield db


def away(store: Store, user: str) -> dict[str, Any] | None:
    with table(store) as db:
        found = db.execute("SELECT place, back FROM trip WHERE user=?", (user,)).fetchone()
    return {"place": found[0], "back": found[1]} if found else None


def finds(store: Store, user: str) -> str:
    with table(store) as db:
        mine = {f for (f,) in db.execute("SELECT find FROM trip_find WHERE user=?", (user,))}
    return ", ".join(f"{emoji} {name}" for key, (_, emoji, name) in FINDS.items() if key in mine)


def trip_forget(store: Store, user: str) -> None:
    with table(store) as db:
        for name in ("trip", "trip_story", "trip_find"):
            db.execute(f"DELETE FROM {name} WHERE user=?", (user,))


# ---- On Discord ----

def trip_command(store: Store, user: str, now: float) -> dict[str, Any]:
    """"/expedition": choose where to go, see how long it still takes, or hear what happened."""
    home = come_home(store, user, now)
    if home:
        return reply(embed=home["embed"], buttons=home["buttons"])
    trip = away(store, user)
    if trip:
        return reply(f"{PLACES[trip['place']]['emoji']} Dein Huhn ist {PLACES[trip['place']]['at']} unterwegs. Es kommt in {long(trip['back'] - now)} zurück.", private=True)
    return reply(embed={"title": "🎒 Wohin soll dein Huhn gehen?", "description": "\n".join(
        f"{p['emoji']} **{p['name']}**: {p['hours']} Stunden, {p['grain'][0]} bis {p['grain'][1]} Körner" for p in PLACES.values())
        + "\n\nJe weiter es geht, desto eher findet es etwas Seltenes. Was dabei passiert, weiß vorher niemand."},
        buttons=row(*(button(f"{p['emoji']} {p['name']}", f"trip:{key}", 1) for key, p in PLACES.items())), private=True)


def set_out(store: Store, me: tuple[str, str], discord: str, channel: str, place: str, now: float) -> dict[str, Any]:
    if place not in PLACES:
        return reply("Das kenne ich nicht.", private=True)
    p = PLACES[place]
    with table(store) as db:
        new = db.execute("INSERT OR IGNORE INTO trip VALUES (?, ?, ?, ?, ?, ?)", (me[0], me[1][:30], discord, channel, place, now + p["hours"] * 3600)).rowcount == 1
    if not new:
        return change(content="Dein Huhn ist schon unterwegs.", embeds=[], components=[])
    return change(content="", components=[], embeds=[{"color": PURPLE, "title": f"🎒 Dein Huhn geht {p['to']}!", "image": {"url": drawing("reise", place)},
                                                      "description": f"Es ist in {p['hours']} Stunden zurück. Dann steht hier im Kanal, was es erlebt hat."}])


def story_buttons(story: str, votes: int) -> list[dict[str, Any]]:
    return row(button(f"😂 Ab in den Stream!{f' · {votes}' if votes else ''}", f"story:{story}"))


def come_home(store: Store, user: str, now: float) -> dict[str, Any] | None:
    """Ends a trip exactly once, whoever asks first: the clock or "/expedition"."""
    with table(store) as db:
        trip = db.execute("SELECT name, discord, channel, place FROM trip WHERE user=? AND back <= ?", (user, now)).fetchone()
        if not trip:
            return None
        name, discord, channel, place = trip
        p, told = PLACES[place], {s for (s,) in db.execute("SELECT story FROM trip_story WHERE user=? AND place=? ORDER BY at DESC LIMIT 8", (user, place))}
        story = random.choice([n for n in range(len(STORIES[place])) if n not in told])
        mine = {f for (f,) in db.execute("SELECT find FROM trip_find WHERE user=?", (user,))}
        left = [f for f, (where, _, _) in FINDS.items() if where == place and f not in mine]
        find = random.choice(left) if left and random.random() < p["rare"] else ""
        key = secrets.token_hex(6)
        db.execute("DELETE FROM trip WHERE user=?", (user,))
        db.execute("INSERT INTO trip_story(id, user, name, place, story, at) VALUES (?, ?, ?, ?, ?, ?)", (key, user, name, place, story, now))
        db.execute("DELETE FROM trip_story WHERE at < ?", (now - 60 * 86400,))
        if find:
            db.execute("INSERT INTO trip_find VALUES (?, ?)", (user, find))
    grain = random.randint(*p["grain"])
    text = STORIES[place][story][1]
    if give(store, user, name, grain):
        text += f"\n\n🌾 +{grain} Körner"
    if find:
        text += f"\n✨ **Seltener Fund:** {FINDS[find][1]} {FINDS[find][2]}"
    return {"discord": discord, "channel": channel, "buttons": story_buttons(key, 0),
            "embed": {"color": GOLD if find else PURPLE, "title": f"🎒 Das Huhn von {safe(name)} war {p['at']}!", "description": text,
                      "thumbnail": {"url": picture(person(store, user)["worn"])}, "footer": {"text": "Die lustigsten Geschichten laufen im nächsten Stream."}}}


def vote_story(store: Store, story: str, discord: str, own: str) -> dict[str, Any]:
    """The button under a story. A second press takes the vote back."""
    with table(store) as db:
        found = db.execute("SELECT user, votes, shown FROM trip_story WHERE id=?", (story,)).fetchone()
        if not found or found[2]:
            return reply("Diese Geschichte lief schon im Stream." if found else "Diese Geschichte gibt es nicht mehr.", private=True)
        if found[0] == own:
            return reply("Über dein eigenes Huhn müssen die anderen abstimmen. 😄", private=True)
        votes = json.loads(found[1])
        votes = [v for v in votes if v != discord] if discord in votes else [*votes, discord]
        db.execute("UPDATE trip_story SET votes=? WHERE id=?", (json.dumps(votes), story))
    return change(components=story_buttons(story, len(votes)))


def tell_trips(store: Store, token: str, send: Send, now: float) -> None:
    """Whoever has just come home tells it in the channel where the trip began."""
    with table(store) as db:
        due = [u for (u,) in db.execute("SELECT user FROM trip WHERE back <= ? ORDER BY back LIMIT 5", (now,))]
    for user in due:
        home = come_home(store, user, now)
        if not home:
            continue
        try:
            send(token, "POST", f"channels/{home['channel']}/messages", {
                "content": f"<@{home['discord']}>", "allowed_mentions": {"parse": [], "users": [home["discord"]]}, "embeds": [home["embed"]], "components": home["buttons"]})
        except DiscordProblem as problem:
            if problem.status not in (403, 404):   # the bot may not write there: the grain has arrived anyway
                raise


# ---- On stream ----

def trip_step(store: Store, now: float) -> None:
    """Shows the best stories, spread over the broadcast, and never over something else."""
    show = store.get("trip_show")
    if now < show.get("look", 0):
        return
    live, on = store.get("live").get("id", ""), store.settings()["discord"]["trips"]
    if not live or not on:
        store.edit("trip_show", lambda s: s.update(look=now + 20))
        return
    if show.get("stream") != live:
        store.edit("trip_show", lambda s: s.update(stream=live, n=0, look=now + FIRST))
        return
    if show["n"] >= PER_STREAM or ad_now(store) or cinema_on_stream(store.get("cinema")) or cake_on_stream(store.get("cake"), now) or running(store.get("hunt"), now):
        store.edit("trip_show", lambda s: s.update(look=now + 20))
        return
    with table(store) as db:
        best = db.execute("SELECT id, user, name, place, story FROM trip_story WHERE shown=0 AND at > ? ORDER BY json_array_length(votes) DESC, at DESC LIMIT 1", (now - OLD,)).fetchone()
        if best:
            db.execute("UPDATE trip_story SET shown=1 WHERE id=?", (best[0],))
    if best:
        play(store, *best[1:], now)
    store.edit("trip_show", lambda s: s.update(n=s["n"] + bool(best), look=now + (BETWEEN if best else 60)))


def play(store: Store, user: str, name: str, place: str, story: int, now: float) -> None:
    worn = person(store, user)["worn"] if user else random.choice(("piratenhut", "cowboyhut", ""))
    scene = {"id": secrets.token_hex(4), "name": name, "place": place, "where": PLACES[place]["at"], "prop": STORIES[place][story][0], "text": STORIES[place][story][1],
             "hat": HATS[worn]["svg"] if worn in HATS else "", "until": now + SHOWN}
    store.edit("trip_show", lambda s: s.update(scene=scene))


def trip_test(store: Store, name: str, now: float) -> None:
    place = random.choice(list(PLACES))
    play(store, "", name[:30], place, random.randrange(len(STORIES[place])), now)


def trip_on_stream(show: dict[str, Any], now: float) -> dict[str, Any] | None:
    scene = show.get("scene")
    return {k: v for k, v in scene.items() if k != "until"} if scene and now < scene["until"] else None


def best_story(store: Store, since: float) -> str:
    """For the weekly paper."""
    with table(store) as db:
        found = db.execute("SELECT name, place, story FROM trip_story WHERE at > ? ORDER BY json_array_length(votes) DESC, at DESC LIMIT 1", (since,)).fetchone()
    return f"Das Huhn von **{safe(found[0])}** war {PLACES[found[1]]['at']}. {STORIES[found[1]][found[2]][1]}" if found else ""


def trip_overview(store: Store) -> dict[str, int]:
    with table(store) as db:
        return {"away": db.execute("SELECT COUNT(*) FROM trip").fetchone()[0],
                "waiting": db.execute("SELECT COUNT(*) FROM trip_story WHERE shown=0 AND at > ?", (time.time() - OLD,)).fetchone()[0]}
