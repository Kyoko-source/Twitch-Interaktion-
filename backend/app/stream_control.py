"""Admin Stream Control: admins fire live effects (confetti cannon, noir rain, ads, ...) from the
admin area; a full-screen OBS browser source (/stream/control) polls the public feed and plays
each new event once. The feed only carries what is visible on stream anyway."""
from __future__ import annotations

import asyncio
import sqlite3
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from . import ratelimit
from .auth import require_admin
from .economy import economy
from .twitch_bot_ads import ad_report, ad_start, ad_stop
from .twitch_bot_chaos import camera_now, camera_report, chaos_stop, zombies_now
from .twitch_bot_cinema import cinema_old_address, cinema_report, cinema_stop, silence
from .twitch_bot_credits import credits_now
from .twitch_bot_escalation import escalation_stop
from .twitch_bot_flock import zilla_stop
from .twitch_bot_giant import giant_now
from .twitch_bot_party import party_stop
from .twitch_bot_raid import raid_stop
from .twitch_bot_show import overlay
from .twitch_bot_store import Store

router = APIRouter()
FEED_WINDOW = 60          # seconds an event stays in the public feed
# Keep in sync with frontend/src/stream/effects.js (a frontend test compares both lists).
EFFECTS = frozenset("""
confetti-cannon confetti-rain fireworks balloons gold-rain money-rain stars hearts applause disco rainbow hype
noir-rain thunderstorm snow fog sandstorm autumn sakura underwater fire frost sunset night-vision
vhs glitch matrix old-film crt-off shockwave glass-crack spotlight dizzy hypno
chicken-run egg-rain feathers popcorn pizza laugh horror sunglasses
gg rip respect clutch fail wow countdown ad stop
""".split())
# Soundboard: "sound" plays stream-media/sounds/<id>.mp3 (the files only exist on the server, see
# tools/publish-stream-sounds.mjs), "sound-stop" ends all sounds but leaves the effects running.
SOUND_EVENTS = frozenset({"sound", "sound-stop"})
VIDEOS = {"kanaltrailer": "Kanaltrailer", "marelle-trailer": "Marelle Trailer", "after-play": "After Play Trailer",
          "tierdoku": "Tierdoku: Das Stream-Huhn", "gacker-tv": "Gacker TV: Die Nachrichten"}
LENGTHS = {"kanaltrailer": 137, "marelle-trailer": 104, "after-play": 103, "tierdoku": 76, "gacker-tv": 71}   # seconds


class Fire(BaseModel):
    effect: str = Field(max_length=32)
    duration: int = Field(default=10, ge=3, le=60)
    video: str | None = Field(default=None, max_length=32)
    sound: str | None = Field(default=None, pattern=r"^[a-z0-9-]{1,48}$")


def ensure_table(db) -> None:
    db.execute("""CREATE TABLE IF NOT EXISTS stream_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, effect TEXT NOT NULL, duration INTEGER NOT NULL,
        video TEXT, created REAL NOT NULL, sound TEXT)""")
    if "sound" not in {c[1] for c in db.execute("PRAGMA table_info(stream_events)")}:
        db.execute("ALTER TABLE stream_events ADD COLUMN sound TEXT")


def row(r) -> dict[str, Any]:
    return {"id": r["id"], "effect": r["effect"], "duration": r["duration"], "video": r["video"], "sound": r["sound"], "created": r["created"]}


def board() -> dict[str, Any]:
    """The Twitch bot's counters (deaths, ...) that stay visible on stream."""
    try:
        s, more = Store().settings(), overlay(Store())
    except (sqlite3.Error, ValueError):
        return {"counters": [], "corner": "", "voice": 0.8, "clip": {"volume": 50, "small": False}}
    return {**more, "sizes": s["sizes"], "corner": s["corner"], "voice": s["tts"]["volume"] / 100,
            "clip": {"volume": s["video"]["volume"], "small": s["video"]["small"]}, "counters": [
        {"name": name, "label": c["label"], "emoji": c["emoji"], "value": c["value"]} for name, c in s["counters"].items() if c["show"] and c["value"]]}


def add_event(effect: str, duration: int, video: str | None = None, sound: str | None = None) -> dict[str, Any]:
    """Puts an effect on stream; used by the admin area and the Twitch chat bot."""
    if effect == "stop":
        try:
            party_stop(Store())
            cinema_stop(Store())
            raid_stop(Store())
            chaos_stop(Store())
            if escalation_stop(Store()):
                zilla_stop(Store())
        except sqlite3.Error:
            pass   # stopping the effects matters more
    if effect in ("stop", "ad-stop"):
        try:
            ad_stop(Store())
        except sqlite3.Error:
            pass
    with economy().connection(write=True) as db:
        ensure_table(db)
        cur = db.execute("INSERT INTO stream_events(effect, duration, video, sound, created) VALUES (?, ?, ?, ?, ?)",
                         (effect, duration, video, sound, time.time()))
        event = row(db.execute("SELECT * FROM stream_events WHERE id=?", (cur.lastrowid,)).fetchone())
    if effect == "ad" and video in VIDEOS:
        try:
            ad_start(Store(), event["id"], VIDEOS[video], LENGTHS[video])
        except sqlite3.Error:
            pass   # the overlay plays it anyway
    return event


