import json
from datetime import date, datetime, timedelta
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Q
from .models import RevisionSheet
from typing import Literal

from django.db import IntegrityError, transaction
from django.forms.models import model_to_dict
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Router, Schema
from ninja.errors import HttpError
from pydantic import Field

from apps.accounts.auth import StudentAuth
from apps.questions.models import Question
from apps.syllabus.models import SyllabusTopic, Subtopic
from .insights import analyse, suggestions
from . import workspace
from .models import (Roadmap, StudyProfile, StudySession, StudyTask, RevisionSchedule,
                     QuestionAttempt, QuestionBookmark, AchievementUnlock)

router = Router(auth=StudentAuth())


def sheet_themes():
    return Subtopic.objects.filter(
        Q(topic__paper="prelims_gs", topic__parent=None, topic__order__gt=0, parent__isnull=False)
        | Q(topic__paper__in=["gs1", "gs2", "gs3", "gs4"], parent__isnull=False)
        | Q(topic__paper="essay", parent=None)
    )


@router.get("/overlap")
def overlap(request):
    mapping = json.loads((settings.BASE_DIR.parent / "data/json/study_overlap.json").read_text("utf8"))
    themes = list(sheet_themes().select_related("topic", "parent"))
    lookup = {t.slug: t.id for t in themes}
    return dict(today=timezone.localdate(), themes=[
        dict(id=t.id, name=t.name, subject=t.topic.name, topic=t.topic_id, group=t.parent.name if t.parent else "",
             paper=t.topic.paper, links=[lookup[k] for k in mapping.get(t.slug, []) if k in lookup])
        for t in themes
    ], sheets=list(RevisionSheet.objects.filter(user=request.auth).values(
        "theme_id", "reference", "reviews", "due", "last_review")))


class SheetChange(Schema):
    reference: str | None = Field(default=None, max_length=80)
    recall: Literal["again", "good"] | None = None


@router.post("/overlap/{pk}")
@transaction.atomic
def update_sheet(request, pk: int, payload: SheetChange):
    theme = get_object_or_404(sheet_themes(), pk=pk)
    today = timezone.localdate()
    key = dict(user=request.auth, theme=theme)
    if payload.recall:
        sheet = get_object_or_404(RevisionSheet.objects.select_for_update(), **key)
        if sheet.last_review != today:
            sheet.reviews += 1
            gap = [3, 7, 14, 30][min(sheet.reviews - 1, 3)] if payload.recall == "good" else 1
            sheet.due = today + timedelta(days=gap)
            sheet.last_review = today
            sheet.save()
    elif payload.reference and payload.reference.strip():
        sheet, _ = RevisionSheet.objects.get_or_create(**key, defaults=dict(due=today + timedelta(days=1)))
        sheet.reference = payload.reference.strip()
        sheet.save()
    else:
        raise HttpError(400, "Enter a sheet reference.")
    return RevisionSheet.objects.values("theme_id", "reference", "reviews", "due", "last_review").get(**key)


class Preferences(Schema):
    goal: int = Field(ge=1, le=1440)
    available: int = Field(ge=5, le=1440)
    focus: int = Field(ge=1, le=180)
    short: int = Field(ge=1, le=60)
    long: int = Field(ge=1, le=60)


class TaskIn(Schema):
    id: int | None = None
    title: str = Field(min_length=1, max_length=200)
    day: date
    minutes: int = Field(ge=1, le=1440)
    kind: Literal["study", "revision", "practice", "retry"]
    topic_id: int | None = None
    subtopic_id: int | None = None
    suggestion: str = Field(default="", max_length=100)
    dismissed: bool = False


class SessionIn(Schema):
    action: Literal["start", "pause", "resume", "finish", "cancel", "manual", "take_break", "expire"]
    break_minutes: int | None = Field(default=None, ge=1, le=1440)
    id: int | None = None
    mode: Literal["focus", "stopwatch", "break"] = "focus"
    subtopic_id: int | None = None
    topic_id: int | None = None
    task_id: int | None = None
    started: datetime | None = None
    minutes: int = Field(default=25, ge=1, le=1440)


