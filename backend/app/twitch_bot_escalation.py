"""Escalation level: bits, subs and donations drive a meter from 1 to 10. Every stage is a show about who gave something and what
(frontend/src/stream/EscalationShow.jsx, music tools/stream-sounds/escalation.py): a small banner at 1, a party at full blast at 10.
Writing in the chat does not count. Donations come from twitch_bot_donations.py.

Points are cents: 1 bit = 1, 1 euro = 100, a sub what the settings say. "full" is what stage 10 costs; the first stages are cheap, so
that everybody sees something happen. Whoever jumps over several stages gets the show of the highest one only. After stage 10
the meter starts again at 0, with what was too much. Everything lies under "escalation" in the store.
"""
from __future__ import annotations

import secrets
from typing import Any, Callable

from . import twitch_bot_zilla as zilla
from .twitch_bot_ads import ad_now
from .twitch_bot_chaos import running as chaos_running
from .twitch_bot_cinema import cinema_on_stream
from .twitch_bot_giant import giant_busy
from .twitch_bot_raid import raid_busy
from .twitch_bot_store import Store

TOP = 10
BAR = 1.6            # seconds of one bar of the music
LATE = 300           # a show that could not begin for so long (advert, cinema) is left out
GIFT = 8             # seconds a gift is shown at the meter
HIDDEN, TEST_HIDDEN = 12 * 3600, 60   # after stage 10 the meter is gone until somebody gives again; after a test it comes back
MOST = 40            # names a show gets
# stage -> name on stream, bars of music as in escalation.py and escalation-scene.js
STAGES = {1: ("ES GEHT LOS", 5), 2: ("WARM-UP", 6), 3: ("ES KRIBBELT", 7), 4: ("AB AUF DIE TANZFLÄCHE", 9), 5: ("BASS AN", 10), 6: ("VOLL AUFGEDREHT", 12),
          7: ("ABRISS", 13), 8: ("KEINE KONTROLLE MEHR", 15), 9: ("KURZ VORM DURCHDREHEN", 18), 10: ("TOTALE ESKALATION", 46)}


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
            e["givers"] = {}


def playing(e: dict[str, Any], now: float) -> dict[str, Any] | None:
    show = e.get("show")
    return show if show and now < show["until"] else None


def said(kind: str, n: int) -> str:
    """"500 Bits", "1 Sub", "5,50 €"."""
    if kind == "euro":
        return f"{n // 100} €" if n % 100 == 0 else f"{n / 100:.2f} €".replace(".", ",")
    return f"{n} {'Bit' if n == 1 else 'Bits'}" if kind == "bits" else f"{n} {'Sub' if n == 1 else 'Subs'}" + (" verschenkt" if kind == "gift" else "")


def everybody(givers: dict[str, dict[str, int]], n: int = MOST) -> list[list[Any]]:
    """[name, everything this person gave as text, points], the most generous first."""
    first = sorted(givers.items(), key=lambda x: -x[1]["points"])[:n]
    return [[name, " + ".join(said(kind, g[kind]) for kind in ("bits", "sub", "gift", "euro") if g.get(kind)), g["points"]] for name, g in first]


def escalate(store: Store, rules: dict[str, Any], name: str, points: int, kind: str, n: int, now: float) -> int:
    """Somebody gave something: n bits, subs (sub: an own one, gift: for others) or cents (euro). Returns the stage that was reached
    with it, 0 if none. Every broadcast starts at 0."""
    points = int(points)
    if not rules["on"] or points <= 0:
        return 0
    name = " ".join((name or "Jemand").split())[:25] or "Jemand"
    stream = store.get("live").get("id", "")

    def add(e: dict[str, Any]) -> int:
        if stream and stream != e.get("stream"):
            e.update(stream=stream, points=0, givers={})
        cool(e, rules, now)
        full, before = rules["full"], level_of(e.get("points", 0), rules["full"])
        total = e.get("points", 0) + points
        givers = e.setdefault("givers", {})
        mine = givers.setdefault(name, {"points": 0})
        mine.update({"points": mine["points"] + points, kind: mine.get(kind, 0) + n})
        e.update(last=now, hide=0, gift={"id": secrets.token_hex(4), "name": name, "what": said(kind, n), "kind": kind, "at": now})
        level, all_of_them = level_of(total, full), everybody(givers)
        if level == TOP:
            e.update(points=(total - full) % full, rounds=e.get("rounds", 0) + 1, givers={})
        else:
            e["points"] = total
        if level <= before:
            return 0
        waiting = e.get("want")
        if not waiting or level >= waiting["level"]:   # one that is still waiting is swallowed by a higher one
            e["want"] = {"level": level, "was": waiting["was"] if waiting else before, "name": name, "what": said(kind, n), "kind": kind, "givers": all_of_them, "at": now}
        return level
    return store.edit("escalation", add)


def crowded(store: Store, now: float) -> bool:
    """Something else fills the picture already."""
    return bool(chaos_running(store.get("chaos"), now) or raid_busy(store, now) or giant_busy(store, now) or ad_now(store) or cinema_on_stream(store.get("cinema"))
                or zilla.fighting(store.get("flock").get("zilla"), now))


