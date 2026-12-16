import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import stream_control, twitch_bot, twitch_bot_video
from app.twitch_bot_client import NotReady, Twitch
from app.twitch_bot_stats import Stats, on_follow, on_moderation, on_notice
from app.twitch_bot_store import Store

NOON = 1_797_418_800.0   # 2026-12-16, 12:00 in Berlin
SOUNDS = [{"id": "tuturu", "label": "Tuturu"}]


def stamp(at):
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(at)) + ".123456789Z"


class StatsTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said = NOON, []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: s.update(channel="streamerin"))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: SOUNDS, lambda: self.now, delete=lambda _: True)
        self.stats = self.bot.stats = self.bot.extras.stats = Stats(self.store, lambda: self.now)

    def write(self, user, text="hallo", level=0, n=1, **more):
        for _ in range(n):
            self.now += 1
            self.bot.message({"id": "m", "user": user, "login": user, "name": user.title(), "level": level, "text": text, **more})

    def live(self, number="s1", viewers=10, started=None):
        return {"id": number, "started_at": stamp(started or self.now), "viewer_count": viewers, "title": "Horror", "game_name": "Spiel"}

    def broadcast(self, number, minutes, write=lambda: None):
        start = self.now
        for minute in range(minutes):
            self.stats.on_air(self.live(number, 10 + minute, start))
            if minute == 1:
                write()
                self.stats.flush()
            self.now += 60
        said = ""
        for _ in range(4):
            said = self.stats.on_air(None) or said
            self.now += 60
        return said

    def test_a_broadcast_from_start_to_summary(self):
        def chat():
            self.write("mia", n=3); self.write("ben"); self.write("streamerin", level=3, n=9); self.write("nightbot", n=5)
            self.write("mia", "!konfetti"); self.write("ben", "!tuturu", level=3); self.write("mia", "cheer100", bits=100)
            on_follow({}, self.stats)
            on_notice({"notice_type": "raid", "raid": {"user_name": "Kollegin", "viewer_count": 4}}, self.stats)
            on_notice({"notice_type": "community_sub_gift", "community_sub_gift": {"total": 5}}, self.stats)
            on_notice({"notice_type": "sub_gift", "sub_gift": {"community_gift_id": "x"}}, self.stats)
            on_notice({"notice_type": "shared_chat_sub", "shared_chat_sub": {}}, self.stats)
        text = self.broadcast("s1", 20, chat)
        self.assertIn("16 Nachrichten von 3 Leuten, 3 davon zum ersten Mal", text)
        self.assertIn("Am meisten geschrieben hat Mia.", text)
        found = self.stats.overview("stream")
        total = found["totals"]
        self.assertEqual([total[k] for k in ("messages", "chatters", "effects", "sounds", "bits", "follows", "raids", "gifts", "subs", "peak")], [16, 3, 1, 1, 100, 1, 1, 5, 0, 29])
        self.assertEqual((total["average"], total["minutes"], found["streams"][0]["live"]), (20, 19, False))
        self.assertEqual(found["top"]["effect"], [{"name": "🎉 Konfetti", "n": 1}])
        self.assertEqual([p["name"] for p in found["writers"]], ["Mia", "Ben"], "without the streamer")
        self.assertEqual(sum(p["messages"] for p in found["curve"]), 16)
        self.assertIsNone(found["before"])
        self.now += 86400
        self.assertEqual(self.broadcast("s2", 20, lambda: self.write("mia")).count("1 Nachricht von 1 Person."), 1)
        newest = self.stats.overview("stream")
        self.assertEqual((newest["totals"]["messages"], newest["before"]["messages"]), (1, 16))
        self.assertEqual(self.stats.overview("stream", "s1")["totals"]["messages"], 16)
        week = self.stats.overview("7")
        self.assertEqual((week["totals"]["messages"], week["totals"]["streams"], len(week["curve"]), week["before"]), (17, 2, 7, None))
        self.assertEqual(self.stats.overview("all")["totals"]["messages"], 17)

    def test_short_breaks_and_a_switched_off_summary(self):
        self.store.change(lambda s: s["stats"].update(summary=False))
        self.assertEqual(self.broadcast("s1", 15, lambda: self.write("mia")), "")
        self.broadcast("s2", 3)   # back after four minutes with a new number from Twitch
        self.assertEqual([s["id"] for s in self.stats.overview("stream")["streams"]], ["s1"])

    def test_chat_answers_and_being_forgotten(self):
        self.write("mia", n=2); self.write("ben")
        self.write("mia", "!stats"); self.write("ben", "!top")
        self.assertIn("du hast 3 Nachrichten geschrieben", self.said[0])
        self.assertIn("1. Mia (3) · 2. Ben (2)", self.said[1])
        self.now += 60
        self.write("mia", "!vergissmich"); self.write("mia", n=4); self.now += 60; self.write("mia", "!stats")
        self.assertIn("gelöscht", self.said[2])
        self.assertIn("nicht mit", self.said[3])
        self.stats.flush()
        found = self.stats.overview("7")
        self.assertEqual([p["name"] for p in found["writers"]], ["Ben"])
        with self.stats.db() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM person_name WHERE name='Mia'").fetchone()[0], 0)
        self.now += 60
        self.write("mia", "!zählmich"); self.write("mia"); self.stats.flush()
        self.assertEqual(len(self.stats.overview("7")["writers"]), 2)

    def test_mod_actions(self):
        self.store.change(lambda s: s["guard"].update(links=True))
        self.write("moni", "!bot pause 30", level=3)
        self.write("moni", "!gibtsnicht", level=3)
        self.write("troll", "https://boese.example/x")
        mod = lambda action, who="1", **info: on_moderation({"action": action, "moderator_user_id": who, "moderator_user_name": "Moni", **info}, self.stats, "bot")
        mod("ban", ban={"user_name": "Troll", "reason": "nervt"})
        mod("timeout", timeout={"user_name": "Troll", "expires_at": stamp(self.now + 600)})
        mod("delete", delete={"user_name": "Troll", "message_body": "geheimer Text"})
        mod("delete", "bot", delete={"user_name": "Troll"})
        mod("shared_chat_ban", shared_chat_ban={"user_name": "X"})
        mod("clear", clear=None)
        mod("add_blocked_term", automod_terms={"terms": ["a", "b"]})
        self.stats.flush()
        found = self.stats.overview("7")
        self.assertEqual([(x["mod"], x["action"], x["target"], x["detail"]) for x in found["log"]][::-1], [
            ("Moni", "Befehl", "", "!bot pause 30"), ("Bot", "Nachricht gelöscht", "Troll", "Link"), ("Moni", "Gebannt", "Troll", "nervt"),
            ("Moni", "Timeout", "Troll", "10 Minuten"), ("Moni", "Nachricht gelöscht", "Troll", ""), ("Moni", "Chat geleert", "", ""), ("Moni", "Wort gesperrt", "", "a, b")])
        self.assertEqual((found["totals"]["mods"], found["mods"][0]), (7, {"name": "Moni", "n": 6}))

    def test_twitch_is_only_asked_for_what_the_bot_may_know(self):
        twitch, asked = Twitch(self.store), []

        def call(method, path, json):
            asked.append(json["type"])
            if json["type"] == "channel.moderate":
                raise NotReady("nein", 403)
        twitch.call = call
        twitch.subscribe("x")
        self.assertEqual(asked, ["channel.chat.message", "channel.chat.notification"])
        twitch.scopes = set(twitch_bot.SCOPES["bot"].split())
        twitch.subscribe("x")   # a refusal does not stop the bot
        self.assertEqual(asked[2:], ["channel.chat.message", "channel.chat.notification", "channel.follow", "channel.moderate"])
        self.assertIn("Mod", self.stats.overview("7")["problem"])


