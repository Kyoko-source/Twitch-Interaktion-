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
from contextlib import contextmanager
from typing import Any, Callable, Iterator

import requests
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from .twitch_bot_client import log
from .twitch_bot_flock import couple_of, how_long, partner
from .twitch_bot_hat_art import HATS, RARITY, SHOP
from .twitch_bot_hats import buy, give, person, table as hat_table, wear
from .twitch_bot_recap import long, recap_items, recap_text
from .twitch_bot_stats import Stats, some
from .twitch_bot_store import Store, plain

API = "https://discord.com/api/v10"
HOME = "https://my-aviary.de"
ENDPOINT = f"{HOME}/api/bot/discord/interactions"
RIGHTS = 1024 + 2048 + 16384 + 131072   # see the channel, write, embeds, mention everyone and roles
FOOD, HUNGRY = 25, 20 * 3600            # grain for "/füttern", and seconds until it works again
CODE = 600                              # seconds a code for linking is valid
FRESH = 1800                            # a stream that has been running for longer is not announced any more
PURPLE, GREY = 0x9146FF, 0x6B6680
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
    {"name": "top", "description": "Zeigt die fleißigsten Leute und die reichsten Hühner"},
    {"name": "live", "description": "Läuft gerade ein Stream, und was war bisher los?"},
    {"name": "verbinden", "description": "Verbindet dein Discord mit deinem Twitch-Huhn"},
    {"name": "trennen", "description": "Trennt dein Discord wieder von Twitch"},
)]


class DiscordProblem(Exception):
    """Carries a message for the user."""

    def __init__(self, text: str, status: int = 0):
        super().__init__(text)
        self.status = status


def call(token: str, method: str, path: str, body: Any = None) -> Any:
    try:
        r = requests.request(method, f"{API}/{path}", json=body, timeout=15,
                             headers={"Authorization": f"Bot {token}", "User-Agent": f"DiscordBot ({HOME}, 1.0)"})
    except requests.RequestException as error:
        raise DiscordProblem("Discord antwortet gerade nicht. Bitte gleich nochmal versuchen.") from error
    try:
        answer = r.json() if r.content else {}
    except ValueError:
        answer = {}
    if r.ok:
        return answer
    log(f"Discord {method} {re.sub(r'[0-9]{15,}', 'ID', path)}: {r.status_code} {answer.get('code', '') if isinstance(answer, dict) else ''}")
    raise DiscordProblem({
        401: "Discord nimmt den Token nicht mehr an. Erzeuge bei Discord einen neuen und trag ihn hier ein.",
        403: "Der Bot darf in diesem Kanal nicht schreiben. Gib ihm bei Discord die Rechte dafür oder nimm einen anderen Kanal.",
        404: "Diesen Kanal findet der Bot nicht mehr.",
        429: "Discord braucht kurz eine Pause. Bitte in einer Minute nochmal versuchen.",
    }.get(r.status_code, "Discord antwortet gerade nicht richtig. Bitte gleich nochmal versuchen."), r.status_code)


# ---- Setting up ----

def reset(store: Store) -> None:
    store.change(lambda s: s["discord"].update(guild="", channel="", place="", ping="", announce=False))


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
            "invite": f"https://discord.com/oauth2/authorize?client_id={saved['app']}&scope=bot+applications.commands&permissions={RIGHTS}" if saved else ""}


# ---- Linking accounts ----

@contextmanager
def links(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        db.execute("CREATE TABLE IF NOT EXISTS discord_link (discord TEXT PRIMARY KEY, user TEXT NOT NULL UNIQUE, name TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS discord_fed (user TEXT PRIMARY KEY, at REAL NOT NULL)")
        yield db


def linked(store: Store, discord: str) -> tuple[str, str] | None:
    """Twitch number and name."""
    with links(store) as db:
        return db.execute("SELECT user, name FROM discord_link WHERE discord=?", (discord,)).fetchone()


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


def safe(text: str) -> str:
    """Names as plain text, without Discord's formatting."""
    return re.sub(r"([\\*_~`|>\[\]#])", r"\\\1", text)


def picture(hat: str) -> str:
    """Made by tools/discord-cards/build.mjs. The file names do not give away the secret hats."""
    return f"{HOME}/bot/huhn/{hashlib.sha256(f'huhn-{hat}'.encode()).hexdigest()[:16]}.png"


def reply(text: str = "", embed: dict[str, Any] | None = None, private: bool = False) -> dict[str, Any]:
    return {"type": 4, "data": {"content": text, "embeds": [{"color": PURPLE, **embed}] if embed else [],
                                "allowed_mentions": {"parse": []}, **({"flags": 64} if private else {})}}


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
        return {"type": 8, "data": {"choices": suggest(store, mine, options.get("name", "")) if here and mine else []}}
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
    if not settings["hats"]["on"]:
        return reply("Der Hut-Laden ist gerade zu.", private=True)
    if name == "hüte":
        return hat_list()
    if name == "huhn" and options.get("person"):
        other = linked(store, options["person"])
        return card(store, *other, now) if other else reply("Diese Person hat ihr Huhn noch nicht verbunden. Das geht mit `/verbinden`.", private=True)
    if not mine:
        return reply("Verbinde zuerst dein Twitch-Huhn. Schreib dafür `/verbinden`.", private=True)
    user, twitch = mine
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


def suggest(store: Store, mine: tuple[str, str], typed: str) -> list[dict[str, str]]:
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
                            "fields": [{"name": "🎮 Spiel", "value": safe(stream["game"])}] if stream["game"] else [],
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


def mention(ping: str) -> tuple[str, dict[str, Any]]:
    if ping in ("here", "everyone"):
        return f"@{ping}", {"parse": ["everyone"]}
    return (f"<@&{ping}>", {"parse": [], "roles": [ping]}) if ping else ("", {"parse": []})


def announce(store: Store, now: float, send: Callable[..., Any] = call) -> None:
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
            **post_of(store, settings, stream, now), "content": text, "allowed_mentions": allowed,
            "nonce": hashlib.sha256(stream["id"].encode()).hexdigest()[:24], "enforce_nonce": True})   # a second try after a timeout does not ping twice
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


def watch_discord(store: Store) -> None:
    """Runs forever in its own thread, so a slow Discord never holds up the chat."""
    while True:
        problem, wait = "", 15
        try:
            if store.get("discord"):
                offer_commands(store)
                announce(store, time.time())
        except DiscordProblem as error:
            problem, wait = str(error), 60
        except Exception as error:   # never let Discord end the bot
            problem, wait = "Beim letzten Versuch ging etwas schief. Ich versuche es weiter.", 60
            log(f"Discord: {type(error).__name__}: {error}")
        try:
            if problem != store.get("discord_problem").get("text", ""):
                store.set("discord_problem", {"text": problem} if problem else {})
        except sqlite3.Error as error:
            log(f"Discord: {error}")
        time.sleep(wait)
