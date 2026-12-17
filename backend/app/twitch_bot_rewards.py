"""Keeps one channel-point reward on Twitch for every effect and sound that is switched on, and for the two
shields that protect a chicken from the fox and the UFO.

Switched off means deleted, not hidden: hidden rewards would still count towards Twitch's limit of 50
per channel. Each reward has its own pause, and Twitch itself shows viewers the countdown.
Only rewards made here are touched, never those of other bots or the ones made by hand.
"""
from __future__ import annotations

import time
from typing import Any, Callable

import requests

from .twitch_bot_client import NotReady, Twitch, log
from .twitch_bot_store import plain

LIMIT, COST, PAUSE = 50, 1, 60
RETRY, RECHECK = 60, 600   # seconds
SHIELDS = {"schutzfuchs": ("fox", "🦊 Fuchs-Schutz (20 Min.)"), "schutzufo": ("ufo", "🛸 UFO-Schutz (20 Min.)")}   # action: from what, title
SHIELD_COST = 100


def wanted(settings: dict[str, Any], effects: dict[str, tuple], sounds: list[dict]) -> dict[str, dict[str, Any]]:
    """name -> title and pause of every reward that should be on Twitch."""
    fx, flock = settings["fx"], settings["flock"]
    shields = {action: {"title": title, "cooldown": 0, "cost": SHIELD_COST} for action, (what, title) in SHIELDS.items()
               if flock["on"] and flock["shield"] and flock[what]}
    if not fx["points"]:
        return shields
    items = [(plain(word), word, e[2]) for word, e in effects.items()] + [(plain(s["label"]), s["label"], s.get("emoji", "")) for s in sounds]
    return {**shields, **{name: {"title": f"{emoji} {label[:1].upper()}{label[1:]}".strip()[:45], "cooldown": fx["cooldowns"].get(name, PAUSE)}
            for name, label, emoji in items if name not in settings["off"]}}


class RewardSync:
    def __init__(self, twitch: Twitch, effects: dict[str, tuple], sounds: Callable[[], list[dict]], clock: Callable[[], float] = time.monotonic):
        self.twitch, self.store, self.effects, self.sounds, self.clock = twitch, twitch.store, effects, sounds, clock
        self.tried: Any = None
        self.again = float("-inf")

    def tick(self) -> None:
        settings, sounds = self.store.settings(), self.sounds()
        mine = {r["action"]: {"title": r["title"], "cooldown": r["cooldown"], "id": i} for i, r in settings["rewards"].items() if r.get("auto")}
        if settings["fx"]["points"] and not sounds and any(name not in {*SHIELDS, *(plain(w) for w in self.effects)} for name in mine):
            return   # the sound list is only unreachable for a moment: keep the rewards
        goal = wanted(settings, self.effects, sounds)
        if not goal and not mine:
            if self.store.get("fx_points"):
                self.store.set("fx_points", {})
            return
        if goal == self.tried and self.clock() < self.again:
            return
        self.tried = goal
        try:
            problem = self.update(goal, mine)
        except (NotReady, requests.RequestException) as error:
            log(f"Belohnungen nicht abgeglichen: {error}")
            problem = ("Twitch erlaubt das nicht. Kanalpunkte gibt es nur für Affiliates und Partner." if getattr(error, "status", 0) == 403
                       else "Twitch antwortet gerade nicht richtig. Der Bot versucht es gleich nochmal.")
        self.again = self.clock() + (RETRY if problem else RECHECK)
        self.store.set("fx_points", {"problem": problem} if problem else {})

    def update(self, goal: dict[str, dict], mine: dict[str, dict]) -> str:
        there = self.twitch.rewards()
        ours = {r["id"]: r for r in self.twitch.rewards(ours=True)}
        for name, reward in list(mine.items()):
            if reward["id"] not in ours or name not in goal:
                if reward["id"] in ours:
                    self.twitch.remove_reward(reward["id"])
                self.forget(reward["id"])
                del mine[name]
        kept = {r["id"] for r in mine.values()}
        gone = {i for i in ours if i not in kept and i not in self.store.settings()["rewards"]}   # just removed, or left over after a crash
        room = LIMIT - len([r for r in there if r["id"] not in kept and r["id"] not in gone])
        if len(goal) > room:
            return f"{len(goal)} sind an, aber bei Twitch ist nur Platz für {max(room, 0)} (höchstens {LIMIT} Belohnungen pro Kanal). Bitte welche ausschalten."
        left_over = {ours[i]["title"]: i for i in gone}
        for name, new in goal.items():
            old = mine.get(name)
            if old and old["cooldown"] == new["cooldown"]:
                continue
            if old:
                self.twitch.change_reward(old["id"], new["cooldown"])
                self.remember(old["id"], name, {**new, "title": old["title"]})
            elif new["title"] in left_over:
                reward = left_over[new["title"]]
                try:
                    self.twitch.change_reward(reward, new["cooldown"])
                except NotReady as error:
                    if error.status != 404:
                        raise
                    reward = self.create(new)
                self.remember(reward, name, new)
            else:
                self.remember(self.create(new), name, new)
        return ""

    def create(self, new: dict[str, Any]) -> str:
        cost = new.get("cost", COST)
        try:
            return self.twitch.add_reward(new["title"], cost, pause=new["cooldown"])
        except NotReady as error:
            if "DUPLICATE" not in str(error):
                raise
        new["title"] = f"{new['title'][:39]} (Bot)"   # somebody else's reward already has this name
        return self.twitch.add_reward(new["title"], cost, pause=new["cooldown"])

    def remember(self, reward: str, name: str, new: dict[str, Any]) -> None:
        self.store.change(lambda s: s["rewards"].update({reward: {
            "title": new["title"], "cost": new.get("cost", COST), "action": name, "auto": True, "cooldown": new["cooldown"]}}))

    def forget(self, reward: str) -> None:
        self.store.change(lambda s: s["rewards"].pop(reward, None))
