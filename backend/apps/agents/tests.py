from unittest.mock import patch

from datetime import timedelta
from django.utils import timezone
import httpx
from django.contrib.auth import get_user_model
from django.test import RequestFactory, TestCase, override_settings
from .llm import LLMConfig

from apps.accounts.models import AuthToken
from apps.syllabus.models import SyllabusTopic
from .models import TopicNote
from .news import official_news


class ReferenceTests(TestCase):
    @override_settings(LLM_API_KEY="private", LLM_BASE_URL="https://server.invalid/v1")
    def test_provider_override_never_receives_server_key(self):
        factory = RequestFactory()
        self.assertEqual(LLMConfig.from_request(factory.get("/")).api_key, "private")
        other = factory.get("/", HTTP_X_LLM_BASE_URL="https://other.invalid/v1")
        self.assertEqual(LLMConfig.from_request(other).api_key, "")

    def test_saved_notes_never_generate_on_read(self):
        topic = SyllabusTopic.objects.create(name="History", slug="history")
        url = f"/api/ai/reference/topics/{topic.id}"
        user = get_user_model().objects.create_user(username="learner")
        token = AuthToken.create_for_user(user)
        self.assertEqual(self.client.get(url).status_code, 401)
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + token.key
        self.assertIsNone(self.client.get(url).json()["note"])
        self.assertFalse(TopicNote.objects.exists())
        TopicNote.objects.create(topic=topic, content_markdown="Saved", model_name="test")
        self.assertEqual(self.client.get(url).json()["note"]["content_markdown"], "Saved")

    @patch("apps.agents.news.httpx.Client.get")
    def test_news_reads_release_text_and_excludes_old_items_and_links(self, get):
        today = timezone.localdate()
        fact = "The monetary policy committee announced changes to the policy rate after its meeting."
        def item(day, text):
            return f"""<item><title>Monetary policy</title>
            <pubDate>{day:%a, %d %b %Y} 12:00:00 GMT</pubDate>
            <description><![CDATA[<table><tr><td><p>{text}</p></td></tr></table>]]></description></item>"""
        feed = item(today, fact) + item(today - timedelta(days=31), fact + " Expired.")
        get.side_effect = [
            httpx.Response(200, request=httpx.Request("GET", "https://www.pib.gov.in"), text="<html/>"),
            httpx.Response(200, request=httpx.Request("GET", "https://www.rbi.org.in"),
                           text="<rss><channel>" + feed + "</channel></rss>"),
        ]
        self.assertEqual(official_news("Economy"), [
            {"source_name": "RBI", "summary": fact, "published_date": today.isoformat()}
        ])
