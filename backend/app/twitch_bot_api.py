"""API for the bot's control program (tools/bot-program, page frontend/public/bot).

Sign-in is "with Twitch" through a device code: the program never sees a password, and only the
channel itself and the bot account get in.
"""
from __future__ import annotations

import base64
import json
import re
import secrets
import time
from threading import Lock
from typing import Annotated, Any, Literal

import requests
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from . import ratelimit, stream_control, twitch_bot
from .twitch_bot_client import AUTH, CLIENT_ID, DEVICE_GRANT, SCOPES, TIMEOUT, NotReady, Twitch, save_login
from .twitch_bot_spotify import REDIRECT, SongProblem, Spotify, authorize_url
from .twitch_bot_extras import add_quote, clean_domain, clean_login, count, drop_quote, put_counter, put_timer
from .twitch_bot_ads import ad_now
from .twitch_bot_cinema import LONGEST as CINEMA_LONGEST, cinema_hide, cinema_next, cinema_on_stream, cinema_start, cinema_stop
from .twitch_bot_birthday import birthday_overview, cake_on_stream, cake_test
from .twitch_bot_chaos import CAMERA, chaos_start, chaos_state
from .twitch_bot_donations import DonationProblem, clean_token, donations_state, try_token
from .twitch_bot_escalation import escalate, escalation_reset, escalation_state, escalation_test
from .twitch_bot_giant import giant_busy, giant_start
from .twitch_bot_marelle import marelle_start
from .twitch_bot_of import of_start
from .twitch_bot_raid import raid_busy, raid_start
from .twitch_bot_clock import LONGEST as CLOCK_LONGEST, clock_add, clock_on_stream, clock_pause, clock_start, clock_stop
from .twitch_bot_credits import credits_prepare
from .twitch_bot_discord import DiscordProblem, connect as connect_to_discord, disconnect as leave_discord, discord_overview, genuine, interact, places, send_paper, start_vote, stop_vote, test_post
from .twitch_bot_discord_web import call as call_discord
from .twitch_bot_rewards import SHIELDS
from .twitch_bot_roles import sync_roles
from .twitch_bot_trips import trip_test
from .twitch_bot_vote import vote_show
from .twitch_bot_tts import MAX_CHARS, TtsProblem, speak
from .twitch_bot_video import VideoProblem, share
from .twitch_bot_party import LONGEST, SHORTEST, party_left, party_start, party_stop
from .twitch_bot_flock import FIRE, add_show, asleep, bus, call_police, flock_on_stream, fox_start, good_morning, good_night, send_hunter, ufo, zilla_start
from .twitch_bot_hats import NoEntry, buy, launch, overview as hats_overview, save_panel, shop, viewer, wear
from .twitch_bot_quiet import put_question, talk_open, talk_start
from .twitch_bot_recap import recap_add, recap_drop, recap_overview
from .twitch_bot_show import goal_reset, raffle_draw, raffle_start, raffle_stop
from .twitch_bot_shots import folder as shot_folder, retitle, try_out
from .twitch_bot_stats import Stats
from .twitch_bot_store import Store, plain, put_command

router = APIRouter(prefix="/api/bot", tags=["bot"])
Corner = Literal["oben-links", "oben-rechts", "unten-links", "unten-rechts"]
Who = Literal["alle", "follower", "subs", "vips", "mods"]
ALIVE = 45   # seconds without a sign of life until the bot counts as offline
_logins: dict[str, dict[str, Any]] = {}
_spotify: dict[str, dict[str, Any]] = {}   # the same for Spotify
_lock = Lock()


def store() -> Store:
    return Store()


def may_enter(login: str) -> bool:
    s = store()
    settings = s.settings()
    return bool(login) and login.lower() in {settings["channel"].lower(), s.status().get("login", "").lower(), *settings["people"]}


def token(authorization: str | None = Header(default=None)) -> str:
    value = (authorization or "").removeprefix("Bearer ").strip()
    login = store().session(value) if value else None
    if not login or not may_enter(login):
        raise HTTPException(401, "Bitte neu anmelden.")
    return value


# ---- Sign-in ----

@router.post("/login")
def start_login(request: Request) -> dict[str, Any]:
    return start_device(request, "program")


def start_device(request: Request, purpose: str) -> dict[str, Any]:
    ratelimit.hit(request, "bot-login", 10, 600)
    scopes = SCOPES.get("bot" if purpose == "new-bot" else purpose, "")
    try:
        r = requests.post(f"{AUTH}/device", data={"client_id": CLIENT_ID, "scopes": scopes}, timeout=15)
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
        _logins[key] = {"device": device["device_code"], "end": now + device["expires_in"], "next": 0.0, "purpose": purpose, "scopes": scopes}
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
        r = requests.post(f"{AUTH}/token", timeout=15, data={
            "client_id": CLIENT_ID, "scopes": login["scopes"], "device_code": login["device"],
            "grant_type": DEVICE_GRANT})
        if not r.ok:
            return {"waiting": True}
        twitch_token = r.json()
        who = requests.get(f"{AUTH}/validate", headers={"Authorization": f"OAuth {twitch_token['access_token']}"}, timeout=15)
        who.raise_for_status()
        name = who.json()["login"]
    except (requests.RequestException, ValueError, KeyError):
        raise HTTPException(502, "Twitch antwortet gerade nicht. Bitte gleich nochmal versuchen.")
    with _lock:
        _logins.pop(key, None)
    if login["purpose"] == "new-bot":
        s = store()
        channel, old = s.settings()["channel"].lower(), s.status().get("login", "").lower()
        if name.lower() == channel:
            raise HTTPException(403, f"{name} ist der Kanal selbst. Melde dich im Browser mit dem neuen Bot-Konto an und versuche es nochmal.")
        if old and old != name.lower():   # whoever set up the bot so far keeps access to the program
            s.change(lambda x: x.update(people=sorted({*x["people"], old})))
        save_login(s, "bot", twitch_token)
        return {"connected": name}
    if login["purpose"] != "program":
        s = store()
        wanted = s.settings()["channel"] if login["purpose"] == "channel" else s.status().get("login") or name
        if name.lower() != wanted.lower():
            raise HTTPException(403, f"Im Browser war {name} angemeldet, gebraucht wird aber {wanted}. Melde dich dort um und versuche es nochmal.")
        save_login(s, login["purpose"], twitch_token)   # the bot notices this and reconnects by itself
        return {"connected": name}
    # Signing in to the program only asks Twitch who this is; that token is forgotten here.
    if not may_enter(name):
        raise HTTPException(403, f"Du bist bei Twitch als {name} angemeldet. Dieses Konto darf den Bot nicht steuern.")
    return {"token": store().open_session(name), "name": name}


