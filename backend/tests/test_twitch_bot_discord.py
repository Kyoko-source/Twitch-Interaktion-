import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import ratelimit, twitch_bot, twitch_bot_api, twitch_bot_discord as discord, twitch_bot_hats as hats, twitch_bot_recap as recap
from app.twitch_bot_discord import DiscordProblem
from app.twitch_bot_stats import Stats
from app.twitch_bot_store import Store

KEY = Ed25519PrivateKey.generate()
PUBLIC = KEY.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw).hex()
GUILD, CHANNEL = "100000000000000001", "100000000000000002"
TOKEN = "a" * 26 + ".bcdefg." + "h" * 38


class DiscordTests(unittest.TestCase):
    def setUp(self):
        ratelimit.reset()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.sent, self.fail = time.time(), [], [], {}
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: (s.update(channel="streamerin"), s["flock"].update(on=True), s["hats"].update(on=True),
                                     s["discord"].update(guild=GUILD, channel=CHANNEL, announce=True)))
        self.store.set("discord", {"token": TOKEN, "app": "5", "key": PUBLIC, "name": "Fyoko", "commands": ""})
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        self.stats = Stats(self.store, lambda: self.now)
        for p in (patch.object(discord, "call", self.call), patch.object(twitch_bot_api, "store", lambda: self.store)):
            p.start(); self.addCleanup(p.stop)
        app = FastAPI(); app.include_router(twitch_bot_api.router); self.client = TestClient(app)

    def call(self, token, method, path, body=None):
        self.sent.append((method, path, body))
        if (method, path) in self.fail:
            raise self.fail[(method, path)]
        return {"applications/@me": {"id": "5", "verify_key": PUBLIC, "name": "Fyoko"}, "users/@me/guilds": [{"id": GUILD, "name": "Stall"}],
                f"guilds/{GUILD}/channels": [{"id": "3", "name": "b", "type": 0, "position": 2}, {"id": "4", "name": "Sprache", "type": 2}, {"id": CHANNEL, "name": "a", "type": 5, "position": 1}],
                f"guilds/{GUILD}/roles": [{"id": GUILD, "name": "@everyone"}, {"id": "8", "name": "Bot", "managed": True}, {"id": "9", "name": "Ping"}]}.get(path, {"id": "77"})

    def ask(self, command, /, who="d1", guild=GUILD, kind=2, **options):
        event = {"type": kind, "guild_id": guild, "member": {"user": {"id": who}}, "data": {"name": command, "options": [{"name": k, "value": v} for k, v in options.items()]}}
        return discord.interact(self.store, event, self.now)

    def chat(self, user, text):
        self.now += 1
        self.bot.message({"id": "m", "user": f"nr-{user}", "login": user, "name": user.title(), "level": 0, "text": text})

    def join(self, who="d1", user="mia"):
        self.chat(user, "!verbinden " + self.ask("verbinden", who)["data"]["content"].split("!verbinden ")[1][:6].lower())

    def live(self, game="After Play", number="s1"):
        self.stats.on_air({"id": number, "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self.now)), "viewer_count": 3, "title": "Horror *nachts*", "game_name": game})

    # ---- Linking and commands ----

    def test_linking(self):
        self.assertIn("/verbinden", self.ask("huhn")["data"]["content"])
        self.chat("mia", "!verbinden ABCDEF"); self.assertIn("stimmt nicht", self.said[-1])
        self.join(); self.assertIn("mit Discord verbunden", self.said[-1])
        self.assertEqual(discord.linked(self.store, "d1"), ("nr-mia", "Mia"))
        code = discord.new_code(self.store, "d2", self.now)
        self.assertFalse(discord.link(self.store, "nr-ben", "Ben", code, self.now + 601), "too late")
        self.join("d2", "mia"); self.assertIsNone(discord.linked(self.store, "d1"), "one chicken, one Discord account")
        self.assertIn("Getrennt", self.ask("trennen", "d2")["data"]["content"])
        self.join(); self.chat("mia", "!vergissmich"); self.assertIsNone(discord.linked(self.store, "d1"))
        self.assertIn("nicht eingerichtet", self.ask("huhn", guild="666")["data"]["content"])

    def test_chicken_and_hats(self):
        self.join(); hats.give(self.store, "nr-mia", "Mia", 130)
        grain = hats.person(self.store, "nr-mia")["grain"]
        self.assertIn(f"zusammen {grain + 25}", self.ask("füttern")["data"]["embeds"][0]["description"])
        self.assertIn("noch satt. Hunger hat es wieder in 20 Std.", self.ask("füttern")["data"]["content"])
        self.assertEqual(self.ask("hut", kind=4, name="")["data"]["choices"], [])
        self.assertIn("fehlen noch", self.ask("kaufen", hut="phoenixkrone")["data"]["content"])
        self.assertIn("nicht zu kaufen", self.ask("kaufen", hut="toaster")["data"]["content"])
        self.assertIn("Strohhut", self.ask("kaufen", hut="strohhut")["data"]["embeds"][0]["title"])
        self.assertEqual(self.ask("hut", kind=4, name="stro")["data"]["choices"], [{"name": "Strohhut", "value": "strohhut"}])
        self.store.edit("flock", lambda f: f.update(couples=[{"users": ["nr-mia", "nr-ben"], "names": ["Mia", "Ben_x"], "at": self.now - 90000, "kids": [{"name": "Miben"}]}]))
        embed = self.ask("huhn", "d9", person="d1")["data"]["embeds"][0]
        self.assertIn("Strohhut", embed["description"]); self.assertIn("mit Ben\\_x, seit 1 Tag und 1 Stunde\n🐣 Küken: Miben", str([f["value"] for f in embed["fields"]]).replace("\\\\", "\\").replace("\\n", "\n"))
        self.assertIn("keinen Hut mehr", self.ask("hut", name="ab")["data"]["content"])
        self.assertIn("nicht", self.ask("hut", name="toaster")["data"]["content"])
        self.store.change(lambda s: s["hats"].update(on=False)); self.assertIn("zu", self.ask("huhn")["data"]["content"])

    def test_pictures_exist_and_secrets_stay_secret(self):
        folder = Path(__file__).parents[2] / "frontend/public/bot/huhn"
        for hat in ["", *hats.HATS]:
            self.assertTrue((folder / discord.picture(hat).rsplit("/", 1)[1]).is_file(), hat)
        offered = json.dumps(discord.COMMANDS, ensure_ascii=False) + json.dumps(self.ask("hüte"), ensure_ascii=False)
        for hat in hats.SECRET:
            self.assertNotIn(hats.HATS[hat]["name"], offered)
        for c in discord.COMMANDS:
            self.assertRegex(c["name"], r"^[a-zäöü]{1,32}$")
            self.assertTrue(all(len(x["description"]) <= 100 for x in [c, *c.get("options", [])]))

    def test_lists(self):
        self.assertIn("Noch niemand", str(self.ask("top"))); self.assertIn("kein Stream", str(self.ask("live")))
        self.chat("mia_x", "hi"); self.bot.stats.flush(); self.live()
        self.assertIn("1. Mia\\_X (1)", self.ask("top")["data"]["embeds"][0]["fields"][0]["value"])
        self.now += 120; self.assertEqual(self.ask("live")["data"]["embeds"][0]["description"], "Der Stream läuft seit 2 Min.")
        recap.recap_add(self.store, "🚌 Raid"); text = self.ask("live")["data"]["embeds"][0]["description"]
        self.assertTrue(text.startswith("Der Stream läuft seit 2 Min., gerade: After Play.")); self.assertIn("Raid", text)

    # ---- Announcing ----

    def test_one_message_from_start_to_end(self):
        step = lambda: discord.announce(self.store, self.now, self.call)
        step(); self.assertEqual(self.sent, [])
        self.store.change(lambda s: s["discord"].update(ping="123456789012345678"))
        self.live(); step(); step()
        self.assertEqual(len(self.sent), 1); method, path, body = self.sent[0]
        self.assertEqual((method, path, body["content"], body["allowed_mentions"]), ("POST", f"channels/{CHANNEL}/messages", "<@&123456789012345678>", {"parse": [], "roles": ["123456789012345678"]}))
        self.assertEqual(body["embeds"][0]["title"], "Horror \\*nachts\\*"); self.assertLessEqual(len(body["nonce"]), 25)
        self.live(game="Minecraft"); step(); self.assertEqual(self.sent[-1][:2], ("PATCH", f"channels/{CHANNEL}/messages/77")); self.assertNotIn("content", self.sent[-1][2])
        self.chat("mia", "hi"); self.bot.stats.flush(); recap.recap_add(self.store, "Keller gefunden", note=True)
        self.now += 7200; self.live(game="Minecraft"); self.now += 130; self.stats.on_air(None); step(); step()
        self.assertEqual(len(self.sent), 3); over = self.sent[-1][2]["embeds"][0]
        self.assertIn("er lief 2 Std.", over["description"]); self.assertEqual([f["value"] for f in over["fields"]], ["1 Nachricht von 1 Person", "📌 Keller gefunden"])
        self.live(number="s1"); step(); self.assertIn("ist live", self.sent[-1][2]["embeds"][0]["description"], "only a short break")

    def test_not_too_late_and_not_twice(self):
        step = lambda: discord.announce(self.store, self.now, self.call)
        self.live(); self.now += 1900; step(); self.assertEqual(self.sent, [])
        self.live(number="s2"); path = f"channels/{CHANNEL}/messages"
        self.fail = {("POST", path): DiscordProblem("weg")}
        with self.assertRaises(DiscordProblem):
            step()
        self.fail = {("PATCH", f"{path}/77"): DiscordProblem("weg", 404)}; step()
        self.assertEqual(self.sent[0][2]["nonce"], self.sent[1][2]["nonce"])
        self.live(number="s2", game="X"); step(); self.live(number="s2", game="Y"); step()
        self.assertEqual(len(self.sent), 3, "somebody deleted the message")

    # ---- Program and signature ----

    def post(self, event, stamp=None, key=KEY):
        stamp, raw = stamp or str(int(time.time())), json.dumps(event).encode()
        return self.client.post("/api/bot/discord/interactions", content=raw, headers={"X-Signature-Ed25519": key.sign(stamp.encode() + raw).hex(), "X-Signature-Timestamp": stamp})

    def test_only_discord_gets_an_answer(self):
        self.assertEqual(self.post({"type": 1}).json(), {"type": 1})
        self.assertEqual(self.post({"type": 1}, key=Ed25519PrivateKey.generate()).status_code, 401)
        self.assertEqual(self.post({"type": 1}, stamp="1000").status_code, 401)
        self.assertEqual(self.client.post("/api/bot/discord/interactions", content=b"{}").status_code, 401)
        self.store.set("discord", {}); self.assertEqual(self.post({"type": 1}).status_code, 401)

    def test_setting_up(self):
        self.store.set("discord", {})
        self.assertEqual(self.client.put("/api/bot/discord/token", json={"token": TOKEN}).status_code, 401)
        self.client.headers["Authorization"] = f"Bearer {self.store.open_session('streamerin')}"
        self.assertIn("kein Bot-Token", self.client.put("/api/bot/discord/token", json={"token": "abc"}).json()["detail"])
        self.fail = {("PATCH", "applications/@me"): DiscordProblem("nein")}
        self.assertEqual(self.client.put("/api/bot/discord/token", json={"token": TOKEN}).status_code, 400); self.assertEqual(self.store.get("discord"), {})
        self.fail = {}; answer = self.client.put("/api/bot/discord/token", json={"token": f" {TOKEN} "})
        self.assertTrue(answer.json()["discord"]["connected"]); self.assertNotIn(TOKEN, answer.text); self.assertNotIn(PUBLIC, answer.text)
        self.assertEqual([s[:2] for s in self.sent[-3:]], [("GET", "applications/@me"), ("PATCH", "applications/@me"), ("PUT", "applications/5/commands")])
        self.assertEqual(self.client.get("/api/bot/discord/places").json(), [{"id": GUILD, "name": "Stall", "channels": [{"id": CHANNEL, "name": "a"}, {"id": "3", "name": "b"}], "roles": [{"id": "9", "name": "Ping"}]}])
        self.assertEqual(self.client.post("/api/bot/discord/test").status_code, 400)
        rules = {"announce": True, "report": True, "guild": GUILD, "channel": "", "place": "", "ping": ""}
        self.assertEqual(self.client.put("/api/bot/discord", json=rules).status_code, 400)
        self.assertEqual(self.client.put("/api/bot/discord", json={**rules, "channel": "../x"}).status_code, 422)
        self.assertTrue(self.client.put("/api/bot/discord", json={**rules, "channel": CHANNEL}).json()["discord"]["announce"])
        self.assertEqual(self.client.post("/api/bot/discord/test").status_code, 200); self.assertEqual(self.sent[-1][1], f"channels/{CHANNEL}/messages")
        n = len(self.sent); discord.offer_commands(self.store); self.assertEqual(len(self.sent), n, "Discord already knows the commands")
        gone = self.client.delete("/api/bot/discord").json()["discord"]; self.assertEqual((gone["connected"], gone["channel"], gone["announce"]), (False, "", False))


if __name__ == "__main__":
    unittest.main()
