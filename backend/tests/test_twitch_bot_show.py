import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import twitch_bot, twitch_bot_show
from app.twitch_bot_show import look_at_song, overlay, wish
from app.twitch_bot_store import Store


class ShowTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.fired = 1000.0, [], []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: s.update(channel="streamerin"))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: self.fired.append(a), self.said.append, lambda: [], lambda: self.now)

    def write(self, user, text="hallo", level=0, wait=5):
        self.now += wait
        self.bot.message({"id": "m", "user": user, "login": user, "name": user.title(), "level": level, "text": text})

    def test_goal(self):
        self.write("mia")
        self.store.change(lambda s: s["goal"].update(on=True, target=10, label="Marelle tanzt"))
        for _ in range(5):
            self.write("mia")
        for _ in range(20):
            self.write("mia", wait=0.1)
        self.write("nightbot")
        self.assertEqual(overlay(self.store)["goal"], {"n": 5, "target": 10, "label": "Marelle tanzt", "place": "oben", "rounds": 0}, "hammering does not count")
        self.write("ben", "!ziel")
        self.assertEqual(self.said, ["🎯 Marelle tanzt: 6 von 10 Nachrichten"])
        for n in range(4):
            self.write(f"u{n}")
        self.assertEqual(self.fired, [("fireworks", 20)])
        self.assertIn("Geschafft! 10 Nachrichten", self.said[-1])
        self.assertEqual((overlay(self.store)["goal"]["n"], overlay(self.store)["goal"]["rounds"]), (0, 1))
        self.write("mia"); self.write("mia")
        self.store.set("live", {"id": "neuer Stream"})
        self.write("mia")
        self.assertEqual(overlay(self.store)["goal"]["n"], 1, "every broadcast starts anew")

    def test_raffle(self):
        self.write("mia", "!los")
        self.assertEqual(self.said, ["Gerade läuft keine Verlosung."])
        self.write("mia", "!verlosung start Alles")
        self.write("mod", "!verlosung ziehen", 3)
        self.write("mod", "!verlosung start  Ein   Steam-Key", 3)
        self.assertEqual(self.said[1:], ["Es läuft gerade keine Verlosung.", "🎟️ Verlosung: Ein Steam-Key! Schreib !los und du bist dabei."])
        self.write("mod", "!verlosung ziehen", 3)
        self.assertEqual(self.said[-1], "Es macht noch niemand mit.")
        self.write("mia", "!los"); self.write("ben", "!los", wait=1); self.write("mia", "!los", wait=1); self.write("streamerin", "!los", 3, wait=1)
        self.assertEqual(self.said[-2:], ["🎟️ Dabei: Mia (1 im Topf)", "Wer verlost, macht nicht mit. 😄"])
        self.now += 20
        self.bot.raffle.tick()
        self.assertEqual(self.said[-1], "🎟️ Dabei: Ben (2 im Topf)")
        self.assertEqual(overlay(self.store)["raffle"]["count"], 2)
        before = len(self.said)
        self.write("mod", "!verlosung ziehen", 3)
        self.assertEqual(len(self.said), before, "the chat only learns it after the drawing on stream")
        first = overlay(self.store)["raffle"]
        self.assertIn(first["winner"], first["names"])
        self.write("mod", "!verlosung ziehen", 3)
        self.assertIn("gerade gezogen", self.said[-1])
        with patch.object(twitch_bot_show.time, "time", lambda later=time.time() + 11: later):
            self.bot.raffle.tick(); self.bot.raffle.tick()
            self.assertEqual(self.said[-1], f"🎉 @{first['winner']} gewinnt Ein Steam-Key! Herzlichen Glückwunsch!")
            self.assertEqual(sum("gewinnt" in line for line in self.said), 1)
            self.write("mod", "!verlosung ziehen", 3)
            second = overlay(self.store)["raffle"]
            self.assertEqual({first["winner"], second["winner"]}, {"Mia", "Ben"}, "never the same person twice")
            self.assertNotEqual(first["id"], second["id"])
        self.write("mod", "!verlosung stopp", 3)
        self.assertIsNone(overlay(self.store)["raffle"])

    def test_raffle_for_some_only(self):
        self.store.change(lambda s: s["raffle"].update(who="subs"))
        self.write("mod", "!verlosung start", 3)
        self.write("mia", "!los"); self.write("abo", "!los", 1)
        self.assertEqual(list(self.store.get("raffle")["entries"]), ["abo"])

    def test_current_song(self):
        item = lambda name, uri: {"name": name, "uri": uri, "artists": [{"name": "Toto"}], "album": {"images": [
            {"url": f"https://i.scdn.co/image/{size}"} for size in (640, 300, 64)]}}
        playing = {"is_playing": True, "item": item("Africa", "a")}
        spotify = SimpleNamespace(connected=lambda: True, call=lambda *_: playing)
        look_at_song(self.store, spotify)
        self.assertIsNone(overlay(self.store)["song"], "off by default")
        self.store.change(lambda s: s["songs"].update(show=True))
        wish(self.store, {"uri": "a"}, "Mia")
        self.assertEqual(look_at_song(self.store, spotify), 5)
        self.assertEqual(overlay(self.store)["song"], {"title": "Africa", "artist": "Toto", "cover": "https://i.scdn.co/image/300", "by": "Mia", "corner": "unten-links"})
        playing["item"] = {**item("Rosanna", "b"), "album": {"images": [{"url": "https://boese.example/x"}]}}
        look_at_song(self.store, spotify)
        self.assertEqual((overlay(self.store)["song"]["by"], overlay(self.store)["song"]["cover"]), ("", ""))
        playing["item"] = item("Africa", "a")
        look_at_song(self.store, spotify)
        self.assertEqual(overlay(self.store)["song"]["by"], "", "the wish has been played")
        with patch.object(twitch_bot_show.time, "time", lambda later=time.time() + 60: later):
            self.assertIsNone(overlay(self.store)["song"], "Spotify no longer answers")
        playing["is_playing"] = False
        look_at_song(self.store, spotify)
        self.assertEqual(self.store.get("song"), {})

    def test_old_settings_get_the_new_fields(self):
        self.store.set("settings", {"songs": {"on": False, "who": "subs", "pause": 5}, "counters": {}})
        s = self.store.settings()
        self.assertEqual((s["songs"], s["counters"]), ({"on": False, "who": "subs", "pause": 5, "show": False, "corner": "unten-links"}, {}))


if __name__ == "__main__":
    unittest.main()
