"""Lists everything that has a picture on Discord, with its file name, for build.mjs. Run it with the Python of the backend."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app import stream_control   # noqa: E402,F401 (first, the modules need each other)
from app.twitch_bot_cards import drawings   # noqa: E402
from app.twitch_bot_discord_web import drawing   # noqa: E402
from app.twitch_bot_hat_art import HATS, RARITY   # noqa: E402
from app.twitch_bot_trips import PLACES   # noqa: E402

file = lambda folder, name: drawing(folder, name).rsplit("/", 1)[1]
svg = lambda hat: HATS[hat]["svg"] if hat in HATS else ""
print(json.dumps({
    "hats": [{"file": file("huhn", h), "svg": svg(h)} for h in ["", *HATS]],
    "cards": [{"file": file("karten", f"{what}-{name}-{rarity}"), "what": what, "name": name, "rarity": rarity, "label": RARITY[rarity], "svg": svg(name) if what != "moment" else "",
               "title": HATS[name]["name"] if what == "hut" else "Huhn" if what == "huhn" else "Stream-Moment"} for what, name, rarity in drawings()],
    "trips": [{"file": file("reise", p), "place": p} for p in PLACES]}))