class Answer(Schema):
    question_id: int
    choice: str


class Bookmark(Schema):
    question_id: int
    saved: bool


def profile(user):
    return StudyProfile.objects.filter(user=user).first() or StudyProfile(user=user)


def task_list(user):
    return StudyTask.objects.filter(user=user).order_by("day", "id")


class Deadline(Schema):
    deadline: date


@router.post("/deadline")
@transaction.atomic
def set_deadline(request, payload: Deadline):
    if payload.deadline < timezone.localdate():
        raise HttpError(400, "Choose today or a later date.")
    plan = Roadmap.for_user(request.auth)
    plan.deadline = payload.deadline
    plan.save(update_fields=["deadline"])
    return {"ok": True}


@router.get("/dashboard")
def dashboard(request, csat: bool = False):
    paper = "csat" if csat else "prelims_gs"
    user = request.auth
    data = analyse(user, paper=paper)
    prefs = profile(user)
    tasks = list(task_list(user))
    roadmap = workspace.roadmap(user)
    return dict(**data, roadmap=roadmap, user_id=user.pk, profile=model_to_dict(prefs, exclude=["id", "user"]), configured=bool(prefs.pk),
                tasks=workspace.task_rows(user),
                sessions=list(workspace.session_rows(user)), server_time=timezone.now(),
                bookmarks=list(QuestionBookmark.objects.filter(user=user, question__paper=paper).values_list("question_id", flat=True)),
                mains_bookmarks=list(QuestionBookmark.objects.filter(user=user, question__exam_type="mains").values_list("question_id", flat=True)),
                suggestions=suggestions(user, data, prefs, tasks, paper=paper))


@router.get("/overview")
def overview(request, paper: workspace.Paper = "prelims_gs"):
    return workspace.overview(request.auth, paper)


@router.get("/activity-series")
def activity_series(request, days: int = 7):
    if days not in (7, 30, 90):
        raise HttpError(400, "Choose 7, 30 or 90 days.")
    return workspace.activity_series(request.auth, days)


@router.get("/weekly-review")
def weekly_review(request, paper: workspace.Paper = "prelims_gs"):
    return workspace.weekly_review(request.auth, paper)


@router.get("/revision-queue")
def revision_queue(request, paper: workspace.Paper = "prelims_gs"):
    return workspace.revision_queue(request.auth, paper)


class ActivityIn(Schema):
    seconds: int = Field(ge=1, le=60)
    topic_id: int | None = None
    subtopic_id: int | None = None


