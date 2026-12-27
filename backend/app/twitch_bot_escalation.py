"""Escalation level: bits, subs and donations drive a meter from 1 to 10, and every stage is crazier than the one before.
Writing in the chat does not count. The pictures are frontend/src/stream/EscalationShow.jsx, donations come from twitch_bot_donations.py.

Points are cents: 1 bit = 1, 1 euro = 100, a sub what the settings say. "full" is what stage 10 costs; the first stages are cheap, so
that everybody sees something happen. Whoever jumps over several stages gets the show of the highest one only. After stage 10
the meter starts again at 0, with what was too much. Everything lies under "escalation" in the store.

A stage is an announcement (HELLO seconds) and then its acts, one after the other. An act that is not possible right now is tried
again for TRY seconds. Stage 10 is a whole evening of them: crash, Huhnzilla and zombies together, and a card with the names at the end.
"""
from __future__ import annotations

import secrets
from typing import Any, Callable

from .twitch_bot_ads import ad_now
from .twitch_bot_chaos import running as chaos_running
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_giant import giant_busy
from .twitch_bot_raid import raid_busy
from .twitch_bot_store import Store

TOP = 10
HELLO = 5.5          # seconds the announcement takes, as in escalation-scene.js
TRY = 12             # seconds an act is tried again if something is in its way
CARD = 11            # seconds the names stay after stage 10
LONGEST = 150        # stage 10 never lasts longer, whatever happens
LATE = 300           # a show that could not begin for so long (advert, cinema) is left out
# stage -> name on stream, then (second, act). An act: "!…" is a scene, a plain word an effect of the bot.
STAGES: dict[int, tuple[str, list[tuple[float, str]]]] = {
    1: ("DIE KAMERA WACKELT", [(0.5, "!quake")]),
    2: ("HÜHNER-INVASION", [(HELLO, "huehner"), (HELLO + 1, "federn")]),
    3: ("DISCO-ALARM", [(HELLO, "disco"), (HELLO + 1, "konfetti")]),
    4: ("DAS PUTZHUHN KOMMT", [(HELLO, "!clean")]),
    5: ("WERBE-POP-UPS", [(HELLO, "!popups")]),
    6: ("MARELLE WIRD GEKLAUT", [(2.5, "!theft")]),
    7: ("SYSTEMABSTURZ", [(HELLO, "!crash")]),
    8: ("HUHNZILLA ERWACHT", [(HELLO, "!zilla")]),
    9: ("ZOMBIE-ANGRIFF", [(HELLO, "!zombies")]),
    # the crash hides how everything begins behind it, and the chicken pecks the way free
    10: ("TOTALE ESKALATION", [(HELLO, "!crash"), (HELLO + 11, "!zilla"), (HELLO + 16, "!zombies"), (HELLO + 32, "feuer"), (HELLO + 45, "eier"),
                               (HELLO + 56, "riss"), (HELLO + 64, "geldregen"), (HELLO + 74, "feuerwerk")]),
}
MONSTER = (8, TOP)   # Huhnzilla comes, so the chickens have no time for a rain of grain or a party for a sub


def cost(level: int, full: int) -> int:
    """Points from which a stage is reached."""
    return round(full * (level / TOP) ** 1.5)


def level_of(points: float, full: int) -> int:
    return max((n for n in range(1, TOP + 1) if points >= cost(n, full)), default=0)


def cool(e: dict[str, Any], rules: dict[str, Any], now: float) -> None:
    """Nothing came for a while: one stage down, and again after the same time."""
    wait = rules["cool"] * 60
    while wait and e.get("points", 0) > 0 and now - e.get("last", now) >= wait and not playing(e, now) and not e.get("want"):
        level = level_of(e["points"], rules["full"])
        e.update(points=cost(level - 1, rules["full"]) if level > 1 else 0, last=e["last"] + wait)
        if not e["points"]:
            e["from"] = {}


