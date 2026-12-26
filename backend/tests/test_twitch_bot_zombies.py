"""The zombie attack: who bites, who is shot, and what counts as "without a mistake"."""
import asyncio
import copy
import random
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import Response

from app import stream_control, twitch_bot, twitch_bot_chaos as chaos, twitch_bot_zombies as Z
from app.twitch_bot_show import overlay
from app.twitch_bot_store import Store


def zombie(n=0, word="Gehirn", kind="walker", at=5.0, walk=10.0):
    return {"n": n, "kind": kind, "words": word if isinstance(word, list) else [word], "at": at, "walk": walk, "x": 0}


class RuleTests(unittest.TestCase):
    def game(self, *zombies):
        return {**Z.begin(), "zombies": list(zombies)}

    def test_without_a_mistake(self):
        for text in ("Gehirn", "gehirn", " GEHIRN ", "gehirn \U000e0000", "Gehirn\u200b", "gehirn#", "Gehirn!!"):
            game = self.game(zombie()); self.assertEqual(Z.shoot(game, "Mia", text, 8), "hit", text); self.assertEqual(Z.kills(game), 1)
        for text in ("Gehrin", "Gehirm", "Gehir", "Gehiirn"):
            game = self.game(zombie()); self.assertEqual(Z.shoot(game, "Mia", text, 8), "miss", text); self.assertEqual((Z.kills(game), len(game["misses"])), (0, 1))
        for text in ("das Gehirn", "hallo", "", "x" * 500, "###"):
            self.assertEqual(Z.shoot(self.game(zombie()), "Mia", text, 8), "", text)
        for text in ("Kettensäge", "kettensaege", "Kettensa\u0308ge"):
            self.assertEqual(Z.shoot(self.game(zombie(word="Kettensäge")), "Mia", text, 8), "hit", text)

    def test_too_early_and_too_late(self):
        game = self.game(zombie())
        self.assertEqual(Z.shoot(game, "Mia", "Gehirn", 4), "", "not there yet")
        Z.settle(game, 18.9); self.assertEqual((game["hp"], game["bites"]), (100, []), "stands at the glass first")
        Z.settle(game, 19.1); self.assertEqual((game["hp"], game["bites"]), (85, [[0, 19.0]]))
        late = copy.deepcopy(game); self.assertEqual(Z.shoot(late, "Mia", "Gehirn", 22), "hit", "was written in time")
        self.assertEqual((late["hp"], late["bites"], Z.kills(late)), (100, [], 1)); self.assertEqual(Z.shoot(late, "Ben", "Gehirn", 22), "")
        self.assertEqual(Z.shoot(game, "Mia", "Gehirn", 23.5), "", "too late"); self.assertEqual(game["hp"], 85)

    def test_several_words_at_once(self):
        def three(): return self.game(zombie(0), zombie(1, "Keks"), zombie(2, ["Kevin", "geh", "nach", "Hause"], "boss"))
        game = three(); self.assertEqual(Z.shoot(game, "Mia", "keks gehirn", 8), "hit"); self.assertEqual(Z.kills(game), 2)
        self.assertEqual(Z.shoot(game, "Mia", "Kevin geh nach Hause!", 8), "hit"); self.assertEqual(Z.kills(game), 3)
        game = three(); self.assertEqual(Z.shoot(game, "Mia", "mein Keks", 8), ""); self.assertEqual(game["hits"], [], "a sentence is no shot")

    def test_once(self):
        game = self.game(zombie()); Z.shoot(game, "Mia", "Gehirn", 8)
        self.assertEqual(Z.shoot(game, "Ben", "Gehirn", 8.1), "", "only once"); Z.settle(game, 40); self.assertEqual(game["hp"], 100)

    def test_boss_and_kit(self):
        game = self.game(zombie(0, ["Kevin", "geh"], "boss")); game["hp"] = 40
        self.assertEqual(Z.shoot(game, "Mia", "geh", 8), "", "in the right order"); Z.shoot(game, "Mia", "Kevin", 8); self.assertEqual(Z.kills(game), 0)
        Z.shoot(game, "Ben", "geh", 9); self.assertEqual(Z.kills(game), 1)
        game["zombies"].append(zombie(1, "Pflaster", "kit")); Z.shoot(game, "Mia", "Pflaster", 9); self.assertEqual((game["hp"], Z.kills(game)), (70, 1))
        game["zombies"].append(zombie(2, "Heiltrank", "kit")); Z.settle(game, 30); self.assertEqual(game["hp"], 70, "a missed kit does not bite")

    def play(self, rate, seed):
        dice, game = random.Random(seed), Z.begin()
        for i in range(int(Z.LENGTH) * 2):
            t = i / 2
            Z.step(game, t, dice) if i % 2 == 0 else Z.settle(game, t)
            there = [z for z in Z.alive(game) if z["at"] < t - 6]   # the delay of the stream
            words = [z["words"][sum(h[0] == z["n"] for h in game["hits"])] for z in Z.alive(game)]
            self.assertEqual(len(words), len({Z.plain(w) for w in words}), "no word twice at the same time"); self.assertLessEqual(len(words), 11)
            if there and dice.random() < rate / 2:
                z = min(there, key=lambda z: z["at"] + z["walk"]); self.assertEqual(Z.shoot(game, "Mia", z["words"][sum(h[0] == z["n"] for h in game["hits"])], t), "hit" if game["over"] is None else "")
        return game

    def test_it_is_fair(self):
        idle, few, many = ([self.play(rate, seed) for seed in range(20)] for rate in (0, 0.35, 2))
        self.assertGreater(sum(not g["won"] for g in idle), 15); self.assertGreater(sum(g["won"] for g in few), 12); self.assertTrue(all(g["won"] for g in many))
        self.assertTrue(all(g["over"] <= Z.STOP for g in idle + few + many)); self.assertTrue(all(any(z["kind"] == "boss" for z in g["zombies"]) for g in many))
        self.assertGreater(sum(map(Z.kills, many)), sum(map(Z.kills, few)) * 1.5, "a fast chat gets more to do")


class StreamTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        self.now = 1_797_418_800.0; self.store = Store(Path(folder.name)); self.store.change(lambda s: s.update(on=True))
        self.bot = twitch_bot.Commands(self.store, lambda *a, **k: None, lambda text: None, lambda: [], lambda: self.now)
        clock = patch("time.time", lambda: self.now); clock.start(); self.addCleanup(clock.stop)

    def write(self, name, text):
        self.bot.message({"id": "m", "user": f"nr-{name}", "login": name, "name": name.title(), "level": 0, "text": text})

    def show(self):
        return overlay(self.store)["chaos"]

    def test_the_chat_shoots(self):
        self.write("mia", "Gehirn"); self.assertTrue(chaos.chaos_start(self.store, "zombies", self.now))
        for _ in range(12):
            self.now += 1; chaos.chaos_step(self.store, self.now, lambda what: None)
        first = self.show()["game"]["zombies"][0]; self.write("mia", first["words"][0].upper())
        game = self.show()["game"]; self.assertEqual((game["hits"][0][0], game["hits"][0][2]), (first["n"], "Mia")); self.assertEqual(game["hp"], 100)
        for _ in range(80):
            self.now += 1; chaos.chaos_step(self.store, self.now, lambda what: None)
        self.assertIsNone(self.show()); self.assertEqual(chaos.chaos_state(self.store, self.now)["zombies"], 1)
        self.assertTrue(chaos.chaos_start(self.store, "zombies", self.now)); self.assertEqual(self.show()["game"]["best"], 1)

    def test_the_fast_line(self):
        ask = lambda seen="": asyncio.run(stream_control.zombie_game(Response(), seen))
        with patch.object(stream_control, "Store", lambda: self.store):
            self.assertEqual(ask(), {"game": None}); chaos.chaos_start(self.store, "zombies", self.now)
            self.store.edit("chaos", lambda c: c["show"]["game"]["zombies"].append(zombie())); self.now += 8
            first = ask(); self.assertEqual((first["seen"], first["game"]["t"], first["id"]), ("1-0-0-0-100-0", 8.0, self.show()["id"]))
            shot = threading.Timer(0.3, lambda: self.write("mia", "gehirn")); shot.start(); began = time.monotonic(); second = ask(first["seen"]); took = time.monotonic() - began; shot.join()
            self.assertEqual(second["seen"], "1-1-0-0-100-0"); self.assertTrue(0.25 < took < 0.7, took)
            began = time.monotonic(); self.assertEqual(ask(second["seen"])["seen"], second["seen"]); self.assertLess(time.monotonic() - began, 1.5)

    def test_a_bite_shows_between_two_steps(self):
        chaos.chaos_start(self.store, "zombies", self.now); self.store.edit("chaos", lambda c: c["show"]["game"]["zombies"].append(zombie()))
        self.now += 19.2; self.assertEqual(self.show()["game"]["hp"], 85); chaos.chaos_stop(self.store); self.assertIsNone(self.show())
        self.write("mia", "Gehirn"); self.assertIsNone(self.show())


if __name__ == "__main__":
    unittest.main()