@router.post("/activity")
@transaction.atomic
def activity(request, payload: ActivityIn):
    """Record a short, closed interval, clipping overlap from other tabs."""
    user = request.auth
    if payload.subtopic_id:
        sub = get_object_or_404(Subtopic, pk=payload.subtopic_id)
        if payload.topic_id and sub.topic_id != payload.topic_id:
            raise HttpError(400, "Subject and subtopic do not match.")
        payload.topic_id = sub.topic_id
    elif payload.topic_id:
        get_object_or_404(SyllabusTopic, pk=payload.topic_id)
    get_user_model().objects.select_for_update().get(pk=user.pk)
    # Explicit sessions, including paused sessions and breaks, own the clock.
    if StudySession.objects.filter(user=user, ended=None).exists():
        return {"seconds": 0}
    end = timezone.now()
    start = end - timedelta(seconds=payload.seconds)
    last = StudySession.objects.filter(user=user, ended__isnull=False).order_by("-ended").first()
    if last:
        start = max(start, last.ended)
    if (end - start).total_seconds() < 0.5:
        return {"seconds": 0}
    if (last and not last.history_hidden and last.mode == "auto" and last.topic_id == payload.topic_id
            and last.subtopic_id == payload.subtopic_id and start - last.ended < timedelta(seconds=3)
            and timezone.localdate(end) == timezone.localdate(last.started)):
        session = last
    else:
        session = StudySession(user=user, started=start, mode="auto",
                               topic_id=payload.topic_id, subtopic_id=payload.subtopic_id)
    session.segments.append([start.isoformat(), end.isoformat()])
    session.ended = end
    session.seconds = round(sum((datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds()
                                for a, b in session.segments))
    session.save()
    return {"seconds": session.seconds}


@router.get("/profile")
def get_profile(request):
    return model_to_dict(profile(request.auth), exclude=["id", "user"])


@router.post("/profile")
def set_profile(request, payload: Preferences):
    StudyProfile.objects.update_or_create(user=request.auth, defaults=payload.dict())
    return {"ok": True}


@router.get("/analytics")
def analytics(request):
    return analyse(request.auth)


@router.get("/recommendations")
def recommendations(request):
    user = request.auth
    return suggestions(user, analyse(user), profile(user), list(task_list(user)))


@router.get("/achievements")
def achievements(request):
    return list(AchievementUnlock.objects.filter(user=request.auth).values("code", "created"))


@router.get("/tasks")
def tasks(request):
    return list(task_list(request.auth).filter(dismissed=False).values())


@router.get("/revisions")
def revisions(request):
    return list(task_list(request.auth).filter(kind="revision", dismissed=False).values())


@router.post("/tasks")
@transaction.atomic
def save_task(request, payload: TaskIn):
    user = request.auth
    if not payload.title.strip():
        raise HttpError(400, "Add a task title.")
    if payload.topic_id:
        get_object_or_404(SyllabusTopic, id=payload.topic_id)
    if payload.subtopic_id:
        get_object_or_404(Subtopic, id=payload.subtopic_id, topic_id=payload.topic_id)
    task = get_object_or_404(StudyTask, user=user, id=payload.id) if payload.id else StudyTask(user=user)
    if task.completed:
        raise HttpError(409, "Completed tasks are saved in your history.")
    if not task.pk and payload.suggestion and task_list(user).filter(day=payload.day, suggestion=payload.suggestion).exists():
        return {"ok": True}
    for key, value in payload.dict(exclude={"id"}).items():
        setattr(task, key, value)
    task.save()
    return {"id": task.pk}


@router.post("/tasks/{task_id}/complete")
@transaction.atomic
def complete(request, task_id: int):
    user = request.auth
    task = get_object_or_404(StudyTask, pk=task_id, user=user, dismissed=False)
    if task.completed:
        return {"ok": True}
    task.completed = timezone.now()
    task.save(update_fields=["completed"])
    if task.kind == "study" and task.topic_id:
        for offset in (1, 3, 7, 14, 30):
            review = StudyTask.objects.create(user=user, topic_id=task.topic_id, subtopic_id=task.subtopic_id,
                day=timezone.localdate() + timedelta(days=offset), title=f"Review {task.title}"[:200],
                minutes=min(15, task.minutes), kind="revision")
            RevisionSchedule.objects.create(user=user, task=review, source=task, interval=offset)
    analyse(user, save=True)
    return {"ok": True}


@router.get("/attempts")
def attempts(request):
    return list(QuestionAttempt.objects.filter(user=request.auth).values())


@router.post("/attempts")
@transaction.atomic
def answer(request, payload: Answer):
    q = get_object_or_404(Question, id=payload.question_id)
    if payload.choice not in (q.options or {}):
        raise HttpError(400, "Select an available answer.")
    score = payload.choice == q.official_answer if q.official_answer in q.options else None
    QuestionAttempt.objects.create(user=request.auth, question=q, choice=payload.choice, correct=score)
    from apps.accounts.models import UserSubtopicProgress
    for sid in q.subtopics.filter(parent__isnull=False).values_list("pk", flat=True):
        UserSubtopicProgress.objects.update_or_create(
            user=request.auth, subtopic_id=sid, defaults={"practised": True}
        )
    analyse(request.auth, save=True)
    return {"correct": score}


@router.get("/bookmarks")
def bookmarks(request):
    return list(QuestionBookmark.objects.filter(user=request.auth).values_list("question_id", flat=True))


@router.post("/bookmarks")
def bookmark(request, payload: Bookmark):
    q = get_object_or_404(Question, id=payload.question_id)
    if payload.saved:
        QuestionBookmark.objects.get_or_create(question=q, user=request.auth)
    else:
        QuestionBookmark.objects.filter(question=q, user=request.auth).delete()
    return {"ok": True}


@router.get("/sessions")
def get_sessions(request):
    return list(workspace.session_rows(request.auth))


@router.post("/sessions/clear")
def clear_history(request):
    hidden = StudySession.objects.filter(
        user=request.auth, ended__isnull=False, history_hidden=False
    ).update(history_hidden=True)
    return {"hidden": hidden}


@router.post("/sessions")
@transaction.atomic
def change_session(request, payload: SessionIn):
    user = request.auth
    get_user_model().objects.select_for_update().get(pk=user.pk)
    now = timezone.now()
    action = payload.action
    owned = StudySession.objects.filter(user=user)
    if action in ("manual", "start"):
        if payload.topic_id:
            get_object_or_404(SyllabusTopic, id=payload.topic_id)
        if payload.task_id:
            task = get_object_or_404(StudyTask, user=user, pk=payload.task_id)
            payload.topic_id = task.topic_id
            payload.subtopic_id = task.subtopic_id
        if payload.subtopic_id:
            get_object_or_404(Subtopic, pk=payload.subtopic_id, topic_id=payload.topic_id)
        if owned.filter(ended=None).exists():
            raise HttpError(409, "Finish the active timer first.")
        s = StudySession(user=user, mode=payload.mode, started=now, running_since=now,
                         task_id=payload.task_id, topic_id=payload.topic_id, subtopic_id=payload.subtopic_id)
        if action == "manual":
            if not payload.started or timezone.is_naive(payload.started):
                raise HttpError(400, "Choose a start time.")
            s.started = payload.started
            s.seconds = payload.minutes * 60
            s.ended = s.started + timedelta(seconds=s.seconds)
            if s.ended > now or owned.filter(started__lt=s.ended, ended__gt=s.started).exists():
                raise HttpError(409, "Choose past study time that does not overlap another session.")
            s.mode = "manual"
            s.running_since = None
            s.segments = [[s.started.isoformat(), s.ended.isoformat()]]
        elif s.mode != "stopwatch":
            s.target = payload.minutes * 60
    else:
        s = get_object_or_404(owned, pk=payload.id)
        if s.ended:
            return {"id": s.id}
        if action == "cancel":
            s.delete()
            return {"ok": True}
        # A background tab can wake after another tab has paused or resumed the session.
        if action == "expire" and (not s.running_since or not s.target or
                                   now < s.running_since + timedelta(seconds=s.target - s.seconds)):
            return {"id": s.pk, "seconds": s.seconds}
        if action == "take_break" and s.mode not in ("focus", "stopwatch"):
            raise HttpError(400, "Only study sessions can take a break.")
        if action == "resume":
            if not s.running_since:
                s.running_since = now
                s.break_started = s.break_minutes = None
        else:
            end = now
            if s.running_since:
                if s.target:
                    end = min(now, s.running_since + timedelta(seconds=s.target - s.seconds))
                s.segments.append([s.running_since.isoformat(), end.isoformat()])
                s.seconds = int(sum((datetime.fromisoformat(b)-datetime.fromisoformat(a)).total_seconds()
                                    for a, b in s.segments))
                s.running_since = None
            if action == "finish" or (s.target and s.seconds >= s.target):
                s.ended = end
                s.break_started = s.break_minutes = None
            elif action == "take_break" and not s.break_started:
                s.break_started = now
                s.break_minutes = payload.break_minutes
    try:
        s.save()
    except IntegrityError:
        raise HttpError(409, "Another timer is active.")
    if s.ended:
        analyse(user, save=True)
    return {"id": s.pk, "seconds": s.seconds, "ended": s.ended}
