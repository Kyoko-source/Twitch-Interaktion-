"""What everything on Discord shares: talking to its web API, answers to commands, and who belongs to which chicken."""
from __future__ import annotations

import hashlib
import re
import sqlite3
from contextlib import contextmanager
from typing import Any, Callable, Iterator

import requests

from .twitch_bot_client import log
from .twitch_bot_store import Store

API = "https://discord.com/api/v10"
HOME = "https://my-aviary.de"
PURPLE, GREY, GOLD, GREEN = 0x9146FF, 0x6B6680, 0xFFC93C, 0x3DDC84
Send = Callable[..., Any]   # call(token, method, path, body), or the one of a test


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


def safe(text: str) -> str:
    """Names as plain text, without Discord's formatting."""
    return re.sub(r"([\\*_~`|>\[\]#])", r"\\\1", text)


def nonce(text: str) -> dict[str, Any]:
    """A second try after a timeout does not write the same message twice."""
    return {"nonce": hashlib.sha256(text.encode()).hexdigest()[:24], "enforce_nonce": True}


def mention(ping: str) -> tuple[str, dict[str, Any]]:
    if ping in ("here", "everyone"):
        return f"@{ping}", {"parse": ["everyone"]}
    return (f"<@&{ping}>", {"parse": [], "roles": [ping]}) if ping else ("", {"parse": []})


def drawing(folder: str, name: str) -> str:
    """Made by tools/discord-cards/build.mjs. The file names do not give away the secret hats."""
    return f"{HOME}/bot/{folder}/{hashlib.sha256(f'{folder}-{name}'.encode()).hexdigest()[:16]}.{'jpg' if folder == 'karten' else 'png'}"


def picture(hat: str) -> str:
    return drawing("huhn", hat)


def button(label: str, what: str, style: int = 2) -> dict[str, Any]:
    """style: 1 purple, 2 grey, 3 green, 4 red."""
    return {"type": 2, "style": style, "label": label[:80], "custom_id": what}


def row(*buttons: dict[str, Any]) -> list[dict[str, Any]]:
    return [{"type": 1, "components": list(buttons)}] if buttons else []


def reply(text: str = "", embed: dict[str, Any] | None = None, private: bool = False, embeds: list[dict[str, Any]] | None = None,
          buttons: list[dict[str, Any]] | None = None, ping: str = "") -> dict[str, Any]:
    """The answer to a command. ping: the one person on Discord it may notify."""
    every = embeds or ([embed] if embed else [])
    return {"type": 4, "data": {"content": text, "embeds": [{"color": PURPLE, **e} for e in every], "allowed_mentions": {"parse": [], **({"users": [ping]} if ping else {})},
                                **({"components": buttons} if buttons else {}), **({"flags": 64} if private else {})}}


def change(**what: Any) -> dict[str, Any]:
    """Changes the message whose button was pressed; whatever is not named stays."""
    return {"type": 7, "data": {**what, "allowed_mentions": {"parse": []}}}


# ---- Who belongs to which chicken ----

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
