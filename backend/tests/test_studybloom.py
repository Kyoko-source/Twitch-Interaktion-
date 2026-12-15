import base64
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import ratelimit, studybloom

TOKEN = "t" * 32
JPEG = base64.b64encode(b"\xff\xd8\xff\xe0fake-jpeg").decode()


def _reply(text="Hier geht es um Bindung.", stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, content=[SimpleNamespace(type="text", text=text)])


class SheepTests(unittest.TestCase):
    def setUp(self):
        ratelimit.reset()
        self.dir = tempfile.TemporaryDirectory()
        self.env = patch.dict(
            "os.environ",
            {"STUDYBLOOM_SHEEP_TOKEN": TOKEN, "ANTHROPIC_API_KEY": "test-key", "STUDYBLOOM_SHEEP_DAILY_LIMIT": "2"},
        )
        self.env.start()
        self.usage = patch.object(studybloom, "USAGE_FILE", Path(self.dir.name) / "usage.json")
        self.usage.start()
        self.client = MagicMock()
        self.client.beta.messages.create.return_value = _reply()
        self.get_client = patch.object(studybloom, "_get_client", return_value=self.client)
        self.get_client.start()
        app = FastAPI()
        app.include_router(studybloom.router)
        self.http = TestClient(app)

    def tearDown(self):
        self.get_client.stop()
        self.usage.stop()
        self.env.stop()
        self.dir.cleanup()

    def ask(self, payload, token=TOKEN):
        headers = {"X-StudyBloom-Token": token} if token else {}
        return self.http.post("/api/studybloom/sheep", json=payload, headers=headers)

    def test_explain_sends_the_slide_image(self):
        response = self.ask({"mode": "explain", "image": JPEG})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["text"], "Hier geht es um Bindung.")
        kwargs = self.client.beta.messages.create.call_args.kwargs
        self.assertEqual(kwargs["model"], "claude-opus-5-5")
        self.assertEqual(kwargs["fallbacks"], "default")
        image = kwargs["messages"][0]["content"][0]
        self.assertEqual(image["source"]["media_type"], "image/jpeg")
        self.assertEqual(image["source"]["data"], JPEG)

    def test_word_question(self):
        response = self.ask({"mode": "word", "word": "  Resilienz "})
        self.assertEqual(response.status_code, 200)
        text = self.client.beta.messages.create.call_args.kwargs["messages"][0]["content"][0]["text"]
        self.assertIn("„Resilienz“", text)

    def test_wrong_or_missing_token_is_refused(self):
        self.assertEqual(self.ask({"mode": "word", "word": "x"}, token="nope").status_code, 401)
        self.assertEqual(self.ask({"mode": "word", "word": "x"}, token=None).status_code, 401)
        self.client.beta.messages.create.assert_not_called()

    def test_not_configured_sleeps(self):
        with patch.dict("os.environ", {"STUDYBLOOM_SHEEP_TOKEN": ""}):
            self.assertEqual(self.ask({"mode": "word", "word": "x"}).status_code, 503)

    def test_bad_input_costs_nothing(self):
        self.assertEqual(self.ask({"mode": "explain", "image": "%%%"}).status_code, 400)
        self.assertEqual(self.ask({"mode": "word", "word": "   "}).status_code, 400)
        self.client.beta.messages.create.assert_not_called()

    def test_daily_limit(self):
        self.assertEqual(self.ask({"mode": "word", "word": "a"}).status_code, 200)
        self.assertEqual(self.ask({"mode": "word", "word": "b"}).status_code, 200)
        self.assertEqual(self.ask({"mode": "word", "word": "c"}).status_code, 429)
        self.assertEqual(self.client.beta.messages.create.call_count, 2)

    def test_refusal_gets_a_kind_answer(self):
        self.client.beta.messages.create.return_value = _reply("", stop="refusal")
        response = self.ask({"mode": "word", "word": "a"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("anderes", response.json()["text"])


if __name__ == "__main__":
    unittest.main()
