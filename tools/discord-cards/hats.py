"""Lists all hats with the file name of their picture, for build.mjs. Run it with the Python of the backend."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app import stream_control   # noqa: E402,F401 (first, the modules need each other)
from app.twitch_bot_discord import picture   # noqa: E402
from app.twitch_bot_hat_art import HATS   # noqa: E402

print(json.dumps([{"file": picture(h).rsplit("/", 1)[1], "svg": HATS[h]["svg"] if h else ""} for h in ["", *HATS]]))
