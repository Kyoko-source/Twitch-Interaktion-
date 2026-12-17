"""Trading cards made from the stream itself: pictures of the streamer's face, each with a title, LP and AGS.

While the stream runs, the bot fetches Twitch's preview picture now and then (it changes about every five minutes)
and cuts out the camera (where it sits is set in the control program, in percent of the picture). Once the stream
is over, eight of these pictures, spread over the whole broadcast, become cards: one legendary, one epic, two rare,
four common, each with a title from a list and stats that fit its rarity. Until the next stream starts, everybody
may open one pack on Discord with four of the eight (twitch_bot_cards.py), so nobody has the same cards as everybody.
The finished cards are files in the data folder, Discord loads them from /api/bot/karten/.
"""
from __future__ import annotations

import io
import random
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator

import requests

from .twitch_bot_client import TIMEOUT
from .twitch_bot_discord_web import HOME
from .twitch_bot_stats import TABLES, TZ
from .twitch_bot_store import Store

CARDS = 8                     # per stream
FEWEST = 4                    # a shorter stream gives no cards
KEEP = 40                     # pictures kept while the stream runs, the eight are chosen from these
FIRST, GAP = (240, 600), (360, 900)   # seconds until the first picture, and between two (Twitch renews it about every five minutes)
ORDER = ("legendary", "epic", "rare", "rare", "common", "common", "common", "common")
STATS = {"common": ((50, 90), (10, 30)), "rare": ((80, 120), (25, 50)), "epic": ((110, 160), (45, 75)), "legendary": ((150, 200), (70, 99))}   # LP, AGS
NAMES = {"common": "GEWÖHNLICH", "rare": "SELTEN", "epic": "EPISCH", "legendary": "LEGENDÄR"}
FRAME = {"common": ((154, 164, 181), (74, 80, 94)), "rare": ((77, 163, 255), (22, 64, 128)), "epic": ((178, 95, 224), (70, 28, 104)), "legendary": ((255, 201, 60), (150, 92, 10))}
TITLES = {
    "common": ("Die Konzentrierte", "Kurz vorm Einschlafen", "Montagmorgen", "Die Ladebalken-Starrerin", "Hat was gehört", "Die Denkerin", "Snack-Pause",
               "Wo war ich?", "Die Chat-Leserin", "Leicht verwirrt", "Die Geduldige", "Noch fünf Minuten", "Die Ahnungslose", "Hmm …",
               "Die Taktikerin", "Gleich geht's los", "Die Gähnende", "Das Pokerface", "Kurz abgelenkt", "Die Zuhörerin"),
    "rare": ("Jumpscare-Opfer", "Die Wütende", "Das hat wehgetan", "Die Lachende", "Plötzlich wach", "Ich hab's gewusst!", "Die Schockierte",
             "Rage Mode: an", "Die Verliererin", "Nicht schon wieder!", "Die Kämpferin", "Volle Konzentration", "Fast geschafft", "Die Ungläubige",
             "Was war DAS?", "Die Strategin", "Kurz vorm Ausrasten", "Die Überlebende"),
    "epic": ("Die Unaufhaltsame", "Clutch-Königin", "Herrin der Hühner", "Die Bosskämpferin", "Kein Jumpscare kann ihr was", "Die Legende im Werden",
             "Queen of Rage", "Die Furchtlose", "Chat-Magnet", "Die Überfliegerin", "Speedrun-Gesicht", "Die Gnadenlose"),
    "legendary": ("Die Unbesiegbare", "Göttin des Chats", "Marelle die Große", "Die Auserwählte", "Kaiserin des Stalls", "Die Unsterbliche",
                  "Endgegnerin", "Ihre Majestät", "Die Allwissende", "Mythos"),
}
FONT = Path(__file__).parent / "fonts/Oswald.ttf"


@contextmanager
def table(store: Store) -> Iterator[sqlite3.Connection]:
    with store.db() as db:
        for one in TABLES:   # the broadcasts, for their dates
            db.execute(one)
        db.execute("CREATE TABLE IF NOT EXISTS card_shot (id TEXT PRIMARY KEY, stream TEXT NOT NULL, n INTEGER NOT NULL, at REAL NOT NULL, title TEXT NOT NULL,"
                   " rarity TEXT NOT NULL, lp INTEGER NOT NULL, ags INTEGER NOT NULL, face TEXT NOT NULL, file TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS card_opened (user TEXT NOT NULL, stream TEXT NOT NULL, PRIMARY KEY(user, stream))")
        yield db


def folder(store: Store) -> Path:
    path = store.folder / "karten"
    path.mkdir(parents=True, exist_ok=True)
    return path


def address(file: str) -> str:
    return f"{HOME}/api/bot/karten/{file}.jpg"


# ---- Pictures ----

def fetch(channel: str, get: Any = requests.get) -> bytes:
    """Twitch's preview of a running stream; a grey placeholder or an error while it is offline."""
    answer = get(f"https://static-cdn.jtvnw.net/previews-ttv/live_user_{channel.lower()}-1920x1080.jpg", params={"t": secrets.token_hex(4)}, timeout=TIMEOUT, allow_redirects=False)
    if answer.status_code != 200 or not answer.content:
        raise ValueError("Twitch hat gerade kein Bild vom Stream. Läuft der Stream?")
    return answer.content


