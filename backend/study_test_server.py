"""Serve a disposable study workspace for the browser suite only."""
import os
from unittest.mock import patch


def main():
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
    from django.conf import settings
    import django
    from django.core.management import call_command
    settings.DATABASES["default"]["NAME"] = "file:studytest?mode=memory&cache=shared"
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.DEFAULT_FROM_EMAIL = "dev@localhost"
    settings.LLM_API_KEY = ""
    settings.LLM_BASE_URL = "https://offline.invalid/v1"
    django.setup()
    call_command("migrate", verbosity=0)
    from apps.syllabus.models import SyllabusTopic, Subtopic
    from apps.questions.models import Question
    from apps.study.models import StudyProfile
    from apps.study.models import QuestionAttempt
    from datetime import timedelta
    from django.utils import timezone
    from django.contrib.auth import get_user_model

    learner = get_user_model().objects.create_user(username="learner@gmail.com", email="learner@gmail.com", first_name="Learner", password="test-only")
    StudyProfile.objects.create(user=learner, goal=95)
    for name in ("Economy", "Environment", "Polity", "Geography"):
        topic = SyllabusTopic.objects.create(name=name, slug=name.lower(), paper="prelims_gs", exam_stage="prelims", order=1)
        parent = Subtopic.objects.create(name="Overview", slug=name+"-overview", topic=topic)
        micro = Subtopic.objects.create(name=name+" basics", slug=name+"-basics", topic=topic, parent=parent)
        for i in range(6):
            q = Question.objects.create(year=2024, exam_type="prelims", paper="prelims_gs",
                    question_text="Practice "+name, options={"A":"First","B":"Second"}, official_answer="A" if i else "")
            q.topics.add(topic)
            q.subtopics.add(parent, micro)
            if name == "Economy" and i == 1:
                QuestionAttempt.objects.create(user=learner, question=q, choice="B",
                    correct=False, created=timezone.now() - timedelta(days=2))

    # Deterministic six-digit codes only in this in-memory test server.
    with patch("apps.accounts.credentials.secrets.randbelow", return_value=12345):
        call_command("runserver", "127.0.0.1:8021", use_reloader=False)


if __name__ == "__main__":
    main()
