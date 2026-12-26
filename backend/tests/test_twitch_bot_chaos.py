"""Chaos: the red button, the fake crash, and the way of the stolen facecam."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import twitch_bot, twitch_bot_chaos as chaos
from app.twitch_bot_giant import giant_busy
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store


class ChaosTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.fired = 1_797_418_800.0, [], []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: s.update(on=True))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        clock = patch("time.time", lambda: self.now); clock.start(); self.addCleanup(clock.stop)

    def write(self, name, text):
        self.bot.message({"id": "m", "user": f"nr-{name}", "login": name, "name": name.title(), "level": 0, "text": text})

    def step(self, wait=0.0):
        self.now += wait
        chaos.chaos_step(self.store, self.now, self.fired.append)

    def start(self, kind):
        return chaos.chaos_start(self.store, kind, self.now)

    def show(self):
        return overlay(self.store)["chaos"]

    def press(self, what, name="mia"):
        with patch.object(chaos, "FATES", [f for f in chaos.FATES if f[0] == what]):
            self.write(name, "!drücken")

    def test_only_the_first_press_counts(self):
        self.write("mia", "!drücken"); self.assertEqual(self.said, [], "no button, no answer")
        self.assertTrue(self.start("button")); self.assertFalse(self.start("crash"), "one at a time")
        self.step(3); self.assertEqual(self.show()["kind"], "button")
        self.press("konfetti"); self.press("eier", "ben")
        self.assertEqual((self.show()["name"], self.show()["text"], len(self.said)), ("Mia", "Konfetti!", 1))
        self.step(1); self.assertEqual(self.fired, [])
        self.step(chaos.REVEAL); self.step(1); self.assertEqual(self.fired, ["konfetti"])
        self.step(5); self.assertIsNone(self.show()); self.assertTrue(self.start("button"))

    def test_every_fate_exists(self):
        for what, text, _ in chaos.FATES:
            self.assertTrue(what in ("!nothing", "!crash", "!end", "!giant", "!theft") or what in twitch_bot.WORDS, what)
        for what in ("!crash", "!end"):
            self.start("button"); self.press(what); self.step(chaos.REVEAL)
            self.assertEqual(self.show()["kind"], what[1:]); self.now += 60
        self.assertEqual(self.fired, [])

    def test_the_camera_only_if_the_program_is_there(self):
        self.start("button")
        with patch.object(chaos, "FATES", [("!giant", "x", 1), ("eier", "y", 1)]):
            self.write("mia", "!drücken")
        self.assertEqual(self.show()["text"], "y")
        self.now += 60; self.store.set("camera", {"seen": self.now})
        self.start("button"); self.press("!giant"); self.step(chaos.REVEAL)
        self.assertTrue(giant_busy(self.store, self.now))

    def test_effects_that_are_switched_off(self):
        self.store.change(lambda s: s.update(off=["konfetti"]))
        self.start("button")
        with patch.object(chaos, "FATES", [("konfetti", "x", 1), ("eier", "y", 1)]):
            self.write("mia", "!drücken")
        self.assertEqual(self.show()["text"], "y")

    def test_nobody_presses(self):
        self.start("button"); self.step(61)
        self.assertEqual(self.show()["kind"], "brave")
        self.write("mia", "!drücken"); self.assertEqual(self.said, [])
        self.step(5); self.assertIsNone(self.show())

    def test_the_theft_waits_for_the_program(self):
        self.start("theft")
        asked = chaos.camera_now(self.store, self.now)
        self.assertEqual(list(asked), ["id"]); self.assertIsNone(self.show())
        for bad in ("x", f"{asked['id']},1,2", f"{asked['id']},9,9,1,1", "00000000,0.5,0.5,0.2,0.2", f"{asked['id']},nan,0.5,0.2,0.2"):
            chaos.camera_report(self.store, bad, self.now)
        self.assertEqual(list(chaos.camera_now(self.store, self.now)), ["id"])
        chaos.camera_report(self.store, f"{asked['id']},0.88,0.17,0.19,0.23", self.now)
        chaos.camera_report(self.store, f"{asked['id']},0.1,0.1,0.19,0.23", self.now + 1)   # the first one counts
        go = chaos.camera_now(self.store, self.now)
        self.assertEqual((go["in"], self.show()["age"], self.show()["way"]), (chaos.LEAD, -chaos.LEAD, go["way"]))
        self.step(chaos.LEAD + chaos.LENGTH["theft"] + 0.1)
        self.assertIsNone(self.show()); self.assertIsNone(chaos.camera_now(self.store, self.now))

    def test_no_program(self):
        self.start("theft"); self.step(chaos.PATIENCE + 0.5)
        self.assertIn("Streaming-PC", chaos.chaos_state(self.store, self.now)["problem"]); self.assertEqual(self.fired, [])
        self.store.set("camera", {"seen": self.now})
        self.start("button"); self.press("!theft"); self.step(chaos.REVEAL); self.step(chaos.PATIENCE)
        self.assertEqual(self.fired, ["huehner"], "chickens were promised"); self.assertTrue(self.start("crash"))

    def test_stop(self):
        self.start("button"); self.press("!crash"); chaos.chaos_stop(self.store)
        self.assertIsNone(self.show()); self.step(5); self.assertIsNone(self.show())

    def test_the_way(self):
        for home in ([0.88, 0.17, 0.19, 0.23], [0.1, 0.85, 0.2, 0.2], [0.5, 0.5, 1, 1], [0.9, 0.5, 0.1, 0.6]):
            way = chaos.way(home)
            self.assertEqual(len(way), chaos.LENGTH["theft"] * chaos.RATE + 1)
            for end in (way[0], way[-1]):   # begins and ends exactly where the camera belongs
                self.assertEqual(end, [home[0], home[1], 0, 1])
            jumps = [max(abs(a[0] - b[0]), abs(a[1] - b[1]), abs(a[3] - b[3])) for a, b in zip(way, way[1:])]
            self.assertLess(max(jumps), 0.13, "no jumps")
            self.assertGreater(abs(way[245][2]), 10, "lies crooked")


if __name__ == "__main__":
    unittest.main()
