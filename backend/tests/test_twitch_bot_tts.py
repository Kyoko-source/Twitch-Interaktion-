import io
import os
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import stream_control, twitch_bot, twitch_bot_tts
from app.twitch_bot_store import Store
from app.twitch_bot_tts import TtsProblem, clean, forbidden, speak


def spoken(seconds):
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(1000)
        wav.writeframes(b"\0\0" * int(1000 * seconds))
    return out.getvalue()


class TtsTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store, self.events, self.sent, self.seconds = Store(Path(folder.name)), [], [], 3
        self.speakers = []

        def post(url, json, timeout):
            self.sent.append((json["voice"], json["text"]))
            return SimpleNamespace(content=spoken(self.seconds), raise_for_status=lambda: None)
        for p in (patch.object(twitch_bot_tts.requests, "post", post),
                  patch.object(stream_control, "add_event", lambda effect, seconds, video=None, sound=None: (self.events.append((effect, seconds, sound)), self.speakers.append(video)))):
            p.start()
            self.addCleanup(p.stop)

    def test_speaks_and_tidies_up(self):
        speak(self.store, "Hallo Marelleeeeeeee!")
        self.assertEqual(self.sent, [("thorsten", "Hallo Marelleee!")])
        effect, seconds, name = self.events[0]
        self.assertEqual((effect, seconds), ("tts", 4))
        file = self.store.folder / "tts" / f"{name}.wav"
        app = FastAPI()
        app.include_router(stream_control.router)
        with patch.object(stream_control, "Store", lambda: self.store):
            client = TestClient(app)
            self.assertEqual(client.get(f"/api/stream-control/tts/{name}").content, file.read_bytes())
            self.assertEqual(client.get(f"/api/stream-control/tts/{'0' * 32}").status_code, 404)
            self.assertIn(client.get("/api/stream-control/tts/..%2Ftwitch_bot").status_code, (404, 422))
        os.utime(file, (1, 1))
        speak(self.store, "Nochmal", "Mia")
        self.assertEqual(self.speakers, [None, "Mia"], "her chicken moves its beak")
        self.assertFalse(file.exists())

    def test_refuses(self):
        for text in ("", "\u200b", "schau auf boese.example/x", "https://twitch.tv/mia", "du N3ger", "n e g e r", "HUUURENSOHN", "huren sohn", "Sieg  Heil", "niiiggger", "n!gga"):
            with self.assertRaises(TtsProblem, msg=text):
                speak(self.store, text)
        self.seconds = 31
        with self.assertRaisesRegex(TtsProblem, "zu lang"):
            speak(self.store, "langsam")
        self.seconds = 25
        for _ in range(3):
            speak(self.store, "voll")
        with self.assertRaisesRegex(TtsProblem, "warten schon"):
            speak(self.store, "voll")
        self.store.change(lambda s: s["tts"].update(on=False))
        with self.assertRaisesRegex(TtsProblem, "aus"):
            speak(self.store, "x")

    def test_normal_sentences_are_fine(self):
        for text in ("Meine Gerda kommt weniger gern", "Das Wasser ist nass", "Wie geht es dir? 3 zu 1!", "Ich hab 100 % Glück", "Wir haben heute gewonnen, sieg!", "Ihr vergaßt das, vergiss es nicht", "Nigeria spielt gegen die Mongolei", "Wie kann er so rennen, Egon?"):
            self.assertFalse(forbidden(text, ["ass", "kaese"]), text)
            self.assertEqual(clean(text), text)
        for text, words in (("Hi 😂😂 😂", "Hi, gesicht mit freudentränen"), ("🐔", "huhn"), ("Ich ❤️ dich 👋🏽!", "Ich, rotes herz, dich, winkende hand!"),
                            ("👍👍🍕", "daumen hoch, pizza")):
            self.assertEqual(clean(text).lower(), words.lower())
        self.assertEqual(clean("🐔🍕" * 30).count("Pizza") + clean("🐔🍕" * 30).count("pizza"), 5)
        self.assertTrue(forbidden("So ein Käsebrot", ["kaese"]))
        self.assertEqual(len(clean("wort " * 100)), 199)

    def test_chat_and_channel_points(self):
        said, clock = [], [1000.0]
        bot = twitch_bot.Commands(self.store, lambda *a, **k: None, said.append, lambda: [], lambda: clock[0])

        def chat(text, level=0):
            clock[0] += 11
            bot.message({"id": "m", "user": "u", "login": "u", "name": "Mia", "level": level, "text": text})
        chat("!tts Hallo")
        self.assertEqual(self.sent, [], "only mods at first")
        chat("!tts Hallo Kappa", 3)
        self.assertEqual(self.sent[-1][1], "Hallo Kappa")
        self.store.change(lambda s: s["tts"].update(who="alle", voice="kerstin"))
        chat("!tts eins"); chat("!tts zwei")
        self.assertEqual(self.sent[-1], ("kerstin", "eins"))
        self.assertIn("Sekunden", said[-1])
        clock[0] += 30
        chat("!tts www.boese.example")
        self.assertEqual(said[-1], "@Mia Links lese ich nicht vor.")
        settled = []
        twitch = SimpleNamespace(settle=lambda *args: settled.append(args[2]))
        self.store.change(lambda s: s["rewards"].update(r={"title": "V", "cost": 1, "action": "tts"}))
        redeem = lambda text: twitch_bot.on_redemption({"id": "x", "user_name": "Mia", "user_input": text, "reward": {"id": "r"}}, twitch, bot)
        redeem("Hallo Stream"); redeem("Hurensohn")
        self.assertEqual(settled, [True, False])
        self.assertEqual(self.sent[-1][1], "Hallo Stream")


if __name__ == "__main__":
    unittest.main()
