"""The Marelle Card Game on Discord: two people battle with the stream cards they own.

"/challenge person" (in the channel chosen for it, if one is), the other answers "/accept". Each picks up to five of
their stream cards as a deck, in a list only they see; then every round both pick one card of their deck at the same
time. Once both have chosen, the two cards appear in the channel, the bot picks one value at random, and the higher one
wins the round. The losing card is out for the rest of this game; it stays in the album. Three round wins win the game,
and so does being the last one with cards. A draw leaves both cards in.
Whatever is not the answer to the person who pressed goes into the channel of the game over Discord's web API.
"""
from __future__ import annotations

import random
import secrets
from typing import Any

from .twitch_bot_cards import BEST, COLORS, RARITY, Book, mine, table, values_line
from .twitch_bot_discord_web import GOLD, HOME, PURPLE, DiscordProblem, Send, button, change, reply, row, safe
from .twitch_bot_shots import VALUES
from .twitch_bot_store import Store

DECK, WINS, ROUNDS = 5, 3, 12   # cards in a deck, round wins for the game, and after this many rounds it is over anyway
ASK, IDLE = 600, 1800           # seconds a challenge waits for "/accept", and a game in which nobody does anything
NAMES = {k: name for k, name, *_ in VALUES}


def games(store: Store) -> dict[str, dict[str, Any]]:
    return store.get("card_games").get("list", {})


def running(game: dict[str, Any], now: float) -> bool:
    return game["state"] != "over" and now - game["at"] < (ASK if game["state"] == "asked" else IDLE)


def side(game: dict[str, Any], discord: str) -> int | None:
    return next((i for i, p in enumerate(game["p"]) if p["discord"] == discord), None)


def busy(store: Store, discord: str, now: float) -> bool:
    return any(running(g, now) and side(g, discord) is not None for g in games(store).values())


def owned(store: Store, user: str, now: float) -> tuple[list[str], Book]:
    """Stream cards somebody has, the strongest first. The older cards have no values, so they cannot battle."""
    book = Book(store, now)
    with table(store) as db:
        have = mine(db, user, book)
    cards = [c for c in book.stream_cards() if c in have]
    return sorted(cards, key=lambda c: (-sum(book.cards[c]["values"].values()), BEST.index(book.cards[c]["rarity"]))), book


def save(store: Store, game: dict[str, Any], now: float) -> None:
    def put(saved: dict[str, Any]) -> None:
        every = saved.setdefault("list", {})
        for old in [k for k, g in every.items() if now - g["at"] > 86400]:
            del every[old]
        every[game["id"]] = game
    store.edit("card_games", put)


def score(game: dict[str, Any]) -> str:
    one, two = game["p"]
    return f"{safe(one['name'])} **{one['wins']} : {two['wins']}** {safe(two['name'])}"


