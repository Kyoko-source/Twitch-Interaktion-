"""StudyBloom's study sheep: explains a lecture slide or a word in easy German.

The private StudyBloom tablet app sends either a screenshot of the slide app
Pia shares ("Verstehst du das?") or a single word ("Und jetzt auf Deutsch
bitte"). Claude answers; the API key stays on this server.

Configuration (deploy/.env, never in this public repository):
  ANTHROPIC_API_KEY             key for the Claude API
  STUDYBLOOM_SHEEP_TOKEN        shared secret the app sends (X-StudyBloom-Token)
  STUDYBLOOM_SHEEP_DAILY_LIMIT  questions per day for all devices (default 60)
"""
import base64
import binascii
import json
import secrets
from datetime import date
from os import getenv
from pathlib import Path
from threading import Lock
from typing import Literal

import anthropic
from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field

from . import ratelimit

router = APIRouter(prefix="/api/studybloom", tags=["studybloom"])

MODEL = "claude-opus-5-5"
USAGE_FILE = Path("/data/studybloom_sheep.json")
MAX_IMAGE_BYTES = 3_000_000

_SYSTEM = (
    "Du bist das Lernschäfchen in StudyBloom, einer Lern-App für Pia. Pia studiert "
    "Soziale Arbeit an der FH Münster. Während sie Vorlesungsfolien stichpunktartig "
    "abschreibt, hilft dir sie beim Verstehen.\n"
    "So antwortest du:\n"
    "- Immer auf Deutsch, in einfachen, kurzen Sätzen, warm und ermutigend, wie ein "
    "kluges, liebes Schäfchen. Höchstens ein Emoji.\n"
    "- Kein Markdown mit Überschriften oder Tabellen. Einfache Aufzählungen mit '• ' "
    "sind erlaubt.\n"
    "- Erfinde nichts. Was du nicht sicher weißt, sagst du offen.\n"
    "- Fachbegriffe erklärst du mit Alltagswörtern; ein kurzes Beispiel aus der "
    "Sozialen Arbeit hilft, wenn es passt."
)

_EXPLAIN = (
    "Hier ist ein Bildschirmfoto der Präsentation, die ich gerade lese. Fasse den Inhalt "
    "der sichtbaren Folie in leichten Worten zusammen: worum es geht und was die "
    "wichtigsten Punkte bedeuten. Höchstens etwa 110 Wörter. Wenn auf dem Bild keine "
    "Folie oder kein lesbarer Lerninhalt zu sehen ist, sag das freundlich in einem Satz."
)


class SheepQuestion(BaseModel):
    mode: Literal["explain", "word"]
    image: str | None = Field(default=None, max_length=4_200_000)  # base64 JPEG
    word: str | None = Field(default=None, max_length=120)


class SheepAnswer(BaseModel):
    text: str


_usage_lock = Lock()
_client: anthropic.Anthropic | None = None


def _get_client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic(timeout=60.0, max_retries=2)
    return _client


def _count_today() -> None:
    """Shared daily limit, so a leaked app token can never run up a bill."""
    limit = int(getenv("STUDYBLOOM_SHEEP_DAILY_LIMIT") or 60)
    today = date.today().isoformat()
    with _usage_lock:
        try:
            usage = json.loads(USAGE_FILE.read_text("utf-8"))
        except (OSError, ValueError):
            usage = {}
        used = int(usage.get(today, 0))
        if used >= limit:
            raise HTTPException(429, "Das Schäfchen ist für heute müde. Morgen hilft es dir wieder. 🌙")
        usage = {today: used + 1}  # only today matters
        try:
            USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
            USAGE_FILE.write_text(json.dumps(usage), "utf-8")
        except OSError:
            pass


def _check_token(token: str | None) -> None:
    expected = getenv("STUDYBLOOM_SHEEP_TOKEN") or ""
    if len(expected) < 24 or not getenv("ANTHROPIC_API_KEY"):
        raise HTTPException(503, "Das Schäfchen schläft noch – es ist noch nicht eingerichtet.")
    if not token or not secrets.compare_digest(token.encode(), expected.encode()):
        raise HTTPException(401, "Unbekannte App.")


def _content(question: SheepQuestion) -> list[dict]:
    if question.mode == "explain":
        raw = (question.image or "").strip()
        try:
            data = base64.b64decode(raw, validate=True)
        except (binascii.Error, ValueError):
            raise HTTPException(400, "Das Bild ist kaputt angekommen.")
        if not data or len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(400, "Das Bild ist zu groß oder leer.")
        media = "image/png" if data[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
        return [
            {"type": "image", "source": {"type": "base64", "media_type": media, "data": raw}},
            {"type": "text", "text": _EXPLAIN},
        ]
    word = " ".join((question.word or "").split())
    if not word:
        raise HTTPException(400, "Welches Wort soll ich erklären?")
    return [{
        "type": "text",
        "text": (
            f"Erklär mir dieses Wort oder diesen Begriff in einfachen Worten: „{word}“. "
            "Zwei bis vier kurze Sätze, gern mit einem kleinen Beispiel."
        ),
    }]


@router.post("/sheep", response_model=SheepAnswer)
def ask_sheep(
    question: SheepQuestion,
    request: Request,
    x_studybloom_token: str | None = Header(default=None),
) -> SheepAnswer:
    _check_token(x_studybloom_token)
    ratelimit.hit(request, "studybloom-sheep", limit=12, seconds=60)
    content = _content(question)
    _count_today()
    try:
        response = _get_client().beta.messages.create(
            model=MODEL,
            max_tokens=2000,
            system=_SYSTEM,
            output_config={"effort": "low"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[{"role": "user", "content": content}],
        )
    except anthropic.RateLimitError:
        raise HTTPException(503, "Gerade fragen zu viele gleichzeitig. Versuch es gleich nochmal.")
    except anthropic.APIConnectionError:
        raise HTTPException(502, "Das Schäfchen erreicht seinen Kopf gerade nicht. Versuch es gleich nochmal.")
    except anthropic.APIStatusError as error:
        print(f"studybloom sheep: API error {error.status_code} {error.message}")
        raise HTTPException(502, "Da ist etwas schiefgegangen. Versuch es gleich nochmal.")

    if response.stop_reason == "refusal":
        return SheepAnswer(text="Dazu kann ich leider nichts sagen. Frag mich gern etwas anderes. 🐑")
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    if not text:
        return SheepAnswer(text="Hmm, da fällt mir gerade nichts ein. Magst du es nochmal versuchen?")
    return SheepAnswer(text=text)
