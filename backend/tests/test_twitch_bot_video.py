import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import stream_control, twitch_bot, twitch_bot_video
from app.twitch_bot_store import Store
from app.twitch_bot_video import VideoProblem, parse, share

ID = "jNQXAC9IVRw"


class VideoTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store, self.events, self.status, self.title = Store(Path(folder.name)), [], 200, "Me at the zoo"
        get = lambda url, params, timeout: SimpleNamespace(status_code=self.status, raise_for_status=lambda: None, json=lambda: {"title": self.title})
        for p in (patch.object(twitch_bot_video.requests, "get", get),
                  patch.object(stream_control, "add_event", lambda *a, **k: self.events.append((*a, k["video"])) or {"id": len(self.events)})):
            p.start()
            self.addCleanup(p.stop)

    def test_links(self):
        for text, start in ((f"https://www.youtube.com/watch?v={ID}", 0), (f"https://youtu.be/{ID}?si=x&t=43", 43), (f"youtube.com/watch?app=desktop&v={ID}&t=1m3s", 63),
                            (f"schaut mal https://m.youtube.com/shorts/{ID} lol", 0), (f"https://www.youtube.com/live/{ID}?t=1h0m5s", 3605), (f"https://youtu.be/{ID}?t=quatsch", 0)):
            self.assertEqual(parse(text), (ID, start), text)
        for text in ("", "hallo", f"https://boese.example/watch?v={ID}", f"https://youtube.com.boese.example/watch?v={ID}", f"https://boese.example/?x=https://youtu.be/{ID}",
                     "https://youtu.be/kurz", "https://www.youtube.com/@kanal", "https://youtu.be/../../../../x", "https://[", f"javascript:youtu.be/{ID}"):
            self.assertIsNone(parse(text), text)

    def test_share(self):
        self.assertEqual(share(self.store, f"https://youtu.be/{ID}?t=5"), "Me at the zoo")
        self.assertEqual(self.events, [("youtube", 30, f"{ID}:5")])
        for status in (400, 401, 404):
            self.status = status
            with self.assertRaisesRegex(VideoProblem, "gibt es nicht"):
                share(self.store, f"https://youtu.be/{ID}")
        self.status, self.title = 200, "Sieg Heil"
        with self.assertRaisesRegex(VideoProblem, "zeige ich nicht"):
            share(self.store, f"https://youtu.be/{ID}")
        self.title = "ok"
        for _ in range(3):
            share(self.store, f"https://youtu.be/{ID}")
        with self.assertRaisesRegex(VideoProblem, "warten schon"):
            share(self.store, f"https://youtu.be/{ID}")

    def test_channel_points_and_link_protection(self):
        settled, deleted = [], []
        bot = twitch_bot.Commands(self.store, lambda *a, **k: None, lambda _: None, lambda: [], lambda: 1000.0, delete=lambda i: deleted.append(i) or True)
        self.store.change(lambda s: (s["rewards"].update(r={"title": "V", "cost": 500, "action": "video"}), s["guard"].update(links=True)))
        twitch = SimpleNamespace(settle=lambda *args: settled.append(args[2]), user_id="bot", channel_id="1")
        for text in (f"https://youtu.be/{ID}", "kein Link"):
            twitch_bot.on_redemption({"id": "x", "user_name": "Mia", "user_input": text, "reward": {"id": "r"}}, twitch, bot)
        self.assertEqual(settled, [False], "the points for a shown video are settled later")
        self.assertEqual(self.store.recent()[0]["text"], "🎬 Me at the zoo")
        chat = lambda number, **more: twitch_bot.on_chat({"message_id": number, "chatter_user_id": "u", "chatter_user_login": "mia", "chatter_user_name": "Mia",
                                                          "message": {"text": f"https://youtu.be/{ID}"}, **more}, twitch, bot)
        chat("bezahlt", channel_points_custom_reward_id="r")
        self.assertEqual(deleted, [], "the link of a redeemed reward stays")
        chat("fremd", channel_points_custom_reward_id="andere")
        chat("normal")
        self.assertEqual(deleted, ["fremd", "normal"])


if __name__ == "__main__":
    unittest.main()
