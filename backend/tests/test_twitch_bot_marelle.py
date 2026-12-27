"""!marelle: the camera fills the picture, and whoever typed it is asked by name."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import twitch_bot, twitch_bot_chaos as chaos, twitch_bot_escalation as esc, twitch_bot_marelle as marelle
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store
from app.twitch_bot_tts import TtsProblem, clean


class MarelleTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.spoken, self.seconds = 1_797_418_800.0, [], [], 0.9
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: s.update(on=True, channel="streamerin"))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        for fake in (patch("time.time", lambda: self.now), patch.object(marelle, "record", self.record)):
            fake.start(); self.addCleanup(fake.stop)

    def record(self, store, text, voice, timeout):
        self.spoken.append(text)
        if self.seconds is None:
            raise TtsProblem("x")
        return "a" * 32, self.seconds

    def write(self, name="Mia", level=0, text="!Marelle"):
        self.bot.message({"id": "m", "user": f"nr-{name}", "login": name.lower(), "name": name, "level": level, "text": text, "bits": 0})

    def camera(self):
        chaos.camera_report(self.store, f"{chaos.camera_now(self.store, self.now)['id']},0.88,0.17,0.19,0.23", self.now)

    def test_the_whole_show(self):
        self.write("Mia_Maus"); self.assertEqual(self.spoken, ["Mia Maus!"]); self.assertIsNone(overlay(self.store)["chaos"], "waits for the camera")
        self.camera(); show = overlay(self.store)["chaos"]
        self.assertEqual((show["kind"], show["name"], show["voice"], show["face"]), ("marelle", "Mia_Maus", "a" * 32, [50, 45, 50]))
        way = chaos.camera_now(self.store, self.now)["way"]
        self.assertEqual((way[0], way[-1]), ([0.88, 0.17, 0, 1], [0.88, 0.17, 0, 1]))
        x, y, turn, size = way[100]
        self.assertEqual((x, y, turn), (0.5, 0.5, 0)); self.assertGreaterEqual(size * 0.19, 0.999); self.assertGreaterEqual(size * 0.23, 0.999)
        self.now += chaos.LEAD + chaos.LENGTH["marelle"] + 0.1; self.assertIsNone(overlay(self.store)["chaos"])

    def test_not_all_the_time(self):
        self.write(); self.camera(); self.now += 30; self.write("Ben"); self.assertEqual(len(self.spoken), 1); self.assertIn("In 90 Sekunden", self.said[-1])
        self.write("Mod", level=3); self.assertEqual(len(self.spoken), 2)
        self.now += 200; self.write("Ben"); self.assertEqual(len(self.spoken), 3)

    def test_the_last_e_is_silent(self):
        self.assertEqual([clean(t) for t in ("Marelle ist da", "marelles Huhn", "einsmarello")], ["Marell ist da", "marells Huhn", "einsmarello"])

    def test_names_nobody_says(self):
        self.write("Hurensohn"); self.assertEqual(self.spoken, []); self.assertEqual(self.store.get("chaos")["show"]["name"], "")

    def test_without_a_voice_and_with_an_endless_name(self):
        for self.seconds in (None, 5):
            self.write(level=3); self.assertEqual((self.store.get("chaos")["show"]["name"], self.store.get("chaos")["show"]["voice"]), ("Mia", "")); self.now += 60

    def test_only_if_nothing_else_is_there(self):
        self.store.change(lambda s: s["escalation"].update(on=True))
        esc.escalation_test(self.store, 5, "Mia", self.now); esc.escalation_step(self.store, self.store.settings()["escalation"], self.now)
        self.write(level=3); self.assertFalse(self.store.get("chaos").get("show"))
        self.store.change(lambda s: s["marelle"].update(on=False)); self.now += 60; self.write(level=3); self.assertFalse(self.store.get("chaos").get("show"))


if __name__ == "__main__":
    unittest.main()
