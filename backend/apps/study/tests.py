from datetime import timedelta
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from apps.accounts.testing import login_student
from apps.questions.models import Question
from apps.syllabus.models import SyllabusTopic, Subtopic
from .models import StudySession, StudyTask, AchievementUnlock, QuestionAttempt


class StudyTests(TestCase):
    def test_overview_priority_and_isolation(self):
        from apps.accounts.models import UserSubtopicProgress
        self.topic.paper, self.topic.order = "prelims_gs", 1
        self.topic.save()
        UserSubtopicProgress.objects.create(user=self.user, subtopic=self.micro, notes=True, confidence=0)
        q = Question.objects.create(year=2025, exam_type="prelims", paper="prelims_gs", question_text="RBI duties")
        q.topics.add(self.topic)
        q.subtopics.add(self.micro)
        QuestionAttempt.objects.create(user=self.user, question=q, choice="A", correct=False,
                                       created=timezone.now() - timedelta(days=2))
        path = "/api/study/overview"
        summary = self.client.get(path).json()["overview"]
        self.assertEqual(summary["action"]["kind"], "due")
        self.assertEqual(summary["subjects"][0]["prepared"], 1)
        self.assertEqual(summary["confidence"][0], 1)
        self.assertEqual(self.client.get(path+"?paper=csat").json()["overview"]["attempted"], 0)
        self.assertEqual(self.client.get("/api/study/revision-queue").json()["ids"], [q.pk])
        self.assertEqual(self.client.get(path+"?paper=bad").status_code, 422)
        self.send("tasks", title="Today", minutes=15, kind="practice", day=self.today)
        self.send("tasks", title="Overdue", minutes=15, kind="revision",
                  day=(timezone.localdate()-timedelta(days=1)).isoformat())
        self.assertEqual(self.client.get(path+"?paper=gs1").json()["overview"]["action"]["title"], "Overdue")
        self.send("sessions", action="start", mode="stopwatch")
        self.assertEqual(self.client.get(path).json()["overview"]["action"]["kind"], "timer")
        self.client.logout()
        self.assertEqual(self.client.get(path).status_code, 401)
        self.assertIn("Question", [r["kind"] for r in self.client.get("/api/search?q=RBI").json()])

    def test_activity_series_and_review(self):
        from .workspace import midnight
        end = midnight(timezone.localdate())
        start = end - timedelta(minutes=5)
        StudySession.objects.create(user=self.user, started=start, ended=end, seconds=300,
            history_hidden=True, mode="focus", segments=[[start.isoformat(), end.isoformat()]])
        self.assertEqual(self.client.get("/api/study/activity-series?days=5").status_code, 400)
        for span in (7, 30, 90):
            result = self.client.get(f"/api/study/activity-series?days={span}").json()
            self.assertEqual(len(result["days"]), span)
            self.assertEqual(result["total"], 300)
            self.assertEqual(result["days"][-2]["seconds"], 300)
            self.assertEqual(result["days"][-1]["seconds"], 0)
        weekly = self.client.get("/api/study/weekly-review?paper=essay").json()
        self.assertEqual(weekly["goal"], (timezone.localdate().weekday()+1)*3600)
        self.assertEqual(weekly["current"]["seconds"], 300 if timezone.localdate().weekday() else 0)

    def test_weekly_actions_fit_remaining_time(self):
        from .models import StudyProfile
        from apps.accounts.models import UserSubtopicProgress
        self.topic.paper, self.topic.order = "prelims_gs", 1
        self.topic.save()
        UserSubtopicProgress.objects.create(user=self.user, subtopic=self.micro, confidence=0)
        StudyProfile.objects.create(user=self.user, available=45)
        self.send("tasks", title="Paper practice", kind="practice", minutes=36, day=self.today)
        url = "/api/study/weekly-review"
        suggestion, = self.client.get(url).json()["actions"]
        self.assertEqual(suggestion["minutes"], 9)
        self.send("tasks", **suggestion)
        self.assertFalse(self.client.get(url).json()["actions"])

    def test_weekly_actions_are_owned_and_deduplicated(self):
        from apps.accounts.models import UserSubtopicProgress
        from apps.agents.models import MainsNote
        self.topic.paper, self.topic.exam_stage = "gs1", "mains"
        self.topic.save()
        UserSubtopicProgress.objects.create(user=self.user, subtopic=self.micro, confidence=1)
        MainsNote.objects.create(user=self.user, theme=self.micro, detailed="Only me", revision="Private")
        url = "/api/study/weekly-review?paper=gs1"
        action, = self.client.get(url).json()["actions"]
        self.send("tasks", **action)
        self.send("tasks", **action)
        self.assertEqual(StudyTask.objects.count(), 1)
        self.assertFalse(self.client.get(url).json()["actions"])
        StudyTask.objects.update(completed=timezone.now())
        self.assertFalse(self.client.get(url).json()["actions"])
        search = "/api/search?q=RBI"
        self.assertIn("Notes", [r["kind"] for r in self.client.get(search).json()])
        login_student(self.client, get_user_model().objects.create_user("visitor"))
        self.assertNotIn("Notes", [r["kind"] for r in self.client.get(search).json()])
        self.assertEqual(self.client.get("/api/study/overview?paper=gs1").json()["tasks"], [])

    def test_csat_progress_is_independent(self):
        q = Question.objects.create(year=2024, exam_type="prelims", paper="csat",
                                    question_text="Example", options={"A": "1", "B": "2"}, official_answer="A")
        self.send("attempts", question_id=q.pk, choice="B")
        self.send("bookmarks", question_id=q.pk, saved=True)
        gs = self.dashboard()
        csat = self.client.get("/api/study/dashboard?csat=true").json()
        self.assertEqual(gs["bank_size"], 0)
        self.assertEqual(gs["attempts"], {})
        self.assertEqual(gs["bookmarks"], [])
        self.assertEqual(csat["bank_size"], 1)
        self.assertFalse(csat["attempts"][str(q.pk)]["correct"])
        self.assertEqual(csat["bookmarks"], [q.pk])

    def test_sheet_plan(self):
        path = "/api/study/overlap"
        self.topic.paper = "prelims_gs"
        self.topic.order = 1
        self.topic.save()
        self.assertIn(self.micro.pk, [t["id"] for t in self.client.get(path).json()["themes"]])
        key = f"overlap/{self.micro.pk}"
        today = timezone.localdate()
        result = self.send(key, reference="ECO-03")
        self.assertEqual(result["due"], (today + timedelta(days=1)).isoformat())
        self.assertEqual(self.send(key, recall="good")["reviews"], 1)
        self.assertEqual(self.send(key, recall="good")["reviews"], 1)
        with patch("apps.study.api.timezone.localdate", return_value=today + timedelta(days=3)):
            result = self.send(key, recall="again")
            self.assertEqual(result["due"], (today + timedelta(days=4)).isoformat())
        other = get_user_model().objects.create_user("second-reader")
        login_student(self.client, other)
        self.assertEqual(self.client.get(path).json()["sheets"], [])

    def setUp(self):
        self.user = get_user_model().objects.create_user("student")
        self.topic = SyllabusTopic.objects.create(name="Economy", slug="economy")
        self.parent = Subtopic.objects.create(topic=self.topic, name="Banks", slug="banks")
        self.micro = Subtopic.objects.create(topic=self.topic, parent=self.parent, name="RBI", slug="rbi")
        login_student(self.client, self.user)
        self.today = timezone.localdate().isoformat()

    def send(self, path, status=200, **body):
        res = self.client.post("/api/study/"+path, body, content_type="application/json")
        self.assertEqual(res.status_code, status, res.content[:250])
        return res.json()

    def dashboard(self):
        res = self.client.get("/api/study/dashboard")
        self.assertEqual(res.status_code, 200)
        return res.json()

    def test_attempts(self):
        for i in range(10):
            q = Question.objects.create(year=2024, exam_type="prelims", paper="prelims_gs",
                question_text=str(i), options={"A":"first","B":"other"}, official_answer="A" if i else "")
            q.topics.add(self.topic)
            q.subtopics.add(self.micro)
            result = self.send("attempts", question_id=q.id, choice="B")
            if not i:
                self.assertIsNone(result["correct"])
        self.send("attempts", question_id=q.id, choice="A")
        data = self.dashboard()
        stats = data["subjects"][str(self.topic.pk)]
        self.assertEqual((stats["right"], stats["scored"], data["streak"]), (1, 9, 1))
        self.assertEqual(data["daily"][0]["questions"], 10)
        self.assertEqual(data["weak_topics"][0]["name"], "RBI")
        progress = self.client.get("/api/auth/progress").json()
        self.assertTrue(progress["stages"][str(self.micro.pk)]["practised"])
        self.assertEqual(progress["completed_subtopic_ids"], [])
        self.assertEqual(data["suggestions"][0]["kind"], "retry")
        self.send("bookmarks", question_id=q.id, saved=True)
        self.assertEqual(self.dashboard()["bookmarks"], [q.id])
        self.assertFalse(self.client.get("/api/questions?ids="+str(q.pk)).json()["items"][0]["is_verified"])

    def test_roadmap_tracks_notes_and_retains_deadline(self):
        self.topic.order = 1
        self.topic.paper = "prelims_gs"
        self.topic.save()
        plan = self.dashboard()["roadmap"]
        self.assertEqual(plan["initial"], 0)
        self.send("deadline", deadline="2037-05-25")
        for checked in (True, False):
            response = self.client.post("/api/auth/progress/toggle",
                {"subtopic_id": self.micro.pk, "stage": "notes", "completed": checked},
                content_type="application/json")
            self.assertEqual(response.status_code, 200)
            data = self.dashboard()
            self.assertEqual(data["roadmap"]["deadline"], "2037-05-25")
            self.assertEqual(data["roadmap"]["history"][data["today"]], int(checked))

    def test_hide_finished_sessions(self):
        self.send("activity", seconds=15, subtopic_id=self.micro.pk)
        before = self.dashboard()
        self.assertGreater(before["seconds"], 0)
        self.send("sessions", action="start", mode="stopwatch")
        self.send("sessions/clear")
        after = self.dashboard()
        self.assertEqual(after["seconds"], before["seconds"])
        self.assertEqual(len(after["sessions"]), 1)
        self.assertIsNone(after["sessions"][0]["ended"])

    def test_tracker_stages_and_notebook(self):
        def update(**fields):
            response = self.client.post("/api/auth/progress/toggle",
                {"subtopic_id": self.micro.pk, **fields}, content_type="application/json")
            self.assertEqual(response.status_code, 200, response.content)
            return response.json()
        update(notebook="Economy", pages="12-18")
        for key in ("read", "revised", "practised"):
            self.assertEqual(update(stage=key, completed=True)["completed_subtopic_ids"], [])
        self.assertEqual(update(stage="notes", completed=True)["completed_subtopic_ids"], [self.micro.pk])
        result = update(stage="notes", completed=False)
        self.assertEqual(result["completed_subtopic_ids"], [])
        self.assertEqual(result["stages"][str(self.micro.pk)]["pages"], "12-18")
        other = get_user_model().objects.create_user("other")
        login_student(self.client, other)
        self.assertEqual(self.client.get("/api/auth/progress").json()["stages"], {})

    def test_confidence_is_independent_and_zero_is_a_rating(self):
        for value in (0, 5, None, -1, 6, 1.5):
            response = self.client.post("/api/auth/progress/toggle",
                {"subtopic_id": self.micro.pk, "confidence": value}, content_type="application/json")
            if value in (-1, 6, 1.5):
                self.assertEqual(response.status_code, 422)
            else:
                row = response.json()["stages"][str(self.micro.pk)]
                self.assertEqual(row["confidence"], value)
                self.assertFalse(row["notes"])

    def test_tasks_and_privacy(self):
        self.send("profile", goal=20, available=10, focus=25, short=5, long=15)
        self.assertEqual(self.dashboard()["suggestions"][0]["minutes"], 10)
        task = self.send("tasks", title="Banking", day=self.today, kind="study", topic_id=self.topic.id, minutes=10)
        for _ in range(2):
            self.send(f'tasks/{task["id"]}/complete')
        self.assertEqual(StudyTask.objects.filter(kind="revision").count(), 5)
        t = self.send("tasks", title="Test", day=self.today, kind="revision", minutes=15)
        self.send(f'tasks/{t["id"]}/complete')
        self.assertEqual(self.dashboard()["streak"], 1)
        other = get_user_model().objects.create_user("other")
        login_student(self.client, other)
        self.assertFalse(self.dashboard()["tasks"])
        self.send(f'tasks/{task["id"]}/complete', status=404)

    def test_timed_break_preserves_linked_session_and_guards_stale_expiry(self):
        task = self.send("tasks", title="Economy", day=self.today, kind="revision", minutes=25)
        start = timezone.now().replace(microsecond=0)
        with patch("apps.study.api.timezone.now", return_value=start) as clock:
            pk = self.send("sessions", action="start", task_id=task["id"], minutes=25)["id"]
            clock.return_value = start + timedelta(minutes=10)
            self.send("sessions", id=pk, action="take_break", break_minutes=5)
            row = self.dashboard()["sessions"][0]
            self.assertEqual(row["break_minutes"], 5)
            self.assertIsNone(row["running_since"])
            self.assertEqual(row["seconds"], 600)
            clock.return_value = start + timedelta(minutes=26)
            self.send("sessions", id=pk, action="expire")
            self.assertIsNotNone(self.dashboard()["sessions"][0]["break_started"])
            self.send("sessions", id=pk, action="resume")
            self.send("sessions", id=pk, action="expire")
            row = self.dashboard()["sessions"][0]
            self.assertIsNone(row["break_started"])
            self.assertIsNone(row["ended"])
            clock.return_value = start + timedelta(minutes=50)
            self.send("sessions", id=pk, action="expire")
            self.send("sessions", id=pk, action="expire")
        session = StudySession.objects.get(user=self.user)
        self.assertEqual(session.seconds, 1500)
        self.assertEqual(session.task_id, task["id"])
        self.assertEqual(session.ended, start + timedelta(minutes=41))
        self.assertEqual(len(session.segments), 2)

    def test_stopwatch_open_break_and_finish(self):
        start = timezone.now().replace(microsecond=0)
        with patch("apps.study.api.timezone.now", return_value=start) as clock:
            pk = self.send("sessions", action="start", mode="stopwatch")["id"]
            self.send("sessions", id=pk, action="take_break", break_minutes=0, status=422)
            clock.return_value = start + timedelta(seconds=70)
            self.send("sessions", id=pk, action="take_break")
            clock.return_value = start + timedelta(minutes=15)
            self.send("sessions", id=pk, action="take_break", break_minutes=1)
            self.send("sessions", id=pk, action="expire")
            row = self.dashboard()["sessions"][0]
            self.assertIsNone(row["break_minutes"])
            self.assertIsNotNone(row["break_started"])
            self.send("sessions", id=pk, action="finish")
        session = StudySession.objects.get(user=self.user)
        self.assertEqual(session.seconds, 70)
        self.assertIsNone(session.break_started)
        self.assertIsNotNone(session.ended)

    def test_session(self):
        pk = self.send("sessions", action="start", minutes=25, topic_id=self.topic.pk, subtopic_id=self.micro.pk)["id"]
        self.assertEqual(self.dashboard()["sessions"][0]["subtopic_id"], self.micro.pk)
        self.send("sessions", action="start", status=409)
        past = timezone.now() - timedelta(hours=1)
        StudySession.objects.filter(id=pk).update(started=past,running_since=past)
        for _ in range(2):
            self.send("sessions", id=pk, action="finish")
        self.assertEqual(self.dashboard()["seconds"], 1500)
        self.assertEqual(AchievementUnlock.objects.count(), 1)
        self.send("sessions", action="manual", minutes=10, started=past.isoformat(), status=409)
        pk = self.send("sessions", action="start", mode="stopwatch")["id"]
        self.send("sessions", action="pause", id=pk)
        self.send("sessions", action="resume", id=pk)
        self.send("sessions", action="cancel", id=pk)
        self.assertEqual(StudySession.objects.count(), 1)

    def test_coverage(self):
        res = self.client.post("/api/auth/progress/toggle", {"subtopic_id":self.parent.id, "completed":True},
                               content_type="application/json")
        self.assertEqual(res.status_code,200)
        self.assertEqual(len(self.dashboard()["awards"]),2)
        self.assertEqual(self.dashboard()["seconds"],0)

    def test_midnight_split_and_break(self):
        midnight = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        start = midnight - timedelta(days=1, minutes=15)
        self.send("sessions", action="manual", started=start.isoformat(), minutes=31)
        pk = self.send("sessions", action="start", mode="break", minutes=5)["id"]
        past = timezone.now() - timedelta(minutes=5)
        StudySession.objects.filter(pk=pk).update(started=past, running_since=past)
        self.send("sessions", action="finish", id=pk)
        data = self.dashboard()
        self.assertEqual(data["seconds"], 1860)
        self.assertEqual([d["seconds"] for d in data["daily"]], [900, 960])
        self.assertEqual(data["longest"], 2)
        self.assertEqual(data["streak"], 2)

    def test_recommendation_budget(self):
        self.send("profile", goal=60, available=60, focus=25, short=5, long=15)
        self.send("tasks", title="Read", day=self.today, kind="study", minutes=50)
        self.assertEqual(sum(t["minutes"] for t in self.dashboard()["suggestions"]), 10)

    def test_guest_access(self):
        self.client.logout()
        self.assertEqual(self.client.get("/api/study/dashboard").status_code, 401)
        self.assertEqual(self.client.get("/api/questions").status_code, 200)
        self.assertEqual(self.client.get("/api/syllabus/full-tree").status_code, 200)

    def test_automatic_activity_clips_overlaps(self):
        self.send("activity", seconds=15, subtopic_id=self.micro.id)
        self.send("activity", seconds=15, subtopic_id=self.micro.id)
        data = self.dashboard()
        self.assertAlmostEqual(data["seconds"], 15, delta=1)
        self.assertEqual(data["subjects"][str(self.topic.pk)]["seconds"], data["seconds"])
        self.assertEqual(data["sessions"][0]["mode"], "auto")
        self.send("activity", status=422, seconds=500)
        self.client.logout()
        self.send("activity", status=401, seconds=10)

    def test_explicit_timer_suspends_automatic_counting(self):
        session = self.send("sessions", action="start", mode="stopwatch")
        self.assertEqual(self.send("activity", seconds=15)["seconds"], 0)
        self.send("sessions", action="pause", id=session["id"])
        self.assertEqual(self.send("activity", seconds=15)["seconds"], 0)
        self.assertEqual(StudySession.objects.filter(user=self.user).count(), 1)

    def test_revision_intervals_and_subtopic_totals(self):
        q = Question.objects.create(year=2024, exam_type="prelims", paper="prelims_gs",
            question_text="unverified", options={"A":"first","B":"other"}, official_answer="A")
        q.topics.add(self.topic)
        q.subtopics.add(self.parent, self.micro)
        def attempt(choice, age):
            self.send("attempts", question_id=q.pk, choice=choice)
            latest = QuestionAttempt.objects.latest("pk")
            latest.created = timezone.now() - timedelta(days=age)
            latest.save()
        attempt("B", 45)
        attempt("B", 40)
        data = self.dashboard()
        self.assertEqual(data["revision_ids"], [q.pk])
        self.assertEqual(data["repeated_ids"], [q.pk])
        self.assertEqual(data["breakdown"][str(self.parent.pk)]["attempted"], 1)
        attempt("A", 7)
        self.assertEqual(self.dashboard()["revision_ids"], [q.pk])
        attempt("A", 1)
        self.assertEqual(self.dashboard()["revision_ids"], [])
        self.assertEqual(self.dashboard()["breakdown"][str(self.micro.pk)]["recovered"], 1)
        q.pk = None
        q.official_answer = ""
        q.save()
        attempt("B", 45)
        self.assertEqual(self.dashboard()["revision_ids"], [])
