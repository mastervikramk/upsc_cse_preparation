from typing import Literal

from django.db.models import Count, F, Max, Min, Q
from django.shortcuts import get_object_or_404
from ninja import Router, Schema

from apps.questions.models import Question
from .models import Subtopic, SyllabusTopic

router = Router()


class ExamCount(Schema):
    year: int
    group: int
    count: int


@router.get("/prelims-counts", response=list[ExamCount])
def prelims_counts(request, paper: Literal["prelims_gs", "csat"] = "prelims_gs"):
    # Each question links to a group and its microtheme. Use only the latter.
    return (
        Question.objects.filter(
            exam_type="prelims", paper=paper, subtopics__parent__isnull=False,
        )
        .values("year", group=F("subtopics__parent_id"))
        .annotate(count=Count("pk", distinct=True))
        .order_by("year", "group")
    )


class TopicNodeOut(Schema):
    id: int
    name: str
    slug: str
    exam_stage: str
    paper: str
    question_count: int
    min_year: int | None
    max_year: int | None
    children: list["TopicNodeOut"] = []


class TopicSummaryRow(Schema):
    id: int
    name: str
    slug: str
    total_questions: int
    overall_pct: float
    since_2011_avg: int
    since_2011_pct: float
    last_3y_avg: int
    last_3y_pct: float


class MicrothemeOut(Schema):
    id: int
    name: str
    slug: str
    question_count: int
    overall_pct: float
    last_3y_pct: float


class SubtopicGroupOut(Schema):
    id: int
    name: str
    slug: str
    question_count: int
    overall_pct: float
    last_3y_pct: float
    children: list[MicrothemeOut] = []


class FullTopicTreeOut(Schema):
    prelims_total: int
    id: int
    name: str
    slug: str
    question_count: int
    subtopics: list[SubtopicGroupOut] = []


@router.get("/topics", response=list[TopicNodeOut])
def list_topics(request):
    topics = SyllabusTopic.objects.filter(
        Q(parent__isnull=False) | Q(paper="prelims_gs", order__gt=0)
    ).annotate(
        direct_count=Count("questions", distinct=True),
        min_year=Min("questions__year"),
        max_year=Max("questions__year"),
    ).order_by("order", "name")

    nodes = {}
    for t in topics:
        nodes[t.id] = {
            "id": t.id,
            "name": t.name,
            "slug": t.slug,
            "exam_stage": t.exam_stage,
            "paper": t.paper,
            "question_count": t.direct_count,
            "min_year": t.min_year,
            "max_year": t.max_year,
            "parent_id": t.parent_id,
            "children": [],
        }

    roots = []
    for node in nodes.values():
        parent_id = node.pop("parent_id")
        if parent_id and parent_id in nodes:
            nodes[parent_id]["children"].append(node)
        elif parent_id is None:
            roots.append(node)

    return roots


@router.get("/topics/{topic_id}/subtopics", response=list[SubtopicGroupOut])
def list_topic_subtopics(request, topic_id: int):
    topic = get_object_or_404(SyllabusTopic, id=topic_id)
    total_all = max(1, topic.questions.count())
    total_3y = max(1, topic.questions.filter(year__gte=2024).count())

    rows = (
        Subtopic.objects.filter(topic=topic)
        .annotate(
            q_count=Count("questions", distinct=True),
            q_3y=Count("questions", filter=Q(questions__year__gte=2024), distinct=True),
        )
        .order_by("order", "name")
    )

    groups = {}
    ordered_groups = []
    for s in rows:
        if s.parent_id is None:
            grp = {
                "id": s.id,
                "name": s.name,
                "slug": s.slug,
                "question_count": s.q_count,
                "overall_pct": round((s.q_count / total_all) * 100, 1),
                "last_3y_pct": round((s.q_3y / total_3y) * 100, 1),
                "children": [],
            }
            groups[s.id] = grp
            ordered_groups.append(grp)

    for s in rows:
        if s.parent_id and s.parent_id in groups:
            groups[s.parent_id]["children"].append(
                {
                    "id": s.id,
                    "name": s.name,
                    "slug": s.slug,
                    "question_count": s.q_count,
                    "overall_pct": round((s.q_count / total_all) * 100, 1),
                    "last_3y_pct": round((s.q_3y / total_3y) * 100, 1),
                }
            )

    return ordered_groups


