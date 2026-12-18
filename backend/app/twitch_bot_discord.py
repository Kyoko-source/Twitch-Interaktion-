"""The bot on Discord: says when the stream starts and what happened in it, and shows chickens, grain, hats and top lists.

The streamer creates an app at Discord and only enters its token in the control program; connect() sets up everything else.
Commands arrive as signed web requests (interactions), messages go out over Discord's web API, so no permanent
connection is needed and the bot never reads what people write there. A viewer links both accounts once: "/verbinden"
on Discord gives a code, "!verbinden CODE" in the Twitch chat proves whose chicken it is.
"""
from __future__ import annotations

import hashlib
import json
import re
import secrets
import sqlite3
import time
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from .twitch_bot_cards import album, answer_offer, card_overview, offer, open_pack, pick_card, swap
from .twitch_bot_client import log
from .twitch_bot_discord_web import GREY, HOME, PURPLE, DiscordProblem, Send, call, linked, links, mention, nonce, picture, reply, safe
from .twitch_bot_flock import couple_of, how_long, partner
from .twitch_bot_game import accept, challenge, pressed as game_pressed
from .twitch_bot_friends import friends_embed, friends_of, friends_overview, network_embed, tell_friends
from .twitch_bot_hat_art import HATS, RARITY, SHOP
from .twitch_bot_hats import buy, give, person, table as hat_table, wear
from .twitch_bot_paper import look_at_paper, print_paper
from .twitch_bot_recap import long, recap_items, recap_text
from .twitch_bot_roles import look_at_roles, roles_overview
from .twitch_bot_shots import shoot, shots_overview
from .twitch_bot_stats import Stats, some
from .twitch_bot_store import Store, plain
from .twitch_bot_trips import away, finds, set_out, tell_trips, trip_command, trip_overview, vote_story
from .twitch_bot_vote import vote_close, vote_overview, vote_press, vote_start, winners

ENDPOINT = f"{HOME}/api/bot/discord/interactions"
RIGHTS = 1024 + 2048 + 16384 + 131072 + 268435456   # see the channel, write, embeds, mention everyone and roles, manage roles
FOOD, HUNGRY = 25, 20 * 3600            # grain for "/füttern", and seconds until it works again
CODE = 600                              # seconds a code for linking is valid
FRESH = 1800                            # a stream that has been running for longer is not announced any more
LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"   # nothing that looks alike


def option(name: str, what: str, **more: Any) -> dict[str, Any]:
    return {"type": 3, "name": name, "description": what, "required": True, **more}


COMMANDS: list[dict[str, Any]] = [{**c, "contexts": [0], "integration_types": [0]} for c in (
    {"name": "huhn", "description": "Zeigt dein Huhn oder das von jemand anderem", "options": [{"type": 6, "name": "person", "description": "Wessen Huhn?"}]},
    {"name": "füttern", "description": f"Füttere dein Huhn, einmal am Tag gibt es dafür {FOOD} Körner"},
    {"name": "hüte", "description": "Zeigt alle Hüte und was sie kosten"},
    {"name": "kaufen", "description": "Kauft einen Hut für dein Huhn",
     "options": [option("hut", "Welcher Hut?", choices=[{"name": f"{HATS[h]['name']} · {HATS[h]['price']} Körner", "value": h} for h in SHOP])]},
    {"name": "hut", "description": "Setzt deinem Huhn einen von deinen Hüten auf", "options": [option("name", "Welcher Hut?", autocomplete=True)]},
    {"name": "expedition", "description": "Schickt dein Huhn auf eine Reise, auch wenn kein Stream läuft"},
    {"name": "päckchen", "description": "Öffnet nach jedem Stream dein Päckchen mit vier Karten von Marelle"},
    {"name": "karten", "description": "Zeigt deine Sammelkarten oder die von jemand anderem", "options": [{"type": 6, "name": "person", "description": "Wessen Karten?"}]},
    {"name": "tauschen", "description": "Bietet jemandem eine Karte gegen eine andere an", "options": [
        {"type": 6, "name": "person", "description": "Mit wem?", "required": True}, option("gib", "Welche Karte gibst du her?", autocomplete=True), option("nimm", "Welche Karte möchtest du dafür?", autocomplete=True)]},
    {"name": "challenge", "description": "Fordert jemanden zum Marelle Card Game heraus", "options": [{"type": 6, "name": "person", "description": "Wen?", "required": True}]},
    {"name": "accept", "description": "Nimmt eine Herausforderung zum Marelle Card Game an"},
    {"name": "freunde", "description": "Zeigt, mit wem du befreundet bist, oder jemand anderes", "options": [{"type": 6, "name": "person", "description": "Wessen Freunde?"}]},
    {"name": "freundschaften", "description": "Wer ist mit wem befreundet, und wer kann sich nicht leiden?"},
    {"name": "top", "description": "Zeigt die fleißigsten Leute und die reichsten Hühner"},
    {"name": "live", "description": "Läuft gerade ein Stream, und was war bisher los?"},
    {"name": "verbinden", "description": "Verbindet dein Discord mit deinem Twitch-Huhn"},
    {"name": "trennen", "description": "Trennt dein Discord wieder von Twitch"},
)]


