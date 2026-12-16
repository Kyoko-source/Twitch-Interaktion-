"""Song requests: finds a song on Spotify and puts it into the queue of the connected account.

The streamer makes a (free) Spotify app and enters its client ID in the control program. The sign-in
uses PKCE, so there is no client secret. Spotify's queue needs Premium, and a sign-in lasts 180 days.
"""
from __future__ import annotations

import base64
import hashlib
import os
import re
import time
from typing import Any
from urllib.parse import urlencode

import requests

from .twitch_bot_client import log, read_json, write_json
from .twitch_bot_store import Store

AUTH = "https://accounts.spotify.com"
API = "https://api.spotify.com/v1"
REDIRECT = os.getenv("SPOTIFY_REDIRECT", "https://my-aviary.de/api/bot/spotify/callback")
SETTLE = 2.5   # seconds until the player has really changed the song
SCOPES = "user-modify-playback-state user-read-currently-playing user-read-playback-state"
TRACK = re.compile(r"(?:https?://open\.spotify\.com/(?:intl-[a-z]+/)?track/|spotify:track:)([A-Za-z0-9]{22})(?![A-Za-z0-9])")


class SongProblem(Exception):
    """Carries a message for the chat or the program."""


def authorize_url(client_id: str, state: str, verifier: str) -> str:
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return f"{AUTH}/authorize?" + urlencode({
        "client_id": client_id, "response_type": "code", "redirect_uri": REDIRECT, "state": state, "scope": SCOPES,
        "code_challenge_method": "S256", "code_challenge": challenge, "show_dialog": "true"})


def title(track: dict[str, Any]) -> str:
    return f"{track['name']} – {', '.join(a['name'] for a in track['artists'][:3])}"


def uris(track: dict[str, Any]) -> set[str]:
    """Spotify sometimes plays the same song under another number."""
    return {u for u in (track.get("uri"), (track.get("linked_from") or {}).get("uri")) if u}