def cut(picture: bytes, crop: list[float]) -> bytes | None:
    """The camera, as a picture of its own; None if there is nothing to see (camera off, black screen)."""
    from PIL import Image, ImageStat
    whole = Image.open(io.BytesIO(picture)).convert("RGB")
    w, h = whole.size
    x, y, cw, ch = (max(0.0, min(100.0, v)) / 100 for v in crop)
    box = (round(x * w), round(y * h), round(min(1, x + cw) * w), round(min(1, y + ch) * h))
    if box[2] - box[0] < 40 or box[3] - box[1] < 40:
        return None
    face = whole.crop(box)
    if max(ImageStat.Stat(face.convert("L")).stddev) < 14:   # one colour: the camera is off
        return None
    if face.width > 900:
        face = face.resize((900, round(face.height * 900 / face.width)))
    out = io.BytesIO()
    face.save(out, "JPEG", quality=88)
    return out.getvalue()


def render(face: bytes, title: str, rarity: str, lp: int, ags: int, footer: str) -> bytes:
    """The card: 600 x 840, frame in the colour of the rarity, the picture, the title and the stats."""
    from PIL import Image, ImageDraw, ImageFont, ImageOps
    light, dark = FRAME[rarity]
    card = Image.new("RGB", (600, 840), dark)
    draw = ImageDraw.Draw(card)
    for i in range(840):   # from light to dark
        k = i / 839
        draw.line([(0, i), (600, i)], fill=tuple(round(light[c] * (1 - k) * 0.85 + dark[c] * (0.15 + k * 0.85)) for c in range(3)))
    if rarity in ("epic", "legendary"):   # rays behind everything
        rays = Image.new("L", (600, 840), 0)
        ray = ImageDraw.Draw(rays)
        for n in range(16):
            ray.pieslice((-600, -420, 1200, 1260), n * 22.5, n * 22.5 + 9, fill=46)
        card.paste(Image.new("RGB", (600, 840), (255, 255, 255)), (0, 0), rays)
    draw.rounded_rectangle((8, 8, 591, 831), 30, outline=light, width=10)
    draw.rounded_rectangle((20, 20, 579, 819), 22, outline=(20, 18, 28), width=3)
    font = lambda size: ImageFont.truetype(str(FONT), size)
    big = font(54)
    while draw.textlength(title, font=big) > 500 and big.size > 30:
        big = font(big.size - 2)
    draw.text((300, 78), title, font=big, fill=(255, 255, 255), anchor="mm", stroke_width=4, stroke_fill=(20, 18, 28))
    photo = ImageOps.fit(Image.open(io.BytesIO(face)).convert("RGB"), (520, 400), Image.LANCZOS, centering=(0.5, 0.42))
    draw.rounded_rectangle((34, 128, 566, 540), 16, fill=(20, 18, 28))
    mask = Image.new("L", photo.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 519, 399), 12, fill=255)
    card.paste(photo, (40, 134), mask)
    draw.rounded_rectangle((200, 520, 400, 560), 20, fill=light, outline=(20, 18, 28), width=3)
    draw.text((300, 540), NAMES[rarity], font=font(24), fill=(20, 18, 28), anchor="mm")
    for x, label, value, color in ((52, "LP", lp, (226, 59, 90)), (316, "AGS", ags, (255, 138, 40))):   # two stat boxes
        draw.rounded_rectangle((x, 588, x + 232, 716), 18, fill=(255, 255, 255), outline=(20, 18, 28), width=4)
        draw.ellipse((x + 16, 610, x + 100, 694), fill=color, outline=(20, 18, 28), width=3)
        draw.text((x + 58, 652), label, font=font(30 if len(label) < 3 else 25), fill=(255, 255, 255), anchor="mm", stroke_width=2, stroke_fill=(20, 18, 28))
        draw.text((x + 166, 652), str(value), font=font(60), fill=(20, 18, 28), anchor="mm")
    draw.text((300, 770), footer, font=font(26), fill=(255, 255, 255), anchor="mm", stroke_width=2, stroke_fill=(20, 18, 28))
    out = io.BytesIO()
    card.save(out, "JPEG", quality=88)
    return out.getvalue()


def footer(stream_start: float, n: int) -> str:
    return f"Stream vom {datetime.fromtimestamp(stream_start, TZ):%d.%m.%Y} · Nr. {n} von {CARDS}"


# ---- During and after the stream ----