@router.get("/full-tree", response=list[FullTopicTreeOut])
def full_syllabus_tree(request, paper: Literal["prelims_gs", "csat"] = "prelims_gs"):
    total = Question.objects.filter(exam_type="prelims", paper=paper).count()
    gs = Q(questions__exam_type="prelims", questions__paper=paper)
    roots = list(
        SyllabusTopic.objects.filter(parent__isnull=True, paper=paper, order__gt=0)
        .annotate(q_count=Count("questions", filter=gs, distinct=True))
        .order_by("order", "name")
    )
    all_subs = list(
        Subtopic.objects.filter(topic__paper=paper)
        .annotate(
            q_count=Count("questions", filter=gs, distinct=True),
            q_3y=Count("questions", filter=Q(questions__year__gte=2024), distinct=True),
        )
        .order_by("order", "name")
    )

    topic_totals = {t.id: max(1, t.q_count) for t in roots}
    groups_by_topic: dict[int, list[dict]] = {t.id: [] for t in roots}
    group_map: dict[int, dict] = {}

    for s in all_subs:
        if s.parent_id is None and s.topic_id in groups_by_topic:
            t_total = topic_totals[s.topic_id]
            grp = {
                "id": s.id,
                "name": s.name,
                "slug": s.slug,
                "question_count": s.q_count,
                "overall_pct": round((s.q_count / t_total) * 100, 1),
                "last_3y_pct": 0.0,
                "children": [],
            }
            group_map[s.id] = grp
            groups_by_topic[s.topic_id].append(grp)

    for s in all_subs:
        if s.parent_id and s.parent_id in group_map:
            t_total = topic_totals.get(s.topic_id, 1)
            group_map[s.parent_id]["children"].append(
                {
                    "id": s.id,
                    "name": s.name,
                    "slug": s.slug,
                    "question_count": s.q_count,
                    "overall_pct": round((s.q_count / t_total) * 100, 1),
                    "last_3y_pct": 0.0,
                }
            )

    return [
        {
            "id": t.id,
            "name": t.name,
            "slug": t.slug,
            "question_count": t.q_count,
            "prelims_total": total,
            "subtopics": groups_by_topic[t.id],
        }
        for t in roots
    ]


@router.get("/summary", response=list[TopicSummaryRow])
def topic_summary(request):
    prelims = Question.objects.filter(exam_type=Question.ExamType.PRELIMS, paper="prelims_gs")
    total_all = max(1, prelims.count())
    total_since_2011 = max(1, prelims.filter(year__gte=2011).count())
    total_3y = max(1, prelims.filter(year__gte=2024).count())

    roots = SyllabusTopic.objects.filter(
        parent__isnull=True,
        paper="prelims_gs",
        order__gt=0,
    ).annotate(
        total_questions=Count("questions", filter=Q(questions__exam_type="prelims"), distinct=True),
        since_2011_count=Count(
            "questions",
            filter=Q(questions__exam_type="prelims", questions__year__gte=2011),
            distinct=True,
        ),
        last_3y_count=Count(
            "questions",
            filter=Q(questions__exam_type="prelims", questions__year__gte=2024),
            distinct=True,
        ),
    ).order_by("order", "name")

    years_since_2011 = 16
    years_last_3y = 3

    return [
        {
            "id": t.id,
            "name": t.name,
            "slug": t.slug,
            "total_questions": t.total_questions,
            "overall_pct": round((t.total_questions / total_all) * 100, 1),
            "since_2011_avg": round(t.since_2011_count / years_since_2011),
            "since_2011_pct": round((t.since_2011_count / total_since_2011) * 100, 1),
            "last_3y_avg": round(t.last_3y_count / years_last_3y),
            "last_3y_pct": round((t.last_3y_count / total_3y) * 100, 1),
        }
        for t in roots
    ]
