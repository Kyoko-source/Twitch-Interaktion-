"""Trading cards on Discord: one pack a day with "/päckchen", the album with "/karten", trades with "/tauschen".

Three kinds of sets: the hats of the shop, the chickens of the people who write most, and moments of the stream.
Chickens and moments come in series: every 30 days a new one begins, and old cards stay in the album.
Whoever completes a set gets a hat that exists nowhere else, or grain if it is already in the wardrobe.
"""
from __future__ import annotations

import random
import secrets
import sqlite3
from collections import Counter
from contextlib import contextmanager
from typing import Any, Iterator

from .twitch_bot_discord_web import GOLD, GREEN, HOME, button, change, drawing, linked, reply, row, safe
from .twitch_bot_hat_art import HATS, RARITY, SHOP
from .twitch_bot_hats import give, own, person, worn
from .twitch_bot_recap import long
from .twitch_bot_stats import BOTS, Stats, some
from .twitch_bot_store import Store, plain

DAY = 20 * 3600          # seconds until the next pack
SERIES = 30 * 86400
SIZE = 6                 # cards of a series: chickens, and moments
PACK = 4
SWAP = 4                 # duplicates for a card that is still missing
OFFER = 24 * 3600        # seconds an offer is valid
CHANCE = {"common": 60, "rare": 26, "epic": 11, "legendary": 3}
LUCKY = {"rare": 62, "epic": 26, "legendary": 12}   # the last card of a pack
COLORS = {"common": 0x9AA4B5, "rare": 0x4DA3FF, "epic": 0xB25FE0, "legendary": GOLD}
SIGN = {"common": "⚪", "rare": "🔵", "epic": "🟣", "legendary": "🟡"}
ORDER = ("legendary", "epic", "rare", "rare", "common", "common")   # rarity of the cards in a series
BEST = ("legendary", "epic", "rare", "common")
PRIZE = {"hats": "hutturm", "birds": "goldnest", "moments": "filmklappe"}
AGAIN = 500              # grain for a set whose hat somebody already has
# For places nobody fills, and for people who wrote "!vergissmich".
NOBODY = ("Gockel Günther", "Henne Hildegard", "Frau Federkiel", "Baron von Korn", "Agent Schnabel", "Das Huhn ohne Namen")
MOMENTS = ("👽 Das UFO nimmt ein Huhn mit", "☢️ Jemand schreibt !nuklear", "💒 Hochzeit im Stall", "🦊 Der Fuchs war da", "🪩 Die Party des Jahres", "🚌 Ein Bus voller Hühner")
# The drawing of a moment card, found by the emoji the bot writes in front of it.
ART = {"👽": "ufo", "☢️": "bombe", "💒": "herz", "🦊": "fuchs", "🪩": "party", "🎂": "torte", "🚌": "bus", "⭐": "stern", "🎩": "hut", "🎮": "spiel", "🎯": "ziel", "🎟️": "geschenk"}


