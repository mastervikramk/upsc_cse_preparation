from django.core.management import call_command
from unittest.mock import patch
from django.test import Client, TestCase, override_settings
from django.contrib.auth import get_user_model
from apps.accounts.models import AuthToken

from apps.questions.models import Question
from apps.syllabus.models import SyllabusTopic


class ApiSmokeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_data")
        call_command("normalize_prelims_topics")

    def setUp(self):
        self.client = Client()

    def test_public_topics_and_summary(self):
        resp = self.client.get("/api/syllabus/topics")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.json()), 10)

        summary_resp = self.client.get("/api/syllabus/summary")
        self.assertEqual(summary_resp.status_code, 200)
        self.assertEqual(len(summary_resp.json()), 10)

    def test_public_questions_filters(self):
        resp = self.client.get("/api/questions", {"paper": "prelims_gs", "year_from": 2004})
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertGreaterEqual(payload["total"], 3)
        self.assertTrue(all(q["exam_type"] == "prelims" and q["year"] >= 2004 for q in payload["items"]))

    @override_settings(LLM_API_KEY="test-only", LLM_BASE_URL="https://example.invalid")
    @patch("apps.agents.service.chat_messages", return_value="Explanation")
    @patch("apps.agents.service.chat_complete", return_value="## Core concepts")
    def test_ai_endpoints_require_auth_and_work_after_login(self, generate, chat):
        topic = SyllabusTopic.objects.filter(name="Economy").first()

        # Unauthenticated AI calls should be rejected.
        self.assertEqual(
            self.client.post(f"/api/ai/topics/{topic.id}/notes", content_type="application/json").status_code,
            401,
        )

        user = get_user_model().objects.create_user("aspirant1")
        headers = {"HTTP_AUTHORIZATION": f"Bearer {AuthToken.create_for_user(user).key}"}

        note_resp = self.client.post(f"/api/ai/topics/{topic.id}/notes", content_type="application/json", **headers)
        self.assertEqual(note_resp.status_code, 200)
        self.assertEqual(note_resp.json()["content_markdown"], "## Core concepts")
        generate.assert_called_once()
        saved = self.client.get(f"/api/ai/reference/topics/{topic.id}", **headers)
        self.assertEqual(saved.json()["note"]["content_markdown"], "## Core concepts")
        generate.assert_called_once()

        chat_resp = self.client.post(
            "/api/ai/chat",
            data={"messages": [{"role": "user", "content": "Explain this topic"}], "topic_id": topic.id},
            content_type="application/json",
            **headers,
        )
        self.assertEqual(chat_resp.status_code, 200)
        self.assertEqual(chat_resp.json()["reply"], "Explanation")
        chat.assert_called_once()
