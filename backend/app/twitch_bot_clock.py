"""Timer on stream: counts down to zero or up from zero. The overlay ticks by itself; only start,
pause and so on are written down here."""
from __future__ import annotations

import re
import secrets
import time
from typing import Any, Callable

from .twitch_bot_store import Store

LONGEST = 86400   # seconds
DONE = 12         # seconds the finished timer stays on stream


def length_of(text: str) -> int | None:
    """"10" and "10m" are minutes, "90s", "1h30m", "5:30" and "1:00:00" work as well; None if it is something else."""
    text = text.strip().lower()
    if re.fullmatch(r"\d{1,4}", text):
        seconds = int(text) * 60
    elif match := re.fullmatch(r"(?:(\d{1,2}):)?(\d{1,3}):(\d{2})", text):
        seconds = int(match[1] or 0) * 3600 + int(match[2]) * 60 + int(match[3])
    elif (match := re.fullmatch(r"(?:(\d{1,2})h)?(?:(\d{1,4})(?:m|min))?(?:(\d{1,5})(?:s|sek))?", text)) and text:
        seconds = int(match[1] or 0) * 3600 + int(match[2] or 0) * 60 + int(match[3] or 0)
    else:
        return None
    return min(seconds, LONGEST) or None


def clock_start(store: Store, mode: str, seconds: int, label: str = "") -> None:
    """base: seconds already counted before since; since: 0 while paused."""
    store.set("clock", {"id": secrets.token_hex(4), "mode": mode, "label": " ".join(label.split())[:40], "target": seconds, "base": 0, "since": time.time()})


def clock_stop(store: Store) -> None:
    store.set("clock", {})


def counted(clock: dict[str, Any], now: float) -> float:
    return clock["base"] + (now - clock["since"] if clock["since"] else 0)


def over(clock: dict[str, Any], now: float) -> bool:
    return clock["mode"] == "down" and counted(clock, now) >= clock["target"]


def clock_pause(store: Store, pause: bool) -> bool:
    """False if there is nothing to pause or to go on with."""
    def change(clock: dict[str, Any]) -> bool:
        now = time.time()
        if not clock or over(clock, now) or bool(clock["since"]) != pause:
            return False
        clock.update(base=counted(clock, now), since=0 if pause else now)
        return True
    return store.edit("clock", change)


def clock_add(store: Store, seconds: int) -> bool:
    """More or less time on the clock."""
    def change(clock: dict[str, Any]) -> bool:
        now = time.time()
        if not clock or over(clock, now):
            return False
        if clock["mode"] == "down":
            clock["target"] = min(LONGEST, max(counted(clock, now) + 1, clock["target"] + seconds))
        else:
            clock["base"] += max(seconds, -counted(clock, now))
        return True
    return store.edit("clock", change)


def clock_on_stream(clock: dict[str, Any], rules: dict[str, Any], now: float) -> dict[str, Any] | None:
    """zero: the moment at which a running timer shows 0:00; value: what a paused one shows."""
    if not clock:
        return None
    down, seconds = clock["mode"] == "down", counted(clock, now)
    if over(clock, now) and seconds >= clock["target"] + DONE:
        return None
    answer = {"id": clock["id"], "mode": clock["mode"], "label": clock["label"], "place": rules["place"], "zero": None, "value": None}
    if clock["since"]:
        answer["zero"] = round(clock["since"] + (clock["target"] if down else 0) - clock["base"], 2)
    else:
        answer["value"] = round(clock["target"] - seconds if down else seconds, 2)
    return answer


def clock_step(store: Store, fire: Callable[[str], None]) -> None:
    """Fires the chosen effect once when the time is up."""
    clock, now = store.get("clock"), time.time()
    if not clock or not over(clock, now) or clock.get("fired"):
        return
    store.edit("clock", lambda c: c.update(fired=True) if c.get("id") == clock["id"] else None)
    action = store.settings()["clock"]["action"]
    if action and counted(clock, now) - clock["target"] < DONE:   # not long after, when the bot was away
        fire(action)