def playing(e: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = e.get("show")
    return show if show and now < show["until"] else None


def best(names: dict[str, int], n: int = 3) -> list[list[Any]]:
    return [[name, points] for name, points in sorted(names.items(), key=lambda x: -x[1])[:n]]


def escalate(store: Store, rules: dict[str, Any], name: str, points: int, what: str, now: float) -> int:
    """Somebody gave something. Returns the stage that was reached with it, 0 if none. Every broadcast starts at 0."""
    points = int(points)
    if not rules["on"] or points <= 0:
        return 0
    name = " ".join((name or "Jemand").split())[:25] or "Jemand"
    stream = store.get("live").get("id", "")

    def add(e: dict[str, Any]) -> int:
        if stream and stream != e.get("stream"):
            e.update(stream=stream, points=0, **{"from": {}})
        cool(e, rules, now)
        full, before = rules["full"], level_of(e.get("points", 0), rules["full"])
        total = e.get("points", 0) + points
        givers = e.setdefault("from", {})
        givers[name] = givers.get(name, 0) + points
        e["last"] = now
        level = level_of(total, full)
        if level == TOP:
            e.update(points=(total - full) % full, rounds=e.get("rounds", 0) + 1)
            top, e["from"] = best(givers), {}
        else:
            e["points"], top = total, []
        if level <= before:
            return 0
        waiting = e.get("want")
        if not waiting or level >= waiting["level"]:   # one that is still waiting is swallowed by a higher one
            e["want"] = {"level": level, "was": waiting["was"] if waiting else before, "name": name, "what": what[:40], "top": top, "at": now}
        return level
    return store.edit("escalation", add)


def escalation_step(store: Store, rules: dict[str, Any], now: float, act: Callable[[str], bool], say: Callable[[str], None] = lambda _: None) -> None:
    """Once a second: cools down, begins what is waiting, and runs the acts. act returns False if it is not possible right now."""
    e = store.get("escalation")
    if not e:
        return
    show = playing(e, now)
    if show:
        due = [a for a in show["acts"] if now >= show["at"] + a[0]]
        done = [a for a in due if act(a[1]) or now > show["at"] + a[0] + TRY]
        chaos = chaos_running(store.get("chaos"), now)   # before the edit: the store has one lock

        def go_on(e: dict[str, Any]) -> None:
            s = e.get("show") or {}
            if s.get("id") != show["id"] or s["until"] <= now:
                return   # stopped meanwhile
            s["acts"] = [a for a in s["acts"] if a not in done]
            if s["level"] == TOP and not s.get("card") and not chaos and not any(a[1].startswith("!") for a in s["acts"]):
                s.update(card=now, until=now + CARD, acts=[])   # the zombies are gone, Huhnzilla may go on
            elif s["level"] != TOP and not s["acts"] and now >= s["at"] + HELLO:
                s["until"] = now
        if done or show["level"] == TOP or not show["acts"]:
            store.edit("escalation", go_on)
        return
    if not e.get("want"):
        if rules["cool"] and e.get("points") and now - e.get("last", now) >= rules["cool"] * 60:
            store.edit("escalation", lambda x: cool(x, rules, now))
        return
    if now - e["want"]["at"] > LATE:
        store.edit("escalation", lambda x: x.update(want=None))
        return
    if chaos_running(store.get("chaos"), now) or raid_busy(store, now) or giant_busy(store, now) or ad_now(store) or cinema_on_stream(store.get("cinema")):
        return

    def begin(x: dict[str, Any]) -> dict[str, Any]:
        want = x["want"]
        acts = [list(a) for a in STAGES[want["level"]][1]]
        long = LONGEST if want["level"] == TOP else max(HELLO + 0.5, acts[-1][0] + TRY)
        x.update(want=None, show={"id": secrets.token_hex(4), "at": now, "until": now + long, "acts": acts, **{k: want[k] for k in ("level", "was", "name", "what", "top")}})
        return x["show"]
    show = store.edit("escalation", begin)
    say(f"🌋 ESKALATIONSSTUFE {show['level']}: {STAGES[show['level']][0]}! Danke, {show['name']} ({show['what']})"
        + (" 🚨 Rettet euch: Schreibt die Wörter über den Zombies, und bei Huhnzilla !ducken oder !springen!" if show["level"] == TOP else ""))


def escalation_stop(store: Store) -> bool:
    """!stopp: the show ends and nothing more comes; the meter stays. True if it was stage 10, whose monster has to go too."""
    def stop(e: dict[str, Any]) -> bool:
        show, e["want"] = e.get("show") or {}, None
        big = bool(show) and show["level"] == TOP and bool(show["until"])
        if show:
            show.update(until=0, acts=[])
        return big
    return store.edit("escalation", stop) if store.get("escalation") else False


def escalation_reset(store: Store) -> None:
    store.edit("escalation", lambda e: e.update(points=0, want=None, **{"from": {}}))


def escalation_test(store: Store, level: int, name: str, now: float) -> bool:
    """One stage on demand; the meter does not move."""
    def ask(e: dict[str, Any]) -> bool:
        if playing(e, now) or e.get("want"):
            return False
        e["want"] = {"level": level, "was": level - 1, "name": name[:25], "what": "Test", "top": [[name[:25], 500], ["Testhuhn", 300]] if level == TOP else [], "at": now}
        return True
    return store.edit("escalation", ask)


def sub_points(event: dict[str, Any], sub: int) -> tuple[str, int, str]:
    """A sub in the chat notices: who paid, points, what for. The single gifts of a bundle are already part of it."""
    kind = event.get("notice_type") or ""
    info = event.get(kind) or {}
    n = {"sub": 1, "resub": 1, "community_sub_gift": int(info.get("total") or 1), "sub_gift": 0 if info.get("community_gift_id") else 1}.get(kind, 0)
    tier = {"2000": 2, "3000": 5}.get(str(info.get("sub_tier")), 1)
    name = "Jemand" if event.get("chatter_is_anonymous") else event.get("chatter_user_name") or "Jemand"
    return name, n * tier * sub, (f"{n} Subs verschenkt" if n > 1 else "Sub verschenkt" if "gift" in kind else "Sub")


def now_at(e: dict[str, Any], rules: dict[str, Any]) -> dict[str, Any]:
    points, full = e.get("points", 0), rules["full"]
    level = level_of(points, full)
    low, high = cost(level, full) if level else 0, cost(level + 1, full)
    return {"level": level, "part": round((points - low) / max(1, high - low), 3), "missing": max(0, high - points)}


def escalation_text(store: Store, rules: dict[str, Any]) -> str:
    """!pegel"""
    at = now_at(store.get("escalation"), rules)
    return (f"🌋 Eskalationsstufe {at['level']} von {TOP}. Bis Stufe {at['level'] + 1} fehlen {at['missing']} Punkte. "
            f"1 Bit = 1 Punkt, 1 € Spende = 100, 1 Sub = {rules['sub']}. Bei Stufe {TOP} geht alles unter!")


def escalation_on_stream(e: dict[str, Any], rules: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = playing(e, now)
    if not rules["on"] and not show and not e.get("want"):
        return None
    answer: dict[str, Any] = {"meter": {**now_at(e, rules), "side": rules["side"]} if rules["on"] and (rules["always"] or e.get("points") or show) else None, "show": None}
    if show:
        if answer["meter"]:
            answer["meter"]["level"] = max(answer["meter"]["level"], show["level"])   # full until stage 10 is over
        answer["show"] = {k: show[k] for k in ("id", "level", "was", "name", "what", "top")}
        answer["show"].update(title=STAGES[show["level"]][0], age=round(now - show["at"], 3), card=round(now - show["card"], 3) if show.get("card") else None)
    return answer


def escalation_state(store: Store, rules: dict[str, Any], now: float) -> dict[str, Any]:
    e = store.get("escalation")
    return {**now_at(e, rules), "points": e.get("points", 0), "top": best(e.get("from", {}), 5), "rounds": e.get("rounds", 0), "busy": bool(playing(e, now) or e.get("want")),
            "stages": [{"n": n, "name": name, "cost": cost(n, rules["full"])} for n, (name, _) in STAGES.items()]}