@contextmanager
def table(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        db.execute("CREATE TABLE IF NOT EXISTS card (user TEXT NOT NULL, card TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(user, card))")
        db.execute("CREATE TABLE IF NOT EXISTS card_pack (user TEXT PRIMARY KEY, at REAL NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS card_done (user TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(user, name))")
        db.execute("CREATE TABLE IF NOT EXISTS card_trade (id TEXT PRIMARY KEY, one TEXT NOT NULL, two TEXT NOT NULL, give TEXT NOT NULL, take TEXT NOT NULL, at REAL NOT NULL)")
        yield db


# ---- Which cards there are ----

def remember_moments(store: Store) -> None:
    """Keeps the best of a broadcast that is over, so that it can become cards: notes of the mods first, then the newest the bot has seen."""
    recap, kept = store.get("recap"), store.get("card_moments")
    stream = recap.get("stream", "")
    if not stream or store.get("live").get("id") == stream or stream in kept.get("streams", []):
        return
    items = [i for i in recap.get("items", []) if i["note"] or i["text"].split(" ")[0] in ART]
    best = sorted(items, key=lambda i: (not i["note"], -i["at"]))[:3]
    store.set("card_moments", {"streams": [*kept.get("streams", []), stream][-20:],
                               "items": [*kept.get("items", []), *(f"{'📌 ' if i['note'] else ''}{i['text']}"[:90] for i in best)][-30:]})


def series(store: Store, now: float) -> list[dict[str, Any]]:
    """All series so far, the last one is the current one. A new one begins with the first look after 30 days."""
    every = store.get("card_series").get("list", [])
    if every and now - every[-1]["at"] < SERIES:
        return every
    remember_moments(store)
    moments = store.get("card_moments").get("items", [])
    with Stats(store).db() as db:
        settings = store._settings(db)
        skip = (*BOTS, store._get(db, "status").get("login", "").lower())
        birds = [{"user": u, "name": n} for u, n in db.execute(
            f"""SELECT p.user, n.name FROM person p JOIN person_name n ON n.user = p.user WHERE n.login NOT IN ({','.join('?' * len(skip))})
                GROUP BY p.user HAVING SUM(p.messages) > 0 ORDER BY n.login = ? DESC, SUM(p.messages) DESC, n.name LIMIT ?""", (*skip, settings["channel"].lower(), SIZE)).fetchall()]
    birds += [{"user": "", "name": n} for n in NOBODY[:SIZE - len(birds)]]

    def begin(saved: dict[str, Any]) -> list[dict[str, Any]]:
        old = saved.get("list", [])
        if old and now - old[-1]["at"] < SERIES:   # somebody else was faster
            return old
        used = {m for s in old for m in s["moments"]}
        fresh = [m for m in dict.fromkeys(reversed(moments)) if m not in used][:SIZE]
        saved["list"] = [*old, {"n": len(old) + 1, "at": now, "birds": birds, "moments": [*fresh, *MOMENTS[:SIZE - len(fresh)]]}]
        return saved["list"]
    return store.edit("card_series", begin)


class Book:
    """All cards and sets, as they are right now."""

    def __init__(self, store: Store, now: float):
        self.cards: dict[str, dict[str, Any]] = {f"h-{h}": {"name": f"🎩 {HATS[h]['name']}", "rarity": HATS[h]["rarity"], "art": f"hut-{h}"} for h in SHOP}
        self.sets: dict[str, dict[str, Any]] = {"hats": {"name": "Hüte", "cards": list(self.cards), "kind": "hats", "now": True}}
        every = series(store, now)
        hats = worn(store, {b["user"] for s in every for b in s["birds"] if b["user"]})
        for s in every:
            for kind, label in (("birds", "Hühner"), ("moments", "Stream-Momente")):
                ids = [f"{kind[0]}-{s['n']}-{i}" for i in range(len(s[kind]))]
                self.sets[f"{kind}-{s['n']}"] = {"name": f"{label}, Serie {s['n']}", "cards": ids, "kind": kind, "now": s is every[-1]}
                for i, (card, what) in enumerate(zip(ids, s[kind])):
                    art = f"huhn-{hats.get(what['user'], '')}" if kind == "birds" else f"moment-{ART.get(what.split(' ')[0], 'notiz')}"
                    self.cards[card] = {"name": f"🐔 {what['name']}" if kind == "birds" else what, "rarity": ORDER[i], "art": art}

    def label(self, card: str) -> str:
        c = self.cards[card]
        return f"{SIGN[c['rarity']]} {safe(c['name'])}"

    def current(self) -> list[str]:
        return [c for s in self.sets.values() if s["now"] for c in s["cards"]]


def mine(db: sqlite3.Connection, user: str, book: Book) -> dict[str, int]:
    have = dict(db.execute("SELECT card, n FROM card WHERE user=? AND n > 0", (user,)).fetchall())
    return {c: have[c] for c in book.cards if c in have}


def add(db: sqlite3.Connection, user: str, card: str) -> None:
    db.execute("INSERT INTO card VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1", (user, card))


def finished(db: sqlite3.Connection, user: str, book: Book) -> list[str]:
    """Sets that have just become complete; each one counts once, even if cards are traded away later."""
    have = mine(db, user, book)
    return [key for key, s in book.sets.items() if all(c in have for c in s["cards"])
            and db.execute("INSERT OR IGNORE INTO card_done VALUES (?, ?)", (user, key)).rowcount == 1]


def prize(store: Store, user: str, name: str, done: list[str], book: Book) -> str:
    text = ""
    for key in done:
        hat, title = PRIZE[book.sets[key]["kind"]], book.sets[key]["name"]
        if hat in person(store, user)["owned"]:
            give(store, user, name, AGAIN)
            got = f"{AGAIN} Körner 🌾"
        else:
            own(store, user, name, hat, f"🎩 {name} hat alle Karten von „{title}“ und bekommt einen Sammelhut: {HATS[hat]['name']}")
            got = f"den Sammelhut **{HATS[hat]['name']}**, das Huhn trägt ihn schon! 🎩"
        text += f"\n\n🏆 **Set komplett: {title}!** {safe(name)} bekommt {got}"
    return text


def card_forget(store: Store, user: str, name: str) -> None:
    """"!vergissmich": the cards are gone, and the cards of others show somebody invented instead."""
    with table(store) as db:
        for what in ("card", "card_pack", "card_done"):
            db.execute(f"DELETE FROM {what} WHERE user=?", (user,))
        db.execute("DELETE FROM card_trade WHERE one=? OR two=?", (user, user))

    def rename(saved: dict[str, Any]) -> None:
        for s in saved.get("list", []):
            s["birds"] = [{"user": "", "name": NOBODY[i % len(NOBODY)]} if b["user"] == user else b for i, b in enumerate(s["birds"])]
            s["moments"] = [MOMENTS[i % len(MOMENTS)] if name and name in m else m for i, m in enumerate(s["moments"])]
    store.edit("card_series", rename)
    store.edit("card_moments", lambda m: m.update(items=[x for x in m["items"] if name not in x]) if name and m.get("items") else None)


# ---- On Discord ----

def gallery(cards: list[str], book: Book, title: str, text: str) -> list[dict[str, Any]]:
    """Discord puts up to four pictures into one frame if the embeds have the same address."""
    best = min((book.cards[c]["rarity"] for c in cards), key=BEST.index)
    return [{"url": HOME, "color": COLORS[best], "image": {"url": drawing("karten", f"{book.cards[c]['art']}-{book.cards[c]['rarity']}")}, **({"title": title, "description": text} if i == 0 else {})}
            for i, c in enumerate(cards)]


def open_pack(store: Store, user: str, name: str, now: float) -> dict[str, Any]:
    book = Book(store, now)
    with table(store) as db:
        last = db.execute("SELECT at FROM card_pack WHERE user=?", (user,)).fetchone()
        if last and last[0] + DAY > now:
            return reply(f"Dein nächstes Päckchen gibt es in {long(last[0] + DAY - now)}", private=True)
        db.execute("INSERT OR REPLACE INTO card_pack VALUES (?, ?)", (user, now))
        before, pool, drawn = mine(db, user, book), book.current(), []
        for i in range(PACK):
            odds = LUCKY if i == PACK - 1 else CHANCE
            rarity = random.choices(list(odds), list(odds.values()))[0]
            left = [c for c in pool if c not in drawn]
            drawn.append(random.choice([c for c in left if book.cards[c]["rarity"] == rarity] or left))
            add(db, user, drawn[-1])
        done = finished(db, user, book)
    lines = "\n".join(f"{book.label(c)} · {RARITY[book.cards[c]['rarity']]}{'' if c in before else ' · **neu!**'}" for c in drawn)
    return reply(embeds=gallery(drawn, book, f"🃏 {safe(name)} öffnet ein Päckchen", lines + prize(store, user, name, done, book)))


def album(store: Store, user: str, name: str, now: float, own_one: bool) -> dict[str, Any]:
    book = Book(store, now)
    with table(store) as db:
        have = mine(db, user, book)
    fields = []
    for s in sorted(book.sets.values(), key=lambda s: not s["now"]):
        got = [c for c in s["cards"] if c in have]
        if not got and not s["now"]:
            continue
        text = ""
        for line in (f"{book.label(c)}{f' ×{have[c]}' if have[c] > 1 else ''}" for c in got):
            if len(text) + len(line) > 1000:
                text += "\n…"
                break
            text += ("\n" if text else "") + line
        fields.append({"name": f"{'🏆 ' if len(got) == len(s['cards']) else ''}{s['name']}: {len(got)} von {len(s['cards'])}", "value": text or "Noch keine"})
    spare = sum(n - 1 for n in have.values())
    return reply(embed={"title": f"🃏 Die Karten von {safe(name)}", "fields": fields[:5],   # five full fields stay below Discord's limit of 6000 characters
                        "description": f"{some(spare, 'doppelte Karte', 'doppelte Karten')}. Für ein volles Set gibt es einen Sammelhut, den man nicht kaufen kann.",
                        "footer": {"text": "Jeden Tag ein Päckchen: /päckchen · Tauschen: /tauschen"}},
                 buttons=row(button(f"♻️ {SWAP} Doppelte gegen eine neue", "swap")) if own_one and spare >= SWAP else None)


def swap(store: Store, user: str, name: str, now: float) -> dict[str, Any]:
    """Four duplicates for one card that is still missing, so that nobody depends on trades. The most common ones go first."""
    book = Book(store, now)
    with table(store) as db:
        have = mine(db, user, book)
        spare = sorted((c for c, n in have.items() for _ in range(n - 1)), key=lambda c: -BEST.index(book.cards[c]["rarity"]))
        missing = [c for c in book.current() if c not in have]
        if len(spare) < SWAP or not missing:
            return reply(f"Dafür brauchst du {SWAP} doppelte Karten." if missing else "Du hast schon alle Karten, die es gerade gibt! 🏆", private=True)
        for card, n in Counter(spare[:SWAP]).items():
            db.execute("UPDATE card SET n=n-? WHERE user=? AND card=?", (n, user, card))
        new = random.choices(missing, [CHANCE[book.cards[c]["rarity"]] for c in missing])[0]
        add(db, user, new)
        done = finished(db, user, book)
    return reply(embeds=gallery([new], book, f"♻️ {safe(name)} tauscht {SWAP} Doppelte ein", f"Neu im Album: {book.label(new)}{prize(store, user, name, done, book)}"))


def pick_card(store: Store, user: str, typed: str, now: float) -> list[dict[str, str]]:
    """Suggestions while typing: the duplicates first."""
    book = Book(store, now)
    with table(store) as db:
        have = mine(db, user, book)
    found = sorted((c for c in have if plain(typed) in plain(book.cards[c]["name"])), key=lambda c: have[c] < 2)
    return [{"name": f"{SIGN[book.cards[c]['rarity']]} {book.cards[c]['name']}"[:90] + (f" ×{have[c]}" if have[c] > 1 else ""), "value": c} for c in found[:25]]


def offer(store: Store, me: tuple[str, str], options: dict[str, str], now: float) -> dict[str, Any]:
    partner, gives, takes = options.get("person", ""), options.get("gib", ""), options.get("nimm", "")
    book, other = Book(store, now), linked(store, partner)
    if not other or other[0] == me[0]:
        return reply("Mit dir selbst tauschen geht nicht. 😄" if other else "Diese Person hat ihr Huhn noch nicht verbunden. Das geht mit `/verbinden`.", private=True)
    with table(store) as db:
        if gives not in mine(db, me[0], book) or takes not in mine(db, other[0], book):
            return reply("Wähle die Karten aus der Liste aus, die beim Tippen erscheint.", private=True)
        if gives == takes:
            return reply("Das ist zweimal dieselbe Karte.", private=True)
        key = secrets.token_hex(6)
        db.execute("DELETE FROM card_trade WHERE at < ?", (now - OFFER,))
        db.execute("INSERT INTO card_trade VALUES (?, ?, ?, ?, ?, ?)", (key, me[0], other[0], gives, takes, now))
    return reply(f"<@{partner}>", embed={"title": "🤝 Ein Tausch-Angebot", "description": f"**{safe(me[1])}** gibt: {book.label(gives)}\n**{safe(other[1])}** gibt: {book.label(takes)}",
                                         "footer": {"text": "Gilt 24 Stunden."}},
                 buttons=row(button("Annehmen", f"trade:{key}:yes", 3), button("Ablehnen", f"trade:{key}:no", 4)), ping=partner)


def answer_offer(store: Store, key: str, yes: bool, me: tuple[str, str], now: float) -> dict[str, Any]:
    book, over = Book(store, now), lambda text: change(components=[], content=text)
    with table(store) as db:
        found = db.execute("SELECT one, two, give, take FROM card_trade WHERE id=? AND at > ?", (key, now - OFFER)).fetchone()
        if not found:
            return over("Dieses Angebot gilt nicht mehr.")
        one, two, gives, takes = found
        if me[0] != two and (yes or me[0] != one):   # whoever made it may take it back
            return reply("Annehmen muss die andere Person." if me[0] == one else "Das Angebot ist nicht für dich.", private=True)
        db.execute("DELETE FROM card_trade WHERE id=?", (key,))
        if not yes:
            return over("Angebot zurückgezogen." if me[0] == one else "Angebot abgelehnt.")
        if gives not in mine(db, one, book) or takes not in mine(db, two, book):
            return over("Eine der beiden Karten ist nicht mehr da. Der Tausch fällt aus.")
        for giver, taker, card in ((one, two, gives), (two, one, takes)):
            db.execute("UPDATE card SET n=n-1 WHERE user=? AND card=?", (giver, card))
            add(db, taker, card)
        names = dict(db.execute("SELECT user, name FROM discord_link WHERE user IN (?, ?)", (one, two)).fetchall())
        done = {user: finished(db, user, book) for user in (one, two)}
    text = "".join(prize(store, user, names.get(user, "Jemand"), sets, book) for user, sets in done.items())
    return change(components=[], content="", embeds=[{"color": GREEN, "title": "🤝 Getauscht!", "description":
                  f"**{safe(names.get(one, 'Jemand'))}** hat jetzt: {book.label(takes)}\n**{safe(names.get(two, 'Jemand'))}** hat jetzt: {book.label(gives)}{text}"}])


def card_overview(store: Store) -> dict[str, int]:
    with table(store) as db:
        people, cards = db.execute("SELECT COUNT(DISTINCT user), COALESCE(SUM(n), 0) FROM card").fetchone()
    return {"collectors": people, "cards": cards}


def drawings() -> list[tuple[str, str, str]]:
    """Every picture a card can have: what, name, rarity (for tools/discord-cards)."""
    return [*(("hut", h, HATS[h]["rarity"]) for h in SHOP), *(("huhn", h, r) for h in ("", *HATS) for r in BEST),
            *(("moment", a, r) for a in (*dict.fromkeys(ART.values()), "notiz") for r in BEST)]