# ---- Setting up ----

def reset(store: Store) -> None:
    store.change(lambda s: s["discord"].update(guild="", channel="", place="", ping="", game="", game_place="", announce=False, roles=False, paper=False))
    store.set("discord_roles", {})
    store.edit("game_vote", lambda v: v.update(open=False) if v else None)


def connect(store: Store, token: str) -> None:
    token = token.strip().removeprefix("Bot ").strip()
    if not re.fullmatch(r"[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}", token):
        raise DiscordProblem("Das ist kein Bot-Token. Du findest ihn bei Discord links unter „Bot“ mit dem Knopf „Reset Token“.")
    try:
        app = call(token, "GET", "applications/@me")
    except DiscordProblem as problem:
        raise DiscordProblem("Discord kennt diesen Token nicht. Kopier ihn noch einmal ganz.") if problem.status == 401 else problem
    before = store.get("discord")
    store.set("discord", {"token": token, "app": app["id"], "key": app["verify_key"], "name": app.get("name", "")[:60], "commands": ""})
    try:   # Discord tries the address at once, so the key has to be saved already
        call(token, "PATCH", "applications/@me", {"interactions_endpoint_url": ENDPOINT})
        offer_commands(store)
    except DiscordProblem:
        store.set("discord", before)
        raise
    if before.get("app") != app["id"]:
        reset(store)
    store.set("discord_problem", {})


def offer_commands(store: Store) -> None:
    """Tells Discord about the commands; again only after they were changed."""
    saved, version = store.get("discord"), hashlib.sha256(json.dumps(COMMANDS, sort_keys=True).encode()).hexdigest()[:16]
    if saved and saved.get("commands") != version:
        call(saved["token"], "PUT", f"applications/{saved['app']}/commands", COMMANDS)
        store.edit("discord", lambda d: d.update(commands=version) if d.get("token") == saved["token"] else None)


def disconnect(store: Store) -> None:
    saved = store.get("discord")
    if saved:
        try:
            call(saved["token"], "PUT", f"applications/{saved['app']}/commands", [])
        except DiscordProblem:
            pass   # the token may already be gone
    store.set("discord", {})
    store.set("discord_problem", {})
    reset(store)


def places(store: Store) -> list[dict[str, Any]]:
    """Servers the bot is on, with the channels and roles to choose from."""
    token = store.get("discord").get("token")
    if not token:
        raise DiscordProblem("Discord ist noch nicht verbunden.")
    found = []
    for guild in call(token, "GET", "users/@me/guilds")[:10]:
        channels = [c for c in call(token, "GET", f"guilds/{guild['id']}/channels") if c["type"] in (0, 5)]   # text and news
        roles = [r for r in call(token, "GET", f"guilds/{guild['id']}/roles") if r["id"] != guild["id"] and not r.get("managed")]
        found.append({"id": guild["id"], "name": guild["name"],
                      "channels": [{"id": c["id"], "name": c["name"]} for c in sorted(channels, key=lambda c: c.get("position", 0))],
                      "roles": [{"id": r["id"], "name": r["name"]} for r in sorted(roles, key=lambda r: -r.get("position", 0))]})
    return found


