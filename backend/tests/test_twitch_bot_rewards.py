import tempfile
import unittest
from pathlib import Path

from app.twitch_bot_client import NotReady
from app.twitch_bot_rewards import RewardSync
from app.twitch_bot_store import Store

EFFECTS = {"pizza": ("pizza", 10, "🍕"), "hühner": ("chicken-run", 10, "🐔"), "gg": ("gg", 5, "🏆")}
SOUNDS = [{"id": "t", "label": "Tuturu", "emoji": "🎀"}]


class FakeTwitch:
    """Twitch's reward list: "x..." belongs to other bots."""

    def __init__(self, store):
        self.store, self.list, self.log, self.n = store, {"x1": {"id": "x1", "title": "🏆 Gg"}}, [], 0

    def rewards(self, ours=False):
        return [r for r in self.list.values() if not ours or not r["id"].startswith("x")]

    def add_reward(self, title, cost, pause=0):
        if title in {r["title"] for r in self.list.values()}:
            raise NotReady("CREATE_CUSTOM_REWARD_DUPLICATE_REWARD", 400)
        self.n += 1
        self.list[f"r{self.n}"] = {"id": f"r{self.n}", "title": title}
        self.log.append(("add", title, cost, pause))
        return f"r{self.n}"

    def change_reward(self, reward, pause):
        self.log.append(("change", self.list[reward]["title"], pause))

    def remove_reward(self, reward):
        self.log.append(("remove", self.list.pop(reward)["title"]))


class RewardTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name))
        self.twitch, self.now, self.sounds = FakeTwitch(self.store), 0.0, SOUNDS
        self.sync = RewardSync(self.twitch, EFFECTS, lambda: self.sounds, lambda: self.now)
        self.store.change(lambda s: s["rewards"].update(hand={"title": "Vorlesen", "cost": 1, "action": "tts"}))
        self.twitch.list["hand"] = {"id": "hand", "title": "Vorlesen"}

    def tick(self, change=None):
        self.twitch.log.clear()
        if change:
            self.store.change(change)
        self.sync.tick()
        return self.twitch.log

    def titles(self):
        return sorted(r["title"] for r in self.twitch.list.values())

    def test_only_what_is_on_is_shown(self):
        self.assertEqual(self.tick(), [])
        added = self.tick(lambda s: (s.update(off=["huehner"]), s["fx"].update(points=True, cooldowns={"pizza": 300})))
        self.assertEqual(added, [("add", "🍕 Pizza", 1, 300), ("add", "🏆 Gg (Bot)", 1, 60), ("add", "🎀 Tuturu", 1, 60)])
        self.assertEqual(self.tick(), [], "nothing to do")
        self.now += 700
        self.assertEqual(self.tick(), [], "the regular check changes nothing either")
        self.assertEqual(self.tick(lambda s: s["fx"]["cooldowns"].update(pizza=0)), [("change", "🍕 Pizza", 0)])
        self.assertEqual(self.tick(lambda s: s.update(off=["pizza"])), [("remove", "🍕 Pizza"), ("add", "🐔 Hühner", 1, 60)])
        self.assertEqual(len([r for r in self.store.settings()["rewards"].values() if r.get("auto")]), 3)
        self.sounds = []
        self.assertEqual(self.tick(), [], "a missing sound list deletes nothing")
        self.sounds = SOUNDS
        self.assertEqual(len(self.tick(lambda s: s["fx"].update(points=False))), 3)
        self.assertEqual(self.titles(), ["Vorlesen", "🏆 Gg"], "other rewards stay")
        self.assertEqual(list(self.store.settings()["rewards"]), ["hand"])

    def test_repairs_itself(self):
        self.tick(lambda s: s["fx"].update(points=True))
        lost = next(i for i, r in self.twitch.list.items() if r["title"] == "🍕 Pizza")
        del self.twitch.list[lost]   # deleted on Twitch by hand
        self.now += 700
        self.assertEqual(self.tick(), [("add", "🍕 Pizza", 1, 60)])
        known = next(i for i, r in self.store.settings()["rewards"].items() if r["action"] == "pizza")
        self.now += 700
        self.assertEqual(self.tick(lambda s: s["rewards"].pop(known)), [("change", "🍕 Pizza", 60)], "a left-over reward is taken over, not doubled")

    def test_shields(self):
        self.assertEqual(sorted(self.tick(lambda s: s["flock"].update(on=True))), [("add", "🛸 UFO-Schutz (20 Min.)", 100, 0), ("add", "🦊 Fuchs-Schutz (20 Min.)", 100, 0)])
        self.assertEqual({r["action"]: r["cost"] for r in self.store.settings()["rewards"].values()}, {"tts": 1, "schutzfuchs": 100, "schutzufo": 100})
        self.sounds = []; self.assertEqual(len([x for x in self.tick(lambda s: s["fx"].update(points=True)) if x[0] == "add"]), 3, "effects still cost one point")
        self.assertEqual(self.tick(lambda s: s["flock"].update(ufo=False)), [("remove", "🛸 UFO-Schutz (20 Min.)")])
        self.assertEqual(self.tick(lambda s: s["flock"].update(shield=False)), [("remove", "🦊 Fuchs-Schutz (20 Min.)")])

    def test_full(self):
        for n in range(46):
            self.twitch.list[f"x{n + 10}"] = {"id": f"x{n + 10}", "title": str(n)}
        self.assertEqual(self.tick(lambda s: s["fx"].update(points=True)), [])
        self.assertIn("nur Platz für 2", self.store.get("fx_points")["problem"])
        self.assertEqual(len(self.tick(lambda s: s.update(off=["pizza", "gg"]))), 2)
        self.assertEqual(self.store.get("fx_points"), {})

    def test_twitch_is_down(self):
        def down(ours=False):
            raise NotReady("weg", 500)
        self.twitch.rewards = down
        self.tick(lambda s: s["fx"].update(points=True))
        self.assertIn("gleich nochmal", self.store.get("fx_points")["problem"])
        del self.twitch.rewards
        self.assertEqual(self.tick(), [], "waits a little")
        self.now += 61
        self.assertEqual(len(self.tick()), 4)


if __name__ == "__main__":
    unittest.main()
