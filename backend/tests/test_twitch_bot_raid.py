"""The raid show: a raid puts the raider's name on stream for 40 seconds, the chickens' bus comes after it."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import twitch_bot, twitch_bot_raid as raid
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store

NOON = 1_797_418_800.0
PIC = "https://static-cdn.jtvnw.net/jtv_user_pictures/kollegin-profile_image-300x300.png"


class RaidTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now = NOON
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: s.update(channel="streamerin"))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, lambda _: None, lambda: [], lambda: self.now)
        clock = patch("time.time", lambda: self.now); clock.start(); self.addCleanup(clock.stop)
        self.twitch = type("T", (), {"user_id": "1", "store": self.store})()

    def raided(self, name="Kollegin", people=23, picture=PIC):
        event = {"notice_type": "raid", "chatter_user_id": "nr-k", "chatter_user_name": name, "raid": {"user_name": name, "viewer_count": people, "profile_image_url": picture}}
        twitch_bot.on_other("channel.chat.notification", event, self.twitch, self.bot)

    def step(self, wait=0.0):
        self.now += wait
        raid.raid_step(self.store, self.now, lambda name, people: twitch_bot.raid_bus(self.store, name, people))

    def bus(self):
        return self.store.get("flock").get("bus")

    def test_a_raid_puts_the_name_on_stream(self):
        self.raided(); self.step()
        show = overlay(self.store)["raid"]
        self.assertEqual((show["name"], show["people"], show["picture"], show["volume"]), ("Kollegin", 23, PIC, 80))
        self.step(raid.SHOWN - 1); self.assertIsNotNone(overlay(self.store)["raid"])
        self.step(1.5); self.assertIsNone(overlay(self.store)["raid"])

    def test_only_twitch_pictures(self):
        self.raided(picture="https://example.com/x.png"); self.step()
        self.assertEqual(overlay(self.store)["raid"]["picture"], "")

    def test_the_bus_comes_after_the_show(self):
        self.store.change(lambda s: (s.update(on=True), s["flock"].update(on=True)))
        self.raided(); self.step()
        self.assertIsNone(self.bus(), "not during the show")
        self.step(raid.SHOWN + 0.5)
        self.assertEqual(self.bus()["name"], "Kollegin")
        first = self.bus()["id"]; self.step(5); self.assertEqual(self.bus()["id"], first, "only one bus")

    def test_without_the_show_the_bus_comes_at_once(self):
        self.store.change(lambda s: (s.update(on=True), s["flock"].update(on=True), s["raid"].update(on=False)))
        self.raided(); self.step()
        self.assertIsNone(overlay(self.store)["raid"])
        self.assertEqual(self.bus()["name"], "Kollegin")

    def test_one_after_the_other_and_not_during_an_advert(self):
        self.raided("Erste"); self.raided("Zweite")
        with patch.object(raid, "ad_now", lambda _: {"id": 1}):
            self.step()
        self.assertIsNone(overlay(self.store)["raid"])
        self.step(); self.assertEqual(overlay(self.store)["raid"]["name"], "Erste")
        self.step(raid.SHOWN); self.assertIsNone(overlay(self.store)["raid"], "a short pause between them")
        self.step(2); self.assertEqual(overlay(self.store)["raid"]["name"], "Zweite")

    def test_old_raids_are_left_out_and_stop_ends_it(self):
        self.raided(); self.step(raid.LATE + 1)
        self.assertIsNone(overlay(self.store)["raid"])
        self.raided(); self.step()
        raid.raid_stop(self.store)
        self.assertIsNone(overlay(self.store)["raid"])
