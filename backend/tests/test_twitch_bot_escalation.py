"""Escalation level: only bits, subs and donations count, every stage is a show with the names and what they gave."""
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import twitch_bot, twitch_bot_chaos as chaos, twitch_bot_donations as donations, twitch_bot_escalation as esc, twitch_bot_zilla
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store


class EscalationTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.fired = 1_797_418_800.0, [], []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: (s.update(on=True, channel="streamerin"), s["escalation"].update(on=True), s["flock"].update(on=True)))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        self.bot.flock.now = lambda: self.now
        self.twitch = type("T", (), {"user_id": "1", "store": self.store})()
        clock = patch("time.time", lambda: self.now); clock.start(); self.addCleanup(clock.stop)

    def write(self, text="hi", bits=0, name="Mia"):
        self.bot.message({"id": "m", "user": f"nr-{name}", "login": name.lower(), "name": name, "level": 0, "text": text, "bits": bits})

    def notice(self, kind, name="Ben", **info):
        twitch_bot.on_other("channel.chat.notification", {"notice_type": kind, "chatter_user_id": f"nr-{name}", "chatter_user_name": name, kind: info}, self.twitch, self.bot)

    def step(self, seconds=1):
        for _ in range(int(seconds)):
            self.now += 1
            chaos.chaos_step(self.store, self.now, self.fired.append)
            esc.escalation_step(self.store, self.store.settings()["escalation"], self.now, self.said.append)

    def points(self):
        return self.store.get("escalation").get("points", 0)

    def seen(self):
        return overlay(self.store)["escalation"]

    def test_only_money_counts(self):
        for _ in range(50):
            self.write()
        self.assertEqual(self.points(), 0)
        self.write("Cheer100", bits=100); self.assertEqual(self.points(), 100)
        self.notice("sub", sub_tier="1000"); self.assertEqual(self.points(), 350)
        self.notice("resub", sub_tier="2000"); self.assertEqual(self.points(), 850)
        self.notice("community_sub_gift", sub_tier="1000", total=2); self.assertEqual(self.points(), 1350)
        self.notice("sub_gift", sub_tier="1000", community_gift_id="x"); self.assertEqual(self.points(), 1350, "part of the bundle")
        self.notice("raid", user_name="X", viewer_count=5); self.assertEqual(self.points(), 1350)
        twitch_bot.donated(self.store, {"id": "1", "name": "Lisa", "points": 500}); self.assertEqual(self.points(), 1850)
        self.assertEqual(esc.everybody(self.store.get("escalation")["givers"]), [["Ben", "2 Subs + 2 Subs verschenkt", 1250], ["Lisa", "5 €", 500], ["Mia", "100 Bits", 100]])

    def test_off_means_off(self):
        self.store.change(lambda s: s["escalation"].update(on=False))
        self.write(bits=5000); self.step(3)
        self.assertEqual((self.points(), self.seen(), self.said), (0, None, []))

    def test_names_of_donations_are_checked(self):
        twitch_bot.donated(self.store, {"id": "1", "name": "H1tler", "points": 100})
        self.assertEqual(list(self.store.get("escalation")["givers"]), ["Jemand"])

    def test_a_stage_shows_who_gave_what(self):
        self.notice("sub", name="Ben", sub_tier="1000"); self.write(bits=250); self.step(1)   # stage 3
        show = self.seen()["show"]
        self.assertEqual((show["level"], show["was"], show["name"], show["what"], show["kind"], show["volume"]), (3, 0, "Mia", "250 Bits", "bits", 80))
        self.assertEqual(show["givers"], [["Ben", "1 Sub", 250], ["Mia", "250 Bits", 250]])
        self.assertIn("ESKALATIONSSTUFE 3", self.said[-1]); self.assertIn("250 Bits", self.said[-1])
        self.step(12); self.assertIsNone(self.seen()["show"]); self.assertEqual((self.fired, self.store.get("chaos")), ([], {}), "nothing of the chaos any more")
        self.write(bits=10); self.step(2); self.assertIsNone(self.seen()["show"], "no new stage, no show"); self.assertEqual((self.seen()["gift"]["name"], self.seen()["gift"]["what"]), ("Mia", "10 Bits"))
        self.step(esc.GIFT); self.assertIsNone(self.seen()["gift"])

    def test_the_big_party(self):
        self.write(bits=300); self.write(bits=2400, name="Ben")
        self.assertEqual(self.points(), 200, "the rest counts for the next round")
        self.step(2); show = self.seen()["show"]
        self.assertEqual((show["level"], self.seen()["meter"]["level"], [g[0] for g in show["givers"]]), (10, 10, ["Ben", "Mia"]))
        self.step(70); self.assertIsNotNone(self.seen()["show"])
        self.step(5); self.assertIsNone(self.seen()["show"]); self.assertIsNone(self.seen()["meter"], "gone after stage 10")
        self.step(300); self.assertIsNone(self.seen()["meter"])
        self.write(bits=10); self.assertEqual(self.seen()["meter"]["level"], 1); self.assertIsNotNone(self.seen()["gift"])

    def test_after_a_test_the_meter_comes_back(self):
        esc.escalation_test(self.store, 10, "Mia", self.now); self.assertEqual(self.seen()["meter"]["level"], 10); self.step(77); self.assertIsNone(self.seen()["meter"])
        self.step(esc.TEST_HIDDEN); self.assertIsNotNone(self.seen()["meter"])

    def test_stop_and_waiting_for_huhnzilla(self):
        self.write(bits=2500); self.step(5); esc.escalation_stop(self.store); self.step(3); self.assertIsNone(self.seen()["show"])
        self.store.edit("flock", lambda f: f.update(zilla=twitch_bot_zilla.new("", "Testhuhn", self.now)))
        esc.escalation_test(self.store, 4, "Mia", self.now); self.step(5); self.assertIsNone(self.seen()["show"], "nobody could see what to write")
        self.store.edit("flock", lambda f: f.update(zilla={})); self.step(2); self.assertEqual(self.seen()["show"]["level"], 4)

    def test_a_new_stage_needs_no_rain_of_grain(self):
        self.write(bits=100); self.assertFalse(self.store.get("flock").get("shows"))
        self.write(bits=1); self.assertTrue(self.store.get("flock").get("shows"))

    def test_picture_music_and_server_have_the_same_length(self):
        root = Path(__file__).resolve().parents[2]
        for file in ("tools/stream-sounds/escalation.py", "frontend/src/stream/escalation-scene.js"):
            text = (root / file).read_text("utf-8")
            bars = dict(re.findall(r"(\d+): (\d+)", re.search(r"BARS = \{(.*?)\}", text)[1]))
            self.assertEqual({int(k): int(v) for k, v in bars.items()}, {n: bars for n, (_, bars) in esc.STAGES.items()}, file)

    def test_the_earthquake_with_and_without_the_program(self):
        chaos.chaos_start(self.store, "quake", self.now); self.step(5)
        self.assertEqual(overlay(self.store)["chaos"]["kind"], "quake"); self.assertNotIn("way", overlay(self.store)["chaos"]); self.assertIsNone(chaos.camera_now(self.store, self.now))
        self.step(9); self.assertIsNone(overlay(self.store)["chaos"])
        chaos.chaos_start(self.store, "quake", self.now)
        chaos.camera_report(self.store, f"{chaos.camera_now(self.store, self.now)['id']},0.88,0.17,0.19,0.23", self.now)
        way = chaos.camera_now(self.store, self.now)["way"]
        self.assertEqual((way[0], way[-1]), ([0.88, 0.17, 0, 1], [0.88, 0.17, 0, 1])); self.assertGreater(max(abs(p[2]) for p in way), 4)

    def test_stages_wait_for_each_other_and_the_highest_wins(self):
        chaos.chaos_start(self.store, "crash", self.now)
        self.write(bits=100); self.write(bits=300, name="Ben"); self.step(3)
        self.assertIsNone(self.seen()["show"])
        self.step(15); show = self.seen()["show"]
        self.assertEqual((show["level"], show["was"], show["name"]), (2, 0, "Ben"))

    def test_it_cools_down_stage_by_stage_and_starts_anew_with_every_stream(self):
        self.write(bits=500); self.step(12); self.assertEqual(self.seen()["meter"]["level"], 3)
        self.now += 600; self.step(1); self.assertEqual(self.seen()["meter"]["level"], 2); self.assertIsNone(self.seen()["show"])
        self.now += 1200; self.step(1); self.assertEqual(self.points(), 0)
        self.store.change(lambda s: s["escalation"].update(cool=0))
        self.write(bits=500); self.step(12); self.now += 9999; self.step(1); self.assertEqual(self.points(), 500)
        self.store.set("live", {"id": "new"}); self.write(bits=20); self.assertEqual(self.points(), 20)

    def test_the_chat_can_ask(self):
        self.write("!pegel"); self.assertIn("Eskalationsstufe 0 von 10", self.said[-1])

    def test_what_streamlabs_says(self):
        def line(**one):
            return "42" + json.dumps(["event", {"type": "donation", "message": [{"_id": "a", "name": "Lisa", "amount": "13.37", "currency": "EUR", **one}], "event_id": "e"}])
        self.assertEqual(donations.donations_in(line()), [{"id": "a", "name": "Lisa", "points": 1337}])
        self.assertEqual(donations.donations_in(line(amount=10, currency="USD"))[0]["points"], 900)
        for bad in (line(amount="nan"), line(amount="x"), line(currency="XYZ"), line(repeat=True), "42[]", "2", "42{", '42["event",{"type":"bits","message":[{"amount":"100"}]}]'):
            self.assertEqual(donations.donations_in(bad), [], bad)
        self.assertTrue(donations.once(self.store, "a")); self.assertFalse(donations.once(self.store, "a"))

    def test_a_real_line(self):
        """The whole way against a small server that speaks like Streamlabs."""
        from threading import Thread
        from websockets.sync.server import serve
        event = "42" + json.dumps(["event", {"type": "donation", "message": [{"_id": "z", "name": "Lisa", "amount": "3", "currency": "EUR"}]}])

        def speak(socket):
            if "token=bad" in socket.request.path:
                socket.send('44"Authentication error"'); return
            for text in ('0{"sid":"x"}', "40", event, event):
                socket.send(text)
            for _ in socket:
                pass
        with serve(speak, "127.0.0.1", 0) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            got = []
            self.store.set("donations", {"token": "good"})
            with patch.object(donations, "ADDRESS", f"ws://127.0.0.1:{server.socket.getsockname()[1]}/?token="):
                def give(one):
                    got.append(one); self.store.set("donations", {"token": ""})   # disconnected in the program: the line ends
                donations.listen(self.store, "good", give)
                with self.assertRaises(donations.DonationProblem):
                    donations.try_token("bad")
            server.shutdown()
        self.assertEqual([one["points"] for one in got], [300]); self.assertTrue(self.store.get("donations_line")["connected"])


