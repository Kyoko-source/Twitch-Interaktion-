"""The bot's line to Twitch: sign-ins and the few API calls it needs.

There are two sign-ins: the bot account (reads, writes and tidies the chat) and, only for channel
points, the channel itself. The Twitch app is a public client, so there is no client secret.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

import requests

from .twitch_bot_store import Store

CLIENT_ID = os.getenv("TWITCH_BOT_CLIENT_ID", "qr1j6vm7to0dlnildlaw0hz0y3sa5h")   # public, not a secret
AUTH = "https://id.twitch.tv/oauth2"
HELIX = "https://api.twitch.tv/helix"
DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"
# What Twitch wants before it reports everything the mods do (only reading, see twitch_bot_stats.py).
WATCH = {f"moderator:read:{what}" for what in ("blocked_terms", "chat_settings", "unban_requests", "banned_users", "warnings", "moderators", "vips")}
TIMEOUT = "moderator:manage:banned_users"   # only for the fox (twitch_bot_flock.py)
SCOPES = {
    "bot": " ".join(["user:read:chat user:write:chat moderator:manage:chat_messages moderator:manage:shoutouts moderator:read:followers", TIMEOUT, *sorted(WATCH)]),
    "channel": "channel:manage:redemptions",
}
REWARDS = "channel_points/custom_rewards"


class NotReady(Exception):
    """Not signed in, no channel, or Twitch said no."""

    def __init__(self, text: str, status: int = 0):
        super().__init__(text)
        self.status = status


def log(text: str) -> None:
    print(text, flush=True)


def read_json(path: Path) -> dict[str, Any]:
    try:
        return json.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        return {}


def write_json(path: Path, value: dict[str, Any]) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.touch(mode=0o600)
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(path)


def login_file(store: Store, who: str) -> Path:
    return store.folder / ("twitch_bot_login.json" if who == "bot" else "twitch_bot_channel.json")


def save_login(store: Store, who: str, token: dict[str, Any]) -> None:
    write_json(login_file(store, who), {k: token[k] for k in ("access_token", "refresh_token")})


class Twitch:
    def __init__(self, store: Store, who: str = "bot") -> None:
        self.store, self.who = store, who
        self.http = requests.Session()
        self.token = self.user_id = self.name = self.channel_id = ""
        self.scopes: set[str] = set()
        self.validated = 0.0

    # ---- Sign-in ----

    def read(self) -> str:
        self.token = read_json(login_file(self.store, self.who)).get("access_token", "")
        if not self.token:
            raise NotReady("Das Bot-Konto ist noch nicht angemeldet." if self.who == "bot" else "Der Kanal ist noch nicht verbunden.")
        return self.token

    def replaced(self) -> bool:
        """Somebody signed in anew in the program."""
        return read_json(login_file(self.store, self.who)).get("access_token", "") != self.token

    def login(self) -> None:
        """Twitch wants tokens checked at the start and every hour."""
        check = lambda: self.http.get(f"{AUTH}/validate", headers={"Authorization": f"OAuth {self.token}"}, timeout=15)
        self.read()
        r = check()
        if r.status_code == 401:
            self.refresh()
            r = check()
        r.raise_for_status()
        found = r.json()
        self.user_id, self.name, self.scopes = found["user_id"], found.get("login", ""), set(found.get("scopes") or [])
        self.validated = time.monotonic()

    def refresh(self) -> None:
        # Bot and website share the sign-in and each refresh token works only once: one at a time.
        with self.store.db():
            old, path = self.token, login_file(self.store, self.who)
            saved = read_json(path)
            if saved.get("access_token") and saved["access_token"] != old:
                self.token = saved["access_token"]
                return
            r = self.http.post(f"{AUTH}/token", timeout=8, data={
                "client_id": CLIENT_ID, "grant_type": "refresh_token", "refresh_token": saved.get("refresh_token", "")})
            if r.status_code in (400, 401):
                raise NotReady("Die Anmeldung bei Twitch ist abgelaufen. Bitte im Programm unter Einstellungen neu verbinden.")
            r.raise_for_status()
            save_login(self.store, self.who, r.json())
            self.token = r.json()["access_token"]

    def call(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        if not self.token:
            self.read()
        for attempt in range(2):
            r = self.http.request(method, f"{HELIX}/{path}", timeout=15, **kwargs,
                                  headers={"Authorization": f"Bearer {self.token}", "Client-Id": CLIENT_ID})
            if r.status_code != 401 or attempt:
                break
            self.refresh()
        if not r.ok:
            raise NotReady(f"Twitch {path}: {r.status_code} {r.text[:200]}", r.status_code)
        return r.json() if r.content else {}

    def user(self, login: str) -> dict[str, Any] | None:
        found = self.call("GET", "users", params={"login": login}).get("data") or []
        return found[0] if found else None

    def find_channel(self, login: str) -> None:
        if not login:
            raise NotReady("Es ist noch kein Kanal eingestellt.")
        found = self.user(login)
        if not found:
            raise NotReady(f"Den Kanal {login} gibt es nicht.")
        self.channel_id = found["id"]

    def subscribe(self, session: str) -> None:
        if self.who == "channel":
            self.listen_to(session, "channel.channel_points_custom_reward_redemption.add")
            return
        self.listen_to(session, "channel.chat.message", user_id=self.user_id)
        # Only for the statistics: the bot also works without them.
        extra = [("channel.chat.notification", "1", {"user_id": self.user_id})]
        if "moderator:read:followers" in self.scopes:
            extra.append(("channel.follow", "2", {"moderator_user_id": self.user_id}))
        if WATCH <= self.scopes:
            extra.append(("channel.moderate", "2", {"moderator_user_id": self.user_id}))
        problem = ""
        for kind, version, condition in extra:
            try:
                self.listen_to(session, kind, version, **condition)
            except (requests.RequestException, NotReady) as error:
                log(f"Statistik ohne {kind}: {error}")
                if getattr(error, "status", 0) == 403:
                    problem = "Twitch meldet dem Bot nicht alles. Ist er Mod im Kanal?"
        self.store.set("stats_problem", {"text": problem} if problem else {})

    def listen_to(self, session: str, kind: str, version: str = "1", **condition: str) -> None:
        self.call("POST", "eventsub/subscriptions", json={
            "type": kind, "version": version, "condition": {"broadcaster_user_id": self.channel_id, **condition},
            "transport": {"method": "websocket", "session_id": session}})

    def follows(self, user: str) -> bool:
        return bool(self.call("GET", "channels/followers", params={"broadcaster_id": self.channel_id, "user_id": user}).get("data"))

    def live(self) -> dict[str, Any] | None:
        """The running broadcast, or None."""
        return (self.call("GET", "streams", params={"user_id": self.channel_id}).get("data") or [None])[0]

    # ---- Chat (bot account) ----

    def say(self, text: str) -> None:
        try:
            answer = self.call("POST", "chat/messages", json={
                "broadcaster_id": self.channel_id, "sender_id": self.user_id, "message": text[:500]})
            for item in answer.get("data", []):
                if not item.get("is_sent"):
                    log(f"Nachricht nicht gesendet: {item.get('drop_reason')}")
        except (requests.RequestException, NotReady) as error:
            log(f"Nachricht nicht gesendet: {error}")

    def delete(self, message_id: str) -> bool:
        try:
            self.call("DELETE", "moderation/chat", params={
                "broadcaster_id": self.channel_id, "moderator_id": self.user_id, "message_id": message_id})
        except (requests.RequestException, NotReady) as error:
            log(f"Nachricht nicht gelöscht: {error}")
            self.store.set("guard_problem", {"text": "Der Bot konnte eine Nachricht nicht löschen. Ist er Mod im Kanal?"})
            return False
        self.store.set("guard_problem", {})
        return True

    def timeout(self, user: str, seconds: int, reason: str) -> None:
        self.call("POST", "moderation/bans", params={"broadcaster_id": self.channel_id, "moderator_id": self.user_id},
                  json={"data": {"user_id": user, "duration": seconds, "reason": reason}})

    def shoutout(self, login: str) -> str:
        user = self.user(login)
        if not user:
            return f"Den Kanal {login} kenne ich nicht."
        channel = (self.call("GET", "channels", params={"broadcaster_id": user["id"]}).get("data") or [{}])[0]
        if "moderator:manage:shoutouts" in self.scopes:
            try:   # Twitch's own shoutout card; only works while live and not too often
                self.call("POST", "chat/shoutouts", params={
                    "from_broadcaster_id": self.channel_id, "to_broadcaster_id": user["id"], "moderator_id": self.user_id})
            except (requests.RequestException, NotReady) as error:
                log(f"Kein Twitch-Shoutout: {error}")
        game = channel.get("game_name")
        return f"Schaut mal bei {user['display_name']} vorbei! {f'Zuletzt: {game} · ' if game else ''}https://twitch.tv/{user['login']}"

    # ---- Channel points (channel) ----

    def rewards(self, ours: bool = False) -> list[dict[str, Any]]:
        params = {"broadcaster_id": self.channel_id, **({"only_manageable_rewards": "true"} if ours else {})}
        return self.call("GET", REWARDS, params=params).get("data") or []

    def change_reward(self, reward: str, pause: int) -> None:
        self.call("PATCH", REWARDS, params={"broadcaster_id": self.channel_id, "id": reward}, json=self.cooldown(pause))

    @staticmethod
    def cooldown(seconds: int) -> dict[str, Any]:
        return {"is_global_cooldown_enabled": seconds > 0, "global_cooldown_seconds": max(seconds, 1)}

    def add_reward(self, title: str, cost: int, ask: str = "", pause: int = 0) -> str:
        """ask: what viewers have to write when they redeem it. pause: seconds until it can be redeemed again."""
        more = {"is_user_input_required": True, "prompt": ask} if ask else {}
        if pause:
            more.update(self.cooldown(pause))
        answer = self.call("POST", REWARDS, params={"broadcaster_id": self.channel_id}, json={"title": title, "cost": cost, **more})
        return answer["data"][0]["id"]

    def remove_reward(self, reward: str) -> None:
        try:
            self.call("DELETE", REWARDS, params={"broadcaster_id": self.channel_id, "id": reward})
        except NotReady as error:
            if error.status != 404:   # already deleted on Twitch
                raise

    def settle(self, reward: str, redemption: str, done: bool) -> None:
        """Takes the points, or gives them back."""
        self.call("PATCH", f"{REWARDS}/redemptions", params={"broadcaster_id": self.channel_id, "reward_id": reward, "id": redemption},
                  json={"status": "FULFILLED" if done else "CANCELED"})
