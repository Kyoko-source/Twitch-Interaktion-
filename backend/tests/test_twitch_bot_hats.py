import base64
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from jose import jwt

from app import ratelimit, twitch_bot, twitch_bot_api, twitch_bot_flock as flock, twitch_bot_hats as hats
from app.twitch_bot_hat_art import HATS, SECRET, SHOP
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store

SECRET_KEY = base64.b64encode(b"a" * 32).decode()


class HatTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said = 1_000_000.0, []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: (s.update(channel="streamerin"), s["flock"].update(on=True, fox=False, ufo=False), s["hats"].update(on=True)))
        self.store.set("live", {"id": "1"})
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        self.bot.flock.now = self.bot.combo.now = lambda: self.now

    def write(self, user, text="hallo", wait=1, **more):
        self.now += wait
        self.bot.message({"id": "m", "user": f"nr-{user}", "login": user, "name": user.title(), "level": 0, "text": text, "words": text, "emotes": [], **more})

    def look(self, wait=0.0):
        self.now += wait
        flock.look(self.store, self.now, self.said.append, lambda *a: None)

    def me(self, user):
        return hats.person(self.store, f"nr-{user}")

    def hunt(self):
        return hats.hunt_on_stream(self.store.get("hunt"), self.now)

    def test_catalogue(self):
        self.assertEqual((len(SHOP), len(SECRET)), (15, 5))
        self.assertEqual([sum(h["rarity"] == r for h in HATS.values()) for r in ("common", "rare", "epic", "legendary")], [8, 4, 2, 1])
        self.assertTrue(all(len(s) < 60 and not set(s) & set("\"'-–…") for s in hats.SENTENCES))

    def test_earning(self):
        self.write("mia"); self.write("mia"); self.write("nightbot")
        self.assertEqual(self.me("mia")["grain"], 5, "not for every message of a flood")
        self.write("mia", wait=30)
        self.assertEqual(self.me("mia")["grain"], 10)
        self.write("mia", bits=250)
        self.assertEqual(self.me("mia")["grain"], 260)
        self.assertEqual(self.me("nightbot")["grain"], 0)
        rules = self.store.settings()["hats"]
        gift = {"chatter_user_id": "nr-ben", "chatter_user_name": "Ben"}
        hats.thank(self.store, rules, {**gift, "notice_type": "community_sub_gift", "community_sub_gift": {"total": 3}})
        hats.thank(self.store, rules, {**gift, "notice_type": "sub_gift", "sub_gift": {"community_gift_id": "x"}})
        hats.thank(self.store, rules, {**gift, "notice_type": "raid", "raid": {}})
        self.assertEqual(self.me("ben")["grain"], 750)
        self.write("mia", "!vergissmich"); self.write("mia", wait=60)
        self.assertEqual(self.me("mia")["grain"], 0)

    def test_shop_in_the_chat(self):
        self.write("mia"); self.write("mia", "!kaufen strohhut")
        self.assertIn("fehlen noch 145 Körner", self.said[-1])
        hats.give(self.store, "nr-mia", "Mia", 200)
        self.write("mia", "!kaufen Strohhut")
        self.assertEqual((self.me("mia")["worn"], self.me("mia")["grain"]), ("strohhut", 55))
        picture = overlay_at(self.store, self.now)["flock"]
        self.assertEqual((picture["birds"][0]["hat"], list(picture["wardrobe"])), ("strohhut", ["strohhut"]))
        self.write("mia", "!kaufen strohhut"); self.assertIn("hast du schon", self.said[-1])
        self.write("mia", "!hut ab"); self.assertEqual(self.me("mia")["worn"], "")
        self.write("mia", "!hut stroh", wait=11); self.assertEqual(self.me("mia")["worn"], "strohhut")
        self.write("mia", "!hut zauberhut", wait=11); self.assertEqual(self.me("mia")["worn"], "strohhut")
        self.write("mia", "!kaufen toaster"); self.assertNotIn("toaster", self.me("mia")["owned"])
        self.write("mia", "!hüte", wait=11)
        self.assertFalse(any(HATS[h]["name"] in " ".join(self.said) for h in SECRET))
        self.assertTrue(all(len(line) <= 450 for line in self.said))

    def test_only_one_claims(self):
        self.write("mia"); hats.launch(self.store, self.now, told=False); self.look()
        self.assertIn("!claim", self.said[-1])
        self.assertEqual((self.hunt()["hat"], self.hunt()["who"]), ("", ""))
        self.assertFalse(hats.launch(self.store, self.now))
        self.write("mia", "!claim"); self.write("mia", "!claim"); self.look(5)
        self.assertEqual(self.me("mia")["owned"], [])
        self.look(30)
        self.assertEqual(len(self.me("mia")["owned"]), 1)
        self.assertEqual((self.hunt()["phase"], self.hunt()["who"]), ("won", "Mia"))
        self.look(11); self.assertIsNone(self.hunt())

    def test_several_claim(self):
        hats.launch(self.store, self.now); self.write("mia", "!claim"); self.write("ben", "!claim"); self.look(3); self.write("tom", "!claim")
        self.look(6)
        self.assertEqual((self.hunt()["phase"], self.hunt()["sentence"]), ("ready", ""))
        sentence = self.store.get("hunt")["sentence"]
        self.assertNotIn(sentence, " ".join(self.said), "copying must not be possible")
        self.write("mia", sentence); self.assertEqual(self.me("mia")["owned"], [], "before it is shown")
        self.now += 7; self.assertEqual(self.hunt()["sentence"], sentence)
        self.write("lena", sentence); self.write("mia", sentence.lower()); self.write("mia", sentence[:-1])
        self.assertEqual(self.hunt()["phase"], "type")
        self.write("ben", f" {sentence} \U000e0000"); self.write("mia", sentence)
        self.assertEqual((len(self.me("ben")["owned"]), self.me("mia")["owned"], self.me("ben")["worn"]), (1, [], self.me("ben")["owned"][0]))
        self.assertEqual(sum("bekommt den geheimen Hut" in s for s in self.said), 1)

    def test_nobody(self):
        hats.launch(self.store, self.now); self.look(31)
        self.assertEqual(self.hunt()["phase"], "gone")
        self.now += 20; hats.launch(self.store, self.now); self.write("mia", "!claim"); self.write("ben", "!claim"); self.look(9); self.look(70)
        self.assertEqual(self.hunt()["phase"], "gone")
        self.assertIn("Niemand", self.said[-1])

    def test_flies_by_itself(self):
        self.store.change(lambda s: s["hats"].update(minutes=15))
        for _ in range(60 * 30):
            self.now += 1
            if self.now % 60 == 0:
                self.write("mia", wait=0); self.write("ben", wait=0)
            self.look()
        self.assertTrue(any("geheimnisvoller Hut" in s for s in self.said))
        self.assertLess(sum("geheimnisvoller Hut" in s for s in self.said), 5)