class RefundTests(unittest.TestCase):
    def test_points_come_back_unless_the_video_has_played(self):
        with tempfile.TemporaryDirectory() as folder:
            store, settled, number = Store(Path(folder)), [], iter((7, 8))
            store.change(lambda s: s["rewards"].update(r={"title": "V", "cost": 500, "action": "video"}))
            twitch = SimpleNamespace(store=store, settle=lambda *args: settled.append(args))
            bot = twitch_bot.Commands(store, lambda *a, **k: None, lambda _: None, lambda: [])
            answer = SimpleNamespace(status_code=200, raise_for_status=lambda: None, json=lambda: {"title": "Zoo"})
            with patch.object(twitch_bot_video.requests, "get", lambda *a, **k: answer), patch.object(stream_control, "add_event", lambda *a, **k: {"id": next(number)}), \
                    patch.object(stream_control, "Store", lambda: store):
                for redemption in ("gut", "schlecht"):
                    twitch_bot.on_redemption({"id": redemption, "user_id": "1", "user_name": "Mia", "user_input": "https://youtu.be/jNQXAC9IVRw", "reward": {"id": "r"}}, twitch, bot)
                twitch_bot_video.settle_clips(twitch)
                self.assertEqual(settled, [], "nothing is decided before the video was shown")
                stream_control.clip_played(7); stream_control.clip_played(99)
                twitch_bot_video.settle_clips(twitch)
                self.assertEqual(settled, [("r", "gut", True)])
                with patch.object(twitch_bot_video.time, "time", lambda: 9e9):
                    twitch_bot_video.settle_clips(twitch); twitch_bot_video.settle_clips(twitch)
            self.assertEqual(settled[1:], [("r", "schlecht", False)])
            self.assertEqual(store.recent()[0]["name"], "Punkte zurück")
            self.assertEqual(store.get("clips"), {})


if __name__ == "__main__":
    unittest.main()
