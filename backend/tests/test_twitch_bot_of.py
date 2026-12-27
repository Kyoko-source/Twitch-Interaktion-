"""!of: the film with the SEK, and the real timeout at its end."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import twitch_bot, twitch_bot_chaos as chaos, twitch_bot_of as of
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store


class OfTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.out = 1_797_418_800.0, [], []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: s.update(on=True, channel="streamerin"))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        fake = patch("time.time", lambda: self.now); fake.start(); self.addCleanup(fake.stop)

    def write(self, name="Mia", level=0, text="!OF"):
        self.bot.message({"id": "m", "user": f"nr-{name}", "login": name.lower(), "name": name, "level": level, "text": text, "bits": 0})

    def watch(self, seconds):
        for _ in range(seconds):
            self.now += 1; of.of_step(self.store, self.now, lambda *a: self.out.append((round(self.now - self.began), *a)))

    def test_the_film_and_one_timeout_at_its_end(self):
        self.began = self.now; self.write("Mia_Maus"); self.now += 2
        show = overlay(self.store)["chaos"]; self.assertEqual((show["kind"], show["name"], show["out"]), ("of", "Mia_Maus", True)); self.assertNotIn("nr-Mia", str(show))
        self.watch(29); self.assertEqual(self.out, [])
        self.watch(12); self.assertEqual([o[1:3] for o in self.out], [("nr-Mia_Maus", 600)]); self.assertIn(self.out[0][0], (33, 34, 35))
        self.assertIsNone(overlay(self.store)["chaos"])

    def test_nobody_else_gets_one(self):
        self.began = self.now
        self.write("Mod", level=3); self.assertFalse(overlay(self.store)["chaos"]["out"]); self.watch(45)   # Twitch refuses mods
        self.store.change(lambda s: s["of"].update(timeout=False)); self.now += 400; self.write(); self.assertTrue(self.store.get("chaos")["show"]); self.watch(45)
        self.store.change(lambda s: s["of"].update(timeout=True)); self.now += 400; self.write(); self.watch(20)
        chaos.chaos_stop(self.store); self.assertIsNone(overlay(self.store)["chaos"]); self.watch(30)
        self.assertEqual(self.out, [])

    def test_pause_names_and_switch(self):
        self.write("Hurensohn"); self.assertEqual(self.store.get("chaos")["show"]["name"], "Jemand")
        self.now += 100; self.write("Ben"); self.assertIn("In 200 Sekunden", self.said[-1])
        self.now += 300; self.store.change(lambda s: s["of"].update(on=False)); before = self.store.get("of"); self.write("Ben"); self.assertEqual(self.store.get("of"), before)


if __name__ == "__main__":
    unittest.main()
