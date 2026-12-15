import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import ratelimit, stream_control, twitch_bot, twitch_bot_api
from app.economy import EconomyStore
from app.twitch_bot_store import Store

SOUNDS = [{"id": "tuturu", "label": "Tuturu", "emoji": "🎀", "dur": 1.2}]


class BotApiTests(unittest.TestCase):
    def setUp(self):
        ratelimit.reset()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        (Path(folder.name) / "twitch_bot.json").write_text(json.dumps({"channel": "streamerin", "commands": {"alt": "von früher"}}), "utf-8")
        self.store = Store(Path(folder.name))
        self.store.set_status(True, "botkonto")
        economy = EconomyStore(Path(folder.name) / "economy.sqlite3")
        for p in (patch.object(twitch_bot_api, "store", lambda: self.store), patch.object(twitch_bot, "sound_list", lambda: SOUNDS),
                  patch.object(stream_control, "economy", lambda: economy)):
            p.start()
            self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(twitch_bot_api.router); app.include_router(stream_control.router)
        self.client = TestClient(app)
        self.auth = {"Authorization": f"Bearer {self.store.open_session('streamerin')}"}

    def sign_in(self, name, confirmed=True):
        def answer(ok, body):
            return SimpleNamespace(ok=ok, json=lambda: body, raise_for_status=lambda: None)

        def post(url, **_):
            if url.endswith("/device"):
                return answer(True, {"device_code": "geheim", "expires_in": 1800, "interval": 5, "user_code": "ABCD", "verification_uri": "https://www.twitch.tv/activate"})
            return answer(confirmed, {"access_token": "t"})

        with patch.object(twitch_bot_api.requests, "post", post), patch.object(twitch_bot_api.requests, "get", lambda *a, **k: answer(True, {"login": name})):
            start = self.client.post("/api/bot/login").json()
            self.assertNotIn("geheim", json.dumps(start))
            return self.client.post(f"/api/bot/login/{start['key']}")

    def test_only_the_channel_and_the_bot_account_get_in(self):
        self.assertEqual(self.sign_in("fremd").status_code, 403)
        self.assertEqual(self.sign_in("streamerin", confirmed=False).json(), {"waiting": True})
        for name in ("streamerin", "botkonto"):
            token = self.sign_in(name).json()["token"]
            auth = {"Authorization": f"Bearer {token}"}
            self.assertEqual(self.client.get("/api/bot/state", headers=auth).json()["me"], name)
        self.client.post("/api/bot/logout", headers=auth)
        self.assertEqual(self.client.get("/api/bot/state", headers=auth).status_code, 401)
        self.assertEqual(self.client.post("/api/bot/login/quatsch").status_code, 410)

    def test_nothing_works_without_sign_in(self):
        for method, path in (("get", "state"), ("patch", "settings"), ("post", "switch"), ("post", "commands"), ("delete", "commands/alt"), ("post", "fire"), ("post", "logout")):
            self.assertEqual(getattr(self.client, method)(f"/api/bot/{path}").status_code, 401, path)
        foreign = {"Authorization": f"Bearer {self.store.open_session('ehemalig')}"}
        self.assertEqual(self.client.get("/api/bot/state", headers=foreign).status_code, 401)

    def test_settings_and_commands(self):
        state = self.client.get("/api/bot/state", headers=self.auth).json()
        self.assertEqual((state["connected"], state["commands"]), (True, [{"name": "alt", "text": "von früher"}]))
        self.assertEqual(len(state["effects"]), 49)
        state = self.client.patch("/api/bot/settings", headers=self.auth, json={"who": "subs"}).json()
        self.assertEqual((state["who"], state["on"], state["pause"]), ("subs", True, 60))
        self.assertEqual(self.client.patch("/api/bot/settings", headers=self.auth, json={"who": "niemand"}).status_code, 422)
        self.assertEqual(self.client.post("/api/bot/switch", headers=self.auth, json={"name": "Tuturu", "on": False}).json()["off"], ["tuturu"])
        self.assertEqual(self.client.post("/api/bot/switch", headers=self.auth, json={"name": "tuturu", "on": True}).json()["off"], [])
        save = lambda **body: self.client.post("/api/bot/commands", headers=self.auth, json=body)
        self.assertEqual([c["name"] for c in save(name="!Süß", text="!konfetti Hi", old="alt").json()["commands"]], ["suess"])
        for name in ("pizza", "hilfe", "tuturu", "!!!"):
            self.assertEqual(save(name=name, text="x").status_code, 400, name)
        self.assertEqual(save(name="leer", text="  ").status_code, 400)
        self.assertEqual(self.client.delete("/api/bot/commands/suess", headers=self.auth).json()["commands"], [])

    def test_fire_and_stop(self):
        for name in ("konfetti", "tuturu", "stopp"):
            self.assertEqual(self.client.post("/api/bot/fire", headers=self.auth, json={"name": name}).status_code, 200)
        self.assertEqual(self.client.post("/api/bot/fire", headers=self.auth, json={"name": "nix"}).status_code, 404)
        self.assertEqual([e["effect"] for e in self.client.get("/api/stream-control").json()["events"]], ["confetti-cannon", "sound", "stop"])


if __name__ == "__main__":
    unittest.main()