def discord_overview(store: Store) -> dict[str, Any]:
    """For the control program. The token never leaves the server."""
    saved = store.get("discord")
    with links(store) as db:
        people = db.execute("SELECT COUNT(*) FROM discord_link").fetchone()[0]
    return {"connected": bool(saved), "name": saved.get("name", ""), "people": people, "problem": store.get("discord_problem").get("text", ""),
            "vote": vote_overview(store), "trip": trip_overview(store), "card": card_overview(store), "shots": shots_overview(store), "role": roles_overview(store), "friends_count": friends_overview(store),
            "invite": f"https://discord.com/oauth2/authorize?client_id={saved['app']}&scope=bot+applications.commands&permissions={RIGHTS}" if saved else ""}


# ---- Linking accounts ----

def new_code(store: Store, discord: str, now: float) -> str:
    code = "".join(secrets.choice(LETTERS) for _ in range(6))

    def add(codes: dict[str, Any]) -> None:
        for old in [c for c, v in codes.items() if now - v["at"] > CODE or v["discord"] == discord]:
            del codes[old]
        codes[code] = {"discord": discord, "at": now}
    store.edit("discord_codes", add)
    return code


def link(store: Store, user: str, name: str, code: str, now: float | None = None) -> bool:
    """"!verbinden CODE" in the Twitch chat."""
    now, code = now or time.time(), code.strip().upper()
    found = store.edit("discord_codes", lambda codes: codes.pop(code, None))
    if not found or now - found["at"] > CODE:
        return False
    with links(store) as db:
        db.execute("DELETE FROM discord_link WHERE user=? OR discord=?", (user, found["discord"]))
        db.execute("INSERT INTO discord_link VALUES (?, ?, ?)", (found["discord"], user, name[:30]))
    return True


def unlink(store: Store, discord: str = "", user: str = "") -> bool:
    with links(store) as db:
        return db.execute("DELETE FROM discord_link WHERE discord=? OR user=?", (discord, user)).rowcount > 0


# ---- Commands on Discord ----

def genuine(store: Store, signature: str, stamp: str, body: bytes) -> bool:
    """Only Discord can sign with the key of the app."""
    key = store.get("discord").get("key", "")
    try:
        Ed25519PublicKey.from_public_bytes(bytes.fromhex(key)).verify(bytes.fromhex(signature), stamp.encode() + body)
        return abs(time.time() - int(stamp)) < 600
    except (ValueError, InvalidSignature):
        return False