def clip_played(event: int) -> None:
    """The overlay says that a shared video is running (twitch_bot_video.py settles the points)."""
    store = Store()
    try:
        if str(event) in store.get("clips"):
            store.edit("clips", lambda clips: clips[str(event)].update(played=True) if str(event) in clips else None)
    except sqlite3.Error:
        pass   # the feed matters more


@router.get("/api/stream-control")
def feed(response: Response, played: int = 0, ad: int = 0, ad_over: int = 0, cinema: str = "", old: int = 0) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    if played:
        clip_played(played)
    if ad or ad_over:
        try:
            ad_report(Store(), ad_over or ad, over=bool(ad_over))
        except sqlite3.Error:
            pass
    if cinema:
        try:
            if old:
                cinema_old_address(Store(), cinema)
            else:
                cinema_report(Store(), cinema)
        except sqlite3.Error:
            pass
    now = time.time()
    with economy().connection(write=True) as db:
        ensure_table(db)
        rows = db.execute("SELECT * FROM stream_events WHERE created >= ? ORDER BY id DESC LIMIT 40", (now - FEED_WINDOW,)).fetchall()
        last = db.execute("SELECT COALESCE(MAX(id), 0) FROM stream_events").fetchone()[0]
    return {"server_time": now, "last_id": last, "events": [row(r) for r in reversed(rows)], **board()}


@router.get("/api/stream-control/zombies")
async def zombie_game(response: Response, seen: str = "", fps: int = 0) -> dict[str, Any]:
    """The zombie attack for the overlay: answers as soon as somebody has shot, bitten or come, so that shots do not wait for the
    next poll. seen: the state the overlay knows; fps: how smooth it runs there, only for the server log."""
    response.headers["Cache-Control"] = "no-store"
    store, until = Store(), time.monotonic() + 1
    while True:
        try:
            now = await asyncio.to_thread(zombies_now, store, time.time())
        except sqlite3.Error:
            now = None
        if not now:
            return {"game": None}
        game = now["game"]
        state = "-".join(str(n) for n in (len(game["zombies"]), len(game["hits"]), len(game["misses"]), len(game["bites"]), game["hp"], int(game["over"] is not None)))
        if state != seen or time.monotonic() > until:
            return {**now, "seen": state}
        await asyncio.sleep(0.04)


@router.get("/api/stream-control/ad")
def running_ad(response: Response, cam: str = "") -> dict[str, Any]:
    """Asked every second by the control program, which mutes Streamlabs meanwhile. giant: the facecam has to become huge.
    camera: chickens steal it (twitch_bot_chaos.py); cam: the program says where it is."""
    response.headers["Cache-Control"] = "no-store"
    store, now = Store(), time.time()
    if cam:
        camera_report(store, cam, now)
    return {"ad": silence(store), "giant": giant_now(store, now), "camera": camera_now(store, now)}


@router.get("/api/stream-control/credits")
def rolling_credits(response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return {"credits": credits_now(Store())}


@router.get("/api/stream-control/tts/{name}")
def spoken(name: str = Path(pattern=r"^[0-9a-f]{32}$")) -> FileResponse:
    """A text of the chat bot, read aloud (twitch_bot_tts.py)."""
    file = Store().folder / "tts" / f"{name}.wav"
    if not file.is_file():
        raise HTTPException(404, "Nicht mehr da.")
    return FileResponse(file, media_type="audio/wav", headers={"Cache-Control": "no-store"})


@router.post("/api/admin/stream-control", dependencies=[Depends(require_admin)])
def fire(body: Fire, request: Request) -> dict[str, Any]:
    ratelimit.hit(request, "stream-control", 90, 60)
    if body.effect not in EFFECTS | SOUND_EVENTS:
        raise HTTPException(400, "Diesen Effekt gibt es nicht.")
    if body.effect == "sound" and not body.sound:
        raise HTTPException(400, "Bitte einen Sound auswählen.")
    if body.effect == "ad" and body.video not in VIDEOS:
        raise HTTPException(400, "Bitte ein Werbevideo auswählen.")
    event = add_event(body.effect, body.duration, body.video if body.effect == "ad" else None,
                      body.sound if body.effect == "sound" else None)
    label = VIDEOS.get(body.video or "", "") if body.effect == "ad" else ""
    stopped = {"stop": "Alle Effekte gestoppt.", "sound-stop": "Alle Sounds gestoppt."}
    return {"event": event, "message": stopped.get(body.effect) or f"Läuft im Stream{': ' + label if label else ''}."}