def overlay_at(store, now):
    with patch("app.twitch_bot_show.time.time", lambda: now):
        return overlay(store)


class PanelTests(HatTests):
    def setUp(self):
        super().setUp()
        ratelimit.reset()
        app = FastAPI(); app.include_router(twitch_bot_api.router)
        self.client = TestClient(app)
        mine = patch.object(twitch_bot_api, "store", lambda: self.store); mine.start(); self.addCleanup(mine.stop)

    def ask(self, key=SECRET_KEY, channel="77", exp=3600, **body):
        claims = {"exp": time.time() + exp, "channel_id": channel, "role": "viewer", "opaque_user_id": "U1", **({"user_id": body.pop("user")} if body.get("user") else {})}
        answer = self.client.post("/api/bot/panel", json=None, content=__import__("json").dumps({"token": jwt.encode(claims, base64.b64decode(key), "HS256"), **body}), headers={"Content-Type": "text/plain"})
        self.assertEqual(answer.headers["access-control-allow-origin"], "*")
        return answer.json()

    def test_panel(self):
        self.assertIn("noch nicht eingerichtet", self.ask()["error"])
        self.assertRaises(ValueError, hats.save_panel, self.store, "quatsch")
        hats.save_panel(self.store, f" {SECRET_KEY} "); self.store.set("channel_id", {"id": "77"})
        self.assertIn("error", self.ask(key=base64.b64encode(b"b" * 32).decode()))
        self.assertIn("error", self.ask(channel="78")); self.assertIn("error", self.ask(exp=-100))
        self.assertIn("error", self.client.post("/api/bot/panel", content="{").json())
        stranger = self.ask()
        self.assertEqual((stranger["known"], len(stranger["hats"]), stranger["hidden"]), (False, 15, 5))
        self.assertFalse(any(HATS[h]["name"] in str(stranger) or HATS[h]["svg"] in str(stranger) for h in SECRET))
        self.assertTrue(self.ask(do="buy", hat="strohhut")["problem"])
        hats.give(self.store, "nr-mia", "Mia", 200)
        self.assertIn("fehlen", self.ask(user="nr-mia", do="buy", hat="zauberhut")["problem"])
        self.assertIn("nicht zu kaufen", self.ask(user="nr-mia", do="buy", hat="toaster")["problem"])
        mine = self.ask(user="nr-mia", do="buy", hat="strohhut")
        self.assertEqual((mine["problem"], mine["worn"], mine["grain"], mine["name"]), ("", "strohhut", 50, "Mia"))
        self.assertEqual(self.ask(user="nr-mia", do="wear", hat="")["worn"], "")
        self.assertTrue(self.ask(user="nr-mia", do="wear", hat="toaster")["problem"])
        hats.own(self.store, "nr-mia", "Mia", "toaster")
        self.assertEqual((self.ask(user="nr-mia")["found"][0]["name"], self.ask(user="nr-mia")["hidden"]), ("Toaster", 4))


if __name__ == "__main__":
    unittest.main()
