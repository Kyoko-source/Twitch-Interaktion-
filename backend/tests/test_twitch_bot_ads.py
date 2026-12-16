import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import stream_control, twitch_bot_video
from app.economy import EconomyStore
from app.twitch_bot_ads import START, SILENT, SPARE
from app.twitch_bot_store import Store


class AdTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store, economy, self.now = Store(Path(folder.name)), EconomyStore(Path(folder.name) / "economy.sqlite3"), 1000.0
        for p in (patch.object(stream_control, "economy", lambda: economy), patch.object(stream_control, "Store", lambda: self.store),
                  patch.object(stream_control, "board", dict), patch("time.time", lambda: self.now)):
            p.start()
            self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(stream_control.router)
        self.client = TestClient(app)

    def running(self):
        return self.client.get("/api/stream-control/ad").json()["ad"]

    def report(self, **params):
        self.client.get("/api/stream-control", params=params)

    def test_from_the_start_until_the_overlay_says_it_is_over(self):
        self.assertIsNone(self.running())
        stream_control.add_event("gg", 5)
        event = stream_control.add_event("ad", 10, video="kanaltrailer")["id"]
        self.assertEqual((self.running()["id"], self.running()["label"]), (event, "Kanaltrailer"))   # at once, before the overlay reports
        for _ in range(100):
            self.now += 1
            self.report(ad=event)
        self.assertTrue(self.running())
        self.report(ad_over=event - 1)   # an old one
        self.assertTrue(self.running())
        self.report(ad_over=event)
        self.report(ad=event)            # a late report does not bring it back
        self.assertIsNone(self.running())

    def test_nobody_stays_muted_without_an_overlay(self):
        event = stream_control.add_event("ad", 10, video="kanaltrailer")["id"]
        self.now += START + 1
        self.assertIsNone(self.running())
        event = stream_control.add_event("ad", 10, video="kanaltrailer")["id"]
        self.report(ad=event)
        self.now += SILENT + 1           # the overlay is gone
        self.assertIsNone(self.running())

    def test_reports_cannot_keep_it_running_forever(self):
        event = stream_control.add_event("ad", 10, video="after-play")["id"]
        for _ in range(stream_control.LENGTHS["after-play"] + SPARE + 1):
            self.now += 1
            self.report(ad=event)
        self.assertIsNone(self.running())

    def test_stop_ends_it(self):
        for stop in ("stop", "ad-stop"):
            stream_control.add_event("ad", 10, video="after-play")
            self.assertTrue(self.running())
            stream_control.add_event(stop, 10)
            self.assertIsNone(self.running())

    def test_every_video_has_a_length(self):
        self.assertEqual(set(stream_control.VIDEOS), set(stream_control.LENGTHS))

    def test_paid_videos_wait_for_the_end_of_the_advert(self):
        class Twitch:
            store, settled = self.store, []
            def settle(self, *args): self.settled.append(args)
        self.store.set("clips", {"3": {"reward": "r", "redemption": "x", "title": "t", "due": 1005}})
        stream_control.add_event("ad", 10, video="after-play")
        self.now += 10
        twitch_bot_video.settle_clips(Twitch())
        stream_control.add_event("ad-stop", 10)
        self.now += 60
        twitch_bot_video.settle_clips(Twitch())
        self.assertEqual(Twitch.settled, [])
        self.now += 200
        twitch_bot_video.settle_clips(Twitch())
        self.assertEqual(Twitch.settled, [("r", "x", False)])


if __name__ == "__main__":
    unittest.main()
