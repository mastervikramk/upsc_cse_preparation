from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from apps.accounts.models import AuthToken
from apps.syllabus.models import Subtopic, SyllabusTopic
from .models import Question


@override_settings(LLM_API_KEY="test-only")
class MainsTests(TestCase):
    def setUp(self):
        topic = SyllabusTopic.objects.create(name="Essay", exam_stage="mains", paper="essay", slug="essay")
        self.theme = Subtopic.objects.create(topic=topic, name="GS1 Theme", slug="essay-gs1")
        self.q = Question.objects.create(exam_type="mains", paper="essay", question_text="Sample essay",
                                         year=1995, primary_microtheme=self.theme)
        self.q.subtopics.add(self.theme)
        user = get_user_model().objects.create_user("reader")
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + AuthToken.create_for_user(user).key

    def test_bank_and_confidence(self):
        bank = self.client.get("/api/mains/essay").json()
        self.assertEqual(bank["questions"][0]["tags"], [self.theme.pk])
        self.assertEqual(self.client.get("/api/mains/gs1").json()["questions"], [])
        self.client.post("/api/auth/progress/toggle", {"subtopic_id": self.theme.pk, "confidence": 0},
                         content_type="application/json")
        self.assertEqual(self.client.get("/api/auth/progress").json()["stages"][str(self.theme.pk)]["confidence"], 0)

    @patch("apps.agents.api.chat_complete", return_value="Full<<<REVISION>>>Quick")
    def test_notes(self, complete):
        url = f"/api/ai/mains/{self.theme.pk}/notes"
        self.assertEqual(self.client.get(url).json(), {})
        for _ in range(2):
            self.assertEqual(self.client.post(url, {}, content_type="application/json").json(),
                             dict(detailed="Full", revision="Quick"))
        complete.assert_called_once()
        self.assertEqual(self.client.get(url).json()["revision"], "Quick")
        self.assertIn("Sample essay", complete.call_args.args[1])

    @patch("apps.agents.service.chat_messages", return_value="Discussion")
    def test_chat(self, chat):
        result = self.client.post("/api/ai/chat", {"question_id": self.q.id,
            "messages": [{"role": "user", "content": "Why?"}]}, content_type="application/json")
        self.assertEqual(result.json()["reply"], "Discussion")
        self.assertIn("Mains", chat.call_args.args[0][0]["content"])
        self.assertIn("Sample essay", chat.call_args.args[0][0]["content"])

    def test_private_reference(self):
        url = f"/api/mains/answer/{self.q.pk}"
        saved = self.client.put(url, {"content": "My reference"}, content_type="application/json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(self.client.get(url).json()["content"], "My reference")
        other = get_user_model().objects.create_user("other")
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + AuthToken.create_for_user(other).key
        self.assertEqual(self.client.get(url).json()["content"], "")