def interact(store: Store, event: dict[str, Any], now: float | None = None) -> dict[str, Any]:
    """One command or list of suggestions; the answer goes straight back to Discord."""
    now = now or time.time()
    if event.get("type") == 1:
        return {"type": 1}
    data, settings = event.get("data") or {}, store.settings()
    me = str(((event.get("member") or {}).get("user") or event.get("user") or {}).get("id") or "")
    name, options = data.get("name", ""), {o["name"]: str(o.get("value", "")) for o in data.get("options") or []}
    here = bool(settings["discord"]["guild"]) and event.get("guild_id") == settings["discord"]["guild"]
    mine = linked(store, me) if me else None
    if event.get("type") == 4:
        typing = next((o["name"] for o in data.get("options") or [] if o.get("focused")), "name")
        return {"type": 8, "data": {"choices": suggest(store, mine, name, typing, options, now) if here and mine else []}}
    if event.get("type") == 3 and me and here:
        return pressed(store, settings, me, mine, str(data.get("custom_id", "")).split(":"), str(event.get("channel_id") or ""), now, [str(v) for v in data.get("values") or []])
    if event.get("type") != 2 or not me:
        return reply("Das kenne ich nicht.", private=True)
    if not here:
        return reply("Hier bin ich noch nicht eingerichtet. Der Streamer wählt den Server im Programm aus.", private=True)
    if name == "verbinden":
        return reply(f"So verbindest du dein Huhn:\n1. Geh in den Chat von <https://www.twitch.tv/{settings['channel']}>\n"
                     f"2. Schreib dort: `!verbinden {new_code(store, me, now)}`\n\nDer Code gilt 10 Minuten und ist nur für dich."
                     + (f"\nGerade bist du mit **{safe(mine[1])}** verbunden." if mine else ""), private=True)
    if name == "trennen":
        return reply("Getrennt. Deine Körner und Hüte bleiben auf Twitch erhalten." if unlink(store, discord=me) else "Du warst gar nicht verbunden.", private=True)
    if name == "live":
        return live_now(store, settings, now)
    if name == "top":
        return top(store)
    if name in ("freunde", "freundschaften"):
        if not settings["flock"]["friends"]:
            return reply("Freundschaften sind gerade aus.", private=True)
        if name == "freundschaften":
            return reply(embed=network_embed(store))
        who = linked(store, options["person"]) if options.get("person") else mine
        if not who:
            return reply("Diese Person hat ihr Huhn noch nicht verbunden. Das geht mit `/verbinden`." if options.get("person") else "Verbinde zuerst dein Twitch-Huhn. Schreib dafür `/verbinden`.", private=True)
        return reply(embed=friends_embed(who[1], friends_of(store, who[0])))
    if not settings["hats"]["on"]:
        return reply("Der Hut-Laden ist gerade zu.", private=True)
    if name == "hüte":
        return hat_list()
    if name == "huhn" and options.get("person"):
        other = linked(store, options["person"])
        return card(store, *other, now) if other else reply("Diese Person hat ihr Huhn noch nicht verbunden. Das geht mit `/verbinden`.", private=True)
    if name == "karten" and options.get("person"):
        other = linked(store, options["person"])
        return album(store, *other, now, options["person"] == me) if other else reply("Diese Person hat ihr Huhn noch nicht verbunden. Das geht mit `/verbinden`.", private=True)
    if not mine:
        return reply("Verbinde zuerst dein Twitch-Huhn. Schreib dafür `/verbinden`.", private=True)
    user, twitch = mine
    if name == "expedition":
        return trip_command(store, user, now) if settings["discord"]["trips"] else reply("Reisen sind gerade aus.", private=True)
    if name in ("päckchen", "karten", "tauschen", "challenge", "accept") and not settings["discord"]["cards"]:
        return reply("Sammelkarten sind gerade aus.", private=True)
    if name == "päckchen":
        return open_pack(store, user, twitch, now)
    if name == "karten":
        return album(store, user, twitch, now, True)
    if name == "tauschen":
        return offer(store, mine, options, now)
    if name == "challenge":
        other = options.get("person", "")
        return challenge(store, me, mine, other, linked(store, other) if other else None, str(event.get("channel_id") or ""), settings["discord"]["game"], now)
    if name == "accept":
        return accept(store, me, now)
    if name == "huhn":
        return card(store, user, twitch, now)
    if name == "füttern":
        return feed(store, user, twitch, now)
    if name == "kaufen":
        hat = options.get("hut", "")
        problem = buy(store, user, hat)
        return reply(problem, private=True) if problem else reply(embed={"title": f"🎩 {safe(twitch)} hat einen neuen Hut: {HATS[hat]['name']}", "thumbnail": {"url": picture(hat)}})
    if name == "hut":
        return put_on(store, user, twitch, options.get("name", ""))
    return reply("Das kenne ich nicht.", private=True)


def pressed(store: Store, settings: dict[str, Any], me: str, mine: tuple[str, str] | None, what: list[str], channel: str, now: float,
            values: list[str] | None = None) -> dict[str, Any]:
    """A button below one of the bot's messages, or a choice in one of its lists (values)."""
    kind, key, more = (*what, "", "")[:3]
    if kind == "game" and len(what) >= 3:
        if not settings["discord"]["cards"]:
            return reply("Das ist gerade aus.", private=True)
        return game_pressed(store, what[1], what[2], (*what, "")[3], values or [], me, store.get("discord").get("token", ""), call, now)
    if kind == "vote":
        return vote_press(store, key, more, me)   # works without a linked chicken
    if kind == "story":
        return vote_story(store, key, me, mine[0] if mine else "")
    if not mine:
        return reply("Verbinde zuerst dein Twitch-Huhn. Schreib dafür `/verbinden`.", private=True)
    if not settings["hats"]["on"] or not settings["discord"]["trips" if kind == "trip" else "cards"]:
        return reply("Das ist gerade aus.", private=True)
    if kind == "trip":
        return set_out(store, mine, me, channel, key, now)
    if kind == "swap":
        return swap(store, *mine, now)
    if kind == "trade":
        return answer_offer(store, key, more == "yes", mine, now)
    return reply("Das kenne ich nicht.", private=True)


