import json
import re
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from websockets.sync.server import serve

from app import stream_control, twitch_bot
from app.economy import EconomyStore
from app.twitch_bot_store import Store

SOUNDS = [{"id": "tuturu", "label": "Tuturu"}, {"id": "halt-s-maul", "label": "Halt's Maul"}, {"id": "kgf", "label": "KGF"}]


class CommandTests(unittest.TestCase):
    def setUp(self):
        self.now, self.fired, self.said, self.deleted = 1000.0, [], [], []
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name))
        self.bot = twitch_bot.Commands(
            self.store, lambda effect, seconds, **extra: self.fired.append((effect, *filter(None, extra.values()))), self.said.append, lambda: SOUNDS, lambda: self.now,
            delete=lambda i: self.deleted.append(i) or True, shoutout=lambda login: f"Schaut bei {login} vorbei")

    def chat(self, text, user="u1", level=0, wait=100):
        self.now += wait
        self.bot.handle(user, text, level)

    def write(self, text, user="u1", level=0, wait=1):
        self.now += wait
        self.bot.message({"id": f"m{self.now}", "user": user, "login": user, "name": user.title(), "level": level, "text": text})

    def test_every_effect_of_the_website_has_a_word_with_the_same_length(self):
        js = (Path(__file__).parents[2] / "frontend/src/stream/effects.js").read_text("utf-8")
        site = {(m[1], int(m[3]), m[2]) for m in re.finditer(r'\{ id: "([a-z-]+)", cat: "\w+", emoji: "([^"]+)".*?dur: (\d+)', js)}
        self.assertEqual(set(twitch_bot.EFFECTS.values()), {e for e in site if e[0] != "ad"})
        self.assertEqual(len(twitch_bot.WORDS), len(twitch_bot.EFFECTS))

    def test_viewers_fire_effects_and_sounds(self):
        for text in ("!konfetti", "!HÜHNER", "!huehner \U000e0000", "!sound tuturu", "!sound Halt's Maul", "!sound halt", "!KGF", "hallo !konfetti", "!quatsch"):
            self.chat(text)
        self.assertEqual(self.fired, [("confetti-cannon",), ("chicken-run",), ("chicken-run",), ("sound", "tuturu"), ("sound", "halt-s-maul"), ("sound", "halt-s-maul"), ("sound", "kgf")])
        self.assertEqual(self.said, [])
        self.chat("!sound gibtsnicht")
        self.assertIn("!sounds", self.said[-1])

    def test_pauses_for_everyone_and_per_person_but_not_for_mods(self):
        self.chat("!konfetti", "a")
        self.chat("!konfetti", "b", wait=5)
        self.assertEqual(len(self.fired), 1)
        self.assertIn("6 Sekunden", self.said[0])
        self.chat("!konfetti", "b", wait=1)
        self.assertEqual(len(self.said), 1, "the hint itself must not become spam")
        self.chat("!konfetti", "b", wait=5)
        self.chat("!konfetti", "a", wait=15)
        self.assertEqual(len(self.fired), 2)
        self.chat("!konfetti", "mod", 3, wait=0)
        self.chat("!konfetti", "mod", 3, wait=0)
        self.assertEqual(len(self.fired), 4)

    def test_only_mods_control_the_bot(self):
        for text in ("!bot aus", "!stopp", "!werbung marelle", "!befehl neu x y"):
            self.chat(text, level=2)
        self.assertEqual((self.fired, self.said, self.store.settings()["on"]), ([], [], True))
        self.chat("!werbung After Play", level=3)
        self.chat("!stopp", level=3)
        self.assertEqual(self.fired, [("ad", "after-play"), ("stop",)])
        self.fired.clear()
        self.chat("!werbung trailer", level=3)
        self.chat("!werbung stopp", level=3)
        self.chat("!werbung quatsch", level=3)
        self.assertEqual(self.fired, [("ad", "kanaltrailer"), ("ad-stop",)])
        self.assertIn("!werbung trailer", self.said[-1])
        self.fired.clear()
        for text in ("!werbung doku", "!werbung news", "!werbung Gacker TV"):
            self.chat(text, level=3)
        self.assertEqual(self.fired, [("ad", "tierdoku"), ("ad", "gacker-tv"), ("ad", "gacker-tv")])
        self.fired[:] = [("ad",), ("stop",)]
        self.chat("!bot subs", level=3)
        self.chat("!konfetti", level=0)
        self.assertEqual(len(self.fired), 2)
        self.chat("!konfetti", level=1)
        self.assertEqual(len(self.fired), 3)
        self.chat("!bot pause 0", level=3)
        self.chat("!bot aus", level=3)
        self.chat("!konfetti", level=1)
        self.assertEqual(len(self.fired), 3)
        s = self.store.settings()
        self.assertEqual((s["on"], s["who"], s["pause"]), (False, "subs", 0))
        self.chat("!bot pause viel", level=3)
        self.assertIn("So geht's", self.said[-1])

    def test_followers_only(self):
        asked, following = [], {"fan"}
        self.bot.ask_follows = lambda user: asked.append(user) or user in following
        self.store.change(lambda s: (s.update(who="follower"), s["tts"].update(who="follower")))
        self.chat("!pizza", "fan"); self.chat("!pizza", "fan"); self.chat("!pizza", "fremd"); self.chat("!pizza", "sub", 1)
        self.assertEqual((len(self.fired), asked), (3, ["fan", "fremd"]), "asks once, and never for subs")
        self.assertIn("nur Follower", self.said[-1])
        following.add("fremd")
        self.chat("!pizza", "fremd")
        self.assertEqual(len(self.fired), 4, "works right after following")
        self.chat("!bot follower", "mod", 3)
        self.assertIn("Effekte dürfen: Follower", self.said[-1])

        def broken(_):
            raise twitch_bot.NotReady("weg")
        self.bot.ask_follows = broken
        self.chat("!pizza", "neu")
        self.assertEqual(len(self.fired), 4)

    def test_own_text_commands(self):
        self.chat("!befehl neu Discord Komm vorbei: https://example.org/Abc", level=3)
        self.chat("!discord")
        self.assertEqual(self.said[-1], "Komm vorbei: https://example.org/Abc")
        self.chat("!hilfe")
        self.assertIn("!discord", self.said[-1])
        self.chat("!befehl neu konfetti nein", level=3)
        self.assertIn("vergeben", self.said[-1])
        self.chat("!befehl weg discord", level=3)
        self.assertEqual(self.store.settings()["commands"], {})

    def test_own_commands_combine_effects_sounds_and_text(self):
        self.chat("!befehl neu sieg !konfetti !Tuturu GG {name}, siehe !hilfe", level=3)
        self.bot.handle("u1", "!sieg", 0, "Mia")
        self.assertEqual(self.fired, [("confetti-cannon",), ("sound", "tuturu")])
        self.assertEqual(self.said[-1], "GG Mia, siehe !hilfe")
        self.bot.handle("u2", "!sieg", 0, "Ben")
        self.assertEqual(len(self.fired), 2, "own commands respect the pause too")

    def test_lists_fit_into_chat_messages(self):
        self.chat("!effekte")
        self.assertTrue(all(len(line) <= 500 for line in self.said))
        self.assertEqual(" ".join(self.said).count("!"), len(twitch_bot.EFFECTS))
        self.said.clear()
        self.chat("!sounds")
        self.assertEqual(self.said, ["Sounds: !tuturu !haltsmaul !kgf"])

    def test_program_changes_count_at_once_and_switched_off_names_are_silent(self):
        self.store.change(lambda s: s.update(off=["konfetti", "kgf"]))
        for text in ("!konfetti", "!kgf", "!sound kgf", "!pizza"):
            self.chat(text)
        self.assertEqual(self.fired, [("pizza",)])
        self.chat("!effekte")
        self.assertNotIn("!konfetti ", " ".join(self.said) + " ")
        self.chat("!befehl neu fete !konfetti", level=3)
        self.chat("!fete")
        self.assertEqual(self.fired[-1], ("confetti-cannon",), "still usable inside own commands")
        self.assertEqual([r["text"] for r in self.store.recent()], ["!fete", "!pizza"])

    def test_counters_quotes_and_shoutouts(self):
        for text in ("!tode", "!tode", "!tode -", "!tode 7", "!zitat neu Das  war Absicht", "!so @Mia", "!so", "!zitat weg 9"):
            self.chat(text, level=3)
        self.assertEqual(self.said[:5], ["💀 Tode: 1", "💀 Tode: 2", "💀 Tode: 1", "💀 Tode: 7", "Zitat 1 gespeichert."])
        self.assertEqual(self.said[5:7], ["Schaut bei mia vorbei", "So geht's: !so NAME"])
        for text in ("!tode", "!tode 99", "!zitat", "!zitat absicht", "!zitat 5", "!zitat neu Frech", "!so mia"):
            self.chat(text)
        self.assertEqual(self.said[8:10], ["💀 Tode: 7"] * 2)
        self.assertTrue(all("„Das war Absicht“ (Nr. 1," in line for line in self.said[10:12]))
        self.assertEqual(self.said[12:], ["Zitat 5 gibt es nicht.", "Dazu habe ich kein Zitat."])

    def test_effects_only_by_channel_points(self):
        self.store.change(lambda s: s["fx"].update(chat=False))
        for text in ("!pizza", "!tuturu", "!sound tuturu", "!effekte"):
            self.chat(text)
        self.assertEqual(self.fired, [])
        self.assertEqual(set(self.said), {"Effekte und Sounds gibt es hier über die Kanalpunkte."})
        self.chat("!pizza", level=3)
        self.assertEqual(self.fired, [("pizza",)])

    def test_greetings_and_entrances(self):
        self.store.change(lambda s: s.update(welcome={"on": True, "text": "Hi {name}!", "action": "herzen"}, entrances={"stamm": "tuturu"}))
        self.write("hallo", "neu"); self.write("nochmal", "neu", wait=60)
        self.write("hallo", "raid1", wait=60); self.write("hallo", "raid2", wait=1); self.write("ich bin Abo", "abo", 1, wait=60)
        self.assertEqual(self.said, ["Hi Neu!", "Hi Raid1!"])
        self.write("da", "stamm"); self.write("wieder", "stamm", wait=60)
        self.assertEqual(self.fired, [("hearts",), ("hearts",), ("sound", "tuturu")])
        self.assertEqual(self.said[2:], [])

    def test_regular_messages_wait_for_time_and_activity(self):
        self.store.change(lambda s: s.update(timers=[{"id": "a", "text": "Discord!", "minutes": 20, "on": True}, {"id": "b", "text": "aus", "minutes": 5, "on": False}]))
        tick = lambda: self.bot.extras.tick(self.store.settings())
        tick(); self.now += 1300; tick()
        self.assertEqual(self.said, [], "nobody wrote anything")
        for n in range(5):
            self.write(f"Text {n}")
        tick(); tick()
        self.assertEqual(self.said, ["Discord!"])

    def test_protection(self):
        links = lambda **more: self.store.change(lambda s: s.update(guard={"links": True, "spam": True, "allowed": ["twitch.tv"], **more}))
        self.write("https://boese.example")
        self.assertEqual(self.deleted, [], "off by default")
        links()
        for text in ("schau https://boese.example/x", "billig.com", "Geh auf www.spam.ru!", "bit.ly/abc", "https://twitch.tv@boese.com", "https://boese.com/twitch.tv"):
            self.write(text)
            self.assertEqual(len(self.deleted), 1, text)
            self.deleted.clear()
        for text in ("https://clips.twitch.tv/abc", "twitch.tv/mia", "Ja.Genau so.to", "3.5 und z.B. ok...", "mail", "!konfetti"):
            self.write(text)
            self.assertEqual(self.deleted, [], text)
        self.assertEqual(len([line for line in self.said if "Links" in line]), 1, "the hint must not become spam")
        self.write("billig.com", level=2)
        self.write("!erlauben @U1", "mod", 3)
        self.write("billig.com")
        self.assertEqual(self.deleted, [])
        self.write("billig.com", wait=61)
        self.assertEqual(len(self.deleted), 1)
        self.deleted.clear()
        for _ in range(5):
            self.write("kauft bei mir", "spammer")
        self.write("A" * 40, "x"); self.write("WARUM SCHREIBST DU DENN IMMER ALLES SO GROSS HIER", "y"); self.write("WAS IST DENN DAS", "z")
        for _ in range(6):
            self.write("gg", "fan")
        self.assertEqual(len(self.deleted), 4)

    def test_channel_points_play_or_give_the_points_back(self):
        self.store.change(lambda s: s["rewards"].update(r1={"title": "Pizza", "cost": 5, "action": "pizza"}))
        settled = []
        twitch = type("T", (), {"settle": lambda _, *args: settled.append(args)})()
        redeem = lambda reward, n: twitch_bot.on_redemption({"id": n, "user_name": "Mia", "reward": {"id": reward}}, twitch, self.bot)
        redeem("r1", "a"); redeem("fremd", "b")
        self.store.change(lambda s: s.update(on=False))
        redeem("r1", "c")
        self.assertEqual(self.fired, [("pizza",)])
        self.assertEqual(settled, [("r1", "a", True), ("r1", "c", False)])

    def test_badges(self):
        badge = lambda *names: twitch_bot.rank([{"set_id": n} for n in names])
        self.assertEqual([badge(), badge("subscriber"), badge("founder"), badge("subscriber", "vip"), badge("moderator"), badge("broadcaster")], [0, 1, 1, 2, 3, 3])


