import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import twitch_bot, twitch_bot_flock as flock, twitch_bot_hats as hats, twitch_bot_zilla as zilla
from app.twitch_bot_client import NotReady
from app.twitch_bot_store import Store


class FlockTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.now, self.said, self.banned = 1_000_000.0, [], []
        self.store = Store(Path(folder.name))
        self.store.change(lambda s: (s.update(channel="streamerin"), s["flock"].update(on=True), s["combo"].update(on=True, start=3)))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, self.said.append, lambda: [], lambda: self.now)
        self.bot.flock.now = self.bot.combo.now = lambda: self.now
        luck = patch.object(flock, "SHIELD_FAILS", 0); luck.start(); self.addCleanup(luck.stop)

    def write(self, user, text="hallo", level=0, wait=1, emote="", **more):
        self.now += wait
        parts = [{"type": "emote", "text": emote, "emote": {"id": f"id_{emote}"}}] if emote else [{"type": "text", "text": text}]
        self.bot.message({"id": "m", "user": f"nr-{user}", "login": user, "name": user.title(), "level": level, "text": emote or text,
                          "words": "" if emote else text, "emotes": flock.emotes_in(parts), **more})

    def picture(self):
        return flock.flock_on_stream(self.store.get("flock"), self.store.settings()["flock"], self.now)

    def birds(self):
        return {b["name"]: b for b in self.picture()["birds"]}

    def look(self, wait=0.0):
        self.now += wait
        return flock.look(self.store, self.now, self.said.append, lambda user, *more: self.banned.append((user, *more) if more else user))

    def test_shields_for_channel_points(self):
        self.write("mia"); self.write("ben"); self.write("mod", level=3); settled = []
        self.store.change(lambda s: s["rewards"].update(f={"title": "F", "cost": 100, "action": "schutzfuchs", "auto": True}, u={"title": "U", "cost": 100, "action": "schutzufo", "auto": True}))
        twitch = SimpleNamespace(settle=lambda *args: settled.append(args[2]))

        def redeem(reward, user):
            with patch.object(twitch_bot.time, "time", lambda: self.now):
                twitch_bot.on_redemption({"id": "x", "user_id": f"nr-{user}", "user_login": user, "user_name": user.title(), "reward": {"id": reward}}, twitch, self.bot)
        redeem("f", "mia"); redeem("f", "mod"); self.assertEqual(settled, [True, False]); self.assertEqual(self.said, [])
        self.look(); self.look(); self.assertEqual(len(self.said), 2); self.assertIn("@Mia dein Huhn ist jetzt 20 Minuten lang vor dem Fuchs", self.said[0]); self.assertIn("Punkte zurück", self.said[1])
        self.assertEqual({n: b["shield"] for n, b in self.birds().items()}, {"Mia": ["fox"], "Ben": [], "Mod": []})
        rules = self.store.settings()["flock"]
        for _ in range(8):   # always Ben, never Mia
            self.write("mia"); self.write("ben"); self.assertTrue(flock.fox_start(self.store, rules, self.now)); self.now += 26; self.assertEqual(flock.fox_bites(self.store, rules, self.now)["user"], "nr-ben"); self.now += 100
        for user in ("mia", "ben", "mod", "mia"):
            redeem("u", user)
        self.look(); self.assertIn("40 Minuten lang vor dem UFO", self.said[-1]); self.write("mia"); self.assertFalse(flock.ufo(self.store, rules, self.now))
        self.now += 1201; self.write("mia"); self.write("ben"); self.assertEqual(self.birds()["Mia"]["shield"], ["ufo"]); self.assertTrue(flock.ufo(self.store, rules, self.now))
        self.assertEqual(self.store.get("flock")["shows"][-1]["name"], "Ben"); self.write("mia", "!vergissmich"); self.assertEqual(self.birds()["Mia"]["shield"], [])
        self.store.change(lambda s: s["flock"].update(ufo=False)); redeem("u", "ben"); self.assertFalse(settled[-1])

    def test_drinking_until_the_train_comes(self):
        self.write("mia"); self.write("ben")
        self.write("mia", "!trinken"); self.assertEqual(self.birds()["Mia"]["act"], "trinken"); self.assertEqual(self.birds()["Mia"]["drunk"], 1); self.assertEqual(self.said, [])
        self.write("mia", "!trinken", wait=2); self.assertIn("schluckt noch", self.said[-1])
        self.write("mia", "!trinken ben", wait=6); self.assertIn("Mia und Ben stoßen an", self.said[-1])
        self.assertEqual((self.birds()["Mia"]["drunk"], self.birds()["Ben"]["drunk"]), (2, 1))
        self.write("mia", "!trinken mia", wait=6); self.assertIn("allein geht auch", self.said[-1])
        self.write("mia", "!trinken", wait=6); self.write("mia", "!trinken", wait=6); self.assertIn("Mia schwankt", self.said[-1])
        self.write("mia", "!trinken", wait=6)
        shows = self.store.get("flock")["shows"]; self.assertEqual((shows[-1]["what"], shows[-1]["name"]), ("train", "Mia")); self.assertIn("zu viel getrunken", self.said[-1])
        self.now += 18; self.assertNotIn("Mia", self.birds())
        self.now += 10; self.write("ben", "!trinken", wait=31)   # too slow: starts again
        self.assertEqual(self.birds()["Ben"]["drunk"], 1)
        for _ in range(4):
            self.write("ben", "!trinken", wait=6)
        self.assertIn("gerade fährt kein Zug", self.said[-1]); self.assertEqual(len(self.store.get("flock")["shows"]), 1)
        self.store.change(lambda s: s["flock"].update(train_pause=0, drink_pause=0, drink_fast=60))
        for _ in range(5):
            self.write("ben", "!trinken", wait=1)
        self.assertEqual(self.store.get("flock")["shows"][-1]["name"], "Ben")
        self.store.change(lambda s: s["flock"].update(drink=False)); n = len(self.said); self.write("mia", "!trinken", wait=60); self.assertEqual(len(self.said), n)

    def test_grill_sausages_fire_and_friends(self):
        from app import twitch_bot_friends as friends
        for user in ("mia", "ben", "tom", "lea"):
            self.write(user)
        self.write("ben", "!wurst"); self.assertIn("gerade grillt niemand", self.said[-1])
        self.write("mia", "!grillen"); self.assertIn("Mia schmeißt den Grill an", self.said[-1])
        grill = self.picture()["grill"]; self.assertEqual((grill["name"], grill["heat"], grill["eaters"], grill["fire"]), ("Mia", 0, [], None))
        self.write("mia", "!wurst"); self.assertIn("Grillmeister", self.said[-1])
        self.write("ben", "!wurst"); self.assertIn("Ben holt sich eine Wurst bei Mia", self.said[-1])
        self.write("ben", "!wurst", wait=10); self.assertIn("schon eine Wurst", self.said[-1])
        self.assertEqual(self.picture()["grill"]["eaters"], ["Ben"]); self.assertEqual(friends.friends_of(self.store, "nr-mia"), [("Ben", 3)])
        self.write("ben", "!wurst")
        for user in ("tom", "lea", "ben", "tom"):
            self.write(user, "!grillen", wait=4)
        self.assertIn("verdammt heiß", self.said[-1]); self.assertEqual(self.picture()["grill"]["heat"], 4)
        self.write("lea", "!grillen", wait=4); self.assertIn("brennt! Die Feuerwehr", self.said[-1]); self.assertEqual(self.picture()["grill"]["fire"], 0)
        self.write("lea", "!wurst"); self.assertIn("Kohle", self.said[-1])
        self.now += 25; self.assertNotIn("grill", self.picture())
        self.write("tom", "!grillen", wait=60); self.assertIn("glüht noch nach", self.said[-1])
        self.now += 600; self.write("tom", "!grillen"); self.assertIn("Tom schmeißt", self.said[-1])
        for _ in range(3):   # a sausage each time: friends
            self.store.edit("flock", lambda f: f["grill"]["eaters"].clear()); self.write("ben", "!wurst", wait=3)
        self.store.edit("flock", lambda f: f["grill"]["eaters"].clear()); self.write("ben", "!wurst", wait=3)
        self.assertIn("😊 Ben und Tom sind jetzt Kumpels!", self.said)
        for _ in range(3):   # the hunter makes enemies
            self.store.change(lambda s: s["flock"].update(snipe_pause=0)); self.now += 60; self.write("tom", "hi"); self.write("lea", "!snipe tom")
        self.assertIn("😒 Lea und Tom können sich nicht mehr leiden!", self.said)
        self.write("tom", "!freunde", wait=30); self.assertEqual(self.said[-1], "@Tom 🤝 Ben (Freunde) · 😠 Lea (Feinde)")
        self.write("lea", "!vergissmich", wait=30); self.assertEqual(friends.friends_of(self.store, "nr-lea"), [])
        self.store.change(lambda s: s["flock"].update(friends=False)); self.assertEqual(friends.bond(self.store, ("a", "A"), ("b", "B"), "hochzeit", self.now), "")
        self.assertEqual([friends.level(p) for p in (-60, -30, -29, -12, -11, -8, -7, 0, 3, 4, 12, 30, 60)], [0, 0, 1, 1, 2, 2, 3, 3, 3, 4, 5, 6, 6])
        self.assertEqual([i["text"] for i in self.store.get("friend_news").get("items", [])], [])

    def test_hats_sleep_and_room(self):
        self.write("mod", level=3, sub=True); self.write("vip", level=2); self.write("sub", level=1); self.write("mia"); self.write("nightbot")
        self.assertEqual({n: b["hats"] for n, b in self.birds().items()}, {"Mod": ["krone", "brille"], "Vip": ["schal"], "Sub": ["brille"], "Mia": []})
        self.now += 301
        self.assertTrue(all(b["sleeps"] for b in self.birds().values()))
        self.write("mia")
        self.assertFalse(self.birds()["Mia"]["sleeps"])
        self.now += 1000
        self.assertEqual(list(self.birds()), ["Mia"], "whoever is silent for long goes home")
        for n in range(30):
            self.write(f"u{n}")
        self.assertEqual(len(self.birds()), 20)
        self.assertNotIn("nr-", json.dumps(self.picture()), "no Twitch numbers in public")
        self.store.change(lambda s: s["flock"].update(on=False))
        self.assertIsNone(self.picture())

    def test_dance(self):
        self.write("mia", "!tanz")
        self.assertEqual(self.birds()["Mia"]["act"], "tanz")
        self.write("mia", "!spring")
        self.assertEqual(self.birds()["Mia"]["act"], "tanz", "not faster than every 3 seconds")
        self.write("mia", "!spring", wait=3)
        self.assertEqual(self.birds()["Mia"]["act"], "spring")

    def test_lurk(self):
        self.write("mia"); self.write("mia", "!lurk"); self.write("ben")
        self.assertIn("💤 Mia kuschelt sich in die Decke", self.said[-1])
        self.assertEqual([(self.birds()[n]["lurks"], self.birds()[n]["sleeps"]) for n in ("Mia", "Ben")], [(True, True), (False, False)])
        self.now += 3 * 3600; self.write("ben")
        self.assertTrue(self.birds()["Mia"]["lurks"], "sleeps on as long as she is silent")
        self.write("mia", "bin wieder da")
        self.assertEqual((self.birds()["Mia"]["lurks"], self.birds()["Mia"]["sleeps"]), (False, False))
        self.write("mia", "!lurk"); self.now += 9 * 3600; self.write("ben")
        self.assertNotIn("Mia", self.birds(), "not into the next stream")

    def test_duel(self):
        self.write("mia"); self.write("ben")
        for text, answer in (("!duell", "so geht's"), ("!duell @mia", "gegen dich selbst"), ("!duell niemand", "kein Huhn")):
            self.write("mia", text, wait=11)
            self.assertIn(answer, self.said[-1])
        before = len(self.said)
        with patch.object(flock.secrets, "choice", lambda pair: pair[1]):
            self.write("mia", "!duell @Ben los!", wait=11)
        self.assertEqual({k: v for k, v in self.picture()["duel"].items() if k not in ("id", "age")}, {"a": "Mia", "b": "Ben", "winner": "Ben"})
        self.look()
        self.assertEqual(len(self.said), before, "the chat only learns it at the end")
        self.look(8); self.look(1)
        self.assertEqual(self.said[before:], ["⚔️ Ben gewinnt das Duell gegen Mia und trägt jetzt den Pokal! 🏆"])
        self.assertEqual([self.birds()[n]["cup"] for n in ("Mia", "Ben")], [False, True])
        self.write("mia", "!duell ben", wait=5)
        self.assertIn("verschnaufen", self.said[-1])
        with patch.object(flock.secrets, "choice", lambda pair: pair[1]):
            self.write("ben", "!duell mia", wait=5)
        self.assertEqual([self.birds()[n]["cup"] for n in ("Mia", "Ben")], [True, False], "the cup moves on")

    def fox(self):
        self.store.set("live", {"id": "s"})
        self.store.edit("flock", lambda f: f.update(next_fox=self.now))
        self.look()

    def test_fox_is_chased_away(self):
        for n in range(6):
            self.write(f"u{n}")
        self.write("u0", "!buh")   # no fox there yet
        self.fox()
        self.assertIn("2 verschiedene Leute müssen schnell !buh", self.said[-1])
        self.write("u0", "!buh"); self.write("u0", "!buh")
        self.assertEqual((self.picture()["fox"]["have"], self.picture()["fox"]["end"]), (1, ""))
        self.write("u1", "!BUH!")
        self.assertEqual(self.said[-1], "🦊💨 BUH! Der Fuchs haut ab. Gerettet von: U0, U1")
        self.look(40)
        self.assertEqual((self.banned, self.picture()["fox"]), ([], None))

    def test_fox_takes_one(self):
        self.write("mod", level=3); self.write("mia")
        self.fox()
        self.look(24)
        self.assertEqual(self.banned, [])
        self.look(1)
        self.assertEqual(self.banned, ["nr-mia"], "never a mod")
        self.assertIn("@Mia erwischt. 2 Minuten Timeout", self.said[-1])
        self.assertEqual((self.picture()["fox"]["victim"], list(self.birds())), ("Mia", ["Mod"]))
        self.look(1)
        self.assertEqual(len(self.banned), 1)
        self.now += 120
        self.assertIn("Mia", self.birds())

    def test_fox_without_rights_or_timeout(self):
        def no(_):
            raise NotReady("nein", 403)
        self.write("mia"); self.write("ben")
        self.fox()
        self.now += 26
        with patch.object(flock, "log"):
            flock.look(self.store, self.now, self.said.append, no)
        self.assertIn("In 2 Minuten ist es wieder da", self.said[-1])
        self.assertIn("Mod im Kanal", self.store.get("flock_problem")["text"])
        self.store.change(lambda s: s["flock"].update(timeout=False))
        self.now += 130
        self.write("mia"); self.write("ben")
        self.fox(); self.look(26)
        self.assertEqual(self.banned, [])

    def test_fox_only_comes_when_it_makes_sense(self):
        self.write("mia")
        self.fox()
        self.assertIsNone(self.picture()["fox"], "one chicken is not enough")
        self.write("ben")
        self.store.set("live", {})
        self.store.edit("flock", lambda f: f.update(next_fox=self.now))
        self.look()
        self.assertIsNone(self.picture()["fox"], "only while live")

    def test_fox_sent_by_hand(self):
        self.store.change(lambda s: s["flock"].update(fox=False))   # never comes by itself
        rules = self.store.settings()["flock"]
        self.write("mia")
        self.assertTrue(flock.fox_start(self.store, rules, self.now, told=False))
        self.assertIsNone(flock.fox_start(self.store, rules, self.now, told=False))
        self.look(); self.look(1)
        self.assertEqual([t[:9] for t in self.said], ["🦊 ACHTUNG"], "the chat is warned once")
        self.look(25)
        self.assertEqual((self.banned, self.picture()["fox"]["victim"]), (["nr-mia"], "Mia"))
        self.now += 130
        flock.fox_start(self.store, rules, self.now, told=False)
        self.store.edit("flock", lambda f: f.update(birds={}))
        self.look(26)
        self.assertEqual((len(self.banned), self.said[-1]), (1, "🦊 Der Fuchs findet keine Beute und zieht hungrig weiter."))

    def test_fox_waits_between_visits(self):
        self.write("mia"); self.write("ben")
        self.look()
        wait = self.store.get("flock")["next_fox"] - self.now
        self.assertTrue(12 * 60 <= wait <= 28 * 60)

    def test_bot_off_ends_the_fox(self):
        self.write("mia"); self.write("ben")
        self.fox()
        self.store.change(lambda s: s.update(on=False))
        self.look(30)
        self.store.change(lambda s: s.update(on=True))
        self.look(1)
        self.assertEqual(self.banned, [])

    def test_raid_bus(self):   # without the raid show the bus comes at once (with it: test_twitch_bot_raid.py)
        self.store.change(lambda s: s["raid"].update(on=False))
        event = {"notice_type": "raid", "raid": {"user_name": "Kyoko", "viewer_count": 45}}
        twitch_bot.on_other("channel.chat.notification", event, SimpleNamespace(user_id="b"), self.bot)
        self.assertEqual({k: v for k, v in self.picture()["bus"].items() if k in ("name", "people")}, {"name": "Kyoko", "people": 45})
        self.now += 26
        self.assertIsNone(self.picture()["bus"])

    def test_snipe(self):
        self.write("mia"); self.write("ben"); self.write("tom")
        for text, answer in (("!snipe", "so geht's"), ("!snipe @mia", "auf dich selbst"), ("!snipe niemand", "kein Huhn")):
            self.write("mia", text, wait=11)
            self.assertIn(answer, self.said[-1])
        before = len(self.said)
        self.write("mia", "!snipe @Ben", wait=11)
        shot = self.picture()["snipe"]
        self.assertEqual((shot["by"], shot["name"], len(self.said)), ("Mia", "Ben", before))
        self.assertEqual(sorted(self.birds()), ["Mia", "Tom"])
        self.write("tom", "!snipe mia")
        self.assertIn("beschäftigt", self.said[-1])
        self.write("tom", "!snipe mia", wait=20)
        self.assertIn("noch 39 Sekunden Pause", self.said[-1], "for everybody, not only for Mia")
        self.assertIsNone(self.picture()["snipe"])
        self.now += 45
        self.assertIn("Ben", self.birds(), "back after half a minute")
        with patch.object(flock.secrets, "choice", lambda pair: pair[0]):
            self.write("mia", "!duell ben")
        self.store.change(lambda s: s["flock"].update(snipe_pause=0))
        self.write("tom", "!snipe ben")
        self.assertIn("ein Duell", self.said[-1])

    def test_shot_people_get_ten_seconds(self):
        self.write("mia"); self.write("ben"); self.write("mod", level=3)
        self.write("mia", "!snipe ben")
        self.look(5)
        self.assertEqual(self.banned, [], "not before the shot")
        self.look(2); self.look(1)
        self.assertEqual([b[:2] for b in self.banned], [("nr-ben", 10)])
        self.moderate("timeout", "ben")   # Twitch reports the hunter's own timeout
        self.assertEqual(self.arrested(), [])
        self.write("ben", wait=30)
        self.assertIn("Ben", self.birds())
        self.store.change(lambda s: s["flock"].update(timeout=False))
        self.write("mia", "!snipe ben", wait=70)
        self.look(8)
        self.assertEqual(len(self.banned), 1, "only if timeouts are on")

    def test_mods_have_a_shield(self):
        self.write("mia"); self.write("mod", level=3); self.write("chefin", level=4); self.write("ben")
        self.write("mia", "!snipe mod")
        shot = self.picture()["snipe"]
        self.assertEqual((shot["by"], shot["name"], shot["shield"]), ("Mia", "Mod", True))
        self.assertEqual(sorted(self.birds()), ["Ben", "Chefin", "Mod"], "it costs the one who sent the hunter")
        self.look(10)
        self.assertEqual(self.banned, [], "still on the phone")
        self.look(4); self.look(1)
        self.assertEqual([b[:2] for b in self.banned], [("nr-mia", 10)])
        self.write("ben", "!snipe mia")
        self.assertIn("kein Huhn", self.said[-1])
        self.write("chefin", "!snipe mod", level=4, wait=60)
        self.look(16)
        self.assertEqual((len(self.banned), "Chefin" in self.birds()), (1, False), "no timeout among mods")

    def test_the_shield_fails_now_and_then(self):
        self.write("mia"); self.write("mod", level=3); self.write("chefin", level=4)
        with patch.object(flock, "SHIELD_FAILS", 0.1), patch.object(flock.random, "random", lambda: 0.1):
            self.write("mia", "!snipe mod")
        self.assertEqual((self.picture()["snipe"]["shield"], self.picture()["snipe"]["broken"]), (True, False))
        self.now += 120; self.write("mia"); self.write("mod", level=3); self.write("chefin", level=4)
        with patch.object(flock, "SHIELD_FAILS", 0.1), patch.object(flock.random, "random", lambda: 0.09):
            self.write("mia", "!snipe chefin")
        self.assertEqual((self.picture()["snipe"]["shield"], self.picture()["snipe"]["broken"]), (False, True))
        self.assertEqual(sorted(self.birds()), ["Mia", "Mod"], "this time it hits the streamer")
        before = len(self.banned)
        self.look(8)
        self.assertEqual(len(self.banned), before, "Twitch allows no timeout for mods")
        self.now += 7
        self.assertEqual(self.shows(), [{"what": "funeral", "name": "Chefin"}])

    def chick(self):
        self.write("mia"); self.marry(); self.write("mia", "!ei")
        for n in range(20):
            self.write(f"u{n}")
        self.write("ben"); self.write("tom"); self.now += 20
        self.assertEqual(self.picture()["families"][0]["kids"][0]["name"], "Mien")

    def test_nobody_shoots_at_chicks(self):
        self.chick()
        self.write("tom", "!snipe @mien")
        self.assertIn("🚨 NOTRUF! Tom zielt auf das Küken Mien!", self.said[-1])
        self.assertEqual([(s["what"], s["name"], s["kid"]) for s in self.picture()["shows"]], [("swat", "Tom", "Mien")])
        self.assertIsNone(self.picture()["snipe"], "no hunter would do that")
        self.look(5)
        self.assertEqual((self.banned, "Tom" in self.birds()), ([], True), "the helicopter is still on its way")
        self.look(2); self.look(1)
        self.assertEqual(([b[:2] for b in self.banned], "Tom" in self.birds()), ([("nr-tom", 10)], False))
        self.moderate("timeout", "tom")
        self.assertEqual(self.arrested(), [], "the SEK has him already")
        self.assertEqual(self.picture()["families"][0]["kids"][0]["name"], "Mien", "nothing happened to the chick")
        self.write("ben", "!snipe mien"); self.assertIn("Sekunden Pause", self.said[-1])
        self.now += 40
        self.assertIn("Tom", self.birds())

    def test_the_sek_takes_mods_too(self):
        self.chick(); self.write("mod", level=3)
        self.write("mod", "!snipe mien", level=3)
        self.look(8)
        self.assertEqual((self.banned, "Mod" in self.birds()), ([], False))

    def zilla(self, *others):
        """Mia is the monster; returns once the first attack may come."""
        self.write("mia"); [self.write(name) for name in others]
        with patch.object(flock.random, "choice", lambda free: "nr-mia"):
            self.write("mod", "!huhnzilla", level=3)
        self.look(1); self.look(8)

    def attack(self, what, *dodge):
        with patch.object(zilla.random, "choice", lambda both: what):
            while not (self.picture()["zilla"] or {}).get("call"):
                if (self.picture()["zilla"] or {"end": "?"})["end"]:
                    return   # it has fallen before the next attack
                self.look(1)
        for name, text in dodge:
            self.write(name, text, wait=0.5)
        while self.picture()["zilla"]["call"]:
            self.look(1)

    def test_huhnzilla_loses_if_somebody_stays(self):
        self.store.change(lambda s: s["hats"].update(on=True))
        self.write("mod", level=3); self.zilla("ben", "tom", "lea")
        self.assertIn("🦖 ALARM! @Mia hat ein verstrahltes Korn gefressen", "".join(self.said))
        self.write("tom", "!snipe ben"); self.assertIn("jetzt nicht", self.said[-1])
        self.write("mod", "!huhnzilla", level=3); self.assertIn("schon zu viel los", self.said[-1])
        self.attack("laser", ("ben", "!ducken"), ("tom", "ducken"), ("lea", "!springen"), ("mod", "!duck"))
        picture = self.picture()["zilla"]
        self.assertEqual((picture["last"]["what"], picture["last"]["hit"], picture["down"]), ("laser", ["Lea"], ["Lea"]), "wrong is as bad as too late")
        self.assertEqual(self.said[-1], "💥 Erwischt: Lea")
        self.attack("stampf", ("lea", "!springen"), ("tom", "!spring"), ("ben", "!springen"))
        self.assertEqual(self.picture()["zilla"]["down"], ["Lea", "Mod"], "who is down stays down")
        self.assertLess(self.picture()["zilla"]["hp"], 90)
        self.write("mia", "!laser")
        self.assertEqual(self.store.get("flock")["zilla"]["wish"], "laser", "the monster chooses")
        self.attack("stampf", ("tom", "!springen"), ("tom", "!ducken"), ("ben", "!ducken"))
        self.assertEqual((self.picture()["zilla"]["last"]["what"], self.picture()["zilla"]["last"]["hit"]), ("laser", []), "the last word counts")
        for _ in range(12):
            if self.picture()["zilla"]["end"]:
                break
            self.attack("stampf", ("tom", "!springen"), ("ben", "!springen"))
            with patch.object(zilla.random, "choice", lambda both: "stampf"):   # the next call may come in here already
                for _ in range(5):
                    if not self.picture()["zilla"]["end"]:
                        self.look(1)
        self.assertEqual(self.picture()["zilla"]["end"], "chat")
        self.assertIn("HUHNZILLA IST BESIEGT! Am schnellsten war @", self.said[-1])
        winner = self.picture()["zilla"]["best"]
        self.assertIn("huhnzilla", hats.person(self.store, f"nr-{winner.lower()}")["owned"])
        self.assertEqual(self.banned, [])
        self.look(14)
        self.assertEqual((self.picture()["zilla"], self.shows()), (None, []))
        self.write("tom", "!snipe ben"); self.assertIsNotNone(self.picture()["snipe"], "back to normal")

    def test_huhnzilla_understands_people_in_a_hurry(self):
        for text in ("!ducken", "DUCKEN!!", "duck dich", "!ducken 2", "ducken \U000e0000", "!duken", "!runter", "Deckung!!!"):
            self.assertEqual(zilla.dodged(text), "laser", text)
        for text in ("!springen", "Spring!", "jump", "!hüpfen", "hoch", "!sprignen", "springeeen 😂"):
            self.assertEqual(zilla.dodged(text), "stampf", text)
        for text in ("ducken springen", "!drücken", "!tts duck dich", "was muss ich tun", "", "😂"):
            self.assertEqual(zilla.dodged(text), "", text)

    def test_huhnzilla_waits_for_those_who_see_it_later(self):
        self.zilla("ben", "tom")
        with patch.object(zilla.random, "choice", lambda both: "laser"):
            while not self.picture()["zilla"]["call"]:
                self.look(1)
        until = self.store.get("flock")["zilla"]["call"]["until"]
        self.now = until + zilla.GRACE - 1; self.look(0); self.write("ben", "!ducken", wait=0.5); self.assertEqual(self.picture()["zilla"]["call"]["left"], 0)
        self.look(1); self.assertEqual(sorted(self.picture()["zilla"]["down"]), ["Mod", "Tom"])

    def test_huhnzilla_never_wants_the_same_word_soon(self):
        z, now, words = zilla.new("x", "X", 0), 0.0, []
        with patch.object(zilla.random, "choice", lambda both: "laser"):
            while not z["end"]:
                now += 1
                zilla.step(z, {"a": "A", "b": "B", "c": "C"}, 9, now)
                if z["call"] and (not words or words[-1][0] != z["call"]["id"]):
                    words.append((z["call"]["id"], z["call"]["word"], now)); zilla.answer(z, "a", z["call"]["word"], now)
        self.assertEqual(z["end"], "chat"); self.assertGreater(len(words), 4)
        for i, (_, word, at) in enumerate(words):
            self.assertFalse([w for w in words[:i] if w[1] == word and at - w[2] < 30], words)

    def test_huhnzilla_falls_without_standing_there_with_nothing_left(self):
        for debt, hp in ((13, 20), (19.3, 22.8), (8, 9)):
            z, now = {**zilla.new("x", "X", 0), "hp": hp, "debt": debt, "next": 100, "looked": 100}, 100
            while not z["end"]:
                now += 1; zilla.step(z, {"a": "A"}, 9, now); self.assertFalse(z["call"])
            self.assertLess(now, 108)

    def test_huhnzilla_wins_if_everybody_is_down(self):
        self.zilla("ben", "tom"); self.write("schlaf", "!lurk")
        self.attack("laser", ("ben", "!ducken"))
        self.assertEqual((self.picture()["zilla"]["end"], sorted(self.picture()["zilla"]["down"])), ("", ["Mod", "Tom"]))
        self.attack("stampf", ("ben", "!ducken"))
        self.assertEqual(self.picture()["zilla"]["end"], "huhnzilla", "somebody under a blanket does not fight")
        self.assertIn("HUHNZILLA (Mia) hat gewonnen", self.said[-1])
        self.assertEqual([n for n, b in self.birds().items() if b.get("king")], ["Mia"])

    def test_huhnzilla_bits_stop_and_the_clock(self):
        self.zilla("ben", "tom")
        self.write("ben", "cheer100", bits=100)
        self.assertEqual((self.picture()["zilla"]["boosts"], [s["what"] for s in self.picture()["shows"]]), (1, ["zilla"]))
        self.write("mod", "!huhnzilla stopp", level=3)
        self.assertEqual((self.picture()["zilla"], self.shows()), (None, []))
        self.write("ben", "!tanz"); self.store.set("live", {"on": True}); self.look()
        due = self.store.get("flock")["next_zilla"]
        self.assertTrue(self.now + 50 * 60 < due < self.now + 130 * 60)
        self.now = due
        for name in ("mia", "ben", "tom"):
            self.write(name)
        self.look(); self.look(1)
        self.assertIn("ALARM", "".join(self.said[-2:]))
        self.store.edit("flock", lambda f: f.update(zilla={}, shows=[])); self.now += 4000
        self.write("mod", "!huhnzilla", level=3); self.now += 1
        self.assertEqual(self.picture()["zilla"]["name"], "Testhuhn", "nobody has to fight against themselves")

    def moderate(self, action, user):
        twitch_bot.on_other("channel.moderate", {"action": action, "moderator_user_name": "Moni", action: {"user_id": f"nr-{user}", "user_name": user.title()}}, SimpleNamespace(user_id="b"), self.bot)

    def arrested(self):
        return [p["name"] for p in self.picture()["police"]]

    def shows(self):
        return [{k: v for k, v in s.items() if k not in ("id", "age")} for s in self.picture()["shows"]]

    def test_wedding(self):
        self.write("mia"); self.write("ben"); self.write("tom")
        for text, answer in (("!heirate", "so geht's"), ("!heirate mia", "dich selbst"), ("!heirate niemand", "kein Huhn")):
            self.write("mia", text, wait=11)
            self.assertIn(answer, self.said[-1])
        self.write("mia", "!heirate @Ben")
        self.assertIn("@Ben Mia möchte dich heiraten! Schreib !ja oder !nein", self.said[-1])
        before = len(self.said)
        self.write("tom", "ja"); self.write("ben", "ja aber erst morgen"); self.write("ben", "jaguar")
        self.assertEqual((len(self.said), self.shows()), (before, []), "only the one who was asked, and only a clear answer")
        self.write("ben", "Jaaa! ❤️")
        self.assertIn("Ben sagt JA", self.said[-1])
        self.assertEqual(self.shows(), [{"what": "wedding", "names": ["Mia", "Ben"]}])
        self.assertEqual(self.birds()["Mia"]["mate"], "", "not before the wedding is over")
        self.write("tom", "!duell mia"); self.assertIn("etwas anderes vor", self.said[-1])
        self.write("tom", "!snipe ben"); self.assertIn("etwas anderes vor", self.said[-1])
        self.now += 30
        self.assertEqual((self.birds()["Mia"]["mate"], self.birds()["Ben"]["mate"], self.birds()["Tom"]["mate"]), ("Ben", "Mia", ""))
        self.write("mia", "!heirate tom", wait=120); self.assertIn("schon mit Ben verheiratet", self.said[-1])
        self.write("tom", "!heirate ben"); self.assertIn("Ben ist schon vergeben", self.said[-1])
        self.write("tom", "!scheidung"); self.assertIn("gar nicht verheiratet", self.said[-1])
        self.write("ben", "!scheidung"); self.assertIn("Mia und Ben sind geschieden", self.said[-1])
        self.assertEqual(self.birds()["Mia"]["mate"], "")

    def test_proposal_can_fail(self):
        self.write("mia"); self.write("ben"); self.write("tom")
        self.write("mia", "!heirate ben"); self.write("tom", "!heirate ben")
        self.assertIn("wartet schon ein Antrag", self.said[-1])
        self.write("ben", "!nein")
        self.assertIn("Ben sagt Nein", self.said[-1])
        self.write("mia", "!heirate ben", wait=11); self.assertIn("bis zum nächsten Antrag", self.said[-1])
        self.write("mia", "!heirate ben", wait=120)
        before = len(self.said)
        self.write("ben", "!ja", wait=61)
        self.assertEqual((len(self.said), self.store.get("flock").get("couples")), (before, None), "too late")

    def marry(self):
        self.write("mia"); self.write("ben"); self.write("tom"); self.write("mia", "!heirate ben"); self.write("ben", "!ja")
        self.now += 30

    def test_affair_and_revenge(self):
        self.write("mia"); self.write("mia", "!fremdgehen tom"); self.assertIn("erst verheiratet", self.said[-1])
        self.marry()
        for text, answer in (("!fremdgehen", "so geht's"), ("!fremdgehen ben", "zählt nicht"), ("!fremdgehen niemand", "kein Huhn"), ("!rache", "niemand betrogen")):
            self.write("mia", text, wait=11)
            self.assertIn(answer, self.said[-1])
        self.write("mia", "!fremdgehen @Tom")
        self.assertIn("SKANDAL! Mia geht mit Tom fremd! @Ben du hast 5 Minuten Zeit für !rache", self.said[-1])
        self.assertEqual(self.shows(), [{"what": "affair", "names": ["Mia", "Ben", "Tom"]}])
        self.now += 14
        birds = self.birds()
        self.assertEqual([(birds[n]["mate"], birds[n]["rides"], birds[n]["sad"]) for n in ("Mia", "Ben", "Tom")], [("", "Tom", False), ("", "", True), ("", "", False)])
        self.write("mia", "!rache", wait=11); self.assertIn("selbst fremdgegangen", self.said[-1])
        self.write("ben", "!liebe"); self.assertIn("Aber Mia geht gerade fremd", self.said[-1])
        self.write("ben", "!rache")
        self.assertIn("RACHE! Ben holt den Panzer", self.said[-1])
        self.assertEqual(self.shows(), [{"what": "revenge", "names": ["Mia", "Ben", "Tom"]}])
        self.assertIn("Mia", self.birds())
        self.now += 10
        self.assertNotIn("Mia", self.birds(), "nothing left of it")
        self.now += 30
        self.assertEqual((self.birds()["Mia"]["rides"], self.birds()["Ben"]["sad"]), ("", False))
        self.write("ben", "!liebe"); self.assertIn("du bist gerade Single", self.said[-1])
        self.assertEqual(self.banned, [])

    def test_affair_is_forgiven(self):
        self.marry(); self.write("ben", "!fremdgehen tom")
        self.look(299); self.assertIn("SKANDAL", self.said[-1])
        self.look(3); self.assertEqual(self.said[-1], "🕊️ Mia hat Ben noch einmal verziehen.")
        self.write("ben"); self.write("mia")
        self.assertEqual((self.birds()["Ben"]["mate"], self.birds()["Ben"]["rides"]), ("Mia", ""))

    def test_how_long_married(self):
        self.marry(); self.now += 86400 * 3 + 3600 * 4 + 60
        self.write("mia", "!liebe"); self.assertEqual(self.said[-1], "💞 Mia ist seit 3 Tagen und 4 Stunden mit Ben verheiratet.")
        self.write("tom", "!liebe @Ben"); self.assertEqual(self.said[-1], "💞 Ben ist seit 3 Tagen und 4 Stunden mit Mia verheiratet.")
        self.write("tom", "!liebe niemand", wait=11); self.assertEqual(self.said[-1], "💔 niemand ist gerade nicht verheiratet.")
        self.assertEqual([flock.how_long(s) for s in (20, 60, 3600, 3660)], ["ein paar Sekunden", "1 Minute", "1 Stunde", "1 Stunde und 1 Minute"])

    def test_egg_and_chicks(self):
        self.write("mia"); self.write("mia", "!ei"); self.assertIn("erst verheiratet", self.said[-1])
        self.marry()
        self.write("mia", "!ei")
        self.assertIn("🥚 Mia und Ben haben ein Ei gelegt", self.said[-1])
        self.assertEqual([(f["near"], f["egg"]["n"], f["kids"]) for f in self.picture()["families"]], [(["Mia", "Ben"], 0, [])])
        for _ in range(4):
            self.write("tom")
        self.assertEqual(self.picture()["families"][0]["egg"]["n"], 1, "nobody hatches it alone by hammering the enter key")
        self.write("ben", "!ei"); self.assertIn("braucht noch 18 Nachrichten", self.said[-1])
        for n in range(18):
            self.write(f"u{n}")
        self.assertIn("🐣 Das Ei ist geschlüpft! Willkommen, Mien!", self.said[-1])
        family = self.picture()["families"][0]
        self.assertEqual((family["egg"], [k["name"] for k in family["kids"]]), (None, ["Mien"]))
        self.write("ben", "!liebe"); self.assertIn("Küken: Mien 🐥", self.said[-1])
        self.write("mia", "!ei", wait=11); self.assertIn("das nächste Ei geht erst in 5 Minuten", self.said[-1])
        self.write("tom"); self.write("mia", "!fremdgehen tom"); self.now += 14
        self.assertEqual(self.picture()["families"][0]["near"], ["Ben"], "they stay with the one who was betrayed")
        self.write("ben", "!rache")
        self.assertEqual(self.picture()["families"], [])
        self.assertEqual([flock.chick_name("Mia_99", "xX_Ben_Xx", n) for n in range(3)], ["Mienxx", "Xxbeia", "Mixxchen"])
        self.assertEqual(flock.chick_name("123", "___", 0), "Huhn")

    def test_karaoke(self):
        self.write("mia"); self.write("ben", "!lurk"); self.now += 400
        stage = lambda by: flock.flock_on_stream(self.store.get("flock"), self.store.settings()["flock"], self.now, {"by": by, "title": "Africa"})
        show = lambda by: stage(by).get("singer")
        self.assertEqual((show("Mia"), show("Ben"), show("")), ({"name": "Mia", "title": "Africa"}, None, None), "nobody is woken up for it")
        self.assertEqual([b["sleeps"] for b in stage("Mia")["birds"] if b["name"] == "Mia"], [False])
        self.assertEqual((show("Neu")["name"], stage("Neu")["birds"][-1]["name"]), ("Neu", "Neu"))
        self.store.change(lambda s: s["flock"].update(karaoke=False))
        self.assertIsNone(show("Mia"))

    def test_buttons_for_egg_and_karaoke(self):
        self.store.edit("flock", lambda f: f.update(demo={"what": "egg", "id": "e", "at": self.now}))
        self.assertEqual((len(self.picture()["birds"]), self.picture()["families"][0]["egg"]["n"]), (2, 0))
        self.now += 20
        self.assertEqual([k["name"] for k in self.picture()["families"][0]["kids"]], ["Testhenne"])
        self.now += 30
        self.assertEqual((self.picture()["birds"], self.picture()["families"]), ([], []))

    def test_nuke(self):
        self.write("ben", "!lurk"); self.write("mia", "!nuklear")
        self.assertIn("Mia hat den roten Knopf gedrückt. Es trifft … Mia!", self.said[-1], "Ben is asleep")
        self.assertEqual(self.shows(), [{"what": "nuke", "name": "Mia"}])
        self.now += 18; self.assertEqual(set(self.birds()), {"Ben"})
        self.now += 9; self.assertEqual(set(self.birds()), {"Mia", "Ben"})
        self.write("tom", "!nuklear"); self.assertIn("Wieder bereit in 10 Minuten", self.said[-1])
        self.store.change(lambda s: s["flock"].update(nuke_pause=0)); self.write("tom", "!nuklear", wait=11)
        self.assertIn("Tom hat den roten Knopf", self.said[-1]); said = len(self.said)
        self.store.change(lambda s: s["flock"].update(nuke=False)); self.write("tom", "!nuklear", wait=60)
        self.assertEqual((len(self.said), self.banned), (said, []))

    def test_good_night(self):
        self.write("mia"); self.write("ben")
        self.assertTrue(flock.good_night(self.store, self.now))
        self.assertFalse(flock.good_night(self.store, self.now))
        self.assertEqual((self.shows(), len(self.birds())), ([{"what": "night"}], 2))
        self.now += 16; self.write("mia", "gute nacht!"); self.assertEqual(self.birds(), {})
        flock.good_morning(self.store); self.assertEqual(len(self.birds()), 2)
        flock.good_night(self.store, self.now); self.now += 901; self.write("mia")
        self.assertIn("Mia", self.birds())

    def test_forgetting_ends_the_marriage(self):
        self.write("mia"); self.write("ben"); self.write("mia", "!heirate ben"); self.write("ben", "!ja")
        self.write("ben", "!vergissmich")
        self.assertEqual(self.store.get("flock")["couples"], [])

    def notice(self, kind, **more):
        twitch_bot.on_other("channel.chat.notification", {"notice_type": kind, "chatter_user_id": "nr-mia", "chatter_user_name": "Mia", kind: more.pop("info", {}), **more}, SimpleNamespace(user_id="b"), self.bot)

    def test_subs_are_stars(self):
        self.notice("sub")
        self.assertEqual(self.shows(), [{"what": "star", "name": "Mia", "text": "ist jetzt Sub!"}], "even without a chicken")
        self.notice("resub", info={"cumulative_months": 7})
        self.assertEqual(len(self.shows()), 1, "one after the other")
        self.now += 17
        self.assertEqual(self.shows(), [{"what": "star", "name": "Mia", "text": "ist seit 7 Monaten Sub!"}])
        self.now += 60
        self.notice("community_sub_gift", info={"total": 5}, chatter_is_anonymous=True)
        self.notice("sub_gift", info={"community_gift_id": "x", "recipient_user_name": "Ben"})
        self.assertEqual(self.shows(), [{"what": "star", "name": "Jemand", "text": "verschenkt 5 Subs!"}])
        self.notice("sub_gift", info={"community_gift_id": None, "recipient_user_name": "Ben", "recipient_user_id": "nr-ben"})
        self.now += 17
        self.assertEqual(self.shows(), [{"what": "star", "name": "Ben", "text": "ist jetzt Sub, geschenkt von Mia!"}])
        for _ in range(20):
            self.notice("sub")
        self.assertLess(len(self.store.get("flock")["shows"]), 9, "no endless queue")
        self.now += 300
        self.store.change(lambda s: s["flock"].update(star=False))
        self.notice("sub")
        self.assertEqual(self.shows(), [])

    def test_funeral(self):
        self.write("mia"); self.write("ben"); self.write("mia", "!snipe ben")
        self.assertEqual(self.shows(), [], "first the hunter")
        self.now += 14
        self.assertEqual(self.shows(), [{"what": "funeral", "name": "Ben"}])
        self.assertNotIn("Ben", self.birds())
        self.now += 14
        self.assertIn("Ben", self.birds(), "climbs out of the coffin")
        self.store.change(lambda s: s["flock"].update(funeral=False))
        self.write("mia", "!snipe ben", wait=60); self.now += 14
        self.assertEqual(self.shows(), [])
        self.store.change(lambda s: s["flock"].update(funeral=True))
        self.write("ben", wait=60); self.write("mod", level=3); self.write("ben", "!snipe mod"); self.now += 24
        self.assertEqual(self.shows(), [{"what": "funeral", "name": "Ben"}], "the beam hit the one who paid")

    def test_bits_feed_everybody(self):
        self.write("mia", "cheer100", bits=100)
        self.assertEqual(self.shows(), [{"what": "bits", "name": "Mia", "bits": 100}])
        self.write("mia", "cheer50", bits=50); self.write("mia", "cheer25", bits=25)
        self.now += 27
        self.assertEqual(self.shows(), [{"what": "bits", "name": "Mia", "bits": 75}], "added up while waiting")
        self.store.change(lambda s: s["flock"].update(bits=False)); self.now += 60
        self.write("mia", "cheer50", bits=50)
        self.assertEqual(self.shows(), [])

    def test_only_more_than_100_bits_end_with_a_bang(self):
        self.assertEqual([flock.lasts({"what": "bits", "bits": n}) for n in (1, 100, 101, 5000)], [19, 19, 29, 29])

    def test_ufo(self):
        self.write("mia")
        rules = self.store.settings()["flock"]
        self.assertTrue(flock.ufo(self.store, rules, self.now))
        self.assertEqual(self.shows(), [{"what": "ufo", "name": "Mia"}])
        self.look(); self.look()
        self.assertEqual([s for s in self.said if "🛸" in s], ["🛸 Ein UFO! Es hat es auf das Huhn von Mia abgesehen …"])
        self.assertFalse(self.birds()["Mia"]["alien"])
        self.now += 15
        self.assertTrue(self.birds()["Mia"]["alien"])
        self.write("mia", wait=580); self.write("mia", wait=30)
        self.assertFalse(self.birds()["Mia"]["alien"])
        self.assertEqual(self.banned, [])

    def test_ufo_comes_by_itself(self):
        self.store.change(lambda s: s["flock"].update(fox=False))
        self.store.set("live", {"id": "s1"})
        self.look()
        for _ in range(70):
            self.write("mia", wait=30); self.write("ben", wait=30); self.look()
        self.assertTrue(any("🛸" in s for s in self.said))

    def test_police(self):
        self.write("mia"); self.write("ben"); self.write("tom")
        self.moderate("shared_chat_timeout", "ben"); self.moderate("delete", "ben")
        self.assertEqual(self.arrested(), [])
        self.moderate("timeout", "ben"); self.moderate("timeout", "ben"); self.moderate("ban", "tom"); self.moderate("timeout", "unknown")
        self.assertEqual((self.arrested(), list(self.birds())), (["Ben", "Tom"], ["Mia"]))
        self.assertNotIn("nr-", json.dumps(self.picture()))
        self.write("ben")   # was on its way when the timeout came
        self.assertNotIn("Ben", self.birds())
        self.now += 600
        self.moderate("untimeout", "ben")
        self.assertEqual((self.arrested(), list(self.birds())), ([], ["Mia"]), "free, but has not written yet")
        self.write("ben")
        self.assertIn("Ben", self.birds())

    def test_police_is_not_for_the_fox_and_can_be_off(self):
        self.write("mod", level=3); self.write("mia")
        self.fox(); self.look(25)
        self.moderate("timeout", "mia")   # the fox's own timeout
        self.assertEqual(self.arrested(), [])
        self.now += 121
        self.assertIn("Mia", self.birds())
        self.store.change(lambda s: s["flock"].update(police=False))
        self.moderate("timeout", "mia")
        self.assertEqual((self.arrested(), "Mia" in self.birds()), ([], True))

    def combo(self):
        return flock.combo_on_stream(self.store.get("combo"), self.store.settings()["combo"], self.now)

    def test_combo(self):
        for _ in range(5):
            self.write("mia", emote="KEKW")
        self.assertIsNone(self.combo(), "nobody makes a combo alone")
        self.write("ben", emote="KEKW")
        self.assertEqual({k: v for k, v in self.combo().items() if k != "id"}, {"n": 6, "emote": {"id": "id_KEKW", "name": "KEKW"}, "record": True, "over": False})
        self.write("ben", "!tanz"); self.write("ben", emote="LUL"); self.write("mia", emote="KEKW")
        self.assertEqual(self.combo()["n"], 7)
        self.look(7)
        self.assertFalse(self.combo()["over"])
        self.look(1); self.look(1)
        self.assertTrue(self.combo()["over"])
        self.assertEqual(self.said, ["🔥 NEUER REKORD: x7 KOMBO mit KEKW !"])
        self.look(8)
        self.assertIsNone(self.combo())
        for user in ("mia", "ben", "mia"):
            self.write(user, "haha 😂😂")
        self.assertEqual((self.combo()["n"], self.combo()["emote"], self.combo()["record"]), (3, {"id": "", "name": "😂"}, False))

    def test_combo_is_no_spam(self):
        self.store.change(lambda s: s["guard"].update(spam=True))
        gone = []
        self.bot.extras.delete = lambda m: gone.append(m) or True
        for _ in range(6):
            self.write("mia", emote="KEKW")
        self.assertEqual(gone, [])
        for _ in range(4):
            self.write("mia", "kauft meine sachen")
        self.assertEqual(len(gone), 1)

    def test_twitch_message(self):
        seen = []
        event = {"chatter_user_id": "1", "chatter_user_login": "mia", "chatter_user_name": "Mia", "badges": [{"set_id": "moderator"}, {"set_id": "subscriber"}],
                 "message": {"text": "KEKW", "fragments": [{"type": "emote", "text": "KEKW", "emote": {"id": "emotesv2_1"}}, {"type": "emote", "text": "X", "emote": {"id": "../x"}}]}}
        twitch_bot.on_chat(event, SimpleNamespace(user_id="bot", channel_id="c"), SimpleNamespace(message=seen.append))
        self.assertEqual((seen[0]["sub"], seen[0]["level"], seen[0]["emotes"]), (True, 3, [{"id": "emotesv2_1", "name": "KEKW"}]))


if __name__ == "__main__":
    unittest.main()
