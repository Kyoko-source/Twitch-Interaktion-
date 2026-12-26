"""Riesen Marelle: one press reaches the program on the streaming PC, once at a time and never late."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import stream_control, twitch_bot_api
from app.twitch_bot_giant import BUSY, FRESH, giant_busy, giant_now, giant_start
from app.twitch_bot_store import Store


class GiantTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name))

    def test_one_press(self):
        self.assertIsNone(giant_now(self.store, 1000))
        self.assertFalse(giant_busy(self.store, 1000))
        self.assertTrue(giant_start(self.store, 1000))
        first = giant_now(self.store, 1001)
        self.assertTrue(first and giant_busy(self.store, 1001))
        self.assertFalse(giant_start(self.store, 1002), "still running")
        self.assertEqual(giant_now(self.store, 1002), first)
        self.assertIsNone(giant_now(self.store, 1000 + FRESH), "too late")
        self.assertTrue(giant_start(self.store, 1000 + BUSY))
        self.assertNotEqual(giant_now(self.store, 1000 + BUSY), first)

    def test_from_the_button_to_the_program(self):
        app = FastAPI(); app.include_router(stream_control.router); app.include_router(twitch_bot_api.router)
        client, asked = TestClient(app), lambda: client.get("/api/stream-control/ad").json()
        with patch.object(stream_control, "Store", lambda: self.store), patch.object(twitch_bot_api, "store", lambda: self.store):
            self.assertEqual(client.post("/api/bot/giant").status_code, 401)
            self.assertEqual(asked(), {"ad": None, "giant": None, "camera": None})
            app.dependency_overrides[twitch_bot_api.token] = lambda: "x"
            self.assertTrue(client.post("/api/bot/giant").json()["giant"]["busy"])
            self.assertTrue(asked()["giant"])
            self.assertEqual(client.post("/api/bot/giant").status_code, 409)
            self.assertEqual(client.post("/api/bot/chaos", json={"what": "theft"}).status_code, 409, "the camera is busy")
            self.assertEqual(client.post("/api/bot/chaos", json={"what": "end"}).status_code, 422, "only as a surprise")
            self.assertEqual(client.post("/api/bot/chaos", json={"what": "crash"}).json()["chaos"]["now"], "crash")
            self.assertEqual(client.post("/api/bot/chaos", json={"what": "button"}).status_code, 409)


if __name__ == "__main__":
    unittest.main()
