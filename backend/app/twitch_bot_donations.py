"""Donations from Streamlabs for the escalation level (twitch_bot_escalation.py). Twitch itself knows nothing about them.

Streamlabs tells about them over a Socket.IO line; the streamer pastes the "Socket API Token" into the program once. The token can only
listen. It speaks the old protocol (EIO=3): "0…" hello, "40" connected, "42[name, data]" an event, "44" refused, and we send "2" as a sign of life.
"""
from __future__ import annotations

import json
import re
import time
from typing import Any, Callable

from websockets.sync.client import connect

from .twitch_bot_client import log
from .twitch_bot_store import Store

ADDRESS = "wss://sockets.streamlabs.com/socket.io/?EIO=3&transport=websocket&token="
ALIVE = 9            # seconds between two signs of life
SILENT = 40          # seconds without any answer until the line counts as dead
# Only roughly, this is no bank. Any other currency is left out and logged.
EUROS = {"EUR": 1.0, "USD": 0.9, "CHF": 1.05, "GBP": 1.15, "CAD": 0.62, "AUD": 0.57, "PLN": 0.23, "SEK": 0.09, "NOK": 0.085, "DKK": 0.134, "CZK": 0.04}


class DonationProblem(Exception):
    """Carries a message for the user."""


def clean_token(token: str) -> str:
    token = token.strip()
    if not re.fullmatch(r"[\w.\-]{40,2000}", token):
        raise DonationProblem("Das ist kein Socket API Token. Kopier ihn bei Streamlabs noch einmal ganz.")
    return token


def cents(amount: Any, currency: str) -> int:
    try:
        return max(0, min(1_000_000, round(float(amount) * 100 * EUROS[(currency or "EUR").upper()])))
    except (KeyError, TypeError, ValueError, OverflowError):
        return 0


def donations_in(text: str) -> list[dict[str, Any]]:
    """The donations of one message of the line: id, name, points, what for. Bits and subs are left out, they come from Twitch."""
    if not text.startswith("42"):
        return []
    try:
        name, data = json.loads(text[2:])[:2]
    except (ValueError, TypeError):
        return []
    if name != "event" or not isinstance(data, dict) or data.get("type") != "donation":
        return []
    found, messages = [], data.get("message")
    for one in messages if isinstance(messages, list) else [messages]:
        if not isinstance(one, dict) or one.get("repeat"):   # shown again by hand
            continue
        points = cents(one.get("amount"), str(one.get("currency") or ""))
        if not points:
            log("Spende ohne lesbaren Betrag oder in unbekannter Währung, zählt nicht für die Eskalation.")
            continue
        found.append({"id": str(one.get("_id") or one.get("id") or data.get("event_id") or ""), "name": str(one.get("name") or one.get("from") or "Jemand"),
                      "points": points, "what": f"{points / 100:.2f} € gespendet".replace(".", ",")})
    return found


def once(store: Store, one: str) -> bool:
    """False if this donation was counted already; the line may tell it twice."""
    def look(d: dict[str, Any]) -> bool:
        if one and one in d.get("seen", []):
            return False
        d["seen"] = [*d.get("seen", []), one][-100:]
        return True
    return store.edit("donations_seen", look)


def refused(text: str) -> bool:
    return text.startswith("44")


def try_token(token: str) -> None:
    """Asks Streamlabs whether the token works."""
    try:
        with connect(ADDRESS + token, open_timeout=10) as line:
            for _ in range(4):
                text = str(line.recv(timeout=8))
                if refused(text):
                    raise DonationProblem("Streamlabs kennt diesen Token nicht. Kopier ihn noch einmal ganz.")
    except TimeoutError:
        return   # connected, and nobody is donating right now
    except DonationProblem:
        raise
    except Exception as error:
        raise DonationProblem("Streamlabs antwortet gerade nicht. Versuch es gleich noch einmal.") from error


def listen(store: Store, token: str, give: Callable[[dict[str, Any]], None]) -> None:
    """One connection, until it breaks or the token was changed."""
    with connect(ADDRESS + token, open_timeout=15) as line:
        heard = sent = time.monotonic()
        while store.get("donations").get("token") == token:
            try:
                text = str(line.recv(timeout=3))
                heard = time.monotonic()
            except TimeoutError:
                text = ""
            if refused(text):
                raise DonationProblem("Streamlabs hat den Token abgelehnt. Bitte neu verbinden.")
            if text == "2":
                line.send("3")
            if text.startswith("40"):
                store.set("donations_line", {"connected": True, "problem": "", "at": time.time()})
            for one in donations_in(text):
                if once(store, one["id"]):
                    give(one)
            if time.monotonic() - sent > ALIVE:
                line.send("2")
                sent = time.monotonic()
                store.edit("donations_line", lambda d: d.update(at=time.time()))
            if time.monotonic() - heard > SILENT:
                raise ConnectionError("keine Antwort")


def watch_donations(store: Store, give: Callable[[dict[str, Any]], None]) -> None:
    """Runs forever in its own thread."""
    wait = 5
    while True:
        token = store.get("donations").get("token", "")
        if not token:
            time.sleep(5)
            continue
        began = time.monotonic()
        try:
            listen(store, token, give)
            problem = ""
        except DonationProblem as error:
            problem = str(error)
        except Exception as error:   # never with the address, the token is in it
            problem = f"Verbindung zu Streamlabs weg ({type(error).__name__}), ich versuche es weiter."
        try:
            store.set("donations_line", {"connected": False, "problem": problem, "at": time.time()})
        except Exception:
            pass
        if problem:
            log(problem)
        wait = 5 if time.monotonic() - began > 60 else min(120, wait * 2)
        time.sleep(wait)


def donations_state(store: Store) -> dict[str, Any]:
    line, saved = store.get("donations_line"), bool(store.get("donations").get("token"))
    fresh = bool(line.get("connected")) and time.time() - line.get("at", 0) < 45
    return {"saved": saved, "connected": saved and fresh, "problem": line.get("problem", "") if saved else ""}
