from django.core.management import call_command
from django.test import Client, TestCase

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

    def test_ai_endpoints_require_auth_and_work_after_login(self):
        topic = SyllabusTopic.objects.filter(name="Economy").first()

        # Unauthenticated AI calls should be rejected.
        self.assertEqual(
            self.client.post(f"/api/ai/topics/{topic.id}/notes", content_type="application/json").status_code,
            401,
        )

        reg = self.client.post(
            "/api/auth/register",
            data={"username": "aspirant1", "password": "secret123"},
            content_type="application/json",
        )
        self.assertEqual(reg.status_code, 200)
        headers = {"HTTP_AUTHORIZATION": f"Bearer {reg.json()['token']}"}

        note_resp = self.client.post(f"/api/ai/topics/{topic.id}/notes", content_type="application/json", **headers)
        self.assertEqual(note_resp.status_code, 200)
        self.assertIn("content_markdown", note_resp.json())

        chat_resp = self.client.post(
            "/api/ai/chat",
            data={"messages": [{"role": "user", "content": "Explain this topic"}], "topic_id": topic.id},
            content_type="application/json",
            **headers,
        )
        self.assertEqual(chat_resp.status_code, 200)
        self.assertIn("reply", chat_resp.json())