def shoot(store: Store, now: float, get: Any = requests.get) -> None:
    """Called again and again (twitch_bot_discord.look_after): a picture now and then, and the cards once the stream is over."""
    rules = store.settings()
    live, saved = store.get("live").get("id", ""), store.get("card_shots")
    if saved.get("stream") and saved["stream"] != live and not saved.get("done"):
        finish(store, saved, now)
        saved = store.get("card_shots")
    if not live or not rules["discord"]["cards"]:
        return
    if saved.get("stream") != live:
        store.set("card_shots", {"stream": live, "next": now + random.uniform(*FIRST), "raw": []})
        return
    if now < saved["next"] or len(saved["raw"]) >= KEEP:
        return
    store.edit("card_shots", lambda s: s.update(next=now + random.uniform(*GAP)))   # also after a failure, so Twitch is not asked every few seconds
    face = cut(fetch(rules["channel"], get), rules["discord"]["crop"])
    if not face:
        return
    file = secrets.token_hex(8)
    (folder(store) / f"{file}.jpg").write_bytes(face)
    store.edit("card_shots", lambda s: s["raw"].append({"file": file, "at": now}) if s.get("stream") == live else None)


def finish(store: Store, saved: dict[str, Any], now: float) -> None:
    """The stream is over: eight pictures, spread over it, become cards. The others are thrown away."""
    raw, where = saved.get("raw", []), folder(store)
    chosen: list[dict[str, Any]] = []
    if len(raw) >= FEWEST:
        parts = [raw[i * len(raw) // CARDS:(i + 1) * len(raw) // CARDS] for i in range(min(CARDS, len(raw)))]
        chosen = [random.choice(p) for p in parts if p]
    with table(store) as db:
        found = db.execute("SELECT start FROM streams WHERE id=?", (saved["stream"],)).fetchone()
    start = found[0] if found else now
    rarities = random.sample(ORDER[:len(chosen)], len(chosen))
    titles = {r: random.sample(TITLES[r], len(TITLES[r])) for r in TITLES}
    with table(store) as db:
        for n, (shot, rarity) in enumerate(zip(chosen, rarities), 1):
            (lp_low, lp_high), (ags_low, ags_high) = STATS[rarity]
            card = {"id": f"s{secrets.token_hex(5)}", "stream": saved["stream"], "n": n, "at": shot["at"], "title": titles[rarity].pop(), "rarity": rarity,
                    "lp": random.randint(lp_low, lp_high), "ags": random.randint(ags_low, ags_high), "face": shot["file"], "file": secrets.token_hex(8)}
            face = (where / f"{shot['file']}.jpg").read_bytes()
            (where / f"{card['file']}.jpg").write_bytes(render(face, card["title"], rarity, card["lp"], card["ags"], footer(start, n)))
            db.execute("INSERT INTO card_shot VALUES (:id, :stream, :n, :at, :title, :rarity, :lp, :ags, :face, :file)", card)
    for shot in raw:
        if shot not in chosen:
            (where / f"{shot['file']}.jpg").unlink(missing_ok=True)
    store.edit("card_shots", lambda s: s.update(done=True, raw=[], made=len(chosen)) if s.get("stream") == saved["stream"] else None)


def shots(store: Store, stream: str = "") -> list[dict[str, Any]]:
    """The cards of one stream, or of all of them, the newest stream first."""
    with table(store) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute("SELECT s.*, COALESCE(t.start, s.at) AS start FROM card_shot s LEFT JOIN streams t ON t.id = s.stream"
                          + (" WHERE s.stream=?" if stream else "") + " ORDER BY start DESC, s.n", (stream,) if stream else ()).fetchall()
    return [dict(r) for r in rows]


def latest(store: Store) -> str:
    """The stream whose pack can be opened now: the last one with cards, while no new stream runs."""
    found = shots(store)
    return found[0]["stream"] if found else ""


def retitle(store: Store, card: str, title: str) -> bool:
    """A new title from the control program; the picture is made again, under a new name (Discord keeps old pictures)."""
    title = " ".join(title.split())[:40]
    found = next((c for c in shots(store) if c["id"] == card), None)
    if not found or not title:
        return False
    where, file = folder(store), secrets.token_hex(8)
    face = (where / f"{found['face']}.jpg").read_bytes()
    (where / f"{file}.jpg").write_bytes(render(face, title, found["rarity"], found["lp"], found["ags"], footer(found["start"], found["n"])))
    with table(store) as db:
        db.execute("UPDATE card_shot SET title=?, file=? WHERE id=?", (title, file, card))
    (where / f"{found['file']}.jpg").unlink(missing_ok=True)
    return True


def try_out(store: Store, crop: list[float], get: Any = requests.get) -> tuple[bytes, bytes]:
    """For the control program: what the camera looks like right now, and a card made from it."""
    face = cut(fetch(store.settings()["channel"], get), crop)
    if not face:
        raise ValueError("In diesem Bereich ist nichts zu sehen. Ist die Kamera an, und stimmt der Bereich?")
    return face, render(face, random.choice(TITLES["legendary"]), "legendary", 180, 95, footer(datetime.now(TZ).timestamp(), 1))


def shots_overview(store: Store) -> dict[str, Any]:
    saved, newest = store.get("card_shots"), latest(store)
    return {"taking": 0 if saved.get("done") else len(saved.get("raw", [])), "crop": store.settings()["discord"]["crop"],
            "cards": [{"id": c["id"], "title": c["title"], "rarity": c["rarity"], "lp": c["lp"], "ags": c["ags"], "image": address(c["file"])} for c in shots(store, newest)] if newest else []}
