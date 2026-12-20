from unittest.mock import patch

import pymupdf
from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.models import AuthToken


class CsatTests(TestCase):
    def test_reader_and_private_answers(self):
        with pymupdf.open() as doc:
            doc.new_page()
            content = doc.tobytes()
        original = pymupdf.open
        with patch("apps.questions.csat.document") as path, patch(
            "apps.questions.csat.pymupdf.open", side_effect=lambda _: original(stream=content, filetype="pdf")
        ):
            path.return_value.is_file.return_value = True
            base = "/api/csat/papers/2026/paper"
            self.assertEqual(self.client.get(base + "/1")["Content-Type"], "image/jpeg")
            self.assertEqual(self.client.get(base + "/2").status_code, 404)
            self.assertEqual(self.client.get("/api/csat/papers").json()[0],
                             {"year": 2026, "paper": 1, "key": 1})
            sheets = "/api/csat/sheets"
            self.assertEqual(self.client.get(sheets).status_code, 401)
            def login(user):
                token = AuthToken.create_for_user(get_user_model().objects.create_user(user))
                self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + token.key
            login("one")
            for answers, status in [("D"*79, 422), ("X"*80, 422), ("A"+"-"*79, 200)]:
                response = self.client.put(sheets+"/2026", {"answers": answers}, content_type="application/json")
                self.assertEqual(response.status_code, status)
            self.assertEqual(self.client.get(sheets).json(), {"2026":"A"+"-"*79})
            login("two")
            self.assertEqual(self.client.get(sheets).json(), {})
