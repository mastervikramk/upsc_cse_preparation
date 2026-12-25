from collections import defaultdict
from datetime import datetime, timedelta, time

from django.db.models import Count
from django.utils import timezone

from apps.accounts.models import UserSubtopicProgress
from apps.questions.models import Question
from apps.syllabus.models import Subtopic
from .models import AchievementUnlock, DailyActivity, QuestionAttempt, StudySession, StudyTask


def split_segments(segments):
    for start, end in segments:
        cursor = timezone.localtime(datetime.fromisoformat(start))
        stop = datetime.fromisoformat(end)
        while cursor < stop:
            boundary = datetime.combine(cursor.date() + timedelta(days=1), time.min, cursor.tzinfo)
            until = min(stop, boundary)
            yield cursor.date(), (until - cursor).total_seconds()
            cursor = timezone.localtime(until)


def practice_themes(paper):
    themes = Subtopic.objects.filter(parent__isnull=False).exclude(topic__exam_stage="mains")
    # Older GS taxonomies predate the paper field.
    return themes.filter(topic__paper__in=[paper, ""] if paper == "prelims_gs" else [paper])


def practice_results(user, paper):
    today = timezone.localdate()
    days = defaultdict(lambda: dict(seconds=0, questions=set(), revisions=0, scored=0, right=0, tasks=0, sessions=0))
    subjects = defaultdict(lambda: dict(seconds=0, scored=0, right=0, missed=[], attempted=0))
    latest = {}
    wrong = defaultdict(int)
    consecutive = defaultdict(int)
    attempts = QuestionAttempt.objects.filter(user=user, question__paper=paper)
    for a in attempts.order_by("id"):
        day = days[timezone.localdate(a.created)]
        day["questions"].add(a.question_id)
        if a.correct is not None:
            day["scored"] += 1
            day["right"] += int(a.correct)
            wrong[a.question_id] += int(not a.correct)
            consecutive[a.question_id] = consecutive[a.question_id] + 1 if a.correct else 0
        latest[a.question_id] = a
    # Fetch only tag IDs, never load question text or embeddings for analytics.
    micro_stats = defaultdict(lambda: dict(scored=0, right=0, attempted=0, last="", due=0, repeated=0, recovered=0))
    attempted = Question.objects.filter(pk__in=latest.keys())
    due = {}
    for qid, answer in latest.items():
        if answer.correct is None:
            continue
        interval = 1 if not answer.correct else (30 if consecutive[qid] >= 2 else 7)
        revisit = timezone.localdate(answer.created) + timedelta(days=interval)
        if revisit <= today:
            due[qid] = (answer.correct, -wrong[qid], revisit)
    for qid, tid in attempted.values_list("id", "topics__id"):
        if tid is None:
            continue
        info = subjects[tid]
        info["attempted"] += 1
        if latest[qid].correct is not None:
            info["scored"] += 1
            info["right"] += int(latest[qid].correct)
            if not latest[qid].correct:
                info["missed"].append(qid)
    # A question can carry both a group and its child tag. Count each level once.
    tags = attempted.values_list("id", "subtopics__id", "subtopics__parent_id")
    pairs = {(qid, key) for qid, sid, parent in tags for key in (sid, parent) if key}
    for qid, sid in pairs:
        stats = micro_stats[sid]
        stats["attempted"] += 1
        stats["last"] = max(stats["last"], timezone.localdate(latest[qid].created).isoformat())
        stats["due"] += int(qid in due)
        stats["repeated"] += int(wrong[qid] >= 2 and latest[qid].correct is False)
        stats["recovered"] += int(wrong[qid] > 0 and latest[qid].correct is True)
        if latest[qid].correct is not None:
            stats["scored"] += 1
            stats["right"] += int(latest[qid].correct)
    weak = [sid for sid, s in micro_stats.items() if s["scored"] >= 5 and s["right"] / s["scored"] < .6]
    weak_topics = sorted([
        dict(id=s.id, name=s.name, topic_id=s.topic_id, **micro_stats[s.id])
        for s in Subtopic.objects.filter(pk__in=weak, parent__isnull=False)
    ], key=lambda s: s["right"] / s["scored"])
    return dict(
        days=days, subjects=subjects, breakdown=dict(micro_stats), weak_topics=weak_topics,
        revision_ids=sorted(due, key=lambda qid: due[qid]),
        repeated_ids=[qid for qid, count in wrong.items() if count >= 2 and latest[qid].correct is False],
        bank_size=Question.objects.filter(exam_type="prelims", paper=paper).count(),
        attempts={k: dict(choice=v.choice, correct=v.correct) for k, v in latest.items()},
    )