def suggest(store: Store, mine: tuple[str, str], command: str, typing: str, options: dict[str, str], now: float) -> list[dict[str, str]]:
    """What Discord offers while somebody is typing."""
    typed = options.get(typing, "")
    if command == "tauschen":
        owner = mine if typing == "gib" else linked(store, options.get("person", ""))
        return pick_card(store, owner[0], typed, now) if owner else []
    owned = [{"name": HATS[h]["name"], "value": h} for h in person(store, mine[0])["owned"]]
    return [x for x in [*owned, *([{"name": "Keinen Hut tragen", "value": "ab"}] if owned else [])] if plain(typed) in plain(x["name"])][:25]


def put_on(store: Store, user: str, twitch: str, wanted: str) -> dict[str, Any]:
    if plain(wanted) in ("ab", "keinen", "keinenhuttragen"):
        wear(store, user, "")
        return reply("Dein Huhn trägt jetzt keinen Hut mehr.", private=True)
    hat = next((h for h in person(store, user)["owned"] if wanted == h or plain(wanted) == plain(HATS[h]["name"])), "")
    if not hat:
        return reply("Den Hut hast du nicht. Alle Hüte: `/hüte`", private=True)
    wear(store, user, hat)
    return reply(embed={"title": f"🎩 {safe(twitch)} trägt jetzt: {HATS[hat]['name']}", "thumbnail": {"url": picture(hat)}})


def feed(store: Store, user: str, twitch: str, now: float) -> dict[str, Any]:
    with links(store) as db:
        fed = db.execute("SELECT at FROM discord_fed WHERE user=?", (user,)).fetchone()
        left = fed[0] + HUNGRY - now if fed else 0
        if left <= 0:
            db.execute("INSERT OR REPLACE INTO discord_fed VALUES (?, ?)", (user, now))
    if left > 0:
        return reply(f"Dein Huhn ist noch satt. Hunger hat es wieder in {long(left)}", private=True)
    if not give(store, user, twitch, FOOD):
        return reply("Du zählst gerade nicht mit. Schreib auf Twitch `!zählmich`, dann geht es wieder.", private=True)
    return reply(embed={"title": f"🌾 {safe(twitch)} hat das Huhn gefüttert",
                        "description": f"+{FOOD} Körner, zusammen {person(store, user)['grain']}. Morgen hat es wieder Hunger."})


def card(store: Store, user: str, twitch: str, now: float) -> dict[str, Any]:
    me, couple = person(store, user), couple_of(store.get("flock"), user)
    with Stats(store).db() as db:
        written = db.execute("SELECT COALESCE(SUM(messages), 0) FROM person WHERE user=?", (user,)).fetchone()[0]
    fields = [{"name": "🌾 Körner", "value": str(me["grain"]), "inline": True}, {"name": "🎩 Hüte", "value": f"{len(me['owned'])} von {len(HATS)}", "inline": True},
              {"name": "💬 Nachrichten", "value": str(written), "inline": True}]
    if couple:
        kids = ", ".join(safe(k["name"]) for k in couple.get("kids", []))
        fields.append({"name": "💍 Verheiratet", "value": f"mit {safe(partner(couple, user))}, seit {how_long(now - couple['at'])}" + (f"\n🐣 Küken: {kids}" if kids else "")})
    trip, found = away(store, user), finds(store, user)
    if trip:
        fields.append({"name": "🎒 Auf Reisen", "value": f"Kommt in {long(trip['back'] - now)} zurück"})
    if found:
        fields.append({"name": "✨ Seltene Funde", "value": found})
    if me["owned"]:
        fields.append({"name": "Kleiderschrank", "value": ", ".join(HATS[h]["name"] for h in me["owned"])})
    worn = me["worn"] if me["worn"] in HATS else ""
    return reply(embed={"title": f"🐔 Das Huhn von {safe(twitch)}",
                        "description": f"Trägt: **{HATS[worn]['name']}** ({RARITY[HATS[worn]['rarity']]})" if worn else "Trägt gerade keinen Hut.",
                        "fields": fields, "image": {"url": picture(worn)}})