class ConnectionTests(unittest.TestCase):
    """The real connection code against a small fake EventSub server."""

    def test_chat_message_becomes_a_stream_event_also_after_a_reconnect(self):
        def message(kind, payload, n=0):
            return json.dumps({"metadata": {"message_type": kind, "message_id": f"{kind}{n}"}, "payload": payload})

        def chat(text, n, user="7", **extra):
            return message("notification", {"event": {"chatter_user_id": user, "message": {"text": text}, "badges": [{"set_id": "moderator"}], **extra}}, n)

        def server(ws):
            port = ws.local_address[1]
            ws.send(message("session_welcome", {"session": {"id": "s", "keepalive_timeout_seconds": 10}}))
            if ws.request.path == "/again":
                ws.send(chat("!sound kgf", 5))
                time.sleep(0.5)
                return
            ws.send(message("session_keepalive", {}))
            ws.send(chat("!konfetti", 1))
            ws.send(chat("!konfetti", 1))                                        # delivered twice
            ws.send(chat("!pizza", 2, user="bot"))                               # own message
            ws.send(chat("!pizza", 3, source_broadcaster_user_id="other"))       # shared chat
            ws.send(message("notification", {"event": {}}, 4))                   # broken
            ws.send(message("session_reconnect", {"session": {"reconnect_url": f"ws://127.0.0.1:{port}/again"}}))
            time.sleep(1)

        with tempfile.TemporaryDirectory() as folder, serve(server, "127.0.0.1", 0) as ws_server:
            threading.Thread(target=ws_server.serve_forever, daemon=True).start()
            store = EconomyStore(Path(folder) / "economy.sqlite3")
            twitch = twitch_bot.Twitch(Store(Path(folder)))
            subscribed = []

            def login():
                twitch.user_id, twitch.validated = "bot", time.monotonic()

            twitch.login = login
            twitch.find_channel = lambda name: setattr(twitch, "channel_id", "chan")
            twitch.subscribe = subscribed.append
            with patch.object(twitch_bot, "EVENTSUB", f"ws://127.0.0.1:{ws_server.socket.getsockname()[1]}"), \
                    patch.dict("os.environ", {"TWITCH_BOT_DATA": folder}), patch.object(twitch_bot, "sound_list", lambda: SOUNDS), \
                    patch.object(stream_control, "economy", lambda: store):
                with self.assertRaises(Exception):
                    twitch_bot.serve(twitch)
            with store.connection() as db:
                rows = [tuple(r) for r in db.execute("SELECT effect, sound FROM stream_events ORDER BY id")]
            ws_server.shutdown()
        self.assertEqual(subscribed, ["s"])
        self.assertEqual(rows, [("confetti-cannon", None), ("sound", "kgf")])


if __name__ == "__main__":
    unittest.main()