def escalation_step(store: Store, rules: dict[str, Any], now: float, say: Callable[[str], None] = lambda _: None) -> None:
    """Once a second: cools down, and begins what is waiting as soon as nothing else fills the picture."""
    e = store.get("escalation")
    if not e or playing(e, now):
        return
    if not e.get("want"):
        if rules["cool"] and e.get("points") and now - e.get("last", now) >= rules["cool"] * 60:
            store.edit("escalation", lambda x: cool(x, rules, now))
        return
    if now - e["want"]["at"] > LATE:
        store.edit("escalation", lambda x: x.update(want=None))
        return
    if crowded(store, now):
        return

    def begin(x: dict[str, Any]) -> dict[str, Any]:
        want = x["want"]
        if want["level"] == TOP:
            x["hide"] = now + STAGES[TOP][1] * BAR + (TEST_HIDDEN if want.get("test") else HIDDEN)
        x.update(want=None, show={"id": secrets.token_hex(4), "at": now, "until": now + STAGES[want["level"]][1] * BAR, **{k: want[k] for k in ("level", "was", "name", "what", "kind", "givers")}})
        return x["show"]
    show = store.edit("escalation", begin)
    say(f"🌋 ESKALATIONSSTUFE {show['level']}: {STAGES[show['level']][0]}! Danke, {show['name']}, für {show['what']}! 💜"
        + (" ALLE AUF DIE TANZFLÄCHE! 🐔🪩🔊" if show["level"] == TOP else ""))


def escalation_stop(store: Store) -> None:
    """!stopp: the show ends and nothing more comes; the meter stays."""
    def stop(e: dict[str, Any]) -> None:
        e["want"] = None
        if e.get("show"):
            e["show"]["until"] = 0
    if store.get("escalation"):
        store.edit("escalation", stop)


def escalation_reset(store: Store) -> None:
    store.edit("escalation", lambda e: e.update(points=0, want=None, givers={}, hide=0))


TEST = [["Testhuhn", "500 Bits", 500], ["Rüdiger", "2 Subs verschenkt", 500], ["Frau Stempel", "5 €", 500], ["Kevin", "100 Bits + 1 Sub", 350], ["Gackerine", "1 Sub", 250], ["Eierkopf", "50 Bits", 50]]


def escalation_test(store: Store, level: int, name: str, now: float) -> bool:
    """One stage on demand with names that do not exist; the meter does not move."""
    def ask(e: dict[str, Any]) -> bool:
        if playing(e, now) or e.get("want"):
            return False
        kind, n = (("bits", 500), ("gift", 5), ("euro", 1000))[level % 3]
        e["want"] = {"level": level, "was": level - 1, "name": name[:25], "what": said(kind, n), "kind": kind, "givers": [[name[:25], said(kind, n), 1250], *TEST], "at": now, "test": True}
        return True
    return store.edit("escalation", ask)


def sub_points(event: dict[str, Any], sub: int) -> tuple[str, int, str, int]:
    """A sub in the chat notices: who paid, points, own or gift, how many. The single gifts of a bundle are already part of it."""
    kind = event.get("notice_type") or ""
    info = event.get(kind) or {}
    n = {"sub": 1, "resub": 1, "community_sub_gift": int(info.get("total") or 1), "sub_gift": 0 if info.get("community_gift_id") else 1}.get(kind, 0)
    tier = {"2000": 2, "3000": 5}.get(str(info.get("sub_tier")), 1)
    name = "Jemand" if event.get("chatter_is_anonymous") else event.get("chatter_user_name") or "Jemand"
    return name, n * tier * sub, "gift" if "gift" in kind else "sub", n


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
    show, want = playing(e, now), e.get("want")
    if not rules["on"] and not show:
        return None
    answer: dict[str, Any] = {"meter": {**now_at(e, rules), "side": rules["side"]} if rules["on"] and (rules["always"] or e.get("points") or show) and (show or want or now >= e.get("hide", 0)) else None, "gift": None, "show": None}
    if answer["meter"] and want:
        answer["meter"]["level"] = max(answer["meter"]["level"], want["level"])   # its show comes in a moment
    gift = e.get("gift")
    if answer["meter"] and gift and now - gift["at"] < GIFT:
        answer["gift"] = {k: gift[k] for k in ("id", "name", "what", "kind")}
    if show:
        if answer["meter"]:
            answer["meter"]["level"] = max(answer["meter"]["level"], show["level"])   # full until stage 10 is over
        answer["show"] = {**{k: show[k] for k in ("id", "level", "was", "name", "what", "kind", "givers")}, "title": STAGES[show["level"]][0],
                          "volume": rules["volume"], "age": round(now - show["at"], 3)}
    return answer


def escalation_state(store: Store, rules: dict[str, Any], now: float) -> dict[str, Any]:
    e = store.get("escalation")
    return {**now_at(e, rules), "points": e.get("points", 0), "top": everybody(e.get("givers", {}), 5), "rounds": e.get("rounds", 0), "busy": bool(playing(e, now) or e.get("want")),
            "stages": [{"n": n, "name": name, "cost": cost(n, rules["full"]), "seconds": round(bars * BAR)} for n, (name, bars) in STAGES.items()]}