def hat_list() -> dict[str, Any]:
    fields = []
    for rarity in ("common", "rare", "epic", "legendary"):
        hats = [HATS[h] for h in SHOP if HATS[h]["rarity"] == rarity]
        fields.append({"name": f"{RARITY[rarity]} · {hats[0]['price']} Körner", "value": ", ".join(h["name"] for h in hats)})
    return reply(embed={"title": "🎩 Der Hut-Laden", "fields": fields, "footer": {"text": "Kaufen mit /kaufen. Geheime Hüte fliegen nur im Stream vorbei."}})


def top(store: Store) -> dict[str, Any]:
    writers = Stats(store).top().partition(": ")[2]
    with hat_table(store) as db:
        own = store._settings(db)["channel"].lower()
        rich = db.execute("SELECT name, grain FROM hat_owner WHERE grain > 0 AND LOWER(name) != ? ORDER BY grain DESC, name LIMIT 5", (own,)).fetchall()
    return reply(embed={"title": "🏆 Bestenliste", "fields": [
        {"name": "💬 Meiste Nachrichten diesen Monat", "value": safe(writers).replace(" · ", "\n") or "Noch niemand"},
        {"name": "🌾 Reichste Hühner", "value": "\n".join(f"{n}. {safe(name)} ({grain})" for n, (name, grain) in enumerate(rich, 1)) or "Noch niemand"}]})


def live_now(store: Store, settings: dict[str, Any], now: float) -> dict[str, Any]:
    stream = look(store)
    if not stream or not stream["live"]:
        return reply("Gerade läuft kein Stream. 😴")
    text = f"Der Stream läuft seit {long(now - stream['start'])}"
    if settings["recap"]["on"] and recap_items(store):
        text = safe("D" + recap_text(store, "", now).removeprefix("@ d"))
    return reply(embed={"title": f"🔴 {safe(settings['channel'])} ist live", "url": f"https://www.twitch.tv/{settings['channel']}", "description": text})


# ---- Announcing the stream ----

def look(store: Store) -> dict[str, Any] | None:
    """The newest broadcast."""
    with Stats(store).db() as db:
        row = db.execute("SELECT id, start, end, title, game FROM streams ORDER BY start DESC LIMIT 1").fetchone()
        live = store._get(db, "live").get("id", "")
    return {"id": row[0], "start": row[1], "end": row[2], "title": row[3], "game": row[4], "live": row[0] == live} if row else None


def state_of(stream: dict[str, Any]) -> str:
    return f"live {stream['title']} / {stream['game']}" if stream["live"] else "over"


def post_of(store: Store, settings: dict[str, Any], stream: dict[str, Any], now: float) -> dict[str, Any]:
    channel, url = settings["channel"], f"https://www.twitch.tv/{settings['channel']}"
    if stream["live"]:
        return {"embeds": [{"color": PURPLE, "title": safe(stream["title"][:120]) or "Jetzt live!", "url": url,
                            "description": f"🔴 **{safe(channel)} ist live!** Komm vorbei: {url}",
                            "fields": [*([{"name": "🎮 Spiel", "value": safe(stream["game"])}] if stream["game"] else []), *chosen_games(store, stream)],
                            "image": {"url": f"https://static-cdn.jtvnw.net/previews-ttv/live_user_{channel.lower()}-1280x720.jpg?t={int(now)}"}}]}
    fields = []
    if settings["discord"]["report"]:
        stats = Stats(store)
        with stats.db() as db:
            total, recap = stats._totals(db, "stream=?", (stream["id"],)), store._get(db, "recap")
        items = recap.get("items", []) if recap.get("stream") == stream["id"] else []
        if total["messages"]:
            fields.append({"name": "💬 Chat", "value": f"{some(total['messages'], 'Nachricht', 'Nachrichten')} von {some(total['chatters'], 'Person', 'Leuten')}"})
        if items:   # notes of the mods first, then whatever came last, in the order it happened
            chosen = sorted(sorted(range(len(items)), key=lambda n: (items[n]["note"], n), reverse=True)[:6])
            fields.append({"name": "⏪ Das war los", "value": "\n".join(f"{'📌 ' if items[n]['note'] else ''}{safe(items[n]['text'])[:160]}" for n in chosen)})
    return {"embeds": [{"color": GREY, "title": safe(stream["title"][:120]) or "Der Stream ist vorbei", "url": url,
                        "description": f"Der Stream ist vorbei, er lief {long(stream['end'] - stream['start'])} Danke an alle, die dabei waren! 💜", "fields": fields}]}


