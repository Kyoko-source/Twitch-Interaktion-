"""Birthdays, the recap for latecomers and the questions for a quiet chat."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import ratelimit, twitch_bot, twitch_bot_api, twitch_bot_birthday as birthday, twitch_bot_quiet as quiet, twitch_bot_recap as recap
from app.twitch_bot_show import overlay
from app.twitch_bot_stats import Stats
from app.twitch_bot_store import Store

NOON = 1_797_418_800.0   # 2026-12-16, 12:00 in Berlin
DAY = 86400


class TogetherTests(unittest.TestCase):
    def setUp(self):
        ratelimit.reset()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said = NOON, []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: (s.update(channel="streamerin"), s["quiet"].update(on=True)))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        self.bot.quiet = quiet.Quiet(self.store, self.said.append, lambda: self.now)
        self.stats = Stats(self.store, lambda: self.now)
        clock = patch("time.time", lambda: self.now); clock.start(); self.addCleanup(clock.stop)

    def live(self, game="After Play", number="s1"):
        stamp = __import__("time").strftime("%Y-%m-%dT%H:%M:%SZ", __import__("time").gmtime(self.now))
        self.stats.on_air({"id": number, "started_at": stamp, "viewer_count": 3, "title": "x", "game_name": game})

    def write(self, user, text="hallo", level=0, wait=1):
        self.now += wait
        self.bot.message({"id": "m", "user": f"nr-{user}", "login": user, "name": user.title(), "level": level, "text": text})

    def tick(self, wait=0.0):
        self.now += wait
        self.bot.quiet.tick(self.store.settings())

    # ---- Birthdays ----

    def test_dates(self):
        good = {"14.3.": (14, 3), "14.3": (14, 3), "14.03.2001": (14, 3), "14. 3. 01": (14, 3), "14/3": (14, 3), "29.2.": (29, 2), "1. März": (1, 3), "24. Dezember 1999": (24, 12), "3 mai": (3, 5), "5. Jänner": (5, 1)}
        for text, day in good.items():
            self.assertEqual(birthday.parse_day(text), day, text)
        for text in ("31.2.", "0.5.", "14.13.", "morgen", "14", "14.3.2001.5", "5. Foo", "²³.1."):
            self.assertIsNone(birthday.parse_day(text), text)
        self.assertEqual(str(birthday.next_one(29, 2, birthday.date(2027, 1, 1))), "2027-02-28")
        self.assertEqual(str(birthday.next_one(29, 2, birthday.date(2028, 1, 1))), "2028-02-29")
        self.assertEqual(str(birthday.next_one(1, 1, birthday.date(2026, 12, 16))), "2027-01-01")

    def test_a_cake_once_a_year(self):
        self.write("mia", "!geburtstag 17.12.")
        self.assertIn("17. Dezember", self.said[-1])
        self.live(); self.write("mia"); self.assertEqual(len(self.said), 1, "not today")
        self.now += DAY
        self.store.set("live", {}); self.write("mia"); self.assertEqual(len(self.said), 1, "nobody would see it")
        self.live(number="s2"); self.write("mia"); self.write("mia")
        self.assertEqual([("Geburtstag" in s) for s in self.said], [False, True])
        birthday.cake_step(self.store, self.now)
        self.assertEqual(overlay(self.store)["cake"]["name"], "Mia")
        self.now += birthday.SHOWN; self.assertIsNone(overlay(self.store)["cake"])
        self.write("mia", "!geburtstag weg"); self.write("mia", "!geburtstag 17.12."); self.write("mia")
        self.write("mia", "!vergissmich"); self.write("mia", "!geburtstag 17.12.", wait=20); self.write("mia")
        self.assertEqual(sum("hat heute Geburtstag" in s for s in self.said), 1, "one cake is enough")
        self.now += 365 * DAY; self.write("mia")
        self.assertIn("hat heute Geburtstag", self.said[-1])

    def test_cakes_wait_for_each_other_and_for_adverts(self):
        self.live()
        self.write("mia", "!geburtstag 16.12."); self.write("ben", "!geburtstag 16.12.")
        self.assertEqual(sum("hat heute Geburtstag" in s for s in self.said), 2)
        with patch.object(birthday, "ad_now", lambda _: {"id": 1}):
            birthday.cake_step(self.store, self.now)
        self.assertIsNone(overlay(self.store)["cake"])
        birthday.cake_step(self.store, self.now); birthday.cake_step(self.store, self.now)
        self.assertEqual(overlay(self.store)["cake"]["name"], "Mia")
        self.now += birthday.SHOWN + 1; birthday.cake_step(self.store, self.now)
        self.assertEqual(overlay(self.store)["cake"]["name"], "Ben")

    # ---- Recap ----

    def test_recap(self):
        self.write("mia", "!verpasst"); self.assertIn("kein Stream", self.said[-1])
        self.write("mo", "!notiz etwas", level=3); self.assertIn("nur, während", self.said[-1])
        self.live(); recap.recap_game(self.store)
        self.write("mia", "!verpasst", wait=20); self.assertIn("genau richtig", self.said[-1])
        self.write("mia", "!notiz Unsinn"); self.assertEqual(recap.recap_items(self.store), [])
        self.store.change(lambda s: s["counters"]["tode"].update(value=4))
        recap.recap_add(self.store, recap.raid_text("Kollegin", 12))
        self.write("mo", "!notiz Marelle hat den Keller gefunden", level=3, wait=600)
        self.now += 3600; self.live(game="Minecraft"); recap.recap_game(self.store); recap.recap_game(self.store)
        self.write("ben", "!verpasst", wait=60)
        text = self.said[-1]
        for part in ("seit 1 Std. 11 Min., gerade: Minecraft.", "💀 Tode: 4", "Raid von Kollegin mit 12 Leuten (vor 1 Std. 11 Min.)", "📌 Marelle hat den Keller gefunden", "Neues Spiel: Minecraft (vor 1 Min.)"):
            self.assertIn(part, text)
        self.assertLess(text.index("Raid"), text.index("📌"))
        self.write("mo", "!notiz weg", level=3); self.assertNotIn("Keller", str(recap.recap_items(self.store)))
        for n in range(100):
            recap.recap_add(self.store, f"Ereignis {n} " + "x" * 100, note=n == 0)
        text = recap.recap_text(self.store, "Ben")
        self.assertLessEqual(len(text), 480); self.assertIn("Ereignis 0 ", text); self.assertIn("Ereignis 99", text)
        self.live(number="s1"); self.store.set("live", {"id": "neu"})
        self.assertEqual(recap.recap_items(self.store), [], "every broadcast starts empty")

    def test_recap_writes_down_by_itself(self):
        self.live()
        sub = {"notice_type": "sub", "sub": {}, "chatter_user_id": "nr-mia", "chatter_user_name": "Mia"}
        twitch = type("T", (), {"user_id": "1", "store": self.store})()
        twitch_bot.on_other("channel.chat.notification", sub, twitch, self.bot)
        twitch_bot.on_other("channel.chat.notification", {"notice_type": "raid", "raid": {"user_name": "Kollegin", "viewer_count": 1}}, twitch, self.bot)
        self.assertEqual([i["text"] for i in recap.recap_items(self.store)], ["⭐ Mia ist jetzt Sub", "🚌 Raid von Kollegin mit 1 Person"])
        self.write("mia", "!vergissmich")
        twitch_bot.on_other("channel.chat.notification", sub, twitch, self.bot)
        self.assertEqual(len(recap.recap_items(self.store)), 1, "whoever wants to be forgotten is not in it")

    # ---- Quiet chat ----

    def ask(self, options):
        return patch.object(quiet, "choices", lambda _: [{"text": "Huhn?", "options": options}])

    def test_only_when_it_is_quiet(self):
        self.tick(9999); self.assertEqual(self.said, [], "off air")
        self.live(); self.tick()
        self.write("mia", wait=280); self.tick(290); self.assertEqual(self.said, [])
        with self.ask([]):
            self.tick(20); self.assertEqual(self.said, ["💬 Huhn?"])
            self.assertEqual(overlay(self.store)["talk"]["text"], "Huhn?")
            self.tick(310); self.assertEqual(len(self.said), 1, "nobody answered, so it waits longer")
            self.tick(300); self.assertEqual(len(self.said), 2)
            self.write("mia"); self.tick(310); self.assertEqual(len(self.said), 3)
        self.store.change(lambda s: s["quiet"].update(on=False)); self.tick(99999); self.assertEqual(len(self.said), 3)

    def test_not_in_the_middle_of_something(self):
        self.live(); self.tick(); self.store.set("raffle", {"open": True})
        self.tick(400); self.assertEqual(self.said, [])
        self.store.set("raffle", {}); self.tick(1); self.assertEqual(len(self.said), 1)

    def test_poll(self):
        self.live(); self.tick()
        with self.ask(["Ja", "Nein"]):
            self.tick(301)
        self.assertEqual(self.said, ["📊 Huhn? Schreib 1 für „Ja“ oder 2 für „Nein“!"])
        self.write("mia", "1"); self.write("ben", "2"); self.write("leo", "!2"); self.write("mia", "2"); self.write("tom", "1"); self.write("eva", "12")
        self.assertEqual(overlay(self.store)["talk"]["counts"], [1, 3])
        self.now += 90; self.write("eva", "1"); self.tick(); self.tick()
        self.assertEqual(self.said[1:], ["📊 Huhn? Ja: 1 Stimme, Nein: 3 Stimmen. „Nein“ gewinnt!"])
        self.assertEqual(overlay(self.store)["talk"]["left"], 0)
        self.tick(20); self.assertIsNone(overlay(self.store)["talk"])
        self.assertIn("Nein", recap.recap_text(self.store, "Mia"))

    def test_catalogue(self):
        rules = self.store.settings()["quiet"]
        self.assertTrue(all(len(q["text"]) <= 120 and all(len(o) <= 30 for o in q["options"]) for q in quiet.choices(rules)))
        seen = []
        for _ in range(len(quiet.choices(rules))):
            self.assertTrue(quiet.talk_start(self.store, rules, self.now)); seen.append(self.store.get("talk")["text"]); self.now += 200
        self.assertEqual(len(set(seen)), len(quiet.QUESTIONS) + len(quiet.POLLS), "nothing twice until everything was asked")
        quiet.talk_start(self.store, rules, self.now); self.assertNotEqual(self.store.get("talk")["text"], seen[-1])
        self.assertTrue(all(not q["options"] for q in quiet.choices({**rules, "polls": False})))
        self.assertTrue(quiet.choices({**rules, "builtin": False}), "never empty")

    # ---- Program ----

    def test_api(self):
        p = patch.object(twitch_bot_api, "store", lambda: self.store); p.start(); self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(twitch_bot_api.router); client = TestClient(app)
        self.assertEqual(client.post("/api/bot/quiet/ask").status_code, 401)
        client.headers["Authorization"] = f"Bearer {self.store.open_session('streamerin')}"
        call = lambda method, path, **body: client.request(method, f"/api/bot/{path}", json=body or None)
        self.write("mia", "!geburtstag 17.12.")
        self.assertEqual(call("PUT", "birthdays", on=True).json()["birthdays"], {"on": True, "people": 1, "next": [{"name": "Mia", "day": "17. Dezember", "today": False}], "cake": False})
        self.assertTrue(call("POST", "birthdays/test").json()["birthdays"]["cake"])
        self.assertEqual(call("POST", "recap/notes", text="Hallo").status_code, 409)
        self.live(); item = call("POST", "recap/notes", text="Hallo").json()["recap"]["items"][0]
        self.assertEqual(call("DELETE", f"recap/notes/{item['id']}").json()["recap"]["items"], [])
        self.assertFalse(call("PUT", "recap", on=False).json()["recap"]["on"])
        self.assertEqual(call("POST", "quiet/questions", text="A?", one="nur eins").status_code, 400)
        own = call("POST", "quiet/questions", text="A?", one="x", two="y").json()["quiet"]["own"]
        self.assertEqual(own[0]["options"], ["x", "y"]); self.assertEqual(call("POST", "quiet/questions", text="a?").status_code, 400)
        saved = call("PUT", "quiet", on=True, minutes=3, polls=True, builtin=False).json()["quiet"]
        self.assertEqual((saved["minutes"], len(saved["own"])), (3, 1), "own questions stay")
        self.assertTrue(call("POST", "quiet/ask").json()["quiet"]["asking"]); self.assertEqual(call("POST", "quiet/ask").status_code, 409)
        self.tick(); self.assertEqual(self.said[-1], "📊 A? Schreib 1 für „x“ oder 2 für „y“!")
        self.assertEqual(call("DELETE", f"quiet/questions/{own[0]['id']}").json()["quiet"]["own"], [])


if __name__ == "__main__":
    unittest.main()
