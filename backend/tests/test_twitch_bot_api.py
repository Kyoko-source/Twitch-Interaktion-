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

    def sign_in(self, name, confirmed=True, path="login"):
        def answer(ok, body):
            return SimpleNamespace(ok=ok, json=lambda: body, raise_for_status=lambda: None)

        def post(url, **_):
            if url.endswith("/device"):
                return answer(True, {"device_code": "geheim", "expires_in": 1800, "interval": 5, "user_code": "ABCD", "verification_uri": "https://www.twitch.tv/activate"})
            return answer(confirmed, {"access_token": f"t-{name}", "refresh_token": "r"})

        with patch.object(twitch_bot_api.requests, "post", post), patch.object(twitch_bot_api.requests, "get", lambda *a, **k: answer(True, {"login": name})):
            start = self.client.post(f"/api/bot/{path}", headers=self.auth).json()
            self.assertNotIn("geheim", json.dumps(start))
            return self.client.post(f"/api/bot/login/{start['key']}")

    def test_chickens_and_combo(self):
        rules = {"on": True, "max": 20, "sleep": 5, "fox": True, "fox_minutes": 20, "timeout": True}
        self.assertEqual(self.client.post("/api/bot/flock/test", json={"what": "fox"}, headers=self.auth).status_code, 400)
        self.assertEqual(self.client.put("/api/bot/flock", json=rules).status_code, 401)
        state = self.client.put("/api/bot/flock", json=rules, headers=self.auth).json()
        self.assertEqual((state["flock"]["on"], state["flock"]["canTimeout"], state["flock"]["birds"]), (True, False, 0))
        self.assertEqual([self.client.post("/api/bot/flock/test", json={"what": w}, headers=self.auth).status_code for w in ("fox", "fox", "bus")], [200, 400, 200])
        with patch.object(stream_control, "Store", lambda: self.store):
            feed = self.client.get("/api/stream-control").json()
        self.assertEqual((feed["flock"]["bus"]["people"], feed["flock"]["fox"]["need"], feed["combo"]), (12, 1, None))
        self.store.set("combo_best", {"n": 9, "name": "KEKW", "at": 1})
        self.assertEqual(self.client.put("/api/bot/combo", json={"on": True, "start": 4}, headers=self.auth).json()["combo"]["best"]["n"], 9)
        self.assertEqual(self.client.post("/api/bot/combo/reset", headers=self.auth).json()["combo"]["best"], {})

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

    def test_party(self):
        rules = {"who": "subs", "seconds": 120, "volume": 100, "filter": "stark", "parts": ["ball", "blink"], "palette": "neon", "tempo": "wild"}
        self.assertEqual(self.client.put("/api/bot/party", headers=self.auth, json=rules).json()["party"], {**rules, "left": 0, "problem": ""})
        self.assertEqual(self.client.put("/api/bot/party", headers=self.auth, json={**rules, "seconds": 9999}).status_code, 422)
        self.assertEqual(self.client.put("/api/bot/party", headers=self.auth, json={**rules, "parts": ["quatsch"]}).status_code, 422)
        self.assertGreater(self.client.post("/api/bot/party", headers=self.auth, json={"on": True}).json()["party"]["left"], 115)
        with patch.object(stream_control, "Store", lambda: self.store):
            self.client.post("/api/bot/fire", headers=self.auth, json={"name": "stopp"})
        self.assertEqual(self.client.get("/api/bot/state", headers=self.auth).json()["party"]["left"], 0, "stopping everything also ends the party")

    def test_sizes(self):
        sizes = self.client.get("/api/bot/state", headers=self.auth).json()["sizes"]
        self.assertEqual(set(sizes.values()), {100})
        with patch.object(stream_control, "Store", lambda: self.store):
            self.assertEqual(self.client.put("/api/bot/sizes", headers=self.auth, json={**sizes, "song": 150}).json()["sizes"]["song"], 150)
            self.assertEqual(self.client.get("/api/stream-control").json()["sizes"]["song"], 150)
        self.assertEqual(self.client.put("/api/bot/sizes", headers=self.auth, json={**sizes, "draw": 500}).status_code, 422)

    def test_goal_song_and_raffle(self):
        ask = lambda method, path, body=None: self.client.request(method, f"/api/bot/{path}", headers=self.auth, json=body)
        goal = {"on": True, "target": 50, "label": "  Marelle   tanzt ", "action": "pizza", "place": "unten"}
        self.assertEqual(ask("PUT", "goal", goal).json()["goal"], {**goal, "label": "Marelle tanzt", "n": 0})
        self.assertEqual(ask("PUT", "goal", {**goal, "action": "quatsch"}).status_code, 400)
        old = {"on": True, "who": "alle", "pause": 0}
        self.assertEqual(ask("PUT", "songs", {**old, "show": True, "corner": "oben-rechts"}).json()["songs"]["corner"], "oben-rechts")
        self.assertTrue(ask("PUT", "songs", old).json()["songs"]["show"], "an older program page does not switch it off")
        self.assertEqual(ask("POST", "raffle", {"do": "draw"}).status_code, 400)
        self.assertTrue(ask("POST", "raffle", {"do": "start", "prize": "Key"}).json()["raffle"]["open"])
        self.assertIn("schon", ask("POST", "raffle", {"do": "start"}).json()["detail"])
        self.store.edit("raffle", lambda r: r["entries"].update(u="Mia"))
        found = ask("POST", "raffle", {"do": "draw"}).json()["raffle"]
        self.assertEqual((found["open"], found["names"], found["winner"]), (False, ["Mia"], "Mia"))
        self.assertEqual(ask("POST", "raffle", {"do": "stop"}).json()["raffle"]["id"], "")
        self.assertEqual(self.client.post("/api/bot/raffle", json={"do": "stop"}).status_code, 401)

    def test_statistics(self):
        self.assertEqual(self.client.get("/api/bot/stats").status_code, 401)
        self.client.post("/api/bot/fire", headers=self.auth, json={"name": "tuturu"})
        found = self.client.get("/api/bot/stats?span=30", headers=self.auth).json()
        self.assertEqual((found["range"], found["top"]["sound"]), ("30", [{"name": "Tuturu", "n": 1}]))
        self.assertEqual(self.client.get("/api/bot/stats?span=quatsch", headers=self.auth).status_code, 422)
        self.assertEqual(self.client.put("/api/bot/stats", headers=self.auth, json={"summary": False}).json()["stats"], {"summary": False})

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

    def test_connecting_accounts_accepts_only_the_right_one(self):
        self.assertEqual(self.client.post("/api/bot/connect/bot").status_code, 401)
        wrong = self.sign_in("streamerin", path="connect/bot")
        self.assertEqual(wrong.status_code, 403)
        self.assertIn("botkonto", wrong.json()["detail"])
        self.assertEqual(self.sign_in("botkonto", path="connect/channel").status_code, 403)
        self.assertEqual(list(self.store.folder.glob("twitch_bot_*.json")), [])
        self.assertEqual(self.sign_in("botkonto", path="connect/bot").json(), {"connected": "botkonto"})
        self.assertEqual(self.sign_in("streamerin", path="connect/channel").json(), {"connected": "streamerin"})
        self.assertIn("t-botkonto", (self.store.folder / "twitch_bot_login.json").read_text())
        self.assertIn("t-streamerin", (self.store.folder / "twitch_bot_channel.json").read_text())

    def test_another_bot_account_keeps_the_old_ones_access(self):
        self.assertEqual(self.sign_in("streamerin", path="connect/new-bot").status_code, 403)
        self.assertEqual(self.sign_in("neuerbot", path="connect/new-bot").json(), {"connected": "neuerbot"})
        self.assertIn("t-neuerbot", (self.store.folder / "twitch_bot_login.json").read_text())
        self.store.set_status(True, "neuerbot")   # the bot has reconnected
        for name, status in (("botkonto", 200), ("neuerbot", 200), ("streamerin", 200), ("fremd", 403)):
            self.assertEqual(self.sign_in(name).status_code, status, name)

    def test_extras(self):
        def call(method, path, body=None):
            r = self.client.request(method, f"/api/bot/{path}", headers=self.auth, json=body)
            return r.json() if r.status_code == 200 else r.status_code
        s = call("POST", "counters", {"label": "Würfe", "emoji": "🎯"})
        self.assertEqual([c["name"] for c in s["counters"]], ["tode", "wuerfe"])
        for label in ("Tode", "pizza", "alt", "zitat", "!"):
            self.assertEqual(call("POST", "counters", {"label": label}), 400, label)
        self.assertEqual(call("POST", "commands", {"name": "tode", "text": "x"}), 400)
        call("PATCH", "counters/tode", {"add": 2})
        self.assertEqual(self.client.get("/api/stream-control").json()["counters"], [], "the feed reads the bot's own folder")
        with patch.object(stream_control, "Store", lambda: self.store):
            self.assertEqual(self.client.get("/api/stream-control").json()["counters"], [{"name": "tode", "label": "Tode", "emoji": "💀", "value": 2}])
            call("PATCH", "counters/tode", {"show": False})
            self.assertEqual(self.client.get("/api/stream-control").json()["counters"], [])
        s = call("POST", "counters", {"label": "Abstürze", "emoji": "💥", "old": "tode"})
        self.assertEqual([(c["name"], c["value"]) for c in s["counters"]], [("wuerfe", 0), ("abstuerze", 2)])
        self.assertEqual(call("PATCH", "counters/tode", {"add": 1}), 400)
        call("POST", "quotes", {"text": "Eins"}); call("POST", "quotes", {"text": "Zwei"})
        self.assertEqual([(q["n"], q["text"]) for q in call("DELETE", "quotes/1")["quotes"]], [(2, "Zwei")])
        timer = call("POST", "timers", {"text": "Discord", "minutes": 20})["timers"][0]
        self.assertEqual(call("POST", "timers", {**timer, "minutes": 30})["timers"], [{**timer, "minutes": 30}])
        self.assertEqual(call("POST", "timers", {"text": "x", "minutes": 0}), 422)
        self.assertEqual(call("PUT", "welcome", {"on": True, "text": "Hi {name}", "action": "nix"}), 400)
        self.assertEqual(call("PUT", "welcome", {"on": True, "text": "Hi {name}", "action": "Tuturu"})["welcome"]["action"], "tuturu")
        self.assertEqual(call("PUT", "entrances", {"login": "https://twitch.tv/Mia_1", "action": "pizza"})["entrances"], [{"login": "mia_1", "action": "pizza"}])
        self.assertEqual(call("PUT", "entrances", {"login": "a b", "action": "pizza"}), 400)
        self.assertEqual(call("PUT", "guard", {"links": True, "spam": False, "allowed": ["https://www.YouTube.com/x", ""]})["guard"]["allowed"], ["youtube.com"])
        self.assertEqual(call("PUT", "guard", {"links": True, "spam": False, "allowed": ["quatsch"]}), 400)

    def test_reading_aloud(self):
        body = {"on": True, "who": "subs", "voice": "thorsten", "volume": 40, "blocked": ["Käse!", "ab", "kaese"]}
        saved = self.client.put("/api/bot/tts", headers=self.auth, json=body).json()["tts"]
        self.assertEqual(saved, {**body, "blocked": ["kaese"]})
        self.assertEqual(self.client.put("/api/bot/tts", headers=self.auth, json={**body, "voice": "../x"}).status_code, 422)
        self.assertEqual(self.client.post("/api/bot/tts/say", json={"text": "x"}).status_code, 401)
        self.assertEqual(self.client.post("/api/bot/tts/say", headers=self.auth, json={"text": "Käsebrot"}).json()["detail"], "Das lese ich nicht vor.")
        sent = []

        def call(client, method, path, **kwargs):
            sent.append(kwargs.get("json"))
            return {"data": [{"id": "r9"}]}
        with patch.object(twitch_bot_api.Twitch, "call", call):
            rewards = self.client.post("/api/bot/rewards", headers=self.auth, json={"title": "Vorlesen", "cost": 500, "action": "tts"}).json()["rewards"]
        self.assertEqual(rewards[0]["action"], "tts")
        self.assertTrue(sent[-1]["is_user_input_required"])

    def test_effects_by_channel_points(self):
        call = lambda method, path, body: self.client.request(method, f"/api/bot/{path}", headers=self.auth, json=body)
        s = call("POST", "switch-all", {"kind": "effects", "on": False}).json()
        self.assertEqual(len(s["off"]), len(twitch_bot.WORDS))
        self.assertEqual(call("POST", "switch", {"name": "pizza", "on": True}).json()["off"].count("pizza"), 0)
        self.assertEqual(call("POST", "cooldown", {"name": "quatsch", "seconds": 60}).status_code, 400)
        self.assertEqual(call("POST", "cooldown", {"name": "pizza", "seconds": 7}).status_code, 422)
        call("POST", "cooldown", {"name": "pizza", "seconds": 300})
        self.store.change(lambda x: x["rewards"].update(a={"title": "P", "cost": 1, "action": "pizza", "auto": True, "cooldown": 300}))
        s = call("PUT", "fx", {"chat": False, "points": True}).json()
        self.assertEqual(s["fx"], {"chat": False, "points": True, "cooldowns": {"pizza": 300}, "problem": "", "shown": 1})
        self.assertEqual(s["rewards"], [])

    def test_rewards(self):
        post = lambda: self.client.post("/api/bot/rewards", headers=self.auth, json={"title": "Pizza!", "cost": 500, "action": "pizza"})
        self.assertIn("noch nicht verbunden", post().json()["detail"])
        calls = []

        def call(client, method, path, **kwargs):
            calls.append((client.who, method, path))
            return {"data": [{"id": "r1"}]} if method != "DELETE" else {}
        with patch.object(twitch_bot_api.Twitch, "call", call):
            self.assertEqual(post().json()["rewards"], [{"id": "r1", "title": "Pizza!", "cost": 500, "action": "pizza"}])
            self.assertEqual(self.client.delete("/api/bot/rewards/r1", headers=self.auth).json()["rewards"], [])
        self.assertEqual(calls[1], ("channel", "POST", "channel_points/custom_rewards"))
        refuse = lambda *a, **k: (_ for _ in ()).throw(twitch_bot_api.NotReady("x", 403))
        with patch.object(twitch_bot_api.Twitch, "call", refuse):
            self.assertIn("Affiliates", post().json()["detail"])

    def test_adverts(self):
        ask = lambda video, headers=self.auth: self.client.post("/api/bot/ad", headers=headers, json={"video": video})
        with patch.object(stream_control, "Store", lambda: self.store):
            self.assertEqual(ask("kanaltrailer", {}).status_code, 401)
            self.assertEqual(ask("quatsch").status_code, 404)
            state = ask("kanaltrailer").json()
            self.assertEqual((state["ad"]["label"], [a["id"] for a in state["ads"]]), ("Kanaltrailer", list(stream_control.VIDEOS)))
            self.assertIsNone(ask("").json()["ad"])
        self.assertEqual([(e["effect"], e["video"]) for e in self.client.get("/api/stream-control").json()["events"]], [("ad", "kanaltrailer"), ("ad-stop", None)])

    def test_fire_and_stop(self):
        for name in ("konfetti", "tuturu", "stopp"):
            self.assertEqual(self.client.post("/api/bot/fire", headers=self.auth, json={"name": name}).status_code, 200)
        self.assertEqual(self.client.post("/api/bot/fire", headers=self.auth, json={"name": "nix"}).status_code, 404)
        self.assertEqual([e["effect"] for e in self.client.get("/api/stream-control").json()["events"]], ["confetti-cannon", "sound", "stop"])


if __name__ == "__main__":
    unittest.main()
