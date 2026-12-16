"""Text in, speech out: POST {"text": "...", "voice": "kerstin"} -> a WAV file. Internal network only."""
import io
import json
import wave
from http.server import BaseHTTPRequestHandler, HTTPServer

from piper import PiperVoice

VOICES = {name: PiperVoice.load(f"/voices/{name}.onnx") for name in ("thorsten", "kerstin")}
MAX_BYTES, MAX_CHARS = 4096, 500


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= MAX_BYTES:
                raise ValueError("size")
            body = json.loads(self.rfile.read(size))
            voice, text = VOICES[body["voice"]], str(body["text"])[:MAX_CHARS]
            out = io.BytesIO()
            with wave.open(out, "wb") as wav:
                voice.synthesize_wav(text, wav)
        except (ValueError, KeyError, TypeError) as error:
            self.send_error(400, type(error).__name__)
            return
        data = out.getvalue()
        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        """Chat texts and requests are not logged."""


if __name__ == "__main__":
    print("Bereit.", flush=True)
    HTTPServer(("0.0.0.0", 5000), Handler).serve_forever()   # one text at a time on purpose
