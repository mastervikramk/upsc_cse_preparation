"""Serve a disposable study workspace for the browser suite only."""
import os
from unittest.mock import patch


def main():
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    os.environ["UPSC_TEST_WORKSPACE"] = "1"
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

    call_command("import_csat")
    topic = SyllabusTopic.objects.create(name="History", slug="mains-history", paper="gs1", exam_stage="mains")
    group = Subtopic.objects.create(name="Indian culture", slug="mains-culture", topic=topic)
    leaf = Subtopic.objects.create(name="Dance", slug="mains-dance", topic=topic, parent=group)
    prompt = Question.objects.create(year=2025, exam_type="mains", paper="gs1", marks=10, question_number=1,
                                     question_text="Discuss Indian dance.", primary_microtheme=leaf)
    prompt.subtopics.add(group, leaf)
    prompt.topics.add(topic)
    other = Subtopic.objects.create(name="Sculpture", slug="mains-sculpture", topic=topic, parent=group)
    second = Question.objects.create(year=2024, exam_type="mains", paper="gs1", marks=10, question_number=1,
                                     question_text="Discuss Indian sculpture.", primary_microtheme=other)
    second.subtopics.add(group, other)
    second.topics.add(topic)
    # Deterministic six-digit codes only in this in-memory test server.
    from apps.accounts.credentials import send_code
    from apps.notifications.queue import process_one

    def deliver_code(*args):
        send_code(*args)
        while process_one():
            pass

    with patch("apps.notifications.service.new_code", return_value="012345"), patch(
        "apps.accounts.api.send_code", side_effect=deliver_code
    ):
        # Shared in-memory SQLite takes table locks when a study ping overlaps a dashboard read.
        call_command("runserver", "127.0.0.1:8021", use_reloader=False, use_threading=False)


if __name__ == "__main__":
    main()