def analyse(user, save=False, paper="prelims_gs"):
    today = timezone.localdate()
    practice = practice_results(user, paper)
    days = practice.pop("days")
    subjects = practice.pop("subjects")
    latest = practice["attempts"]
    for task in StudyTask.objects.filter(user=user, completed__isnull=False):
        day = days[timezone.localdate(task.completed)]
        day["tasks"] += 1
        day["revisions"] += int(task.kind == "revision" and task.day <= timezone.localdate(task.completed))
    sessions = StudySession.objects.filter(user=user, ended__isnull=False).exclude(mode="break")
    for s in sessions:
        days[timezone.localdate(s.ended)]["sessions"] += 1
        for date, seconds in split_segments(s.segments):
            days[date]["seconds"] += seconds
        if s.topic_id:
            subjects[s.topic_id]["seconds"] += s.seconds
    streak = longest = total = revisions = 0
    previous = None
    daily = []
    for date, entry in sorted(days.items()):
        entry["questions"] = len(entry["questions"])
        entry["seconds"] = round(entry["seconds"])
        total += entry["seconds"]
        revisions += entry["revisions"]
        qualifies = entry["seconds"] >= 900 or entry["questions"] >= 10 or entry["revisions"] > 0
        if qualifies:
            streak = streak + 1 if previous == date - timedelta(days=1) else 1
            longest = max(longest, streak)
            previous = date
        daily.append(dict(day=date.isoformat(), qualified=qualifies, **entry))
    if not previous or previous < today - timedelta(days=1):
        streak = 0
    done = set(UserSubtopicProgress.completed(user).values_list("subtopic_id", flat=True))
    groups = defaultdict(set)
    for tid, sid in practice_themes(paper).values_list("topic_id", "id"):
        groups[tid].add(sid)
    earned = {
        "first": total > 0, "hour": total >= 3600, "explorer": len(latest) >= 50,
        "week": longest >= 7, "revision": revisions >= 25, "deep": total >= 90000,
        "subject": any(ids <= done for ids in groups.values()), "month": longest >= 30,
        "century": total >= 360000, "complete": bool(groups) and all(ids <= done for ids in groups.values()),
    }
    if save:
        if daily:
            DailyActivity.objects.bulk_create([
                DailyActivity(user=user, **{k: item[k] for k in ("day", "seconds", "questions", "revisions")})
                for item in daily
            ], update_conflicts=True, unique_fields=["user", "day"], update_fields=["seconds", "questions", "revisions"])
        AchievementUnlock.objects.bulk_create(
            [AchievementUnlock(user=user, code=k) for k, v in earned.items() if v], ignore_conflicts=True)
    return dict(
        **practice, today=today.isoformat(), daily=daily, subjects=dict(subjects), streak=streak, longest=longest,
        seconds=total,
        awards=list(AchievementUnlock.objects.filter(user=user).order_by("id").values("code", "created")),
    )


def remaining_minutes(profile, tasks, today, seconds):
    planned = [t for t in tasks if t.day == today and not t.dismissed]
    pending = sum(t.minutes for t in planned if not t.completed)
    completed = sum(t.minutes for t in planned if t.completed)
    return max(0, profile.available - pending - max(completed, (seconds + 59) // 60))


def suggestions(user, insights, profile, tasks, paper="prelims_gs"):
    today = timezone.localdate()
    spent = next((d["seconds"] for d in insights["daily"] if d["day"] == today.isoformat()), 0)
    budget = remaining_minutes(profile, tasks, today, spent)
    blocked = {t.suggestion for t in tasks if t.day == today}
    done = UserSubtopicProgress.completed(user).values_list("subtopic_id", flat=True)
    candidates = []
    for t in tasks:
        if not t.completed and not t.dismissed and t.kind == "revision" and t.day < today:
            candidates.append((t.topic_id, t.subtopic_id, t.title, "Overdue revision", "revision", t.id, t.minutes))
    stats = insights["subjects"]
    for key, info in sorted(stats.items(), key=lambda pair: -len(pair[1]["missed"])):
        if info["missed"]:
            candidates.append((key, None, "Retry missed questions", f'{len(info["missed"])} to revisit', "retry", None, 15))
    for micro in insights["weak_topics"]:
        candidates.append((micro["topic_id"], micro["id"], micro["name"],
                           f'{micro["right"]} of {micro["scored"]} correct', "practice", None, 20))
    for key, info in stats.items():
        if any(m["topic_id"] == key for m in insights["weak_topics"]):
            continue
        if info["scored"] >= 5 and info["right"] / info["scored"] < .6:
            candidates.append((key, None, "Strengthen a weak area", "Below 60% estimated accuracy", "practice", None, 20))
    scheduled = [t.subtopic_id for t in tasks if not t.dismissed and t.day >= today and t.subtopic_id]
    unfinished = practice_themes(paper).exclude(pk__in=done).exclude(pk__in=scheduled).annotate(
        weight=Count("questions")).order_by("-weight", "id")
    for micro in unfinished:
        candidates.append((micro.topic_id, micro.id, micro.name, f"{micro.weight} past questions", "study", None, 25))
    result = []
    seen = set()
    for topic, sub, title, reason, kind, task_id, length in candidates:
        key = f"{kind}-{topic}-{sub}-{task_id}"
        if budget < 5 or len(result) >= 6:
            break
        if key in blocked or (topic in seen and kind == "study"):
            continue
        seen.add(topic)
        minutes = min(budget, length)
        result.append(dict(topic_id=topic, subtopic_id=sub, title=title, reason=reason, kind=kind,
                           suggestion=key, day=today.isoformat(), minutes=minutes, id=task_id))
        budget -= minutes
    return result
