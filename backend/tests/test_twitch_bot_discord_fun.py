"""Trips, trading cards, the vote, roles and the weekly paper on Discord."""
import json
import time
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from app import stream_control, twitch_bot_api, twitch_bot_cards as cards, twitch_bot_discord as discord, twitch_bot_hats as hats, twitch_bot_paper as paper   # noqa: F401
from app import twitch_bot_roles as roles, twitch_bot_shots as shots, twitch_bot_trips as trips, twitch_bot_vote as vote
from app.twitch_bot_discord import DiscordProblem
from app.twitch_bot_show import overlay
from app.twitch_bot_stats import TZ
from tests.test_twitch_bot_discord import CHANNEL, GUILD, DiscordTests as Base

PUBLIC = Path(__file__).parents[2] / "frontend/public/bot"


class FunTests(unittest.TestCase):
    setUp, ask, chat, join, live = Base.setUp, Base.ask, Base.chat, Base.join, Base.live

    def call(self, token, method, path, body=None):
        if path == f"guilds/{GUILD}/roles" and method == "POST" and (method, path) not in self.fail:
            self.sent.append((method, path, body)); self.made = [*getattr(self, "made", []), {"id": f"r{len(self.sent)}", "name": body["name"]}]
            return self.made[-1]
        answer = Base.call(self, token, method, path, body)
        return [*answer, *getattr(self, "made", [])] if path == f"guilds/{GUILD}/roles" else answer

    def press(self, what, who="d1", guild=GUILD):
        return discord.interact(self.store, {"type": 3, "guild_id": guild, "channel_id": "55", "member": {"user": {"id": who}}, "data": {"custom_id": what}}, self.now)

    def look(self):
        return discord.look_after(self.store, self.now)

    def two(self):
        self.join("d1", "mia"); self.join("d2", "ben")

    # ---- Friends ----

    def test_friends(self):
        from app import twitch_bot_friends as friends
        self.two(); self.assertIn("Noch niemand", str(self.ask("freundschaften"))); self.assertIn("Noch niemand", str(self.ask("freunde")))
        for _ in range(10):
            friends.bond(self.store, ("nr-mia", "Mia"), ("nr-ben", "Ben"), "wurst", self.now)
        for _ in range(8):
            friends.bond(self.store, ("nr-mia", "Mia"), ("nr-tom", "Tom"), "fremd", self.now)
        mine = self.ask("freunde")["data"]["embeds"][0]; self.assertEqual(mine["title"], "🐔 Die Freunde von Mia")
        self.assertEqual([f["value"] for f in mine["fields"]], ["💛 **Ben** · Beste Freunde", "😡 **Tom** · Erzfeinde"])
        self.assertIn("Die Freunde von Ben", str(self.ask("freunde", person="d2"))); self.assertIn("noch nicht verbunden", str(self.ask("freunde", person="d9")))
        self.assertIn("**Mia** & **Tom** · Erzfeinde", str(self.ask("freundschaften")))
        self.sent.clear(); self.look(); posted = [s[2]["embeds"][0]["title"] for s in self.sent if s[1] == f"channels/{CHANNEL}/messages"]
        self.assertEqual(posted, ["💛 Ben und Mia sind jetzt beste Freunde!", "😡 Mia und Tom sind jetzt Erzfeinde!"])
        self.sent.clear(); self.look(); self.assertFalse([s for s in self.sent if s[1] == f"channels/{CHANNEL}/messages"])
        self.assertEqual(discord.discord_overview(self.store)["friends_count"], {"pairs": 2, "friends": 1, "enemies": 1})
        self.store.change(lambda s: s["flock"].update(friends=False)); self.assertIn("gerade aus", str(self.ask("freunde")))

    # ---- Trips ----

    def test_trip(self):
        self.join(); offered = self.ask("expedition")["data"]
        self.assertEqual([b["custom_id"] for b in offered["components"][0]["components"]], ["trip:wiese", "trip:wald", "trip:berg"]); self.assertEqual(offered["flags"], 64)
        self.assertIn("geht in den Wald", self.press("trip:wald")["data"]["embeds"][0]["title"]); self.assertIn("schon unterwegs", self.press("trip:berg")["data"]["content"])
        self.assertIn("Das kenne ich nicht", self.press("trip:mond")["data"]["content"]); self.assertIn("/verbinden", self.press("trip:wald", "fremd")["data"]["content"])
        self.assertIn("in 5 Std.", self.ask("expedition")["data"]["content"]); self.assertIn("Auf Reisen", str(self.ask("huhn")))
        self.now += 5 * 3600 - 5; self.sent.clear(); self.look(); self.assertFalse([s for s in self.sent if "channels/55" in s[1]])
        grain = hats.person(self.store, "nr-mia")["grain"]
        self.now += 10
        with patch.object(trips.random, "random", lambda: 0):
            self.assertEqual(self.look(), "")
        self.look(); told = [s[2] for s in self.sent if s[1] == "channels/55/messages"]
        self.assertEqual(len(told), 1); self.assertEqual((told[0]["content"], told[0]["allowed_mentions"]), ("<@d1>", {"parse": [], "users": ["d1"]}))
        self.assertTrue(20 <= hats.person(self.store, "nr-mia")["grain"] - grain <= 40); self.assertIn("Seltener Fund", told[0]["embeds"][0]["description"]); self.assertIn("Seltene Funde", str(self.ask("huhn")))
        story = told[0]["components"][0]["components"][0]["custom_id"]
        self.assertIn("eigenes Huhn", self.press(story)["data"]["content"])
        self.assertIn("· 1", str(self.press(story, "d7"))); self.assertIn("· 2", str(self.press(story, "d8"))); self.assertIn("· 1", str(self.press(story, "d7")))

    def test_message_lost_but_grain_arrives(self):
        self.join(); self.press("trip:wiese"); self.now += 7300; grain = hats.person(self.store, "nr-mia")["grain"]
        self.fail = {("POST", "channels/55/messages"): DiscordProblem("nein", 403)}
        self.assertEqual(self.look(), ""); self.assertGreater(hats.person(self.store, "nr-mia")["grain"], grain)
        self.press("trip:wiese"); self.now += 7300; home = self.ask("expedition")["data"]; self.assertIn("war auf der Wiese", home["embeds"][0]["title"]); self.assertNotIn("flags", home)
        self.store.change(lambda s: s["discord"].update(trips=False)); self.assertIn("gerade aus", self.ask("expedition")["data"]["content"]); self.assertIn("gerade aus", self.press("trip:wald")["data"]["content"])

    def test_best_story_on_stream(self):
        with trips.table(self.store) as db:
            for n, votes in enumerate(([], ["a", "b"], ["a"])):
                db.execute("INSERT INTO trip_story(id, user, name, place, story, at, votes) VALUES (?, 'x', ?, 'berg', ?, ?, ?)", (str(n), f"P{n}", n, self.now - 50, json.dumps(votes)))
        seen, step = [], lambda: trips.trip_step(self.store, self.now)
        step(); self.now += 30; self.live(); step()
        for _ in range(100):
            self.now += 30; step(); scene = trips.trip_on_stream(self.store.get("trip_show"), self.now)
            if scene and (not seen or seen[-1]["id"] != scene["id"]):
                seen.append(scene)
        self.assertEqual([s["name"] for s in seen], ["P1", "P2"], "the one with most votes first, the next half an hour later")
        self.assertNotIn("until", seen[0]); self.assertEqual(seen[0]["prop"], trips.STORIES["berg"][1][0])

    def test_stories_have_no_mistakes(self):
        for place, all_ in trips.STORIES.items():
            self.assertEqual(len(all_), 12); self.assertTrue(all(prop and text.endswith((".", "!")) and len(text) < 130 for prop, text in all_))
            self.assertTrue((PUBLIC / "reise" / discord.picture("").replace("huhn", "reise").rsplit("/", 1)[1]).parent.is_dir())
            self.assertTrue((PUBLIC / "reise" / trips.drawing("reise", place).rsplit("/", 1)[1]).is_file())

    # ---- Cards ----

    def give(self, user, *ids):
        with cards.table(self.store) as db:
            for c in ids:
                cards.add(db, user, c)

    def have(self, user):
        book = cards.Book(self.store, self.now)
        with cards.table(self.store) as db:
            return cards.mine(db, user, book)

    def stream(self, number, pictures=10, dark=()):
        """A broadcast during which the bot takes pictures; when it is over, the cards are made."""
        from PIL import Image
        import io

        def get(url, timeout, **_):
            self.assertIsInstance(timeout, (int, float))   # once it was a Twitch permission name, and no picture was ever taken
            colour = (20, 20, 20) if len(taken) in dark else None
            picture = Image.new("RGB", (1920, 1080), colour) if colour else Image.effect_noise((1920, 1080), 60).convert("RGB")
            out = io.BytesIO(); picture.save(out, "JPEG"); taken.append(url)
            return type("Answer", (), {"status_code": 200, "content": out.getvalue()})()
        taken = []
        self.live(number=number); shots.shoot(self.store, self.now, get)
        while len(taken) < pictures:
            self.now += 901; shots.shoot(self.store, self.now, get)
        self.assertIn("streamerin", taken[0])
        self.now += 60; self.stats.on_air(None); shots.shoot(self.store, self.now, get)
        return taken

    def test_cards_from_the_stream(self):
        self.join(); self.assertIn("Noch gibt es keine Karten", self.ask("päckchen")["data"]["content"])
        self.live(number="s1"); self.assertIn("Gerade läuft ein Stream", self.ask("päckchen")["data"]["content"]); self.stats.on_air(None)
        self.stream("s1", 11, dark={3})
        made = shots.shots(self.store); self.assertEqual(len(made), 8); self.assertEqual(sorted(c["rarity"] for c in made).count("common"), 4)
        self.assertEqual(len(list(shots.folder(self.store).iterdir())), 16, "the faces of the eight, and the eight cards")
        self.assertTrue(all(c["title"] in shots.TITLES[c["rarity"]] for c in made))
        pack = self.ask("päckchen")["data"]["embeds"]; self.assertEqual(len(pack), 4); self.assertEqual(pack[0]["description"].count("neu!"), 4)
        self.assertTrue(all("/api/bot/karten/" in e["image"]["url"] for e in pack)); self.assertIn("LP ", pack[0]["description"]); self.assertIn("AGS ", pack[0]["description"])
        self.assertIn("schon geöffnet", self.ask("päckchen")["data"]["content"]); self.assertEqual(sum(self.have("nr-mia").values()), 4)
        self.assertIn("Stream vom", str(self.ask("karten")))
        first = made[0]; self.assertTrue(twitch_bot_api.card_picture(first["file"]).body.startswith(b"\xff\xd8"))
        self.assertTrue(shots.retitle(self.store, first["id"], "  Die   Neue  ")); again = shots.shots(self.store)[0]
        self.assertEqual(again["title"], "Die Neue"); self.assertFalse((shots.folder(self.store) / f"{first['file']}.jpg").exists())
        with self.assertRaises(Exception):
            twitch_bot_api.card_picture("../twitch_bot")
        overview = discord.discord_overview(self.store)["shots"]; self.assertEqual(len(overview["cards"]), 8); self.assertEqual(overview["crop"], [0, 0, 18.3, 22.2])
        self.live(number="s2"); self.assertIn("Gerade läuft ein Stream", self.ask("päckchen")["data"]["content"])
        self.stats.on_air(None); self.stream("s3", 3)   # too short for cards
        self.assertEqual(len(shots.shots(self.store)), 8); self.assertEqual(len(list(shots.folder(self.store).iterdir())), 16)
        self.join("d2", "ben"); self.assertEqual(len(self.ask("päckchen", "d2")["data"]["embeds"]), 4)
        self.chat("mia", "!vergissmich"); self.assertEqual(self.have("nr-mia"), {}); self.assertIn("Verbinde zuerst", str(self.ask("päckchen")))

    def test_old_cards_stay_in_the_album(self):
        self.join(); self.store.set("card_series", {"list": [{"n": 1, "at": self.now, "birds": [{"user": "", "name": n} for n in cards.NOBODY], "moments": list(cards.MOMENTS)}]})
        self.give("nr-mia", "b-1-0", "h-strohhut"); album = str(self.ask("karten"))
        self.assertIn("Hühner, alte Serie 1: 1 von 6", album); self.assertIn("Hüte (alte Serie): 1 von 15", album)
        self.assertEqual(cards.Book(self.store, self.now).current(), [])
        for what in cards.drawings():
            self.assertTrue((PUBLIC / "karten" / cards.drawing("karten", "-".join(what)).rsplit("/", 1)[1]).is_file(), what)

    def test_trade_completes_a_set(self):
        self.two(); self.stream("s1", 9); ids = [c["id"] for c in shots.shots(self.store)]
        self.give("nr-mia", *ids[1:], ids[1]); self.give("nr-ben", ids[0])
        event = {"type": 4, "guild_id": GUILD, "member": {"user": {"id": "d1"}}, "data": {"name": "tauschen", "options": [{"name": "person", "value": "d2"}, {"name": "gib", "value": "", "focused": True}]}}
        offered = discord.interact(self.store, event, self.now)["data"]["choices"]; self.assertEqual((len(offered), offered[0]["value"]), (7, ids[1])); self.assertIn("×2", offered[0]["name"])
        deal = {"person": "d2", "gib": ids[1], "nimm": ids[0]}
        self.assertIn("aus der Liste", self.ask("tauschen", **{**deal, "nimm": ids[5]})["data"]["content"]); self.assertIn("dir selbst", self.ask("tauschen", **{**deal, "person": "d1"})["data"]["content"])
        answer = self.ask("tauschen", **deal)["data"]; yes, no = (b["custom_id"] for b in answer["components"][0]["components"]); self.assertEqual(answer["allowed_mentions"]["users"], ["d2"])
        self.assertIn("andere Person", self.press(yes, "d1")["data"]["content"]); self.join("d3", "kim"); self.assertIn("nicht für dich", self.press(no, "d3")["data"]["content"])
        grain = hats.person(self.store, "nr-mia")["grain"]
        done = self.press(yes, "d2")["data"]["embeds"][0]["description"]; self.assertIn("Set komplett: Stream vom", done); self.assertIn("300 Körner", done)
        self.assertEqual((self.have("nr-ben"), len(self.have("nr-mia"))), ({ids[1]: 1}, 8)); self.assertEqual(hats.person(self.store, "nr-mia")["grain"], grain + 300)
        self.assertIn("gilt nicht mehr", self.press(yes, "d2")["data"]["content"])
        gone = self.ask("tauschen", **{**deal, "gib": ids[3], "nimm": ids[1]})["data"]["components"][0]["components"][1]["custom_id"]; self.assertIn("zurückgezogen", self.press(gone, "d1")["data"]["content"])
        late = self.ask("tauschen", **{**deal, "gib": ids[3], "nimm": ids[1]})["data"]["components"][0]["components"][0]["custom_id"]; self.now += 90000; self.assertIn("gilt nicht mehr", self.press(late, "d2")["data"]["content"])

    def test_swap_until_everything_is_there(self):
        self.join(); self.stream("s1", 9); ids = [c["id"] for c in shots.shots(self.store)]
        self.assertNotIn("components", self.ask("karten")["data"]); self.assertIn("doppelte Karten", self.press("swap")["data"]["content"])
        self.give("nr-mia", *[ids[0]] * 9)
        while "components" in self.ask("karten")["data"]:
            before = sum(self.have("nr-mia").values()); self.assertIn("Neu im Album", str(self.press("swap"))); self.assertEqual(sum(self.have("nr-mia").values()), before - 3)
        self.assertEqual(len(self.have("nr-mia")), 3)
        self.give("nr-mia", *ids, *[ids[0]] * 4); answer = self.press("swap")["data"]; self.assertIn("alle Karten", answer.get("content"), answer)

    # ---- Marelle Card Game ----

    def command(self, name, who="d1", channel="55", **options):
        return discord.interact(self.store, {"type": 2, "guild_id": GUILD, "channel_id": channel, "member": {"user": {"id": who}},
                                             "data": {"name": name, "options": [{"name": k, "value": v} for k, v in options.items()]}}, self.now)

    def choose(self, what, values, who="d1"):
        return discord.interact(self.store, {"type": 3, "guild_id": GUILD, "channel_id": "55", "member": {"user": {"id": who}},
                                             "data": {"custom_id": what, "values": values}}, self.now)

    def test_old_cards_get_the_new_values(self):
        self.join(); self.stream("s1", 9); card = shots.shots(self.store)[0]
        with shots.table(self.store) as db:
            db.execute("UPDATE card_shot SET charisma=0, hotness=0 WHERE id=?", (card["id"],))
        shots.upgrade(self.store); again = next(c for c in shots.shots(self.store) if c["id"] == card["id"])
        self.assertTrue(again["charisma"] >= 10 and again["hotness"] >= 10); self.assertEqual((again["lp"], again["ags"]), (card["lp"], card["ags"]))
        self.assertNotEqual(again["file"], card["file"]); self.assertFalse((shots.folder(self.store) / f"{card['file']}.jpg").exists())
        self.give("nr-mia", card["id"]); self.assertIn("HOT ", str(self.ask("karten")))

    def test_card_game(self):
        from app import twitch_bot_game as game
        self.two(); self.stream("s1", 9); ids = [c["id"] for c in shots.shots(self.store)]
        self.give("nr-mia", *ids[:5]); self.give("nr-ben", *ids[3:])
        self.assertIn("selbst", self.command("challenge", person="d1")["data"]["content"]); self.assertIn("nicht verbunden", self.command("challenge", person="d9")["data"]["content"])
        self.join("d3", "kim"); self.assertIn("kim hat noch keine karten", self.command("challenge", person="d3")["data"]["content"].lower())
        self.store.change(lambda s: s["discord"].update(game="66")); self.assertIn("nur in <#66>", self.command("challenge", person="d2")["data"]["content"])
        self.store.change(lambda s: s["discord"].update(game="55"))
        asked = self.command("challenge", person="d2")["data"]; self.assertEqual(asked["allowed_mentions"]["users"], ["d2"]); self.assertNotIn("flags", asked)
        self.assertIn("schon", self.command("challenge", person="d2")["data"]["content"]); self.assertIn("niemand", self.command("accept")["data"]["content"])
        started = self.command("accept", "d2")["data"]; deck = started["components"][0]["components"][0]["custom_id"]; key = deck.split(":")[2]
        self.assertIn("nicht dein Spiel", self.press(deck, "d3")["data"]["content"])
        offered = self.press(deck, "d1")["data"]; menu = offered["components"][0]["components"][0]
        self.assertEqual((offered["flags"], len(menu["options"]), menu["max_values"]), (64, 5, 5)); self.assertIn("HOT ", menu["options"][0]["description"])
        self.sent.clear(); mine = self.choose(menu["custom_id"], [*ids[:5], ids[7]])["data"]; self.assertIn("Jetzt wählt Ben noch", mine["content"])
        self.assertFalse(self.sent); self.assertIn("steht schon", self.press(deck, "d1")["data"]["content"])
        self.choose(menu["custom_id"], ids[3:], "d2"); posted = self.sent[-1]
        self.assertEqual(posted[1], "channels/55/messages"); self.assertEqual(posted[2]["components"][0]["components"][0]["custom_id"], f"game:card:{key}")
        self.assertEqual(game.games(self.store)[key]["p"][0]["deck"], ids[:5])
        before = (self.have("nr-mia"), self.have("nr-ben")); rounds = 0
        with patch.object(game.random, "choice", lambda _: "hotness"):
            while game.games(self.store)[key]["state"] == "play":
                rounds += 1; self.sent.clear()
                for who in ("d1", "d2"):
                    menu = self.press(f"game:card:{key}", who)["data"]["components"][0]["components"][0]
                    self.assertEqual(menu["custom_id"], f"game:played:{key}:{rounds}"); self.assertEqual(menu["max_values"], 1)
                    self.choose(menu["custom_id"], [menu["options"][0]["value"]], who)
                    self.assertIn("schon eine Karte", self.press(f"game:card:{key}", who)["data"]["content"]) if who == "d1" else None
                shown, told = (s[2] for s in self.sent); self.assertEqual(len(shown["embeds"]), 2); self.assertIn("Hotness", told["embeds"][0]["title"])
                self.assertLess(rounds, game.ROUNDS + 1)
        over = game.games(self.store)[key]; self.assertIn("Das Spiel ist vorbei", str(told)); self.assertNotIn("components", told)
        if over["winner"]:
            self.assertTrue(any(p["wins"] == 3 or not set(p["deck"]) - set(p["out"]) for p in over["p"]))
        self.assertEqual((self.have("nr-mia"), self.have("nr-ben")), before, "nobody loses cards from the album")
        self.assertIn("vorbei", self.press(f"game:card:{key}", "d1")["data"]["content"])
        self.assertIn("vorbei", self.choose(f"game:played:{key}:1", [ids[0]])["data"]["content"])
        self.store.change(lambda s: s["discord"].update(cards=False)); self.assertIn("gerade aus", str(self.command("challenge", person="d2")))

    def test_challenge_runs_out(self):
        from app import twitch_bot_game as game
        self.two(); self.stream("s1", 9); ids = [c["id"] for c in shots.shots(self.store)]
        self.give("nr-mia", ids[0]); self.give("nr-ben", ids[1])
        self.command("challenge", person="d2"); self.now += game.ASK + 1
        self.assertIn("niemand", self.command("accept", "d2")["data"]["content"]); self.assertIn("Marelle Card Game", str(self.command("challenge", "d2", person="d1")))
        self.store.set("card_games", {"list": {k: {**g, "state": "play", "at": self.now - game.IDLE - 1} for k, g in game.games(self.store).items()}})
        self.assertIn("Marelle Card Game", str(self.command("challenge", person="d2")))

    # ---- Vote ----

    def test_vote(self):
        with patch.object(discord.time, "time", lambda: self.now):
            for games in (["A"], ["A", " a "], []):
                with self.assertRaises(DiscordProblem):
                    discord.start_vote(self.store, games, False)
            self.store.change(lambda s: s["discord"].update(ping="here")); discord.start_vote(self.store, ["Silent  Hill", "*Minecraft*", ""], True)
            sent = self.sent[-1][2]; self.assertEqual((sent["content"], len(sent["components"][0]["components"])), ("@here", 2)); self.assertIn("\\*Minecraft\\*", sent["embeds"][0]["description"])
            with self.assertRaises(DiscordProblem):
                discord.start_vote(self.store, ["X", "Y"], False)
        one, two = (b["custom_id"] for b in sent["components"][0]["components"])
        self.press(one, "a"); self.press(one, "b"); self.press(two, "b"); now = self.press(two, "c")["data"]["embeds"][0]; self.assertEqual(now["footer"]["text"], "3 Stimmen")
        self.assertIn("vorbei", self.press("vote:falsch:0")["data"]["content"]); self.assertIn("vorbei", self.press(one[:-1] + "9")["data"]["content"])
        self.look(); self.assertTrue(self.store.get("game_vote")["open"])
        self.now += 60; self.live(); self.look(); self.look()
        closed = [s for s in self.sent if s[0] == "PATCH"]; self.assertEqual(len(closed), 1); self.assertEqual(closed[0][2]["components"], []); self.assertIn("Es wird **\\*Minecraft\\***!", closed[0][2]["embeds"][0]["description"])
        self.assertIn("Ihr habt gewählt", str(self.sent[-1]))
        with patch("app.twitch_bot_show.time.time", lambda: self.now + 5):
            self.assertIsNone(overlay(self.store)["vote"])
        with patch("app.twitch_bot_show.time.time", lambda: self.now + 20):
            shown = overlay(self.store); self.assertEqual(shown["vote"]["won"], ["*Minecraft*"]); self.assertNotIn('"votes"', json.dumps(shown)); self.assertIsNone(shown["trip"])
        self.assertIn("vorbei", self.press(one)["data"]["content"])

    # ---- Roles ----

    def test_roles(self):
        self.two(); self.store.change(lambda s: s["discord"].update(roles=True))
        for n in range(6):
            self.now += 90000; self.live(number=f"s{n}"); self.chat("mia", "hi"); (n < 4 and self.chat("ben", "hi")); self.bot.stats.flush()
        for _ in range(3):
            self.stats.add("duel", "Ben")
        self.stats.flush()
        for h in hats.SHOP[:5]:
            hats.own(self.store, "nr-ben", "Ben", h)
        self.sent.clear(); roles.sync_roles(self.store, self.call, self.now); made = [s[2] for s in self.sent if s[0] == "POST"]
        self.assertEqual([m["permissions"] for m in made], ["0"] * 3); given = [s[1] for s in self.sent if s[0] == "PUT"]; ids = self.store.get("discord_roles")["ids"]
        self.assertEqual(set(given), {f"guilds/{GUILD}/members/d1/roles/{ids['regular']}", f"guilds/{GUILD}/members/d2/roles/{ids['hats']}", f"guilds/{GUILD}/members/d2/roles/{ids['duel']}"})
        self.sent.clear(); roles.sync_roles(self.store, self.call, self.now); self.assertEqual([s[0] for s in self.sent], ["GET"])
        self.ask("trennen", "d2"); self.sent.clear(); roles.sync_roles(self.store, self.call, self.now); self.assertEqual([s[0] for s in self.sent], ["GET", "DELETE", "DELETE"])
        self.join("d2", "ben"); self.fail = {("PUT", f"guilds/{GUILD}/members/d2/roles/{ids['hats']}"): DiscordProblem("weg", 404)}
        roles.sync_roles(self.store, self.call, self.now); self.assertEqual(roles.roles_overview(self.store)["hats"], 0)

    def test_roles_need_the_right(self):
        self.client.headers["Authorization"] = f"Bearer {self.store.open_session('streamerin')}"
        self.fail = {("POST", f"guilds/{GUILD}/roles"): DiscordProblem("nein", 403)}
        body = {"announce": True, "report": True, "guild": GUILD, "channel": CHANNEL, "place": "", "ping": "", "roles": True}
        with patch.object(twitch_bot_api, "call_discord", self.call):
            answer = self.client.put("/api/bot/discord", json=body); self.assertEqual(answer.status_code, 400); self.assertIn("Einladungslink", answer.json()["detail"]); self.assertFalse(self.store.settings()["discord"]["roles"])
            self.fail = {}; answer = self.client.put("/api/bot/discord", json=body).json()["discord"]; self.assertTrue(answer["roles"]); self.assertIn("vote", answer)
        self.assertEqual(int(answer["invite"].split("permissions=")[1]) & 268435456, 268435456)
        self.assertEqual(self.client.post("/api/bot/discord/trip").status_code, 200); self.assertTrue(trips.trip_on_stream(self.store.get("trip_show"), time.time()))
        self.assertEqual(self.client.post("/api/bot/discord/paper").status_code, 400); self.assertEqual(self.client.post("/api/bot/discord/vote/show").status_code, 400)
        self.assertEqual(self.client.post("/api/bot/discord/vote", json={"games": ["A", "B"]}).json()["discord"]["vote"]["open"], True); self.assertFalse(self.client.delete("/api/bot/discord/vote").json()["discord"]["vote"]["open"])

    # ---- Paper ----

    def test_paper(self):
        sunday = datetime(2026, 12, 20, 17, 50, tzinfo=TZ).timestamp(); self.store.change(lambda s: s["discord"].update(paper=True, announce=False))
        self.now = sunday - 20 * 86400; self.live(number="alt"); self.now += 3600; self.live(number="alt"); self.now += 700; self.stats.on_air(None)
        self.now = sunday - 2 * 86400; self.join(); self.live(number="neu")
        for n in range(3):
            self.chat("mia", "hi"); (n and self.chat("ben", "hi"))
        self.now += 7200; self.live(number="neu"); self.bot.stats.flush(); self.now += 700; self.stats.on_air(None)
        self.store.edit("flock", lambda f: f.update(couples=[{"users": ["1", "2"], "names": ["Mia", "Ben_x"], "at": self.now, "kids": [{"name": "Miben", "at": self.now}]}]))
        self.chat("mia", "!geburtstag 22.12."); self.chat("ben", "!geburtstag 22.3."); self.sent.clear()
        self.now = sunday; self.look(); self.assertFalse([s for s in self.sent if "messages" in s[1]])
        self.now = sunday + 900; self.assertEqual(self.look(), ""); self.look(); sent = [s[2] for s in self.sent if "messages" in s[1]]; self.assertEqual(len(sent), 1)
        fields = {f["name"]: f["value"] for f in sent[0]["embeds"][0]["fields"]}; self.assertIn("**Mia** mit", fields["🏅 Huhn der Woche"]); self.assertIn("Längster Stream: 2 Std.", fields["🏆 Neue Rekorde"])
        self.assertIn("Mia und Ben\\_x haben geheiratet\n🐣 Miben", fields["💍 Aus dem Stall"]); self.assertEqual(fields["🎈 Geburtstage bis nächsten Sonntag"], "🎂 Mia am 22. Dezember")
        self.now += 3600; self.live(number="spät"); self.chat("mia", "x"); self.chat("mia", "x"); self.chat("ben", "x"); self.bot.stats.flush(); self.assertIn("Ben", str(paper.issue(self.store, self.now + 7 * 86400 - 5000)["message"]["embeds"][0]["fields"][0]), "not the same chicken twice")
        self.stats.on_air(None); self.now += 21 * 86400 - 3600; self.sent.clear(); self.look(); self.assertFalse([s for s in self.sent if "messages" in s[1]], "nothing happened")


if __name__ == "__main__":
    unittest.main()
