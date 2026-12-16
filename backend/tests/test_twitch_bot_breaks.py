import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import stream_control, twitch_bot, twitch_bot_api
from app.economy import EconomyStore
from app.twitch_bot_ads import ad_start, ad_stop
from app.twitch_bot_cinema import Cinema, cinema_hide, cinema_next, cinema_start, cinema_stop, silence
from app.twitch_bot_clock import DONE, clock_start, clock_step, length_of
from app.twitch_bot_stats import Stats, on_follow, on_moderation, on_notice
from app.twitch_bot_store import Store


class FakeTwitch:
    channel_id = "1"

    def __init__(self, store):
        self.store, self.pages, self.asked = store, [["a", "b"], ["c"]], []

    def find_channel(self, login): pass

    def call(self, method, path, params):
        self.asked.append(params)
        page = int(params.get("after", 0))
        more = {"cursor": str(page + 1)} if page + 1 < len(self.pages) else {}
        return {"data": [{"id": i, "title": f"Clip {i}", "creator_name": "Mia", "duration": 20} for i in self.pages[page]], "pagination": more}


class Breaks(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store, economy, self.now = Store(Path(folder.name)), EconomyStore(Path(folder.name) / "economy.sqlite3"), 1_760_000_000.0
        for p in (patch.object(stream_control, "economy", lambda: economy), patch.object(stream_control, "Store", lambda: self.store),
                  patch.object(twitch_bot_api, "Store", lambda: self.store), patch.object(twitch_bot, "sound_list", lambda: []), patch("time.time", lambda: self.now)):
            p.start()
            self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(stream_control.router); app.include_router(twitch_bot_api.router)
        self.client, self.auth = TestClient(app), {"Authorization": f"Bearer {self.store.open_session('kanal')}"}
        self.store.change(lambda s: s.update(channel="kanal"))

    def feed(self, **params):
        return self.client.get("/api/stream-control", params=params).json()

    def ask(self, method, path, body=None, status=200):
        answer = self.client.request(method, f"/api/bot/{path}", headers=self.auth, json=body)
        self.assertEqual(answer.status_code, status, answer.text)
        return answer.json()

    # ---- Cinema ----

    def test_every_clip_comes_once_before_one_comes_again(self):
        cinema = Cinema(FakeTwitch(self.store))
        cinema.step()
        self.assertIsNone(self.feed()["cinema"])
        cinema_start(self.store, 0)
        seen = []
        for _ in range(6):
            cinema.step()
            clip = self.feed()["cinema"]["clip"]
            seen.append(clip["id"])
            self.now += 10
            cinema.step()
            self.assertEqual(self.feed()["cinema"]["clip"], clip, "still running")
            self.now += 13
        self.assertEqual((set(seen[:3]), set(seen[3:])), ({"a", "b", "c"}, {"a", "b", "c"}))
        self.assertEqual(clip["by"], "Mia")

    def test_next_hide_and_the_end(self):
        cinema = Cinema(FakeTwitch(self.store))
        cinema_start(self.store, 1)
        cinema.step()
        first = self.feed()["cinema"]["clip"]
        cinema_next(self.store); cinema.step()
        second = self.feed()["cinema"]["clip"]
        self.assertNotEqual(first["id"], second["id"])
        cinema_hide(self.store)
        self.assertEqual(self.ask("GET", "state")["cinema"]["hidden"], [{"id": second["id"], "title": second["title"]}])
        for _ in range(6):
            cinema_next(self.store); cinema.step()
            self.assertNotEqual(self.feed()["cinema"]["clip"]["id"], second["id"])
        self.now += 61
        cinema.step()
        self.assertIsNone(self.feed()["cinema"])
        self.assertEqual(self.ask("DELETE", f"cinema/hidden/{second['id']}")["cinema"]["hidden"], [])

    def test_waits_for_an_advert(self):
        cinema = Cinema(FakeTwitch(self.store))
        cinema_start(self.store, 10); cinema.step()
        ad_start(self.store, 7, "x", 60); cinema.step()
        self.assertIsNone(self.feed()["cinema"]["clip"])
        ad_stop(self.store); cinema.step()
        self.assertTrue(self.feed()["cinema"]["clip"])

    def test_mutes_only_while_an_overlay_shows_it(self):
        self.assertIsNone(silence(self.store))
        cinema_start(self.store, 10)
        asked = lambda: self.client.get("/api/stream-control/ad").json()["ad"]
        self.assertTrue(asked()["id"].startswith("kino-"))
        self.now += 20
        self.assertIsNone(asked())
        self.feed(cinema=self.feed()["cinema"]["id"])
        self.assertTrue(asked())
        self.store.change(lambda s: s["cinema"].update(mute=False))
        self.assertIsNone(asked())
        self.store.change(lambda s: s["cinema"].update(mute=True))
        self.assertTrue(asked())
        cinema_stop(self.store)
        self.assertIsNone(asked())

    def test_an_overlay_with_the_old_address_ends_it_with_a_hint(self):
        cinema_start(self.store, 10)
        cinema = self.feed()["cinema"]["id"]
        self.feed(cinema="other", old=1)
        self.assertTrue(self.feed()["cinema"])
        self.feed(cinema=cinema, old=1)
        self.assertIsNone(self.feed()["cinema"])
        self.assertIn("https://my-aviary.de/stream/control", self.ask("GET", "state")["cinema"]["problem"])

    def test_no_clips_says_so_and_stop_all_ends_it(self):
        twitch = FakeTwitch(self.store); twitch.pages = [[]]
        cinema = Cinema(twitch)
        self.ask("POST", "cinema", {"do": "start"}); cinema.step()
        self.assertIn("keinen Clip", self.ask("GET", "state")["cinema"]["problem"])
        self.ask("POST", "cinema", {"do": "start"})
        self.assertTrue(self.feed()["cinema"])
        self.ask("POST", "fire", {"name": "stopp"})
        self.assertIsNone(self.feed()["cinema"])

    # ---- Timer ----

    def test_lengths(self):
        for text, seconds in (("10", 600), ("5:30", 330), ("1:00:00", 3600), ("90s", 90), ("1h30m", 5400), ("2min", 120), ("", None), ("0", None), ("bald", None), ("99:00:00", 86400)):
            self.assertEqual(length_of(text), seconds, text)

    def left(self):
        run = self.feed()["clock"]
        return run and (run["value"] if run["zero"] is None else run["zero"] - self.now if run["mode"] == "down" else self.now - run["zero"])

    def test_countdown_with_pause_and_effect(self):
        fired = []
        rules = {"mode": "down", "seconds": 60, "label": " Pause ", "place": "mitte", "action": "pizza"}
        self.assertIsNone(self.ask("PUT", "clock", rules)["clock"]["run"])
        self.assertEqual(self.ask("POST", "clock", {"do": "start"})["clock"]["run"]["label"], "Pause")
        self.now += 20
        self.assertAlmostEqual(self.left(), 40, 1)
        self.ask("POST", "clock", {"do": "pause"}); self.now += 500
        self.assertAlmostEqual(self.left(), 40, 1)
        self.ask("POST", "clock", {"do": "pause"}, 400)
        self.ask("POST", "clock", {"do": "resume"})
        self.ask("POST", "clock", {"do": "add", "seconds": 60})
        self.assertAlmostEqual(self.left(), 100, 1)
        self.now += 99; clock_step(self.store, fired.append)
        self.assertEqual(fired, [])
        self.now += 2; clock_step(self.store, fired.append); clock_step(self.store, fired.append)
        self.assertEqual(fired, ["pizza"])
        self.assertTrue(self.feed()["clock"])
        self.now += DONE
        self.assertIsNone(self.feed()["clock"])
        self.ask("POST", "clock", {"do": "add", "seconds": 60}, 400)
        self.ask("PUT", "clock", {**rules, "action": "quatsch"}, 400)
        self.ask("PUT", "clock", {**rules, "seconds": 0}, 422)

    def test_counting_up_has_no_end(self):
        fired = []
        clock_start(self.store, "up", 0)
        self.now += 5000; clock_step(self.store, fired.append)
        self.assertAlmostEqual(self.left(), 5000, 1)
        self.ask("POST", "clock", {"do": "add", "seconds": -9000})
        self.assertAlmostEqual(self.left(), 0, 1)
        self.ask("POST", "clock", {"do": "stop"})
        self.assertIsNone(self.feed()["clock"])
        self.assertEqual(fired, [])

    # ---- Credits ----

    def test_credits_name_everybody_but_the_forgotten_and_banned(self):
        self.ask("POST", "credits", {"on": True}, 400)   # nothing counted yet
        stats = Stats(self.store)
        stats.on_air({"id": "s1", "started_at": "2025-10-09T08:00:00Z", "title": "Horror!", "game_name": "After Play", "viewer_count": 5})
        for user, name, n in (("1", "Mia", 3), ("2", "Ben", 1), ("3", "Troll", 9), ("4", "Scheu", 2), ("5", "Kanal", 4)):
            for _ in range(n):
                stats.message(user, name.lower(), name)
        for user, name in (("1", "Mia"), ("4", "Scheu"), ("6", "Leise")):
            on_follow({"user_id": user, "user_name": name}, stats)
        on_notice({"notice_type": "sub", "chatter_user_id": "2", "chatter_user_name": "Ben"}, stats)
        on_notice({"notice_type": "community_sub_gift", "chatter_is_anonymous": True, "chatter_user_name": "Geheim", "community_sub_gift": {"total": 5}}, stats)
        on_moderation({"action": "ban", "moderator_user_name": "Moni", "ban": {"user_name": "Troll"}}, stats, "bot")
        stats.add("duel", "Mia"); stats.flush()
        stats.forget("4")
        on_follow({"user_id": "4", "user_name": "Scheu"}, stats); stats.flush()
        self.assertIsNone(self.client.get("/api/stream-control/credits").json()["credits"], "nothing is public before it is on stream")
        self.ask("POST", "credits", {"on": True})
        found = self.client.get("/api/stream-control/credits").json()["credits"]
        sections = {s["title"].split(" ", 1)[1]: s["names"] for s in found["sections"]}
        self.assertEqual(sections["Neue Follower"], ["Leise", "Mia"])
        self.assertEqual((sections["Subs"], sections["Aufgepasst haben"], sections["Im Chat dabei"]), (["Ben"], ["Moni"], ["Mia", "Ben"]))
        self.assertEqual(sections["Sieger der Hühner-Duelle"], ["Mia · 1×"])
        self.assertNotIn("Scheu", json.dumps(found)); self.assertNotIn("Troll", json.dumps(found)); self.assertNotIn("Geheim", json.dumps(found))
        totals = self.ask("GET", "stats")["totals"]
        self.assertEqual((totals["follows"], totals["gifts"]), (4, 5), "still counted, only without a name")
        self.now += 301
        self.assertIsNone(self.client.get("/api/stream-control/credits").json()["credits"])

    # ---- Chat ----

    def test_chat(self):
        said, fired = [], []
        bot = twitch_bot.Commands(self.store, lambda effect, *_, **__: fired.append(effect), said.append, lambda: [])
        chat = lambda text, level=3: bot.handle("9", text, level, "Mod")
        for text in ("!timer 5", "!kino", "!abspann"):
            chat(text, 2)
        self.assertEqual((self.feed()["clock"], self.feed()["cinema"], said, fired), (None, None, [], []))
        chat("!timer 5:30 Kurze Pause")
        self.assertEqual((self.feed()["clock"]["label"], round(self.left())), ("Kurze Pause", 330))
        chat("!timer +2"); self.assertEqual(round(self.left()), 450)
        chat("!timer pause"); self.assertIsNone(self.feed()["clock"]["zero"])
        chat("!timer weiter"); self.assertIsNotNone(self.feed()["clock"]["zero"])
        chat("!timer hoch Boss"); self.assertEqual((self.feed()["clock"]["mode"], self.feed()["clock"]["label"]), ("up", "Boss"))
        chat("!timer stopp"); self.assertIsNone(self.feed()["clock"])
        self.assertEqual(said, [])
        chat("!timer quatsch"); self.assertIn("So geht's", said[-1])
        chat("!kino 7"); self.assertEqual(self.feed()["cinema"]["until"], self.now + 420)
        self.assertIn("7 Minuten", said[-1])
        chat("!kino stopp"); self.assertIsNone(self.feed()["cinema"])
        chat("!abspann"); self.assertEqual(fired, [])
        Stats(self.store).on_air({"id": "s1", "started_at": "2025-10-09T08:00:00Z"})
        chat("!abspann"); chat("!abspann stopp")
        self.assertEqual(fired, ["credits", "credits-stop"])


if __name__ == "__main__":
    unittest.main()