def pings(game: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    who = [p["discord"] for p in game["p"]]
    return " ".join(f"<@{d}>" for d in who), {"parse": [], "users": who}


# ---- Commands ----

def challenge(store: Store, me: str, mine_: tuple[str, str], other: str, theirs: tuple[str, str] | None, channel: str, only: str, now: float) -> dict[str, Any]:
    if only and channel != only:
        return reply(f"Das Kartenspiel gibt es nur in <#{only}>.", private=True)
    if not theirs:
        return reply("Diese Person hat ihr Huhn noch nicht verbunden. Das geht mit `/verbinden`.", private=True)
    if other == me:
        return reply("Gegen dich selbst geht es nicht. Fordere jemand anderen heraus.", private=True)
    if not owned(store, mine_[0], now)[0]:
        return reply("Du hast noch keine Karten von Marelle. Nach jedem Stream gibt es ein `/päckchen`.", private=True)
    if not owned(store, theirs[0], now)[0]:
        return reply(f"{safe(theirs[1])} hat noch keine Karten von Marelle.", private=True)
    if busy(store, me, now):
        return reply("Du spielst schon oder hast schon jemanden herausgefordert. Warte, bis das vorbei ist.", private=True)
    if busy(store, other, now):
        return reply(f"{safe(theirs[1])} spielt gerade schon.", private=True)
    game = {"id": secrets.token_hex(4), "channel": channel, "at": now, "state": "asked", "round": 1,
            "p": [{"discord": d, "user": u, "name": n, "deck": [], "out": [], "pick": "", "wins": 0} for d, (u, n) in ((me, mine_), (other, theirs))]}
    save(store, game, now)
    return reply(f"<@{other}>", embed={"title": "⚔️ Marelle Card Game", "description":
                 f"**{safe(mine_[1])}** fordert **{safe(theirs[1])}** heraus!\n\n<@{other}>, nimm mit `/accept` an. Du hast 10 Minuten Zeit."}, ping=other)


def accept(store: Store, me: str, now: float) -> dict[str, Any]:
    found = sorted((g for g in games(store).values() if g["state"] == "asked" and running(g, now) and g["p"][1]["discord"] == me), key=lambda g: g["at"])
    if not found:
        return reply("Dich hat gerade niemand herausgefordert. Selbst geht es mit `/challenge`.", private=True)
    game = {**found[-1], "state": "decks", "at": now}
    save(store, game, now)
    text, allowed = pings(game)
    answer = reply(text, embed={"title": f"⚔️ {safe(game['p'][0]['name'])} gegen {safe(game['p'][1]['name'])}", "color": GOLD, "description":
                   f"Die Herausforderung ist angenommen!\n\nJeder sucht sich jetzt bis zu {DECK} Karten für sein Deck aus. Deine Liste siehst nur du. "
                   f"Wer zuerst {WINS} Runden gewinnt oder als Letzter noch Karten hat, gewinnt."}, buttons=row(button("Deck wählen", f"game:deck:{game['id']}", 1)))
    answer["data"]["allowed_mentions"] = allowed
    return answer


# ---- Buttons and lists ----

def choices(book: Book, cards: list[str]) -> list[dict[str, Any]]:
    return [{"label": f"{book.cards[c]['name']}"[:100], "value": c, "description": f"{RARITY[book.cards[c]['rarity']]} · {values_line(book.cards[c])}"[:100]} for c in cards[:25]]


def menu(what: str, text: str, options: list[dict[str, Any]], most: int) -> dict[str, Any]:
    return reply(text, private=True, buttons=[{"type": 1, "components": [{"type": 3, "custom_id": what, "options": options, "min_values": 1,
                                                                          "max_values": min(most, len(options)), "placeholder": "Hier aussuchen"}]}])


def pressed(store: Store, kind: str, key: str, more: str, values: list[str], me: str, token: str, send: Send, now: float) -> dict[str, Any]:
    game = games(store).get(key)
    if not game or not running(game, now):
        return reply("Dieses Spiel ist vorbei. Ein neues geht mit `/challenge`.", private=True)
    i = side(game, me)
    if i is None:
        return reply("Das ist nicht dein Spiel. Selbst spielen geht mit `/challenge`.", private=True)
    player = game["p"][i]
    if kind == "deck":
        if game["state"] != "decks" or player["deck"]:
            return reply("Dein Deck steht schon.", private=True)
        cards, book = owned(store, player["user"], now)
        if not cards:
            return reply("Du hast keine Karten von Marelle mehr.", private=True)
        more_text = " Hier sind deine 25 stärksten." if len(cards) > 25 else ""
        return menu(f"game:decked:{key}", f"Such dir bis zu {DECK} Karten für dein Deck aus.{more_text}", choices(book, cards), DECK)
    if kind == "decked":
        cards, book = owned(store, player["user"], now)
        deck = list(dict.fromkeys(v for v in values if v in cards))[:DECK]
        if game["state"] != "decks" or player["deck"] or not deck:
            return change(content="Dein Deck steht schon." if player["deck"] else "Das ging nicht, versuch es noch einmal.", components=[])
        player["deck"], game["at"] = deck, now
        ready = all(p["deck"] for p in game["p"])
        if ready:
            game["state"] = "play"
        save(store, game, now)
        if ready:
            problem = post(token, send, game, round_message(game))
            if problem:
                return change(content=problem, components=[])
        names = ", ".join(f"**{safe(book.cards[c]['name'])}**" for c in deck)
        return change(content=f"Dein Deck: {names}" + ("" if ready else f"\nJetzt wählt {safe(game['p'][1 - i]['name'])} noch."), components=[])
    if kind == "card":
        if game["state"] != "play":
            return reply("Erst wenn beide ihr Deck haben.", private=True)
        if player["pick"]:
            return reply("Du hast für diese Runde schon eine Karte gewählt.", private=True)
        _, book = owned(store, player["user"], now)
        left = [c for c in player["deck"] if c not in player["out"] and c in book.cards]
        return menu(f"game:played:{key}:{game['round']}", f"Runde {game['round']}: Welche Karte spielst du? Welcher Wert zählt, lost der Bot erst danach aus.", choices(book, left), 1)
    if kind == "played":
        _, book = owned(store, player["user"], now)
        left = [c for c in player["deck"] if c not in player["out"]]
        if game["state"] != "play" or more != str(game["round"]) or player["pick"] or not values or values[0] not in left:
            return change(content="Diese Runde ist schon vorbei oder du hast schon gewählt.", components=[])
        player["pick"], game["at"] = values[0], now
        both = all(p["pick"] for p in game["p"])
        messages = battle(game, book) if both else []
        save(store, game, now)
        for message in messages:
            problem = post(token, send, game, message)
            if problem:
                return change(content=problem, components=[])
        return change(content=f"Du spielst **{safe(book.cards[values[0]]['name'])}**." + ("" if both else f" Jetzt wählt {safe(game['p'][1 - i]['name'])} noch."), components=[])
    return reply("Das kenne ich nicht.", private=True)


def post(token: str, send: Send, game: dict[str, Any], message: dict[str, Any]) -> str:
    try:
        send(token, "POST", f"channels/{game['channel']}/messages", message)
        return ""
    except DiscordProblem as error:
        return str(error)


# ---- A round ----

def round_message(game: dict[str, Any]) -> dict[str, Any]:
    text, allowed = pings(game)
    return {"content": text, "allowed_mentions": allowed, "components": row(button("Karte wählen", f"game:card:{game['id']}", 1)),
            "embeds": [{"color": PURPLE, "title": f"🃏 Runde {game['round']}", "description": f"{score(game)}\n\nBeide wählen jetzt gleichzeitig eine Karte aus ihrem Deck."}]}


def battle(game: dict[str, Any], book: Book) -> list[dict[str, Any]]:
    """Both have chosen: the cards are shown, a value is drawn, and the round is decided. Changes the game."""
    one, two = game["p"]
    cards = [book.cards[p["pick"]] for p in game["p"]]
    value = random.choice(list(NAMES))
    points = [c["values"][value] for c in cards]
    best = min(cards, key=lambda c: BEST.index(c["rarity"]))
    shown = {"allowed_mentions": {"parse": []}, "embeds": [
        {"url": f"{HOME}/?runde={game['id']}{game['round']}", "color": COLORS[best["rarity"]], "image": {"url": c["image"]},
         **({"title": f"⚔️ Runde {game['round']}", "description": f"**{safe(one['name'])}** spielt **{safe(cards[0]['name'])}**\n**{safe(two['name'])}** spielt **{safe(cards[1]['name'])}**"} if n == 0 else {})}
        for n, c in enumerate(cards)]}
    lines = [f"🎲 Der Bot lost aus: **{NAMES[value]}**", "", f"{safe(one['name'])}: **{points[0]}**", f"{safe(two['name'])}: **{points[1]}**", ""]
    if points[0] == points[1]:
        lines.append("Gleichstand! Beide Karten bleiben im Spiel.")
    else:
        winner, loser = (one, two) if points[0] > points[1] else (two, one)
        winner["wins"] += 1
        loser["out"].append(loser["pick"])
        lines.append(f"🏆 **{safe(winner['name'])}** gewinnt die Runde! **{safe(book.cards[loser['pick']]['name'])}** ist raus.")
    for p in game["p"]:
        p["pick"] = ""
    left = [len([c for c in p["deck"] if c not in p["out"]]) for p in game["p"]]
    lines += ["", f"Stand: {score(game)}"]
    done = max(one["wins"], two["wins"]) >= WINS or 0 in left or game["round"] >= ROUNDS
    result: dict[str, Any] = {"allowed_mentions": {"parse": []}, "embeds": [{"color": GOLD if done else PURPLE, "title": f"🎲 {NAMES[value]}", "description": "\n".join(lines)}]}
    if done:
        game["state"] = "over"
        if 0 in left:   # only one card goes per round, so never both
            first: dict[str, Any] | None = two if left[0] == 0 else one
        else:
            first = None if one["wins"] == two["wins"] else max(game["p"], key=lambda p: p["wins"])
        end = f"👑 **{safe(first['name'])}** gewinnt das Marelle Card Game!" if first else "🤝 Unentschieden! Keiner hat gewonnen."
        game["winner"] = first["discord"] if first else ""
        text, allowed = pings(game)
        result["embeds"].append({"color": GOLD, "title": "Das Spiel ist vorbei", "description": end})
        result.update(content=text, allowed_mentions=allowed)
    else:
        game["round"] += 1
        result["components"] = row(button(f"Karte für Runde {game['round']} wählen", f"game:card:{game['id']}", 1))
    return [shown, result]