class ProgramTests(unittest.TestCase):
    def setUp(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from app import twitch_bot_api
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name))
        for p in (patch.object(twitch_bot_api, "Store", lambda: self.store), patch.object(twitch_bot, "sound_list", lambda: [])):
            p.start(); self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(twitch_bot_api.router)
        self.client, self.auth = TestClient(app), {"Authorization": f"Bearer {self.store.open_session('kanal')}"}
        self.store.change(lambda s: s.update(channel="kanal"))

    def ask(self, method, path, body=None, status=200):
        answer = self.client.request(method, f"/api/bot/{path}", headers=self.auth, json=body)
        self.assertEqual(answer.status_code, status, answer.text)
        return answer.json()

    def test_settings_donations_by_hand_and_the_secret_token(self):
        rules = {"on": True, "full": 5000, "sub": 250, "cool": 0, "side": "rechts", "always": False}
        self.ask("POST", "escalation/give", {"name": "Lisa", "euros": 5}, 409)   # still off
        self.assertEqual(self.ask("PUT", "escalation", rules)["escalation"]["full"], 5000)
        self.ask("PUT", "escalation", {**rules, "full": 1}, 422)
        for euros in (0, -5, 1e9):
            self.ask("POST", "escalation/give", {"name": "Lisa", "euros": euros}, 422)
        self.assertEqual(self.ask("POST", "escalation/give", {"name": "Lisa", "euros": 5.5})["escalation"]["points"], 550)
        self.ask("POST", "escalation/test", {"level": 3}, 409)   # a real stage is waiting
        self.assertEqual(self.ask("POST", "escalation/reset")["escalation"]["points"], 0)
        self.assertTrue(self.ask("POST", "escalation/test", {"level": 10})["escalation"]["busy"])
        self.ask("PUT", "escalation/donations", {"token": "kurz"}, 400)
        secret = "geheim" * 10
        with patch("app.twitch_bot_api.try_token"):
            answer = self.ask("PUT", "escalation/donations", {"token": f" {secret} "})
        self.assertTrue(answer["escalation"]["donations"]["saved"]); self.assertNotIn(secret, json.dumps(answer)); self.assertEqual(self.store.get("donations"), {"token": secret})
        self.assertFalse(self.ask("DELETE", "escalation/donations")["escalation"]["donations"]["saved"])
        self.auth = {}; self.ask("POST", "escalation/give", {"name": "Lisa", "euros": 5}, 401)