@router.post("/connect/{purpose}", dependencies=[Depends(token)])
def connect(purpose: Literal["bot", "new-bot", "channel"], request: Request) -> dict[str, Any]:
    """Gives the bot new permissions, another account, or access to the channel points."""
    return start_device(request, purpose)


class SpotifyApp(BaseModel):
    client_id: str = Field(max_length=100)


@router.post("/spotify/connect", dependencies=[Depends(token)])
def connect_spotify(body: SpotifyApp, request: Request) -> dict[str, str]:
    ratelimit.hit(request, "bot-login", 10, 600)
    client_id = body.client_id.strip().lower()
    if not re.fullmatch(r"[0-9a-f]{32}", client_id):
        raise HTTPException(400, "Das ist keine Client ID. Sie hat 32 Zeichen, nur Zahlen und die Buchstaben a bis f.")
    key, verifier, now = secrets.token_urlsafe(24), secrets.token_urlsafe(64), time.monotonic()
    with _lock:
        for old in [k for k, v in _spotify.items() if v["end"] < now]:
            del _spotify[old]
        _spotify[key] = {"client_id": client_id, "verifier": verifier, "end": now + 1800}
    return {"url": authorize_url(client_id, key, verifier)}


@router.get("/spotify/callback", response_class=HTMLResponse)
def spotify_callback(request: Request, state: str = "", code: str = "") -> HTMLResponse:
    """Spotify sends the browser here after the streamer agreed. Only fixed texts are shown."""
    ratelimit.hit(request, "bot-spotify", 20, 600)
    with _lock:
        login = _spotify.pop(state, None)
    head, text = "Das hat nicht geklappt", "Bitte im Programm nochmal auf „Verbinden“ klicken."
    if login and login["end"] > time.monotonic() and code:
        try:
            Spotify(store()).connect(login["client_id"], code, login["verifier"])
            head, text = "Spotify ist verbunden 🎵", "Du kannst dieses Fenster schließen. Im Programm geht es weiter."
        except SongProblem as problem:
            text = text if str(problem) == "expired" else str(problem)
        except (requests.RequestException, ValueError, KeyError):
            text = "Spotify antwortet gerade nicht richtig. Bitte im Programm nochmal versuchen."
    return HTMLResponse(f"""<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>{head}</title><body style="display:grid;place-content:center;min-height:90vh;background:#14111f;color:#f3f0fb;font:18px system-ui;text-align:center">
<h1>{head}</h1><p>{text}</p></body></html>""", headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@router.delete("/spotify")
def disconnect_spotify(session: str = Depends(token)) -> dict[str, Any]:
    Spotify(store()).disconnect()
    return state(session)


@router.post("/logout")
def logout(session: str = Depends(token)) -> dict[str, bool]:
    store().close_session(session)
    return {"ok": True}


# ---- Control ----

class Settings(BaseModel):
    on: bool | None = None
    who: Who | None = None
    pause: int | None = Field(default=None, ge=0, le=3600)
    corner: Corner | None = None


class Switch(BaseModel):
    name: str = Field(max_length=60)
    on: bool


class Command(BaseModel):
    name: str = Field(max_length=60)
    text: str = Field(max_length=2000)
    old: str = Field(default="", max_length=60)


class Fire(BaseModel):
    name: str = Field(max_length=60)


class Ad(BaseModel):
    video: str = Field(default="", max_length=32)   # empty: end the running one


class Counter(BaseModel):
    label: str = Field(max_length=60)
    emoji: str = Field(default="", max_length=8)
    old: str = Field(default="", max_length=60)


class CounterChange(BaseModel):
    add: int = Field(default=0, ge=-1000, le=1000)
    value: int | None = Field(default=None, ge=0, le=999_999)
    show: bool | None = None


class Quote(BaseModel):
    text: str = Field(max_length=2000)


class Timer(BaseModel):
    id: str = Field(default="", max_length=20)
    text: str = Field(max_length=2000)
    minutes: int = Field(ge=1, le=240)
    on: bool = True


class Welcome(BaseModel):
    on: bool
    text: str = Field(min_length=1, max_length=400)
    action: str = Field(default="", max_length=60)


class Entrance(BaseModel):
    login: str = Field(max_length=100)
    action: str = Field(max_length=60)


class Guard(BaseModel):
    links: bool
    spam: bool
    allowed: list[str] = Field(max_length=50)


class Songs(BaseModel):
    on: bool
    who: Who
    pause: int = Field(ge=0, le=3600)
    show: bool | None = None
    corner: Corner | None = None


class Goal(BaseModel):
    on: bool
    target: int = Field(ge=10, le=100_000)
    label: str = Field(max_length=200)
    action: str = Field(max_length=60)
    place: Literal["oben", "unten"]


class Sizes(BaseModel):
    """Percent. The upper limits keep everything on the screen (sliders in frontend/public/bot/sizes.js)."""
    counters: int = Field(ge=50, le=250)
    song: int = Field(ge=50, le=200)
    goal: int = Field(ge=50, le=200)
    raffle: int = Field(ge=50, le=200)
    draw: int = Field(ge=50, le=150)
    video: int = Field(ge=50, le=150)
    words: int = Field(ge=50, le=120)
    effects: int = Field(ge=50, le=250)
    combo: int = Field(default=100, ge=50, le=150)
    flock: int = Field(default=100, ge=50, le=200)
    clock: int = Field(default=100, ge=50, le=250)
    escalation: int = Field(default=100, ge=50, le=160)


class ComboRules(BaseModel):
    on: bool
    start: int = Field(ge=3, le=50)


class FlockRules(BaseModel):
    on: bool
    max: int = Field(ge=5, le=40)
    sleep: int = Field(ge=1, le=60)
    fox: bool
    fox_minutes: int = Field(ge=5, le=120)
    timeout: bool
    police: bool = True
    snipe_pause: int = Field(default=60, ge=0, le=3600)   # seconds from one !snipe to the next, for everybody together
    nuke: bool = True
    shield: bool = True   # rewards that protect from the fox or the UFO
    nuke_pause: int = Field(default=10, ge=0, le=600)   # minutes from one !nuklear to the next, for everybody together
    drink: bool = True   # "!trinken"
    drink_pause: int = Field(default=5, ge=0, le=600)   # seconds per person from one shot to the next
    drink_fast: int = Field(default=30, ge=5, le=600)   # a shot sooner than this after the one before counts as too fast
    train_pause: int = Field(default=10, ge=0, le=600)   # minutes from one train to the next, for everybody together
    grill: bool = True   # "!grillen" and "!wurst"
    grill_pause: int = Field(default=10, ge=0, le=600)   # minutes from the end of one grill to the next
    grill_fire: int = Field(default=5, ge=2, le=50)   # so many "!grillen" while it burns, and it is on fire
    friends: bool = True   # friendship between people, "!freunde"
    star: bool = True   # a new sub is carried through the picture
    funeral: bool = True   # for a chicken that was shot
    bits: bool = True      # it rains grain
    karaoke: bool = True   # whoever wished for the song sings it
    ufo: bool = True
    ufo_minutes: int = Field(default=30, ge=5, le=120)
    zilla: bool = True   # the big fight (twitch_bot_zilla.py)
    zilla_minutes: int = Field(default=90, ge=15, le=600)
    zilla_seconds: int = Field(default=9, ge=5, le=20)   # to write "!ducken" or "!springen" in the first round
    zilla_music: int = Field(default=60, ge=0, le=100)   # how loud, 0 is off


class HatRules(BaseModel):
    on: bool
    message: int = Field(ge=1, le=100)
    bits: int = Field(ge=0, le=1000)   # for 100 bits
    sub: int = Field(ge=0, le=5000)
    secret: bool
    minutes: int = Field(ge=15, le=600)


class HatPanel(BaseModel):
    secret: str = Field(max_length=200)


class OnOff(BaseModel):
    on: bool


class RaidRules(BaseModel):
    on: bool
    volume: int = Field(ge=0, le=100)


class QuietRules(BaseModel):
    on: bool
    minutes: int = Field(ge=1, le=60)   # without a message until the bot asks something
    polls: bool
    builtin: bool   # the ready-made questions as well, not only the own ones


class Question(BaseModel):
    text: str = Field(max_length=120)
    one: str = Field(default="", max_length=30)
    two: str = Field(default="", max_length=30)


class Note(BaseModel):
    text: str = Field(min_length=1, max_length=160)


class DiscordToken(BaseModel):
    token: str = Field(max_length=200)


class DiscordRules(BaseModel):
    announce: bool
    report: bool   # what happened, once the stream is over
    guild: str = Field(pattern=r"^([0-9]{15,22})?$")
    channel: str = Field(pattern=r"^([0-9]{15,22})?$")
    place: str = Field(max_length=220)
    ping: str = Field(pattern=r"^(here|everyone|[0-9]{15,22})?$")
    trips: bool = True
    cards: bool = True
    roles: bool = False
    paper: bool = False
    friends: bool = True   # new best friends and arch enemies are posted
    crop: list[float] = Field(default=[0, 0, 18.3, 22.2], min_length=4, max_length=4)   # where the camera is: left, top, width, height in percent
    game: str = Field(default="", pattern=r"^([0-9]{15,22})?$")   # the only channel for the card game, "" = everywhere
    game_place: str = Field(default="", max_length=220)


class CardCrop(BaseModel):
    crop: list[float] = Field(min_length=4, max_length=4)


class CardTitle(BaseModel):
    title: str = Field(min_length=1, max_length=40)


class GameVote(BaseModel):
    games: list[Annotated[str, Field(max_length=60)]] = Field(max_length=5)
    ping: bool = False


class FlockTest(BaseModel):
    what: Literal["fox", "bus", "police", "snipe", "ion", "ufo", "wedding", "star", "affair", "revenge", "funeral", "bits", "egg", "karaoke", "nuke", "train", "grill", "swat", "zilla"]


class CinemaRules(BaseModel):
    minutes: int = Field(ge=0, le=CINEMA_LONGEST)   # 0: until stopped
    mute: bool


class CinemaStep(BaseModel):
    do: Literal["start", "stop", "next", "hide"]


class Clock(BaseModel):
    mode: Literal["down", "up"]
    seconds: int = Field(ge=1, le=CLOCK_LONGEST)
    label: str = Field(default="", max_length=40)
    place: Literal["oben-links", "oben-rechts", "unten-links", "unten-rechts", "mitte"]
    action: str = Field(default="", max_length=60)


class ClockStep(BaseModel):
    do: Literal["start", "pause", "resume", "stop", "add"]
    seconds: int = Field(default=0, ge=-CLOCK_LONGEST, le=CLOCK_LONGEST)


class CreditsRules(BaseModel):
    ending: str = Field(max_length=120)
    speed: Literal["langsam", "normal", "schnell"]


class Party(BaseModel):
    who: Who
    seconds: int = Field(ge=SHORTEST, le=LONGEST)
    volume: int = Field(ge=30, le=100)
    filter: Literal["aus", "leicht", "mittel", "stark"]
    parts: list[Literal["ball", "beams", "sparkles", "blink", "laser", "fog", "confetti", "balloons", "word", "chickens", "music"]] = Field(
        default=["ball", "beams", "sparkles", "word", "chickens", "music"], max_length=11)
    palette: Literal["bunt", "pink", "blau", "gold", "neon"] = "bunt"
    tempo: Literal["ruhig", "normal", "wild"] = "normal"


class PartyStep(BaseModel):
    on: bool


class RaffleStep(BaseModel):
    do: Literal["start", "draw", "stop"]
    prize: str = Field(default="", max_length=200)


class RaffleRules(BaseModel):
    who: Who


class Tts(BaseModel):
    on: bool
    who: Who
    voice: Literal["kerstin", "thorsten"]
    volume: int = Field(ge=10, le=100)
    blocked: list[Annotated[str, Field(max_length=40)]] = Field(max_length=200)


class Video(BaseModel):
    on: bool
    seconds: Literal[15, 30, 60]
    volume: int = Field(ge=5, le=100)
    small: bool


class Fx(BaseModel):
    chat: bool
    points: bool


class Pause(BaseModel):
    name: str = Field(max_length=60)
    seconds: Literal[0, 60, 120, 300, 600, 1800]


class SwitchAll(BaseModel):
    kind: Literal["effects", "sounds"]
    on: bool


class StatRules(BaseModel):
    summary: bool


class Say(BaseModel):
    text: str = Field(max_length=500)


class Chaos(BaseModel):
    what: Literal["theft", "crash", "button", "pinball", "clean", "popups", "zombies", "quake"]


class MarelleRules(BaseModel):
    on: bool
    pause: Literal[30, 120, 300, 900]
    x: int = Field(ge=5, le=95)
    y: int = Field(ge=5, le=95)
    size: Literal[35, 50, 70]


class OfRules(BaseModel):
    on: bool
    pause: Literal[60, 300, 900, 1800]
    timeout: bool


class EscalationRules(BaseModel):
    on: bool
    full: Literal[1000, 2500, 5000, 10000, 20000]
    sub: int = Field(ge=0, le=5000)
    cool: Literal[0, 5, 10, 20]
    side: Literal["links", "rechts"]
    always: bool
    volume: int = Field(default=80, ge=0, le=100)


class EscalationTest(BaseModel):
    level: int = Field(ge=1, le=10)


class Donation(BaseModel):
    name: str = Field(min_length=1, max_length=25)
    euros: float = Field(gt=0, le=10_000, allow_inf_nan=False)


class DonationToken(BaseModel):
    token: str = Field(max_length=2500)


class Reward(BaseModel):
    title: str = Field(min_length=1, max_length=45)
    cost: int = Field(ge=1, le=1_000_000)
    action: str = Field(max_length=60)


def state(session: str) -> dict[str, Any]:
    s = store()
    settings, status = s.settings(), s.status()
    fresh = lambda x: bool(x.get("connected")) and time.time() - x.get("at", 0) < ALIVE
    alive, points = fresh(status), s.get("points")
    spotify = Spotify(s).saved()
    raffle = s.get("raffle")
    missing = set(SCOPES["bot"].split()) - {TIMEOUT} - set(status.get("scopes", []))
    return {
        "me": s.session(session), "channel": settings["channel"], "bot": status.get("login", ""),
        "connected": alive, "reason": "" if alive else status.get("reason") or "Der Bot ist gerade nicht erreichbar.",
        "on": settings["on"], "who": settings["who"], "pause": settings["pause"], "off": settings["off"],
        "commands": [{"name": k, "text": v} for k, v in sorted(settings["commands"].items())],
        "effects": [{"name": plain(word), "label": word, "emoji": e[2]} for word, e in twitch_bot.EFFECTS.items()],
        "sounds": [{"name": plain(x["label"]), "label": x["label"], "emoji": x["emoji"], "dur": x["dur"]} for x in twitch_bot.sound_list()],
        "counters": [{"name": k, **v} for k, v in settings["counters"].items()], "corner": settings["corner"],
        "quotes": settings["quotes"][::-1], "timers": settings["timers"], "welcome": settings["welcome"],
        "entrances": [{"login": k, "action": v} for k, v in sorted(settings["entrances"].items())],
        "guard": settings["guard"], "guardProblem": s.get("guard_problem").get("text", ""), "needsRights": bool(missing),
        "rewards": [{"id": k, **v} for k, v in settings["rewards"].items() if not v.get("auto")],
        "points": {"connected": fresh(points), "reason": points.get("reason", "")},
        "songs": {**settings["songs"], "connected": bool(spotify.get("refresh_token")), "account": spotify.get("account", ""),
                  "since": spotify.get("since", 0), "clientId": spotify.get("client_id", ""), "redirect": REDIRECT,
                  "seesQueue": "user-read-playback-state" in spotify.get("scope", "")},
        "sizes": settings["sizes"],
        "combo": {**settings["combo"], "best": s.get("combo_best")},
        "flock": {**settings["flock"], "night": asleep(s.get("flock"), time.time()), "birds": len((flock_on_stream(s.get("flock"), settings["flock"], time.time()) or {"birds": []})["birds"]),
                  "canTimeout": TIMEOUT in status.get("scopes", []), "problem": s.get("flock_problem").get("text", "")},
        "hats": {**settings["hats"], **hats_overview(s)},
        "birthdays": {**settings["birthdays"], **birthday_overview(s, time.time()), "cake": bool(s.get("cake").get("queue") or cake_on_stream(s.get("cake"), time.time()))},
        "recap": {**settings["recap"], **recap_overview(s)}, "raid": {**settings["raid"], "busy": raid_busy(s, time.time())}, "marelle": {**settings["marelle"], "busy": chaos_state(s, time.time())["now"] == "marelle"}, "of": {**settings["of"], "busy": chaos_state(s, time.time())["now"] == "of"}, "giant": {"busy": giant_busy(s, time.time())}, "chaos": chaos_state(s, time.time()),
        "escalation": {**settings["escalation"], **escalation_state(s, settings["escalation"], time.time()), "donations": donations_state(s)}, "quiet": {**settings["quiet"], "asking": talk_open(s.get("talk"), time.time())},
        "discord": {**settings["discord"], **discord_overview(s)},
        "party": {**settings["party"], "left": max(0, round(party_left(s))), "problem": s.get("party").get("problem", "")},
        "goal": {**settings["goal"], "n": s.get("goal").get("n", 0)},
        "raffle": {**settings["raffle"], "id": raffle.get("id", ""), "open": bool(raffle.get("open")), "prize": raffle.get("prize", ""),
                   "names": list(raffle.get("entries", {}).values()), "winner": raffle.get("winner", "")},
        "stats": settings["stats"], "tts": settings["tts"], "video": settings["video"],
        "fx": {**settings["fx"], "problem": s.get("fx_points").get("problem", ""),
               "shown": sum(1 for r in settings["rewards"].values() if r.get("auto") and r["action"] not in SHIELDS)},
        "ad": ad_now(s), "ads": [{"id": k, "label": v, "seconds": stream_control.LENGTHS[k]} for k, v in stream_control.VIDEOS.items()],
        "cinema": {**settings["cinema"], "hidden": [{"id": k, "title": v} for k, v in settings["cinema"]["hidden"].items()],
                   "run": cinema_on_stream(s.get("cinema")), "problem": s.get("cinema").get("problem", "")},
        "clock": {**settings["clock"], "run": clock_on_stream(s.get("clock"), settings["clock"], time.time())}, "credits": settings["credits"],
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


@router.post("/switch-all")
def switch_all(body: SwitchAll, session: str = Depends(token)) -> dict[str, Any]:
    names = set(twitch_bot.WORDS) if body.kind == "effects" else {plain(x["label"]) for x in twitch_bot.sound_list()}
    store().change(lambda s: s.update(off=sorted(set(s["off"]) - names if body.on else set(s["off"]) | names)))
    return state(session)


@router.put("/fx")
def save_fx(body: Fx, session: str = Depends(token)) -> dict[str, Any]:
    """How viewers fire effects and sounds. The bot then adds or removes the rewards on Twitch."""
    return edit(session, lambda s: s["fx"].update(body.model_dump()))


@router.post("/cooldown")
def save_cooldown(body: Pause, session: str = Depends(token)) -> dict[str, Any]:
    name = known_action(body.name)
    return edit(session, lambda s: s["fx"]["cooldowns"].update({name: body.seconds}))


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
    stats = Stats(store())
    twitch_bot.count_event(stats, found[0], found[2], twitch_bot.sound_list())
    stats.flush()
    return {"ok": True}


@router.post("/ad")
def play_ad(body: Ad, request: Request, session: str = Depends(token)) -> dict[str, Any]:
    ratelimit.hit(request, "bot-ad", 20, 60)
    if body.video and body.video not in stream_control.VIDEOS:
        raise HTTPException(404, "Dieses Video gibt es nicht.")
    if body.video:
        stream_control.add_event("ad", 10, video=body.video)
    else:
        stream_control.add_event("ad-stop", 10)
    return state(session)


# ---- Statistics ----

@router.get("/stats", dependencies=[Depends(token)])
def get_stats(span: Literal["stream", "7", "30", "all"] = "stream", stream: str = Query(default="", max_length=40)) -> dict[str, Any]:
    return Stats(store()).overview(span, stream)


@router.put("/stats")
def save_stats(body: StatRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s.update(stats=body.model_dump()))


# ---- Extras ----

def edit(session: str, change: Any) -> dict[str, Any]:
    try:
        store().change(change)
    except ValueError as error:
        raise HTTPException(400, str(error))
    return state(session)


def known_action(name: str) -> str:
    name = plain(name)
    if not twitch_bot.find(name, twitch_bot.sound_list()):
        raise HTTPException(400, "Bitte einen Effekt oder Sound auswählen.")
    return name


@router.post("/counters")
def save_counter(body: Counter, session: str = Depends(token)) -> dict[str, Any]:
    names = twitch_bot.taken(twitch_bot.sound_list())
    return edit(session, lambda s: put_counter(s, body.label, body.emoji, names, body.old))


@router.patch("/counters/{name}")
def change_counter(name: str, body: CounterChange, session: str = Depends(token)) -> dict[str, Any]:
    def change(s: dict[str, Any]) -> None:
        if name not in s["counters"]:
            raise ValueError("Diesen Zähler gibt es nicht mehr.")
        if body.show is not None:
            s["counters"][name]["show"] = body.show
        count(s, name, body.add, body.value)
    return edit(session, change)


@router.delete("/counters/{name}")
def delete_counter(name: str, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["counters"].pop(name, None))


@router.post("/quotes")
def save_quote(body: Quote, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: add_quote(s, body.text))


@router.delete("/quotes/{number}")
def delete_quote(number: int, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: drop_quote(s, number))


@router.post("/timers")
def save_timer(body: Timer, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: put_timer(s, body.text, body.minutes, body.on, body.id))


@router.delete("/timers/{timer}")
def delete_timer(timer: str, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s.update(timers=[t for t in s["timers"] if t["id"] != timer]))


@router.put("/welcome")
def save_welcome(body: Welcome, session: str = Depends(token)) -> dict[str, Any]:
    action = known_action(body.action) if body.action else ""
    return edit(session, lambda s: s.update(welcome={"on": body.on, "text": " ".join(body.text.split()) or "Willkommen, {name}!", "action": action}))


@router.put("/entrances")
def save_entrance(body: Entrance, session: str = Depends(token)) -> dict[str, Any]:
    action = known_action(body.action)

    def change(s: dict[str, Any]) -> None:
        if len(s["entrances"]) >= 200:
            raise ValueError("Mehr als 200 Auftritte gehen nicht.")
        s["entrances"][clean_login(body.login)] = action
    return edit(session, change)


@router.delete("/entrances/{login}")
def delete_entrance(login: str, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["entrances"].pop(login, None))


@router.put("/guard")
def save_guard(body: Guard, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s.update(guard={
        "links": body.links, "spam": body.spam, "allowed": sorted({clean_domain(d) for d in body.allowed if d.strip()})}))


@router.put("/songs")
def save_songs(body: Songs, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["songs"].update(body.model_dump(exclude_none=True)))


@router.put("/sizes")
def save_sizes(body: Sizes, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["sizes"].update(body.model_dump()))


@router.put("/combo")
def save_combo(body: ComboRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["combo"].update(body.model_dump()))


@router.post("/combo/reset")
def reset_combo(session: str = Depends(token)) -> dict[str, Any]:
    store().set("combo_best", {})
    return state(session)


@router.put("/flock")
def save_flock(body: FlockRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["flock"].update(body.model_dump()))


@router.put("/hats")
def save_hats(body: HatRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["hats"].update(body.model_dump()))


@router.put("/hats/panel")
def connect_hat_panel(body: HatPanel, session: str = Depends(token)) -> dict[str, Any]:
    try:
        save_panel(store(), body.secret)
    except ValueError as error:
        raise HTTPException(400, str(error))
    return state(session)


@router.post("/hats/fly")
def fly_hat(session: str = Depends(token)) -> dict[str, Any]:
    settings = store().settings()
    if not settings["flock"]["on"] or not settings["hats"]["on"]:
        raise HTTPException(409, "Schalte zuerst die Hühner und den Hut-Laden ein.")
    if ad_now(store()) or cinema_on_stream(store().get("cinema")):
        raise HTTPException(409, "Gerade läuft Werbung oder das Clip-Kino, da sieht niemand den Hut.")
    if not launch(store(), time.time(), told=False):
        raise HTTPException(409, "Es fliegt gerade schon ein Hut.")
    return state(session)


@router.post("/panel")
async def hat_panel(request: Request, response: Response) -> dict[str, Any]:
    """The shop below the stream. It runs on a Twitch address and proves with Twitch's signature who is asking.
    Sent as plain text, so the browser does not have to ask for permission first."""
    response.headers.update({"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"})
    try:
        ratelimit.hit(request, "hat-panel", 60, 60)
    except HTTPException as error:
        return {"error": str(error.detail)}
    raw = await request.body()
    try:
        body = json.loads(raw) if len(raw) < 5000 else None
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return {"error": "Bitte lade die Seite neu."}
    return await run_in_threadpool(serve_panel, body)


def serve_panel(body: dict[str, Any]) -> dict[str, Any]:
    s = store()
    try:
        user = viewer(s, str(body.get("token", "")))
    except NoEntry as error:
        return {"error": str(error)}
    settings, do, problem = s.settings(), body.get("do"), ""
    if not settings["hats"]["on"] or not settings["flock"]["on"]:
        return {"error": "Der Hut-Laden hat gerade geschlossen."}
    if do in ("buy", "wear"):
        problem = (buy if do == "buy" else wear)(s, user, str(body.get("hat", ""))) if user else "Verbinde dich zuerst mit Twitch."
    return {**shop(s, user), "problem": problem}


@router.post("/flock/test")
def test_flock(body: FlockTest, session: str = Depends(token)) -> dict[str, Any]:
    """A real fox or UFO, a bus without a raid, or a scene with chickens that belong to nobody."""
    rules = store().settings()["flock"]
    if not rules["on"]:
        raise HTTPException(400, "Schalte die Hühner zuerst ein.")
    if body.what == "bus":
        bus(store(), "Testkanal", 12)
    elif body.what == "snipe":
        store().edit("flock", lambda flock: send_hunter(flock, "Testjäger", "Testhuhn", time.time()))
    elif body.what == "ion":
        store().edit("flock", lambda flock: send_hunter(flock, "Testjäger", "Testmod", time.time(), shield=True))
    elif body.what == "police":
        store().edit("flock", lambda flock: call_police(flock, "Testhuhn", time.time()))
    elif body.what == "grill":   # two guests come for a sausage, then it burns
        def test_grill(flock: dict[str, Any]) -> None:
            now = time.time()
            flock["grill"] = {"id": secrets.token_hex(4), "user": "", "name": "Testhuhn", "at": now, "until": now + 14 + FIRE, "heat": 4, "poked": {}, "eaters": {"a": "Testhenne", "b": "Testhahn"}, "fire": now + 14}
        store().edit("flock", test_grill)
    elif body.what in ("egg", "karaoke"):
        store().edit("flock", lambda flock: flock.update(demo={"what": body.what, "at": time.time(), "id": secrets.token_hex(4)}))
    elif body.what == "zilla":
        if not zilla_start(store(), rules, time.time(), force=True):
            raise HTTPException(400, "Es ist gerade schon viel los. Versuch es gleich noch einmal.")
    elif body.what == "ufo":
        if not ufo(store(), rules, time.time()):
            raise HTTPException(400, "Es ist gerade schon viel los, oder alle Hühner sind vor dem UFO geschützt.")
    elif body.what in ("wedding", "star", "affair", "revenge", "funeral", "bits", "nuke", "train", "swat"):
        more = {"star": {"name": "Testsub", "text": "ist jetzt Sub!"}, "funeral": {"name": "Testhuhn"}, "nuke": {"name": "Testhuhn"}, "train": {"name": "Testhuhn"}, "swat": {"name": "Testhuhn", "kid": "Testküken"}, "bits": {"name": "Testfan", "bits": 500},
                "wedding": {"names": ["Testhuhn", "Testhenne"]}}.get(body.what, {"names": ["Testhuhn", "Testhenne", "Testhahn"]})
        if not store().edit("flock", lambda flock: add_show(flock, body.what, time.time(), [], **more)):
            raise HTTPException(400, "Es ist gerade schon viel los. Versuch es gleich noch einmal.")
    elif not fox_start(store(), rules, time.time(), told=False):
        raise HTTPException(400, "Es ist gerade schon ein Fuchs da.")
    return state(session)


@router.post("/flock/night")
def send_to_bed(body: PartyStep, session: str = Depends(token)) -> dict[str, Any]:
    if not store().settings()["flock"]["on"]:
        raise HTTPException(400, "Schalte die Hühner zuerst ein.")
    if body.on:
        good_night(store(), time.time())
    else:
        good_morning(store())
    return state(session)


def nothing_in_front() -> None:
    if ad_now(store()) or cinema_on_stream(store().get("cinema")):
        raise HTTPException(409, "Gerade läuft Werbung oder das Clip-Kino. Versuch es danach noch einmal.")


@router.put("/birthdays")
def save_birthdays(body: OnOff, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["birthdays"].update(on=body.on))


@router.post("/birthdays/test")
def test_cake(session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    cake_test(store(), store().settings()["channel"] or "Testhuhn", time.time())
    return state(session)


@router.put("/raid")
def save_raid(body: RaidRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["raid"].update(on=body.on, volume=body.volume))


@router.post("/raid/test")
def test_raid(session: str = Depends(token)) -> dict[str, Any]:
    """A raid show with the channel's own name, as if 42 people came; without the bus."""
    nothing_in_front()
    raid_start(store(), store().settings()["channel"] or "Testraider", 42, "", time.time())
    return state(session)


@router.post("/giant")
def show_giant(session: str = Depends(token)) -> dict[str, Any]:
    """The facecam fills the picture and turns around twice."""
    nothing_in_front()
    if chaos_state(store(), time.time())["now"] in CAMERA:
        raise HTTPException(409, "Die Facecam ist gerade unterwegs. Gleich geht es wieder.")
    if not giant_start(store(), time.time()):
        raise HTTPException(409, "Marelle ist gerade schon riesig. Gleich geht es wieder.")
    return state(session)


@router.put("/marelle")
def save_marelle(body: MarelleRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["marelle"].update(body.model_dump()))


@router.post("/marelle/test")
def test_marelle(session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    if marelle_start(store(), store().settings()["channel"] or "Testhuhn", force=True):
        raise HTTPException(409, "Gerade läuft schon etwas anderes im Stream. Gleich geht es wieder.")
    return state(session)


@router.put("/of")
def save_of(body: OfRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["of"].update(body.model_dump()))


@router.post("/of/test")
def test_of(session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    if of_start(store(), "Testhuhn", "", time.time(), force=True):
        raise HTTPException(409, "Gerade läuft schon etwas anderes im Stream. Gleich geht es wieder.")
    return state(session)


@router.post("/chaos")
def show_chaos(body: Chaos, session: str = Depends(token)) -> dict[str, Any]:
    """One of the shows of twitch_bot_chaos.py."""
    nothing_in_front()
    if not chaos_start(store(), body.what, time.time()):
        raise HTTPException(409, "Gerade ist schon Chaos. Gleich geht es wieder.")
    return state(session)


@router.put("/escalation")
def save_escalation(body: EscalationRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["escalation"].update(body.model_dump()))


@router.post("/escalation/test")
def test_escalation(body: EscalationTest, session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    if chaos_state(store(), time.time())["now"] or not escalation_test(store(), body.level, store().settings()["channel"] or "Testhuhn", time.time()):
        raise HTTPException(409, "Gerade läuft schon etwas. Gleich geht es wieder.")
    return state(session)


@router.post("/escalation/reset")
def reset_escalation(session: str = Depends(token)) -> dict[str, Any]:
    escalation_reset(store())
    return state(session)


@router.post("/escalation/give")
def give_escalation(body: Donation, session: str = Depends(token)) -> dict[str, Any]:
    """A donation that did not come over Streamlabs, entered by hand."""
    rules = store().settings()["escalation"]
    if not rules["on"]:
        raise HTTPException(409, "Die Eskalation ist aus.")
    points = round(body.euros * 100)
    escalate(store(), rules, body.name, points, "euro", points, time.time())
    return state(session)


@router.put("/escalation/donations")
def connect_donations(body: DonationToken, session: str = Depends(token)) -> dict[str, Any]:
    """The Socket API Token of Streamlabs; it is never sent back."""
    try:
        clean = clean_token(body.token)
        try_token(clean)
    except DonationProblem as problem:
        raise HTTPException(400, str(problem)) from problem
    store().set("donations", {"token": clean})
    store().set("donations_line", {})
    return state(session)


@router.delete("/escalation/donations")
def disconnect_donations(session: str = Depends(token)) -> dict[str, Any]:
    store().set("donations", {})
    store().set("donations_line", {})
    return state(session)


@router.put("/recap")
def save_recap(body: OnOff, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["recap"].update(on=body.on))


@router.post("/recap/notes")
def add_note(body: Note, session: str = Depends(token)) -> dict[str, Any]:
    if not body.text.strip():
        raise HTTPException(400, "Die Notiz ist leer.")
    if not recap_add(store(), body.text, note=True):
        raise HTTPException(409, "Notizen gehen nur, während der Stream läuft.")
    return state(session)


@router.delete("/recap/notes/{item}")
def delete_note(item: str, session: str = Depends(token)) -> dict[str, Any]:
    recap_drop(store(), item)
    return state(session)


@router.put("/quiet")
def save_quiet(body: QuietRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["quiet"].update(body.model_dump()))


@router.post("/quiet/questions")
def add_question(body: Question, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: put_question(s["quiet"], body.text, body.one, body.two))


@router.delete("/quiet/questions/{question}")
def delete_question(question: str, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["quiet"].update(own=[q for q in s["quiet"]["own"] if q["id"] != question]))


@router.post("/quiet/ask")
def ask_now(session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    if not talk_start(store(), store().settings()["quiet"], time.time()):
        raise HTTPException(409, "Gerade läuft schon eine Frage.")
    return state(session)


def ask_discord(what: Any, *args: Any) -> Any:
    try:
        return what(store(), *args)
    except DiscordProblem as problem:
        raise HTTPException(400, str(problem))


@router.put("/discord/token")
def connect_discord(body: DiscordToken, request: Request, session: str = Depends(token)) -> dict[str, Any]:
    ratelimit.hit(request, "bot-discord", 10, 600)
    ask_discord(connect_to_discord, body.token)
    return state(session)


@router.delete("/discord")
def disconnect_discord(session: str = Depends(token)) -> dict[str, Any]:
    leave_discord(store())
    return state(session)


@router.get("/discord/places", dependencies=[Depends(token)])
def discord_places() -> list[dict[str, Any]]:
    return ask_discord(places)


@router.put("/discord")
def save_discord(body: DiscordRules, session: str = Depends(token)) -> dict[str, Any]:
    if (body.announce or body.paper or body.roles) and not body.channel:
        raise HTTPException(400, "Wähle zuerst einen Kanal aus.")
    before = store().settings()["discord"]
    if body.roles and (not before["roles"] or before["guild"] != body.guild):   # says at once if the bot is not allowed to
        store().change(lambda s: s["discord"].update(body.model_dump(exclude={"roles"}), roles=False))
        ask_discord(lambda s: sync_roles(s, call_discord, time.time()))
    return edit(session, lambda s: s["discord"].update(body.model_dump()))


@router.post("/discord/vote")
def start_game_vote(body: GameVote, request: Request, session: str = Depends(token)) -> dict[str, Any]:
    ratelimit.hit(request, "bot-discord-vote", 10, 600)
    ask_discord(start_vote, body.games, body.ping)
    return state(session)


@router.delete("/discord/vote")
def stop_game_vote(session: str = Depends(token)) -> dict[str, Any]:
    ask_discord(stop_vote)
    return state(session)


@router.post("/discord/vote/show")
def show_game_vote(session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    ask_discord(vote_show, time.time())
    return state(session)


@router.post("/discord/paper")
def send_paper_now(request: Request, session: str = Depends(token)) -> dict[str, Any]:
    ratelimit.hit(request, "bot-discord-test", 5, 60)
    ask_discord(send_paper)
    return state(session)


@router.get("/karten/{name}.jpg")
def card_picture(name: str) -> Response:
    """A card for Discord. The names are random, so nobody can guess the cards of a stream before the packs."""
    if not re.fullmatch(r"[0-9a-f]{16}", name):
        raise HTTPException(404)
    path = shot_folder(store()) / f"{name}.jpg"
    if not path.is_file():
        raise HTTPException(404)
    return Response(path.read_bytes(), media_type="image/jpeg", headers={"Cache-Control": "public, max-age=31536000, immutable"})


@router.post("/discord/cards/test")
def try_card(body: CardCrop, request: Request, session: str = Depends(token)) -> dict[str, Any]:
    """Cuts the camera out of the stream right now, as the bot would, and makes a card of it."""
    ratelimit.hit(request, "bot-card-test", 20, 600)
    try:
        face, card = try_out(store(), [max(0.0, min(100.0, v)) for v in body.crop])
    except (ValueError, requests.RequestException, OSError) as problem:
        raise HTTPException(400, str(problem) if isinstance(problem, ValueError) else "Twitch hat gerade kein Bild vom Stream geschickt.")
    return {"face": "data:image/jpeg;base64," + base64.b64encode(face).decode(), "card": "data:image/jpeg;base64," + base64.b64encode(card).decode()}


@router.put("/discord/cards/{card}")
def rename_card(card: str, body: CardTitle, session: str = Depends(token)) -> dict[str, Any]:
    if not retitle(store(), card, body.title):
        raise HTTPException(404, "Diese Karte gibt es nicht mehr.")
    return state(session)


@router.post("/discord/trip")
def show_trip_now(session: str = Depends(token)) -> dict[str, Any]:
    nothing_in_front()
    trip_test(store(), store().settings()["channel"], time.time())
    return state(session)


@router.post("/discord/test")
def test_discord(request: Request, session: str = Depends(token)) -> dict[str, Any]:
    ratelimit.hit(request, "bot-discord-test", 5, 60)
    ask_discord(test_post)
    return state(session)


@router.post("/discord/interactions")
async def discord_interactions(request: Request) -> dict[str, Any]:
    """Commands from Discord, signed with the key of the app."""
    raw, head = await request.body(), request.headers
    if len(raw) > 100_000 or not await run_in_threadpool(genuine, store(), head.get("x-signature-ed25519", ""), head.get("x-signature-timestamp", ""), raw):
        raise HTTPException(401, "invalid request signature")
    return await run_in_threadpool(interact, store(), json.loads(raw))


@router.put("/cinema")
def save_cinema(body: CinemaRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["cinema"].update(body.model_dump()))


@router.post("/cinema")
def lead_cinema(body: CinemaStep, session: str = Depends(token)) -> dict[str, Any]:
    s = store()
    if body.do == "start":
        cinema_start(s, s.settings()["cinema"]["minutes"])
    else:
        {"stop": cinema_stop, "next": cinema_next, "hide": cinema_hide}[body.do](s)
    return state(session)


@router.delete("/cinema/hidden/{clip}")
def show_clip_again(clip: str, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["cinema"]["hidden"].pop(clip, None))


@router.put("/clock")
def save_clock(body: Clock, session: str = Depends(token)) -> dict[str, Any]:
    new = {**body.model_dump(), "label": " ".join(body.label.split()), "action": known_action(body.action) if body.action else ""}
    return edit(session, lambda s: s["clock"].update(new))


@router.post("/clock")
def lead_clock(body: ClockStep, session: str = Depends(token)) -> dict[str, Any]:
    s = store()
    rules = s.settings()["clock"]
    if body.do == "start":
        clock_start(s, rules["mode"], rules["seconds"], rules["label"])
    elif body.do == "stop":
        clock_stop(s)
    elif not (clock_add(s, body.seconds) if body.do == "add" else clock_pause(s, body.do == "pause")):
        raise HTTPException(400, "Der Timer läuft gerade nicht.")
    return state(session)


@router.put("/credits")
def save_credits(body: CreditsRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["credits"].update(body.model_dump()))


@router.post("/credits")
def roll_credits(body: PartyStep, request: Request, session: str = Depends(token)) -> dict[str, Any]:
    ratelimit.hit(request, "bot-credits", 20, 60)
    if body.on and not credits_prepare(store()):
        raise HTTPException(400, "Es gibt noch keine Zahlen. Der Bot muss einen Stream lang dabei gewesen sein.")
    stream_control.add_event("credits" if body.on else "credits-stop", 10)
    return state(session)


@router.put("/party")
def save_party(body: Party, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["party"].update(body.model_dump()))


@router.post("/party")
def lead_party(body: PartyStep, session: str = Depends(token)) -> dict[str, Any]:
    if body.on:
        party_start(store(), store().settings()["party"]["seconds"])
    else:
        party_stop(store())
    return state(session)


@router.put("/goal")
def save_goal(body: Goal, session: str = Depends(token)) -> dict[str, Any]:
    new = {**body.model_dump(), "label": " ".join(body.label.split())[:40] or "Gemeinsames Ziel", "action": known_action(body.action)}
    return edit(session, lambda s: s["goal"].update(new))


@router.post("/goal/reset")
def reset_goal(session: str = Depends(token)) -> dict[str, Any]:
    goal_reset(store())
    return state(session)


@router.put("/raffle")
def save_raffle(body: RaffleRules, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s["raffle"].update(body.model_dump()))


@router.post("/raffle")
def lead_raffle(body: RaffleStep, session: str = Depends(token)) -> dict[str, Any]:
    """The bot notices this within seconds and tells the chat."""
    try:
        if body.do == "start":
            raffle_start(store(), body.prize)
        elif body.do == "draw":
            raffle_draw(store())
        else:
            raffle_stop(store())
    except ValueError as problem:
        raise HTTPException(400, str(problem))
    return state(session)


@router.put("/tts")
def save_tts(body: Tts, session: str = Depends(token)) -> dict[str, Any]:
    words = sorted({w for word in body.blocked if len(w := plain(word)) >= 3})
    return edit(session, lambda s: s.update(tts={**body.model_dump(), "blocked": words}))


@router.post("/tts/say", dependencies=[Depends(token)])
def say_now(body: Say, request: Request) -> dict[str, bool]:
    ratelimit.hit(request, "bot-tts", 20, 60)
    try:
        speak(store(), body.text)
    except TtsProblem as problem:
        raise HTTPException(400, str(problem))
    return {"ok": True}


@router.put("/video")
def save_video(body: Video, session: str = Depends(token)) -> dict[str, Any]:
    return edit(session, lambda s: s.update(video=body.model_dump()))


@router.post("/video/show", dependencies=[Depends(token)])
def show_now(body: Say, request: Request) -> dict[str, bool]:
    ratelimit.hit(request, "bot-video", 20, 60)
    try:
        share(store(), body.text)
    except VideoProblem as problem:
        raise HTTPException(400, str(problem))
    return {"ok": True}


# What viewers are asked when they redeem a reward that needs a text.
ASK = {"tts": f"Was soll vorgelesen werden? Höchstens {MAX_CHARS} Zeichen, keine Links.",
       "video": "Schick einen YouTube-Link. Das Video läuft kurz im Stream, ab der Stelle im Link."}


def channel_client() -> Twitch:
    client = Twitch(store(), "channel")
    client.find_channel(store().settings()["channel"])
    return client


def points_problem(error: Exception) -> HTTPException:
    text = str(error)
    if "DUPLICATE" in text:
        return HTTPException(400, "Eine Belohnung mit diesem Namen gibt es schon.")
    if "TOO_MANY" in text:
        return HTTPException(400, "Twitch erlaubt höchstens 50 Belohnungen.")
    if isinstance(error, NotReady) and error.status == 403:
        return HTTPException(400, "Twitch erlaubt das nicht. Kanalpunkte gibt es nur für Affiliates und Partner.")
    if isinstance(error, NotReady) and not error.status:
        return HTTPException(400, text)
    return HTTPException(502, "Twitch antwortet gerade nicht richtig. Bitte gleich nochmal versuchen.")


@router.post("/rewards")
def save_reward(body: Reward, session: str = Depends(token)) -> dict[str, Any]:
    action, title = body.action if body.action in ASK else known_action(body.action), " ".join(body.title.split())
    if not title:
        raise HTTPException(400, "Die Belohnung braucht einen Namen.")
    try:
        reward = channel_client().add_reward(title, body.cost, ASK.get(action, ""))
    except (NotReady, requests.RequestException) as error:
        raise points_problem(error)
    return edit(session, lambda s: s["rewards"].update({reward: {"title": title, "cost": body.cost, "action": action}}))


@router.delete("/rewards/{reward}")
def delete_reward(reward: str, session: str = Depends(token)) -> dict[str, Any]:
    if reward in store().settings()["rewards"]:
        try:
            channel_client().remove_reward(reward)
        except (NotReady, requests.RequestException) as error:
            raise points_problem(error)
    return edit(session, lambda s: s["rewards"].pop(reward, None))
