"""Letters for the mailbox in StudyBloom's "Mein Haus".

The site role Publisher writes them in the chat tab; the private tablet app
fetches them with its shared token (the same one the study sheep uses) and
reports which ones were opened. Nobody else can read or write letters.
"""
import json
import secrets
from datetime import datetime, timezone
from os import getenv
from pathlib import Path
from threading import Lock

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from . import advent, ratelimit

router = APIRouter(prefix="/api/studybloom", tags=["studybloom"])

LETTERS_FILE = Path("/data/studybloom_letters.json")
KEEP = 200
_lock = Lock()


class NewLetter(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


class ReadLetters(BaseModel):
    ids: list[str] = Field(max_length=KEEP)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _load() -> list[dict]:
    try:
        letters = json.loads(LETTERS_FILE.read_text("utf-8"))
    except FileNotFoundError:
        return []
    # A damaged file raises: better an error than overwriting every letter.
    return letters if isinstance(letters, list) else []


def _save(letters: list[dict]) -> None:
    LETTERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = LETTERS_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(letters, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(LETTERS_FILE)


def require_publisher(user: dict | None = Depends(advent.optional_user)) -> dict:
    if not user:
        raise HTTPException(401, "Nicht angemeldet")
    if not advent.is_publisher(user):
        raise HTTPException(403, "Das darf nur die Rolle Publisher.")
    return user


def require_app(request: Request, x_studybloom_token: str | None = Header(default=None)) -> None:
    expected = getenv("STUDYBLOOM_SHEEP_TOKEN") or ""
    if len(expected) < 24:
        raise HTTPException(503, "Der Briefkasten ist noch nicht eingerichtet.")
    if not x_studybloom_token or not secrets.compare_digest(x_studybloom_token.encode(), expected.encode()):
        ratelimit.hit(request, "studybloom-mailbox", limit=20, seconds=60)
        raise HTTPException(401, "Unbekannte App.")


# ---- Website: Publisher ----

@router.get("/letters")
def list_letters(user: dict = Depends(require_publisher)) -> list[dict]:
    with _lock:
        return _load()


@router.post("/letters")
def send_letter(letter: NewLetter, request: Request, user: dict = Depends(require_publisher)) -> dict:
    ratelimit.hit(request, "studybloom-letters", limit=20, seconds=60)
    text = letter.text.strip()
    if not text:
        raise HTTPException(400, "Die Nachricht ist leer.")
    entry = {
        "id": secrets.token_hex(8),
        "text": text,
        "author": str(user.get("username") or ""),
        "sent_at": _now(),
        "read_at": None,
    }
    with _lock:
        _save([*_load(), entry][-KEEP:])
    return entry


@router.delete("/letters/{letter_id}")
def delete_letter(letter_id: str, user: dict = Depends(require_publisher)) -> dict:
    with _lock:
        letters = _load()
        left = [entry for entry in letters if entry["id"] != letter_id]
        if len(left) == len(letters):
            raise HTTPException(404, "Diese Nachricht gibt es nicht mehr.")
        _save(left)
    return {"ok": True}


# ---- StudyBloom app ----

@router.get("/mailbox", dependencies=[Depends(require_app)])
def mailbox() -> list[dict]:
    with _lock:
        return _load()


@router.post("/mailbox/read", dependencies=[Depends(require_app)])
def mark_read(read: ReadLetters) -> dict:
    ids = set(read.ids)
    with _lock:
        letters = _load()
        changed = False
        for entry in letters:
            if entry["id"] in ids and not entry.get("read_at"):
                entry["read_at"] = _now()
                changed = True
        if changed:
            _save(letters)
    return {"ok": True}
