import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import twitch_bot, twitch_bot_party
from app.twitch_bot_party import look_at_party, party_left, party_start, party_stop, seconds_of
from app.twitch_bot_show import overlay
from app.twitch_bot_spotify import SongProblem
from app.twitch_bot_store import Store


class PartyTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store, self.now, self.said = Store(Path(folder.name)), 1000.0, []
        self.player, self.broken = {"is_playing": True, "device": {"volume_percent": 29, "supports_volume": True}}, False
        self.spotify = SimpleNamespace(connected=lambda: True, sees_queue=lambda: True, call=self.call)
        p = patch.object(twitch_bot_party.time, "time", lambda: self.now)
        p.start(); self.addCleanup(p.stop)
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)

    def call(self, method, path, **params):
        if self.broken:
            raise SongProblem("weg")
        if method == "PUT":
            self.player["device"]["volume_percent"] = params["volume_percent"]
        return self.player

    volume = property(lambda self: self.player["device"]["volume_percent"])

    def look(self, later=0.0):
        self.now += later
        return look_at_party(self.store, self.spotify)

    def test_length(self):
        for text, seconds in (("90", 90), ("2m", 120), ("2 min", 120), ("1:30", 90), ("1m 30s", 90), ("45 Sekunden", 45), ("3 Minuten", 180), ("1", 10), ("9999", 600), ("99m", 600)):
            self.assertEqual(seconds_of(text), seconds, text)
        for text in ("", "lang", "-5", "2x", "5 5 5"):
            self.assertIsNone(seconds_of(text), text)

    def test_louder_and_back_again(self):
        self.look()
        party_start(self.store, 60)
        self.assertIsNone(overlay(self.store)["party"], "waits until the music is checked")
        self.look()
        self.assertEqual((self.volume, overlay(self.store)["party"]["beat"]), (80, False))
        self.look(30)
        party_start(self.store, 60)   # made longer: the real old volume must not be forgotten
        self.look(); self.look(59)
        self.assertEqual(self.volume, 80)
        self.broken = True
        self.look(2)
        self.broken = False
        self.look(5)
        self.assertEqual((self.volume, self.store.get("party")), (29, {}))

    def test_without_music(self):
        self.store.change(lambda s: s["party"].update(parts=["ball"], palette="gold"))
        before = self.volume
        party_start(self.store, 60); self.look()
        party = overlay(self.store)["party"]
        self.assertEqual((self.volume, party["beat"], party["parts"], party["palette"]), (before, False, ["ball"], "gold"))

    def test_changed_by_hand_silence_and_no_spotify(self):
        party_start(self.store, 60); self.look()
        self.player["device"]["volume_percent"] = 50
        self.look(61)
        self.assertEqual(self.volume, 50, "the streamer's own change stays")
        self.player["device"]["volume_percent"] = 95
        party_start(self.store, 60); self.look()
        self.assertEqual(self.volume, 95, "never quieter than before")
        self.look(61)
        self.player["is_playing"] = False
        party_start(self.store, 60); self.look()
        self.assertEqual((self.volume, overlay(self.store)["party"]["beat"]), (95, True), "the disco brings its own music")
        party_stop(self.store)
        self.assertIsNone(overlay(self.store)["party"])
        self.look()
        self.broken = True
        party_start(self.store, 60); self.look()
        self.assertTrue(overlay(self.store)["party"], "a party without Spotify is still a party")
        self.assertIn("nicht lauter", self.store.get("party")["problem"])

    def test_chat(self):
        chat = lambda text, level=0, user="u": self.bot.handle(user, text, level, user.title())
        chat("!party 60")
        self.assertEqual((self.said, party_left(self.store) > 0), ([], False), "only mods by default")
        chat("!party lang", 3)
        self.assertIn("So geht's", self.said[-1])
        chat("!party 2m", 3)
        self.assertIn("2 Minuten lang", self.said[-1])
        self.assertEqual(party_left(self.store), 120)
        chat("!party stopp", 3)
        self.look()
        self.store.change(lambda s: s["party"].update(who="alle", seconds=30))
        chat("!party")
        self.assertIn("verschnaufen", self.said[-1])
        self.now += 301
        chat("!party")
        self.assertIn("30 Sekunden lang", self.said[-1])
        self.now += 11
        chat("!party", user="x")
        self.assertIn("läuft doch schon", self.said[-1])
        chat("!party stopp", user="x")
        self.assertGreater(party_left(self.store), 0, "viewers cannot end it")


if __name__ == "__main__":
    unittest.main()
