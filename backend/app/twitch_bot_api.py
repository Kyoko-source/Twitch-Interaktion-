"""API for the bot's control program (tools/bot-program, page frontend/public/bot).

Sign-in is "with Twitch" through a device code: the program never sees a password, and only the
channel itself and the bot account get in.
"""
from __future__ import annotations

import secrets
import time
from threading import Lock
from typing import Any, Literal

import requests
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from . import ratelimit, stream_control, twitch_bot
from .twitch_bot_store import Store, plain, put_command

router = APIRouter(prefix="/api/bot", tags=["bot"])
ALIVE = 45   # seconds without a sign of life until the bot counts as offline
_logins: dict[str, dict[str, Any]] = {}
_lock = Lock()


def store() -> Store:
    return Store()


def may_enter(login: str) -> bool:
    s = store()
    return bool(login) and login.lower() in {s.settings()["channel"].lower(), s.status().get("login", "").lower()}


def token(authorization: str | None = Header(default=None)) -> str:
    value = (authorization or "").removeprefix("Bearer ").strip()
    login = store().session(value) if value else None
    if not login or not may_enter(login):
        raise HTTPException(401, "Bitte neu anmelden.")
    return value


# ---- Sign-in ----

@router.post("/login")
def start_login(request: Request) -> dict[str, Any]:
    ratelimit.hit(request, "bot-login", 10, 600)
    try:
        r = requests.post(f"{twitch_bot.AUTH}/device", data={"client_id": twitch_bot.CLIENT_ID, "scopes": ""}, timeout=15)
        r.raise_for_status()
        device = r.json()
    except (requests.RequestException, ValueError):
        raise HTTPException(502, "Twitch antwortet gerade nicht. Bitte gleich nochmal versuchen.")
    key, now = secrets.token_urlsafe(24), time.monotonic()
    with _lock:
        for old in [k for k, v in _logins.items() if v["end"] < now]:
            del _logins[old]
        if len(_logins) >= 200:
            raise HTTPException(429, "Zu viele Anmeldungen gleichzeitig.")
        _logins[key] = {"device": device["device_code"], "end": now + device["expires_in"], "next": 0.0}
    return {"key": key, "url": device["verification_uri"], "code": device["user_code"], "interval": device.get("interval", 5)}


@router.post("/login/{key}")
def finish_login(key: str) -> dict[str, Any]:
    now = time.monotonic()
    with _lock:
        login = _logins.get(key)
        if not login or login["end"] < now:
            _logins.pop(key, None)
            raise HTTPException(410, "Der Code ist abgelaufen.")
        if now < login["next"]:
            return {"waiting": True}
        login["next"] = now + 4
    try:
        r = requests.post(f"{twitch_bot.AUTH}/token", timeout=15, data={
            "client_id": twitch_bot.CLIENT_ID, "scopes": "", "device_code": login["device"],
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
        if not r.ok:
            return {"waiting": True}
        # The Twitch token is only used to ask who this is, then forgotten.
        who = requests.get(f"{twitch_bot.AUTH}/validate", headers={"Authorization": f"OAuth {r.json()['access_token']}"}, timeout=15)
        who.raise_for_status()
        name = who.json()["login"]
    except (requests.RequestException, ValueError, KeyError):
        raise HTTPException(502, "Twitch antwortet gerade nicht. Bitte gleich nochmal versuchen.")
    with _lock:
        _logins.pop(key, None)
    if not may_enter(name):
        raise HTTPException(403, f"Du bist bei Twitch als {name} angemeldet. Dieses Konto darf den Bot nicht steuern.")
    return {"token": store().open_session(name), "name": name}


@router.post("/logout")
def logout(session: str = Depends(token)) -> dict[str, bool]:
    store().close_session(session)
    return {"ok": True}


# ---- Control ----

class Settings(BaseModel):
    on: bool | None = None
    who: Literal["alle", "subs", "vips", "mods"] | None = None
    pause: int | None = Field(default=None, ge=0, le=3600)


class Switch(BaseModel):
    name: str = Field(max_length=60)
    on: bool


class Command(BaseModel):
    name: str = Field(max_length=60)
    text: str = Field(max_length=2000)
    old: str = Field(default="", max_length=60)


class Fire(BaseModel):
    name: str = Field(max_length=60)


def state(session: str) -> dict[str, Any]:
    s = store()
    settings, status = s.settings(), s.status()
    alive = bool(status.get("connected")) and time.time() - status.get("at", 0) < ALIVE
    return {
        "me": s.session(session), "channel": settings["channel"], "bot": status.get("login", ""),
        "connected": alive, "reason": "" if alive else status.get("reason") or "Der Bot ist gerade nicht erreichbar.",
        "on": settings["on"], "who": settings["who"], "pause": settings["pause"], "off": settings["off"],
        "commands": [{"name": k, "text": v} for k, v in sorted(settings["commands"].items())],
        "effects": [{"name": plain(word), "label": word, "emoji": e[2]} for word, e in twitch_bot.EFFECTS.items()],
        "sounds": [{"name": plain(x["label"]), "label": x["label"], "emoji": x["emoji"], "dur": x["dur"]} for x in twitch_bot.sound_list()],
        "recent": s.recent(), "now": time.time(),
    }


@router.get("/state")
def get_state(session: str = Depends(token)) -> dict[str, Any]:
    return state(session)


@router.patch("/settings")
def change_settings(body: Settings, session: str = Depends(token)) -> dict[str, Any]:
    store().change(lambda s: s.update(body.model_dump(exclude_none=True)))
    return state(session)


@router.post("/switch")
def switch(body: Switch, session: str = Depends(token)) -> dict[str, Any]:
    """Allows or forbids one effect or sound in the chat."""
    name = plain(body.name)
    if not twitch_bot.find(name, twitch_bot.sound_list()):
        raise HTTPException(404, "Das gibt es nicht.")
    store().change(lambda s: s.update(off=sorted(set(s["off"]) - {name} if body.on else set(s["off"]) | {name})))
    return state(session)


@router.post("/commands")
def save_command(body: Command, session: str = Depends(token)) -> dict[str, Any]:
    try:
        store().change(lambda s: put_command(s, body.name, body.text, twitch_bot.taken(twitch_bot.sound_list()), body.old))
    except ValueError as error:
        raise HTTPException(400, str(error))
    return state(session)


@router.delete("/commands/{name}")
def delete_command(name: str, session: str = Depends(token)) -> dict[str, Any]:
    store().change(lambda s: s["commands"].pop(plain(name), None))
    return state(session)


@router.post("/fire", dependencies=[Depends(token)])
def fire(body: Fire, request: Request) -> dict[str, bool]:
    ratelimit.hit(request, "bot-fire", 60, 60)
    name = plain(body.name)
    found = ("stop", 10, None) if name == "stopp" else twitch_bot.find(name, twitch_bot.sound_list())
    if not found:
        raise HTTPException(404, "Das gibt es nicht.")
    stream_control.add_event(found[0], found[1], sound=found[2])
    return {"ok": True}