def chosen_games(store: Store, stream: dict[str, Any]) -> list[dict[str, str]]:
    vote = store.get("game_vote")
    won = winners(vote) if vote.get("stream") == stream["id"] and not vote["open"] else []
    return [{"name": "🗳️ Ihr habt gewählt", "value": safe(" und ".join(won))}] if won else []


def announce(store: Store, now: float, send: Send = call) -> None:
    """Writes one message per broadcast and keeps it up to date until the stream is over."""
    saved, settings, stream = store.get("discord"), store.settings(), look(store)
    rules, post = settings["discord"], store.get("discord_post")
    if not saved or not stream:
        return
    if post.get("stream") != stream["id"]:
        if not (stream["live"] and settings["on"] and rules["announce"] and rules["channel"]) or now - stream["start"] > FRESH:
            return
        text, allowed = mention(rules["ping"])
        message = send(saved["token"], "POST", f"channels/{rules['channel']}/messages", {
            **post_of(store, settings, stream, now), "content": text, "allowed_mentions": allowed, **nonce(stream["id"])})
        store.set("discord_post", {"stream": stream["id"], "channel": rules["channel"], "message": message["id"], "shown": state_of(stream)})
    elif post["message"] and post["shown"] != state_of(stream):
        try:
            send(saved["token"], "PATCH", f"channels/{post['channel']}/messages/{post['message']}", post_of(store, settings, stream, now))
        except DiscordProblem as problem:
            if problem.status not in (403, 404):
                raise
            post["message"] = ""   # somebody deleted it
        store.set("discord_post", {**post, "shown": state_of(stream)})


def test_post(store: Store) -> None:
    saved, rules = store.get("discord"), store.settings()["discord"]
    if not saved or not rules["channel"]:
        raise DiscordProblem("Wähle zuerst einen Kanal aus.")
    call(saved["token"], "POST", f"channels/{rules['channel']}/messages", {"allowed_mentions": {"parse": []}, "embeds": [{
        "color": PURPLE, "title": "🐔 Es klappt!", "description": "Hier sage ich Bescheid, wenn der Stream startet. Euer Huhn gibt es auch hier: Schreibt `/verbinden` und danach `/huhn`."}]})
    store.set("discord_problem", {})


def start_vote(store: Store, games: list[str], ping: bool) -> None:
    vote_start(store, call, games, ping, time.time())


def stop_vote(store: Store) -> None:
    vote_close(store, call, time.time(), store.get("live").get("id", ""))


def send_paper(store: Store) -> None:
    print_paper(store, call, time.time())


def end_vote(store: Store, now: float) -> None:
    """The stream has started, so it is decided."""
    vote, stream = store.get("game_vote"), look(store)
    if vote.get("open") and stream and stream["live"] and stream["start"] > vote["at"]:
        vote_close(store, call, now, stream["id"])


def look_after(store: Store, now: float) -> str:
    """Everything that has to happen by itself. One thing that fails does not stop the others. Returns what is wrong."""
    saved, problem = store.get("discord"), ""
    for step in (offer_commands, lambda s: end_vote(s, now), lambda s: announce(s, now, call), lambda s: tell_trips(s, saved["token"], call, now),
                 lambda s: look_at_roles(s, call, now), lambda s: look_at_paper(s, call, now), lambda s: shoot(s, now), lambda s: tell_friends(s, saved["token"], call)) if saved else ():
        try:
            step(store)
        except DiscordProblem as error:
            problem = problem or str(error)
        except Exception as error:   # never let Discord end the bot
            problem = problem or "Beim letzten Versuch ging etwas schief. Ich versuche es weiter."
            log(f"Discord: {type(error).__name__}: {error}")
    return problem


def watch_discord(store: Store) -> None:
    """Runs forever in its own thread, so a slow Discord never holds up the chat."""
    while True:
        problem = look_after(store, time.time())
        wait = 60 if problem else 15
        try:
            if problem != store.get("discord_problem").get("text", ""):
                store.set("discord_problem", {"text": problem} if problem else {})
        except sqlite3.Error as error:
            log(f"Discord: {error}")
        time.sleep(wait)
