"""What do we play today? A vote on Discord before the stream, with buttons. It ends by itself when the stream starts,
and the result is shown on stream (frontend/src/stream/Trip.jsx). Started in the control program."""
from __future__ import annotations

import secrets
from typing import Any

from .twitch_bot_discord_web import GOLD, PURPLE, DiscordProblem, Send, button, change, mention, nonce, reply, row, safe
from .twitch_bot_stats import Stats, some
from .twitch_bot_store import Store

MOST = 5             # games, Discord puts five buttons into one row
SHOWN = 25           # seconds the result stays on stream
WAIT = 15            # seconds until it appears, so that the picture is already there
NUMBERS = ("1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣")


def counts(vote: dict[str, Any]) -> list[int]:
    chosen = list(vote.get("votes", {}).values())
    return [chosen.count(n) for n in range(len(vote.get("games", [])))]


def winners(vote: dict[str, Any]) -> list[str]:
    """More than one if there is a draw, none if nobody has voted."""
    n = counts(vote)
    return [game for game, votes in zip(vote["games"], n) if votes and votes == max(n)]


def result_text(vote: dict[str, Any]) -> str:
    won = winners(vote)
    return f"Gleichstand zwischen **{'** und **'.join(safe(w) for w in won)}**!" if len(won) > 1 else f"Es wird **{safe(won[0])}**! 🎉" if won else "Es hat niemand abgestimmt."


def card(vote: dict[str, Any]) -> dict[str, Any]:
    n, everybody = counts(vote), len(vote["votes"])
    lines = [f"{NUMBERS[i]} **{safe(game)}**\n{'🟪' * round(10 * votes / max(everybody, 1))}{'⬛' * (10 - round(10 * votes / max(everybody, 1)))} {votes}" for i, (game, votes) in enumerate(zip(vote["games"], n))]
    head = "Drück auf einen Knopf. Du kannst dich umentscheiden, bis der Stream startet." if vote["open"] else result_text(vote)
    return {"embeds": [{"color": PURPLE if vote["open"] else GOLD, "title": "🎮 Was spielen wir heute?", "description": f"{head}\n\n" + "\n".join(lines),
                        "footer": {"text": some(everybody, "Stimme", "Stimmen") + ("" if vote["open"] else " · Die Abstimmung ist vorbei")}}],
            "components": row(*(button(f"{NUMBERS[i]} {game}"[:80], f"vote:{vote['id']}:{i}", 1) for i, game in enumerate(vote["games"]))) if vote["open"] else []}


def vote_start(store: Store, send: Send, games: list[str], ping: bool, now: float) -> None:
    saved, rules = store.get("discord"), store.settings()["discord"]
    games = list({" ".join(g.split()).lower(): " ".join(g.split())[:60] for g in games if g.strip()}.values())
    if not saved or not rules["channel"]:
        raise DiscordProblem("Wähle zuerst einen Kanal aus.")
    if not 2 <= len(games) <= MOST:
        raise DiscordProblem(f"Trag 2 bis {MOST} verschiedene Spiele ein.")
    if store.get("game_vote").get("open"):
        raise DiscordProblem("Es läuft schon eine Abstimmung.")
    vote = {"id": secrets.token_hex(4), "games": games, "votes": {}, "open": True, "at": now, "channel": rules["channel"], "stream": ""}
    text, allowed = mention(rules["ping"] if ping else "")
    message = send(saved["token"], "POST", f"channels/{rules['channel']}/messages", {**card(vote), "content": text, "allowed_mentions": allowed, **nonce(vote["id"])})
    store.set("game_vote", {**vote, "message": message["id"]})


def vote_press(store: Store, key: str, choice: str, discord: str) -> dict[str, Any]:
    def press(vote: dict[str, Any]) -> dict[str, Any] | None:
        if vote.get("id") != key or not vote["open"] or not choice.isdigit() or int(choice) >= len(vote["games"]):
            return None
        vote["votes"][discord] = int(choice)
        return card(vote)
    new = store.edit("game_vote", press)
    return change(**new) if new else reply("Diese Abstimmung ist vorbei.", private=True)


def vote_close(store: Store, send: Send, now: float, stream: str = "") -> None:
    """Ends the vote once. stream: the broadcast that has just started, or is running."""
    def close(vote: dict[str, Any]) -> bool:
        if not vote.get("open"):
            return False
        vote.update(open=False, stream=stream)
        if stream and winners(vote):
            vote["show"] = {"id": secrets.token_hex(4), "from": now + WAIT, "until": now + WAIT + SHOWN}
        return True
    if not store.edit("game_vote", close):
        return
    vote, saved = store.get("game_vote"), store.get("discord")
    try:
        send(saved.get("token", ""), "PATCH", f"channels/{vote['channel']}/messages/{vote['message']}", card(vote))
    except DiscordProblem as problem:
        if problem.status not in (403, 404):   # somebody deleted the message
            raise


def vote_show(store: Store, now: float) -> None:
    vote = store.get("game_vote")
    if not vote or vote["open"] or not winners(vote):
        raise DiscordProblem("Es gibt noch kein Ergebnis.")
    store.edit("game_vote", lambda v: v.update(show={"id": secrets.token_hex(4), "from": now, "until": now + SHOWN}))


def vote_on_stream(vote: dict[str, Any], now: float) -> dict[str, Any] | None:
    """Numbers and games only, never who voted for what."""
    show = vote.get("show")
    if not show or not show["from"] <= now < show["until"]:
        return None
    return {"id": show["id"], "games": [{"name": g, "n": n} for g, n in zip(vote["games"], counts(vote))], "won": winners(vote)}


def vote_overview(store: Store) -> dict[str, Any]:
    """For the control program, with the games played last as suggestions."""
    vote = store.get("game_vote")
    with Stats(store).db() as db:
        played = [g for (g,) in db.execute("SELECT game FROM streams WHERE game != '' GROUP BY game ORDER BY MAX(start) DESC LIMIT 8")]
    return {"open": bool(vote.get("open")), "games": [{"name": g, "n": n} for g, n in zip(vote.get("games", []), counts(vote))], "won": winners(vote) if vote else [], "played": played}
