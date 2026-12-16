import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import ratelimit, twitch_bot, twitch_bot_api, twitch_bot_spotify
from app.twitch_bot_client import read_json, write_json
from app.twitch_bot_spotify import SongProblem, Spotify
from app.twitch_bot_store import Store

ID = "a" * 22


def track(name="Africa", minutes=4, playable=True, uri="spotify:track:1"):
    return {"name": name, "artists": [{"name": "Toto"}], "duration_ms": minutes * 60000, "uri": uri, "is_playable": playable}


def answer(status=200, body=None, text="x"):
    def check():
        if status >= 400:
            raise twitch_bot_spotify.requests.HTTPError(str(status))
    return SimpleNamespace(status_code=status, ok=status < 400, json=lambda: body, text=text, content=b"x" if body is not None else b"", raise_for_status=check)


class SpotifyTests(unittest.TestCase):
    def setUp(self):
        ratelimit.reset()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name))
        self.spotify = Spotify(self.store)
        self.calls, self.answers, self.tokens = [], {}, []
        p = patch.object(twitch_bot_spotify.time, "sleep", lambda _: None)
        p.start(); self.addCleanup(p.stop)
        for name, fake in (("request", self.request), ("post", self.post), ("get", lambda *a, **k: answer(body={"display_name": "Marelle"}))):
            p = patch.object(twitch_bot_spotify.requests, name, fake)
            p.start()
            self.addCleanup(p.stop)

    def request(self, method, url, params, headers, timeout):
        path = url.split("/v1/")[1]
        self.calls.append((method, path, params, headers["Authorization"]))
        found = self.answers.get(path, answer(204))
        return found.pop(0) if isinstance(found, list) else found

    def post(self, url, data, timeout):
        self.tokens.append(data)
        return self.answers.get("token") or answer(body={"access_token": f"t{len(self.tokens)}", "expires_in": 3600, **({"refresh_token": "r1"} if len(self.tokens) == 1 else {})})

    def sign_in(self, **more):
        write_json(self.spotify.path, {"client_id": "c", "access_token": "old", "refresh_token": "r", "end": time.time() + 999, **more})

    def test_finds_by_name_and_link(self):
        self.sign_in()
        self.answers["search"] = answer(body={"tracks": {"items": [track("Nein", playable=False), track()]}})
        self.answers[f"tracks/{ID}"] = answer(body=track("Link"))
        self.assertEqual(self.spotify.find("toto africa")["name"], "Africa")
        for link in (f"https://open.spotify.com/track/{ID}?si=x", f"https://open.spotify.com/intl-de/track/{ID}", f"spotify:track:{ID}"):
            self.assertEqual(self.spotify.find(link)["name"], "Link")
        for link in ("https://open.spotify.com/album/x", "https://boese.example/track/1"):
            with self.assertRaises(SongProblem):
                self.spotify.find(link)
        self.answers["search"] = answer(body={"tracks": {"items": []}})
        with self.assertRaisesRegex(SongProblem, "nicht gefunden"):
            self.spotify.find("gibts nicht")

    def test_renews_the_sign_in_and_notices_its_end(self):
        self.sign_in(end=0)
        self.spotify.skip()
        self.assertEqual(self.calls[-1][3], "Bearer t1")
        self.answers["me/player/next"] = [answer(401), answer(204)]
        self.spotify.skip()
        self.assertEqual(self.calls[-1][3], "Bearer t2")
        self.assertEqual(read_json(self.spotify.path)["refresh_token"], "r1", "kept when Spotify sends no new one")
        self.sign_in(end=0)
        self.answers["token"] = answer(400, text='{"error":"invalid_grant"}')
        with self.assertRaisesRegex(SongProblem, "abgelaufen"):
            self.spotify.skip()
        self.assertFalse(self.spotify.connected())
        self.assertEqual(self.spotify.saved(), {"client_id": "c"})

    def test_skip_does_not_lose_a_wished_song(self):
        self.sign_in(scope="user-read-playback-state")
        old, wish, other = track("Alt", uri="o"), track("Wunsch", uri="w"), track("Nächstes", uri="n")
        queue = lambda now, *then: answer(body={"currently_playing": now, "queue": list(then)})
        did = lambda: [c[1].split("/")[-1] + (f"+{c[2]['uri']}" if c[2].get("uri") else "") for c in self.calls]
        self.answers["me/player/queue"] = [queue(old, wish, other), queue(wish, other)]
        self.assertEqual(self.spotify.skip(frozenset({"w"})), "Wunsch – Toto")
        self.assertEqual(did(), ["queue", "next", "queue"])
        self.calls.clear()   # jumped over: back into the queue and play it
        self.answers["me/player/queue"] = [queue(old, wish, other), queue(other), answer(204), queue(other, wish)]
        self.assertEqual(self.spotify.skip(frozenset({"w"})), "Wunsch – Toto")
        self.assertEqual(did(), ["queue", "next", "queue", "queue+w", "queue", "next"])
        self.calls.clear()   # not a wish: nothing to look after
        self.answers["me/player/queue"] = [queue(old, other)]
        self.spotify.skip(frozenset({"w"}))
        self.assertEqual(did(), ["queue", "next", "currently-playing"])

    def test_explains_problems(self):
        self.sign_in()
        for status, words in ((404, "läuft gerade nichts"), (403, "Premium"), (429, "überlastet"), (500, "nicht richtig")):
            self.answers["me/player/queue"] = answer(status, body={})
            with self.assertRaisesRegex(SongProblem, words):
                self.spotify.add(track())

    def test_chat(self):
        said, clock = [], [1000.0]
        bot = twitch_bot.Commands(self.store, lambda *a, **k: None, said.append, lambda: [], lambda: clock[0], delete=lambda _: True, songs=self.spotify)

        def chat(text, user="u1", level=0, wait=11):
            clock[0] += wait
            said.clear()
            bot.message({"id": "m", "user": user, "login": user, "name": user.upper(), "level": level, "text": text})
            return said[-1] if said else ""
        self.assertIn("aus", chat("!song africa"))
        self.sign_in()
        self.answers["search"] = answer(body={"tracks": {"items": [track()]}})
        self.assertEqual(chat("!song africa"), "🎵 Africa – Toto ist in der Warteschlange, U1!")
        self.assertEqual(self.calls[-1][:3], ("POST", "me/player/queue", {"uri": "spotify:track:1"}))
        self.assertIn("Sekunden", chat("!song africa"))
        self.assertIn("gerade erst gewünscht", chat("!song africa", "u2"))
        self.assertIn("Warteschlange", chat("!song africa", "u2", wait=1800))
        self.answers["search"] = answer(body={"tracks": {"items": [track(minutes=11, uri="lang")]}})
        self.assertIn("zu lang", chat("!song lang", "u3"))
        self.answers["search"] = answer(body={"tracks": {"items": [track("Neu", uri="neu")]}})
        self.assertIn("Warteschlange", chat("!song neu", "u3"), "a refused song does not cost the whole pause")
        self.answers["me/player/currently-playing"] = answer(body={"item": track("Jetzt")})
        self.assertEqual(chat("!song"), "🎵 Gerade läuft: Jetzt – Toto")
        self.assertIn("!song TITEL", chat("!hilfe"))
        before = len(self.calls)
        chat("!skip")
        self.assertEqual(len(self.calls), before, "only for mods")
        chat("!skip", "mod", 3)
        self.assertIn("Jetzt läuft", said[-1])
        clock[0] += 2
        bot.handle("mod2", "!skip", 3, "Mod")
        self.assertEqual([c[1] for c in self.calls].count("me/player/next"), 1, "the second one right after it does nothing")
        self.store.change(lambda s: (s["guard"].update(links=True), s["songs"].update(who="mods")))
        self.assertEqual(chat(f"!song https://open.spotify.com/track/{ID}", "u4"), "", "allowed link, but not allowed to wish")
        self.assertIn("keine Links", chat("!song https://boese.example", "u4"))

    def test_connecting_in_the_program(self):
        app = FastAPI()
        app.include_router(twitch_bot_api.router)
        client = TestClient(app)
        self.store.change(lambda s: s.update(channel="streamerin"))
        auth = {"Authorization": f"Bearer {self.store.open_session('streamerin')}"}
        with patch.object(twitch_bot_api, "store", lambda: self.store), patch.object(twitch_bot, "sound_list", lambda: []):
            start = lambda value, **k: client.post("/api/bot/spotify/connect", json={"client_id": value}, **k)
            self.assertEqual(start("0" * 32).status_code, 401)
            self.assertEqual(start("quatsch", headers=auth).status_code, 400)
            query = parse_qs(urlparse(start("0" * 32, headers=auth).json()["url"]).query)
            self.assertEqual(query["code_challenge_method"], ["S256"])
            back = lambda state: client.get("/api/bot/spotify/callback", params={"state": state, "code": "<b>"}).text
            self.assertIn("nicht geklappt", back("falsch"))
            self.assertFalse(self.spotify.connected())
            page = back(query["state"][0])
            self.assertIn("ist verbunden", page)
            self.assertNotIn("<b>", page)
            self.assertIn("nicht geklappt", back(query["state"][0]), "works only once")
            state = client.get("/api/bot/state", headers=auth).json()
            self.assertEqual((state["songs"]["connected"], state["songs"]["account"]), (True, "Marelle"))
            self.assertNotIn("r1", str(state))
            saved = client.put("/api/bot/songs", headers=auth, json={"on": False, "who": "subs", "pause": 300}).json()["songs"]
            self.assertEqual((saved["on"], saved["who"], saved["pause"]), (False, "subs", 300))
            gone = client.delete("/api/bot/spotify", headers=auth).json()["songs"]
            self.assertEqual((gone["connected"], gone["clientId"]), (False, "0" * 32))


if __name__ == "__main__":
    unittest.main()
