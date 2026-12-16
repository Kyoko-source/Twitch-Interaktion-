"""The Streamdeck on a tablet. The program on the PC shows a QR code; the tablet opens
frontend/public/bot/tablet.html with the secret key from it.

The program sends what is on the deck and waits here for presses, because only it can talk to Streamlabs.
Buttons for the bot are carried out by the program as well, it is signed in.
Whoever has the key can press what is on the deck, nothing else. Everything is in memory only: after a
restart the program simply sends its deck again.
"""
from __future__ import annotations

import asyncio
import secrets
import time
from typing import Annotated, Any, Literal

import segno
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints

from .twitch_bot_api import token

router = APIRouter(prefix="/api/bot/tablet", tags=["bot"])
PAGE = "https://my-aviary.de/bot/tablet.html#"
MOST = 50            # decks at the same time
FORGET = 3600        # seconds until a deck without its PC is forgotten
HERE = 8             # seconds without a sign of life until PC or tablet count as gone
STALE = 6            # a press that waited longer would only surprise
WAIT = (20.0, 2.0)   # seconds the PC waits for a press: nobody there, tablet open (then it also looks for scene changes)

Key = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{40}$")]
Id = Annotated[str, StringConstraints(max_length=200)]
Name = Annotated[str, StringConstraints(max_length=200)]
Color = Annotated[str, StringConstraints(pattern=r"^[a-z]{0,12}$")]
Icon = Annotated[str, StringConstraints(max_length=12000, pattern=r"^(data:image/png;base64,[A-Za-z0-9+/=]+)?$")]


class Scene(BaseModel):
    id: Id
    name: Name
    color: Color = ""


class Button(Scene):
    kind: Literal["link", "folder", "file", "bot"]
    icon: Icon = ""
    emoji: Annotated[str, StringConstraints(max_length=16)] = ""
    on: bool = False


class Fader(Scene):
    level: int = Field(ge=0, le=100)
    muted: bool = False
    ready: bool = True


class Board(BaseModel):
    scenes: list[Scene] = Field(max_length=200)
    active: Id = ""
    problem: Color = ""
    buttons: list[Button] = Field(max_length=120)
    faders: list[Fader] = Field(default=[], max_length=4)
    note: Name = ""   # the last message of the program, shown on the tablet when "noted" goes up
    noted: int = 0


class FromPc(BaseModel):
    key: Key
    board: Board | None = None


class Press(BaseModel):
    kind: Literal["scene", "own", "level", "mute"]
    id: Id
    value: int | None = Field(default=None, ge=0, le=100)


PLACE = {"scene": "scenes", "own": "buttons", "level": "faders", "mute": "faders"}


class Desk:
    def __init__(self) -> None:
        self.board: dict[str, Any] | None = None
        self.version, self.turn = "", 0
        self.presses: list[tuple[float, dict[str, Any]]] = []
        self.pc = self.tablet = 0.0


_desks: dict[str, Desk] = {}


def desk_of_tablet(authorization: str | None = Header(default=None)) -> Desk | None:
    return _desks.get((authorization or "").removeprefix("Bearer ").strip())


@router.post("/pc")
async def pc(body: FromPc, request: Request, _: str = Depends(token)) -> dict[str, Any]:
    """The program: "this is on my deck, tell me when somebody presses"."""
    now = time.time()
    for old in [k for k, d in _desks.items() if now - d.pc > FORGET]:
        _desks.pop(old, None)
    if body.key not in _desks and len(_desks) >= MOST:
        raise HTTPException(503, "Gerade sind zu viele Tablets verbunden.")
    desk = _desks.setdefault(body.key, Desk())
    if body.board:
        desk.board, desk.version = body.board.model_dump(), secrets.token_hex(4)
    desk.turn += 1
    turn, start = desk.turn, now
    while True:
        now = desk.pc = time.time()
        here = now - desk.tablet < HERE
        if desk.presses or not desk.board or now - start >= WAIT[here]:
            break
        await asyncio.sleep(0.1)
        if desk.turn != turn or _desks.get(body.key) is not desk or await request.is_disconnected():
            return {"presses": [], "need": False, "tablet": here}   # somebody newer is listening
    presses, desk.presses = desk.presses, []
    return {"presses": [p for at, p in presses if now - at < STALE], "need": not desk.board, "tablet": here}


@router.post("/qr")
def qr(body: FromPc, _: str = Depends(token)) -> dict[str, Any]:
    url = PAGE + body.key
    return {"url": url, "rows": ["".join("1" if dark else "0" for dark in row) for row in segno.make(url, error="m", micro=False).matrix]}


@router.post("/off")
async def off(body: FromPc, _: str = Depends(token)) -> dict[str, bool]:
    _desks.pop(body.key, None)
    return {"ok": True}


@router.get("")
async def look(seen: str = "", desk: Desk | None = Depends(desk_of_tablet)) -> dict[str, Any]:
    """The tablet, every second. The deck only comes along when it has changed."""
    if not desk:
        return {"pc": False, "version": ""}
    now = desk.tablet = time.time()
    answer: dict[str, Any] = {"pc": now - desk.pc < HERE and bool(desk.board), "version": desk.version}
    if desk.board and seen != desk.version:
        answer["board"] = desk.board
    return answer


@router.post("/press")
async def press(body: Press, desk: Desk | None = Depends(desk_of_tablet)) -> dict[str, bool]:
    now = time.time()
    if not desk or not desk.board or now - desk.pc >= HERE:
        raise HTTPException(409, "Der PC antwortet nicht. Ist Fyokos Handlanger dort offen?")
    desk.tablet = now
    if not any(x["id"] == body.id for x in desk.board[PLACE[body.kind]]):
        raise HTTPException(404, "Diesen Knopf gibt es nicht mehr.")
    if PLACE[body.kind] == "faders":
        if body.value is None:
            raise HTTPException(422, "Da fehlt die Lautstärke.")
        # While a finger moves a fader only its newest position counts.
        desk.presses = [p for p in desk.presses if (p[1]["kind"], p[1]["id"]) != (body.kind, body.id)]
    if len(desk.presses) < 10:
        desk.presses.append((now, body.model_dump(exclude_none=True)))
    return {"ok": True}
