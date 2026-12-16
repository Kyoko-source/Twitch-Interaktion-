"""Reading aloud: checks a text, has the speech container (deploy/tts) speak it and puts it on stream.

The overlay plays the texts one after the other; "stop" ends them like every other sound.
"""
from __future__ import annotations

import io
import os
import re
import secrets
import time
import unicodedata
import wave
from pathlib import Path

import requests

from . import stream_control
from .twitch_bot_extras import foreign_link
from .twitch_bot_store import Store, plain

URL = os.getenv("TTS_URL", "http://tts:5000")
VOICES = ("kerstin", "thorsten")
MAX_CHARS, MAX_SECONDS, MAX_QUEUE = 200, 30, 60
KEEP = 600   # seconds a spoken text stays on the server
# Never read aloud, on top of the channel's own list. Compared without spaces, accents and number tricks.
NEVER = ("neger", "nigger", "nigga", "schwuchtel", "kanake", "hurensohn", "hurentochter", "missgeburt", "fotze", "spasti",
         "faggot", "tranny", "siegheil", "heilhitler", "hitler", "gaskammer", "judensau", "vergewaltig", "bringdichum", "killyourself")
TRICKS = str.maketrans("013457@$€!", "oieastasei")


class TtsProblem(Exception):
    """Carries a message for the user."""


def simple(text: str) -> str:
    """"N3gér!" -> "negeri": only letters, without accents and number tricks."""
    text = "".join(c for c in unicodedata.normalize("NFKD", text.lower().replace("ß", "ss")) if not unicodedata.combining(c))
    return re.sub(r"[^a-z]", "", text.translate(TRICKS))


# Stretched letters still match ("huuurensohn"), but a double letter must be one: "weniger" is fine.
PATTERNS = [(word, re.compile(re.sub(r"(.)\1?", lambda m: f"{m[1]}{{{len(m[0])},}}", word))) for word in NEVER]


def forbidden(text: str, own: list[str]) -> bool:
    words = [w for w in (simple(part) for part in re.split(r"[\s_]+", text)) if w]
    spelled = re.sub(r"(?<![a-z])([a-z]) (?=[a-z](?![a-z]))", r"\1", " ".join(words))   # "n e g e r"
    together = "".join(words)
    for bad, pattern in PATTERNS:
        if any(pattern.search(w) for w in [*words, *spelled.split()]) or (len(bad) >= 8 and pattern.search(together)):
            return True
    mine = [plain(w) for w in own]
    return any(w.startswith(bad) for bad in mine if bad for w in map(plain, text.split()))


def clean(text: str) -> str:
    """Only what can be spoken: no emoji, no control characters, no endless repetitions."""
    text = "".join(c if unicodedata.category(c)[0] in "LNP" or c in "+€$%=" else " " for c in text)
    text = re.sub(r"(.)\1{3,}", r"\1\1\1", re.sub(r"\d{7,}", lambda m: " ".join(m[0][:20]), text))
    return " ".join(text.split())[:MAX_CHARS].strip()


def folder(store: Store) -> Path:
    return store.folder / "tts"


def speak(store: Store, text: str) -> None:
    """Puts the text on stream or raises TtsProblem."""
    rules = store.settings()["tts"]
    if not rules["on"]:
        raise TtsProblem("Vorlesen ist gerade aus.")
    if foreign_link(text, []):
        raise TtsProblem("Links lese ich nicht vor.")
    if forbidden(text, rules["blocked"]):
        raise TtsProblem("Das lese ich nicht vor.")
    text = clean(text)
    if not re.search(r"\w", text):
        raise TtsProblem("Schreib dazu, was ich vorlesen soll.")
    now = time.time()
    if store.get("tts").get("until", 0) - now > MAX_QUEUE:
        raise TtsProblem("Es warten schon viele Texte, bitte gleich nochmal.")
    try:
        r = requests.post(URL, json={"text": text, "voice": rules["voice"]}, timeout=15)
        r.raise_for_status()
        with wave.open(io.BytesIO(r.content)) as wav:
            seconds = wav.getnframes() / wav.getframerate()
    except (requests.RequestException, wave.Error, EOFError):
        raise TtsProblem("Die Stimme antwortet gerade nicht.")
    if seconds > MAX_SECONDS:
        raise TtsProblem("Das ist zu lang zum Vorlesen.")
    place, name = folder(store), secrets.token_hex(16)
    place.mkdir(exist_ok=True)
    for old in place.glob("*.wav"):
        if old.stat().st_mtime < now - KEEP:
            old.unlink(missing_ok=True)
    (place / f"{name}.wav").write_bytes(r.content)
    store.set("tts", {"until": max(now, store.get("tts").get("until", 0)) + seconds + 1})
    stream_control.add_event("tts", int(seconds) + 1, sound=name)
