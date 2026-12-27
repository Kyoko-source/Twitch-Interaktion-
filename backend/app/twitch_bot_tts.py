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

import emoji
import requests

from . import stream_control
from .twitch_bot_extras import foreign_link
from .twitch_bot_store import Store, plain

emoji.config.load_language("de")
URL = os.getenv("TTS_URL", "http://tts:5000")
MAX_CHARS, MAX_SECONDS, MAX_QUEUE = 200, 30, 60
MAX_EMOJI = 10   # spoken per text; the same one several times in a row counts once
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


def name_emoji(text: str) -> str:
    """"Hi 😂😂" -> "Hi , Gesicht mit Freudentränen, "."""
    spoken: list[str] = []

    def name(char: str, data: dict[str, str]) -> str:
        word = data.get("de", data["en"]).strip(":").replace("_", " ")
        # skin tones and the like say nothing when read aloud
        word = re.sub(r"( und)? (helle|mittelhelle|mittlere|mitteldunkle|dunkle) hautfarbe", "", word, flags=re.I)
        spoken.append(word)
        return f", {word}, " if len(spoken) <= MAX_EMOJI else " "
    text = re.sub(r"[\U0001F3FB-\U0001F3FF]", "", text)
    seen = [e["emoji"] for e in emoji.emoji_list(text)]
    for char in sorted(set(seen), key=len, reverse=True):
        text = re.sub(rf"(?:{re.escape(char)}\s*){{2,}}", f"{char} ", text)
    return emoji.replace_emoji(text, name)


def clean(text: str) -> str:
    """Only what can be spoken: emoji by name, no control characters, no endless repetitions."""
    text = re.sub(r"\b(Marell)e(s?)\b", r"\1\2", name_emoji(text[:MAX_CHARS]), flags=re.I)   # the last e is silent
    text = "".join(c if unicodedata.category(c)[0] in "LNP" or c in "+€$%=" else " " for c in text)
    text = re.sub(r"(.)\1{3,}", r"\1\1\1", re.sub(r"\d{7,}", lambda m: " ".join(m[0][:20]), text))
    text = re.sub(r"\s*,(\s*,)+", ",", " ".join(text.split()))
    return re.sub(r",?\s+([.!?])", r"\1", re.sub(r"\s+,", ",", text)).strip(" ,")


def folder(store: Store) -> Path:
    return store.folder / "tts"


def record(store: Store, text: str, voice: str, timeout: float = 15) -> tuple[str, float]:
    """Has the text spoken: the name of the file (/api/stream-control/tts/...) and its seconds."""
    try:
        r = requests.post(URL, json={"text": text, "voice": voice}, timeout=timeout)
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
        if old.stat().st_mtime < time.time() - KEEP:
            old.unlink(missing_ok=True)
    (place / f"{name}.wav").write_bytes(r.content)
    return name, seconds


def speak(store: Store, text: str, who: str = "") -> None:
    """Puts the text on stream or raises TtsProblem. who: whose chicken moves its beak to it."""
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
    name, seconds = record(store, text, rules["voice"])
    store.set("tts", {"until": max(now, store.get("tts").get("until", 0)) + seconds + 1})
    stream_control.add_event("tts", int(seconds) + 1, video=who[:30] or None, sound=name)   # "video" is free for texts