class Spotify:
    def __init__(self, store: Store) -> None:
        self.store, self.path = store, store.folder / "twitch_bot_spotify.json"

    def saved(self) -> dict[str, Any]:
        return read_json(self.path)

    def connected(self) -> bool:
        return bool(self.saved().get("refresh_token"))

    def connect(self, client_id: str, code: str, verifier: str) -> None:
        """Finishes the sign-in; nothing is saved unless the account really works."""
        token = self.token({"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT,
                            "client_id": client_id, "code_verifier": verifier})
        r = requests.get(f"{API}/me", headers={"Authorization": f"Bearer {token['access_token']}"}, timeout=8)
        if r.status_code == 403:
            raise SongProblem("Spotify lässt dieses Konto nicht zu. Nimm das Konto, mit dem die Spotify-App angelegt wurde. Es braucht Premium.")
        r.raise_for_status()
        with self.store.db():
            write_json(self.path, {"client_id": client_id, "account": r.json().get("display_name") or r.json().get("id", ""),
                                   "since": time.time(), "scope": token.get("scope", ""), **self.fresh(token)})

    def sees_queue(self) -> bool:
        """Sign-ins from before !skip looked after wished songs lack this permission."""
        return "user-read-playback-state" in self.saved().get("scope", "")

    def disconnect(self) -> None:
        with self.store.db():
            write_json(self.path, {"client_id": self.saved().get("client_id", "")})

    @staticmethod
    def fresh(token: dict[str, Any], old: str = "") -> dict[str, Any]:
        return {"access_token": token["access_token"], "refresh_token": token.get("refresh_token") or old,
                "end": time.time() + token.get("expires_in", 3600) - 60}

    @staticmethod
    def token(data: dict[str, str]) -> dict[str, Any]:
        r = requests.post(f"{AUTH}/api/token", data=data, timeout=8)
        if r.status_code == 400 and "invalid_grant" in r.text:
            raise SongProblem("expired")
        r.raise_for_status()
        return r.json()

    def access(self, rejected: str = "") -> str:
        """A valid access token. Locked, because bot and website share the sign-in."""
        with self.store.db():
            saved = self.saved()
            if not saved.get("refresh_token"):
                raise SongProblem("Songwünsche sind noch nicht verbunden.")
            if saved["end"] > time.time() and saved["access_token"] != rejected:
                return saved["access_token"]
            try:
                token = self.token({"grant_type": "refresh_token", "refresh_token": saved["refresh_token"], "client_id": saved["client_id"]})
            except SongProblem:
                write_json(self.path, {"client_id": saved["client_id"]})
                raise SongProblem("Die Spotify-Anmeldung ist abgelaufen. Bitte im Programm neu verbinden.")
            saved.update(self.fresh(token, saved["refresh_token"]))
            write_json(self.path, saved)
            return saved["access_token"]

    def call(self, method: str, path: str, **params: Any) -> dict[str, Any]:
        try:
            token = self.access()
            for attempt in range(2):
                r = requests.request(method, f"{API}/{path}", params=params, headers={"Authorization": f"Bearer {token}"}, timeout=8)
                if r.status_code != 401 or attempt:
                    break
                token = self.access(rejected=token)
        except requests.RequestException:
            raise SongProblem("Spotify antwortet gerade nicht.")
        if r.ok:
            try:
                return r.json() if r.content else {}
            except ValueError:   # the player commands sometimes answer with plain text
                return {}
        if r.status_code == 404 and path.startswith("me/player"):
            raise SongProblem("Auf Spotify läuft gerade nichts. Erst ein Lied starten, dann gehen Wünsche.")
        if r.status_code == 403 and path.endswith("volume"):
            raise SongProblem("Auf diesem Gerät geht das nicht.")
        if r.status_code == 403:
            raise SongProblem("Spotify erlaubt das nicht. Das Konto braucht Premium.")
        if r.status_code in (400, 404):
            raise SongProblem("Das Lied habe ich nicht gefunden.")
        raise SongProblem("Spotify ist gerade überlastet, bitte später nochmal." if r.status_code == 429 else "Spotify antwortet gerade nicht richtig.")

    def find(self, text: str) -> dict[str, Any]:
        """A link to a song, or words to search for."""
        link = TRACK.search(text)
        if link:
            return self.call("GET", f"tracks/{link[1]}")
        if re.search(r"https?://|spotify:", text):
            raise SongProblem("Das ist kein Link zu einem Spotify-Lied. Schreib einfach den Titel.")
        found = self.call("GET", "search", q=text[:100], type="track", limit=5).get("tracks", {}).get("items") or []
        track = next((t for t in found if t and t.get("is_playable", True)), None)
        if not track:
            raise SongProblem("Das Lied habe ich nicht gefunden.")
        return track

    def add(self, track: dict[str, Any]) -> None:
        self.call("POST", "me/player/queue", uri=track["uri"])

    def now(self) -> str:
        item = self.call("GET", "me/player/currently-playing").get("item")
        return title(item) if item and item.get("artists") else ""

    def skip(self, wished: frozenset[str] = frozenset()) -> str:
        """Next song; returns what is playing then. A wished song that was next but got jumped over
        (two bots listening to !skip, somebody pressing "next" too) is put back."""
        ahead = (self.call("GET", "me/player/queue").get("queue") or []) if wished and self.sees_queue() else []
        self.call("POST", "me/player/next")
        time.sleep(SETTLE)
        if not ahead or not wished & uris(ahead[0]):
            return self.now()
        wish, after = ahead[0], self.call("GET", "me/player/queue")
        playing = after.get("currently_playing") or {}
        left = [playing, *(after.get("queue") or [])]
        if any(uris(wish) & uris(t) for t in left):   # it plays, or the player is only slow
            return title(playing) if playing.get("artists") else ""
        log(f"Wunschlied übersprungen, wieder eingereiht: {title(wish)}")
        self.add(wish)
        time.sleep(1)
        queue = self.call("GET", "me/player/queue").get("queue") or [{}]
        if uris(queue[0]) & uris(wish):
            self.call("POST", "me/player/next")
            return title(wish)
        return self.now()
