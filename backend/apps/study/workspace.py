"""Read models for the student's day and the selected paper."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Literal, get_args

from django.db.models import Count, F, Q
from django.db.models.functions import Substr
from django.forms.models import model_to_dict
from django.utils import timezone

from apps.accounts.auth import current_student
from apps.accounts.models import UserSubtopicProgress
from apps.agents.models import MainsNote
from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic
from .insights import practice_results, remaining_minutes, split_segments
from .models import (AchievementUnlock, QuestionAttempt, RevisionSheet, Roadmap,
                     StudyProfile, StudySession, StudyTask)

Paper = Literal["prelims_gs", "csat", "essay", "gs1", "gs2", "gs3", "gs4"]
PRELIMS = {"prelims_gs", "csat"}


def roadmap(user):
    plan, _ = Roadmap.objects.get_or_create(user=user, defaults={"initial": lambda: Roadmap.count_notes(user)})
    return dict(start=plan.start, initial=plan.initial, history=plan.history,
                deadline=plan.deadline or max(date(2027, 5, 25), plan.start))


def task_rows(user):
    return list(StudyTask.objects.filter(user=user, dismissed=False).order_by("day", "id").values(
        "id", "day", "title", "kind", "completed", "topic_id", "subtopic_id", "minutes", "suggestion",
        paper=F("topic__paper")))


def midnight(day):
    return timezone.make_aware(datetime.combine(day, time.min))


def session_rows(user):
    return StudySession.objects.filter(user=user, history_hidden=False).order_by("-started").values(
        "id", "started", "ended", "running_since", "seconds", "mode", "target", "topic_id",
        "subtopic_id", "task_id", "break_started", "break_minutes")


def activity_series(user, days):
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    comparison = start - timedelta(days=days)
    daily = defaultdict(lambda: dict(seconds=0, sessions=0, tasks=0))
    sessions = StudySession.objects.filter(user=user, ended__gte=midnight(comparison)).exclude(mode="break")
    for segments in sessions.values_list("segments", flat=True).iterator():
        visited = set()
        for day, seconds in split_segments(segments):
            daily[day]["seconds"] += seconds
            visited.add(day)
        for day in visited:
            daily[day]["sessions"] += 1
    completed = StudyTask.objects.filter(user=user, completed__gte=midnight(start))
    for when in completed.values_list("completed", flat=True):
        daily[timezone.localdate(when)]["tasks"] += 1
    rows = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        item = daily[day]
        rows.append(dict(day=day, seconds=round(item["seconds"]), sessions=item["sessions"], tasks=item["tasks"]))
    previous = sum(round(row["seconds"]) for day, row in daily.items() if comparison <= day < start)
    return dict(days=rows, previous=previous, total=sum(row["seconds"] for row in rows))


def themes_for(paper):
    themes = Subtopic.objects.filter(topic__paper=paper)
    if paper in PRELIMS:
        themes = themes.filter(topic__parent=None, topic__order__gt=0)
    return themes.filter(parent__isnull=paper == "essay")


def paper_summary(user, paper):
    themes = themes_for(paper)
    prep = {pk: (notes, score) for pk, notes, score in UserSubtopicProgress.objects.filter(
        user=user, subtopic__in=themes).values_list("subtopic_id", "notes", "confidence")}
    weights = themes.annotate(weight=Count("questions", filter=Q(questions__paper=paper), distinct=True)).order_by(
        "topic__order", "topic__name", "order", "name", "pk")
    groups = {}
    low, fresh = [], []
    for pk, title, topic_id, subject, count in weights.values_list(
            "id", "name", "topic_id", "topic__name", "weight"):
        notes, score = prep.get(pk, (False, None))
        group = groups.setdefault(topic_id, dict(id=topic_id, name=subject, total=0, prepared=0))
        group["total"] += 1
        if notes:
            group["prepared"] += 1
        item = dict(title=title, topic_id=topic_id, subtopic_id=pk, paper=paper)
        if score is not None and score <= 2:
            low.append(dict(**item, reason=f"Confidence {score}/5", kind="revision", minutes=15))
        if not notes and count:
            fresh.append((count, dict(**item, reason=f"{count} past question" + ("s" if count != 1 else ""),
                                      kind="study", minutes=25)))
    low.sort(key=lambda item: item["reason"])
    fresh.sort(key=lambda pair: -pair[0])
    topics = Question.objects.filter(paper=paper)
    link = "topics__id" if paper in PRELIMS else "subtopics__topic_id"
    counts = dict(topics.order_by().values_list(link).annotate(n=Count("pk", distinct=True)))
    for group in groups.values():
        group["questions"] = counts.get(group["id"], 0)
    scores = [score for _, score in prep.values() if score is not None]
    return dict(subjects=list(groups.values()), total=sum(s["total"] for s in groups.values()),
                prepared=sum(s["prepared"] for s in groups.values()), rated=len(scores),
                confidence=[scores.count(i) for i in range(6)], questions=topics.count(),
                low=low, fresh=[item for _, item in fresh])


def revision_queue(user, paper, summary=None, practice=None):
    if summary is None:
        summary = paper_summary(user, paper)
    if paper in PRELIMS and practice is None:
        practice = practice_results(user, paper)
    today = timezone.localdate()
    sheets = RevisionSheet.objects.filter(user=user, theme__topic__paper=paper, due__lte=today)
    due = [dict(title=s.theme.name, topic_id=s.theme.topic_id, subtopic_id=s.theme_id, paper=paper,
                reason="Revision sheet due", kind="revision", minutes=15, sheet=True)
           for s in sheets.select_related("theme").order_by("due", "id")]
    weak = [dict(title=t["name"], topic_id=t["topic_id"], subtopic_id=t["id"], paper=paper,
                 reason=f'{t["right"]} of {t["scored"]} correct', kind="practice", minutes=20)
            for t in (practice or {}).get("weak_topics", [])]
    seen = set()
    actions = []
    for item in due + weak + summary["low"]:
        if item["subtopic_id"] not in seen:
            seen.add(item["subtopic_id"])
            actions.append(item)
    workload = defaultdict(int)
    dates = StudyTask.objects.filter(user=user, kind="revision", completed=None, dismissed=False,
                                     day__lte=today + timedelta(days=6)).values_list("day", flat=True)
    for day in dates:
        workload[max(day, today)] += 1
    return dict(ids=(practice or {}).get("revision_ids", []), reviews=actions,
                workload=[workload[today + timedelta(days=i)] for i in range(7)])


def overview(user, paper):
    today = timezone.localdate()
    prefs = StudyProfile.objects.filter(user=user).first() or StudyProfile(user=user)
    tasks = task_rows(user)
    pending = [t for t in tasks if not t["completed"]]
    plan = [t for t in pending if t["kind"] == "revision" and t["day"] < today]
    plan.extend(t for t in pending if t["day"] == today)
    active = list(session_rows(user).filter(ended=None))
    summary = paper_summary(user, paper)
    practice = practice_results(user, paper) if paper in PRELIMS else None
    queue = revision_queue(user, paper, summary, practice)
    fresh = summary.pop("fresh")
    summary.pop("low")
    due = len(queue["ids"])
    answers = list((practice or {}).get("attempts", {}).values())
    summary.update(attempted=len(answers), scored=sum(a["correct"] is not None for a in answers),
                   right=sum(a["correct"] is True for a in answers), due=due, reviews=len(queue["reviews"]))
    if active:
        resting = active[0]["break_started"] or active[0]["mode"] == "break"
        action = dict(kind="timer", title="Study break" if resting else "Focus session",
                      reason="Study time paused" if resting else "Session in progress" if active[0]["running_since"] else "Paused", minutes=0,
                      topic_id=active[0]["topic_id"])
    elif plan:
        task = plan[0]
        action = dict(**task, reason="Overdue revision" if task["day"] < today else "On today’s plan")
    elif due:
        action = dict(kind="due", title="Review past questions", topic_id=None, paper=paper,
                      minutes=15, reason=f"{due} due for review")
    else:
        action = next(iter(queue["reviews"] + fresh), None)
    return dict(user_id=user.pk, today=today, server_time=timezone.now(), profile=model_to_dict(
        prefs, exclude=["id", "user"]), configured=bool(prefs.pk), tasks=tasks, sessions=active,
        awards=list(AchievementUnlock.objects.filter(user=user).values("code", "created")),
        roadmap=roadmap(user) if paper == "prelims_gs" else None,
        overview=dict(paper=paper, action=action, **summary))


def weekly_review(user, paper):
    today = timezone.localdate()
    start = today - timedelta(days=today.weekday())
    span = today.weekday() + 1
    previous = start - timedelta(days=7)
    history = activity_series(user, 14)["days"]
    profile = StudyProfile.objects.filter(user=user).first() or StudyProfile()
    summary = paper_summary(user, paper)
    queue = revision_queue(user, paper, summary)
    tasks = list(StudyTask.objects.filter(Q(day=today) | Q(completed=None, dismissed=False), user=user))
    pending = {t.subtopic_id for t in tasks if not t.dismissed or t.suggestion}
    budget = remaining_minutes(profile, tasks, today, history[-1]["seconds"])
    actions = []
    for task in queue["reviews"] + summary["fresh"]:
        key = task["subtopic_id"]
        if budget < 5:
            break
        if key in pending:
            continue
        pending.add(key)
        minutes = min(task["minutes"], budget)
        actions.append(dict(task, suggestion=f"review-{paper}-{key}", day=today, minutes=minutes))
        budget -= minutes
        if len(actions) == 3:
            break

    def period(first):
        end = first + timedelta(days=span)
        rows = [r for r in history if first <= r["day"] < end]
        attempts = QuestionAttempt.objects.filter(user=user, question__paper=paper,
            created__gte=midnight(first), created__lt=midnight(end))
        return dict(seconds=sum(r["seconds"] for r in rows), tasks=sum(r["tasks"] for r in rows),
                    **attempts.aggregate(questions=Count("question", distinct=True),
                                         right=Count("id", filter=Q(correct=True)), scored=Count("correct")))

    return dict(start=start, today=today, goal=profile.goal * 60 * span, current=period(start), previous=period(previous),
                actions=actions, confidence=summary["confidence"], prepared=summary["prepared"], total=summary["total"])


def search(request, q: str):
    term = q.strip()
    if not 2 <= len(term) <= 100:
        return []
    user = current_student(request)
    papers = get_args(Paper)
    visible_topics = SyllabusTopic.objects.filter(paper__in=papers).filter(
        Q(paper__in=PRELIMS, parent=None, order__gt=0) | Q(exam_stage="mains"))
    topics = visible_topics.filter(name__icontains=term)[:5]
    themes = Subtopic.objects.filter(name__icontains=term, topic__in=visible_topics).select_related("topic")
    questions = Question.objects.filter(paper__in=papers, question_text__icontains=term).annotate(
        snippet=Substr("question_text", 1, 115)).values("id", "paper", "snippet", "year")[:8]
    results = [dict(kind="Subject", title=t.name, paper=t.paper, topic_id=t.pk) for t in topics]
    results.extend(dict(kind="Theme", title=t.name, paper=t.topic.paper, topic_id=t.topic_id, subtopic_id=t.pk)
                   for t in themes.filter(Q(topic__paper__in=PRELIMS) | Q(parent__isnull=False) | Q(topic__paper="essay"))[:6])
    results.extend(dict(kind="Question", title=f'{t["year"]} · {t["snippet"]}', paper=t["paper"], question_id=t["id"])
                   for t in questions)
    if user:
        mains = MainsNote.objects.filter(user=user).values("theme_id")
        results.extend(dict(kind="Notes", title=t.name, paper=t.topic.paper, topic_id=t.topic_id, subtopic_id=t.pk)
                       for t in themes.filter(Q(pk__in=mains) | Q(ai_note__isnull=False))[:5])
        results.extend(dict(kind="Notes", title=t.name, paper=t.paper, topic_id=t.pk)
                       for t in visible_topics.filter(name__icontains=term, paper__in=PRELIMS,
                                                      ai_note__isnull=False)[:3])
    return results
