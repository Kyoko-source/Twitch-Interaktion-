import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI, Header
from fastapi.testclient import TestClient

from app import advent, ratelimit, studybloom_letters

TOKEN = "t" * 32
APP = {"X-StudyBloom-Token": TOKEN}


def _user(x_test_user: str | None = Header(default=None)):
    return {"username": x_test_user, "role": x_test_user} if x_test_user else None


class LetterTests(unittest.TestCase):
    def setUp(self):
        ratelimit.reset()
        self.dir = tempfile.TemporaryDirectory()
        self.file = Path(self.dir.name) / "letters.json"
        self.patches = [
            patch.dict("os.environ", {"STUDYBLOOM_SHEEP_TOKEN": TOKEN}),
            patch.object(studybloom_letters, "LETTERS_FILE", self.file),
            patch.object(advent, "site_role", lambda user: (user or {}).get("role")),
        ]
        for p in self.patches:
            p.start()
        app = FastAPI()
        app.include_router(studybloom_letters.router)
        app.dependency_overrides[advent.optional_user] = _user
        self.http = TestClient(app)

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.dir.cleanup()

    def send(self, text, who="publisher"):
        return self.http.post("/api/studybloom/letters", json={"text": text}, headers={"X-Test-User": who})

    def test_only_publishers_read_write_and_delete(self):
        letter = self.send("Hallo").json()
        url = "/api/studybloom/letters"
        self.assertEqual(self.http.get(url).status_code, 401)
        for who in ("admin", "moderator", "vip", "member"):
            h = {"X-Test-User": who}
            self.assertEqual(self.http.get(url, headers=h).status_code, 403)
            self.assertEqual(self.send("x", who).status_code, 403)
            self.assertEqual(self.http.delete(f"{url}/{letter['id']}", headers=h).status_code, 403)
        self.assertEqual(len(self.http.get(url, headers={"X-Test-User": "publisher"}).json()), 1)

    def test_app_needs_the_token(self):
        self.send("Geheim")
        for h in ({}, {"X-StudyBloom-Token": "falsch"}, {"X-Test-User": "publisher"}):
            self.assertEqual(self.http.get("/api/studybloom/mailbox", headers=h).status_code, 401)
            self.assertEqual(self.http.post("/api/studybloom/mailbox/read", json={"ids": []}, headers=h).status_code, 401)

    def test_letter_travels_to_the_app_and_is_marked_read_once(self):
        letter = self.send("  Du schaffst das! ❤️\nBis später  ").json()
        box = self.http.get("/api/studybloom/mailbox", headers=APP).json()
        self.assertEqual(box[0]["text"], "Du schaffst das! ❤️\nBis später")
        self.assertIsNone(box[0]["read_at"])
        for _ in range(2):
            self.http.post("/api/studybloom/mailbox/read", json={"ids": [letter["id"], "nope"]}, headers=APP)
            first = self.http.get("/api/studybloom/mailbox", headers=APP).json()[0]["read_at"]
        self.assertTrue(first)

    def test_empty_long_and_deleted(self):
        self.assertEqual(self.send("   ").status_code, 400)
        self.assertEqual(self.send("x" * 1001).status_code, 422)
        letter = self.send("weg damit").json()
        url = f"/api/studybloom/letters/{letter['id']}"
        self.assertEqual(self.http.delete(url, headers={"X-Test-User": "publisher"}).status_code, 200)
        self.assertEqual(self.http.delete(url, headers={"X-Test-User": "publisher"}).status_code, 404)
        self.assertEqual(self.http.get("/api/studybloom/mailbox", headers=APP).json(), [])


if __name__ == "__main__":
    unittest.main()
