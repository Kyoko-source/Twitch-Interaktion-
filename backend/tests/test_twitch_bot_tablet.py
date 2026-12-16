import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import twitch_bot_api, twitch_bot_tablet as tablet
from app.twitch_bot_store import Store

KEY = "ab" * 20
BOARD = {"scenes": [{"id": "s1", "name": "Start"}, {"id": "s2", "name": "Live", "color": "pink"}], "active": "s1",
         "buttons": [{"id": "b1", "name": "Spiel", "kind": "file", "icon": "data:image/png;base64,AAAA"}]}


class TabletTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        store = Store(Path(folder.name))
        store.change(lambda s: s.update(channel="streamerin"))
        for p in (patch.object(twitch_bot_api, "store", lambda: store), patch.object(tablet, "WAIT", (0.3, 0.2)), patch.dict(tablet._desks, clear=True)):
            p.start()
            self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(twitch_bot_api.router); app.include_router(tablet.router)
        self.client = TestClient(app).__enter__()   # one loop for everybody, like on the server
        self.addCleanup(self.client.__exit__, None, None, None)
        self.auth = {"Authorization": f"Bearer {store.open_session('streamerin')}"}
        self.tab = {"Authorization": f"Bearer {KEY}"}

    def pc(self, **more):
        return self.client.post("/api/bot/tablet/pc", json={"key": KEY, **more}, headers=self.auth)

    def press(self, kind, id, headers=None):
        return self.client.post("/api/bot/tablet/press", json={"kind": kind, "id": id}, headers=headers or self.tab).status_code

    def look(self, seen="", headers=None):
        return self.client.get(f"/api/bot/tablet?seen={seen}", headers=headers or self.tab).json()

    def test_deck_and_presses(self):
        self.assertEqual(self.look(), {"pc": False, "version": ""})
        self.assertTrue(self.pc().json()["need"], "after a restart the server asks for the deck")
        self.assertFalse(self.look()["pc"])
        self.assertEqual(self.pc(board=BOARD).json(), {"presses": [], "need": False, "tablet": True})
        seen = self.look()
        self.assertEqual((seen["pc"], seen["board"]["active"], [b["name"] for b in seen["board"]["buttons"]]), (True, "s1", ["Spiel"]))
        self.assertNotIn("board", self.look(seen["version"]))
        self.assertEqual([self.press("scene", "s2"), self.press("own", "b1"), self.press("own", "s2"), self.press("scene", "weg")], [200, 200, 404, 404])
        self.assertEqual(self.pc().json()["presses"], [{"kind": "scene", "id": "s2"}, {"kind": "own", "id": "b1"}])
        self.assertEqual(self.pc().json()["presses"], [])

    def test_faders_and_buttons_of_the_bot(self):
        board = {**BOARD, "buttons": [{"id": "bot:party", "name": "Party", "kind": "bot", "emoji": "🪩", "on": True}],
                 "faders": [{"id": "fader0", "name": "Spiel", "level": 40}], "note": "PARTY!", "noted": 1}
        self.assertEqual(self.pc(board=board).status_code, 200)
        seen = self.look()["board"]
        self.assertEqual((seen["buttons"][0]["on"], seen["faders"][0]["level"], seen["note"]), (True, 40, "PARTY!"))

        def send(kind, id, value=None):
            return self.client.post("/api/bot/tablet/press", json={"kind": kind, "id": id, "value": value}, headers=self.tab).status_code
        self.assertEqual([send("level", "fader0", v) for v in range(40, 60)] + [send("mute", "fader0", 1), send("own", "bot:party")], [200] * 22)
        self.assertEqual([send("level", "fader1", 5), send("level", "fader0"), send("level", "fader0", 101)], [404, 422, 422])
        self.assertEqual(self.pc().json()["presses"], [{"kind": "level", "id": "fader0", "value": 59}, {"kind": "mute", "id": "fader0", "value": 1}, {"kind": "own", "id": "bot:party"}])

    def test_press_wakes_the_waiting_pc(self):
        self.pc(board=BOARD)
        with patch.object(tablet, "WAIT", (10, 10)):
            got = []
            waiting = threading.Thread(target=lambda: got.append((time.time(), self.pc().json())))
            waiting.start()
            time.sleep(0.4)
            pressed = time.time()
            self.assertEqual(self.press("scene", "s2"), 200)
            waiting.join(5)
        self.assertEqual(got[0][1]["presses"], [{"kind": "scene", "id": "s2"}])
        self.assertLess(got[0][0] - pressed, 1)

    def test_old_presses_and_a_silent_pc(self):
        self.pc(board=BOARD)
        self.press("scene", "s2")
        tablet._desks[KEY].presses[0] = (time.time() - 30, tablet._desks[KEY].presses[0][1])
        self.assertEqual(self.pc().json()["presses"], [])
        tablet._desks[KEY].pc -= 60
        self.assertEqual((self.press("scene", "s2"), self.look()["pc"]), (409, False))

    def test_who_may_what(self):
        self.assertEqual(self.client.post("/api/bot/tablet/pc", json={"key": KEY}, headers=self.tab).status_code, 401, "the tablet is no PC")
        self.pc(board=BOARD)
        other = {"Authorization": "Bearer " + "cd" * 20}
        self.assertEqual((self.press("scene", "s2", other), self.look(headers=other)["pc"]), (409, False))
        self.assertEqual(self.client.post("/api/bot/tablet/pc", json={"key": "kurz"}, headers=self.auth).status_code, 422)
        bad = {**BOARD, "buttons": [{"id": "b", "name": "x", "kind": "file", "icon": "https://boese.example/x.png"}]}
        self.assertEqual(self.pc(board=bad).status_code, 422)
        self.client.post("/api/bot/tablet/off", json={"key": KEY}, headers=self.auth)
        self.assertFalse(self.look()["pc"])

    def test_qr(self):
        answer = self.client.post("/api/bot/tablet/qr", json={"key": KEY}, headers=self.auth).json()
        self.assertTrue(answer["url"].endswith(f"/bot/tablet.html#{KEY}"))
        self.assertEqual({len(row) for row in answer["rows"]}, {len(answer["rows"])})


if __name__ == "__main__":
    unittest.main()
