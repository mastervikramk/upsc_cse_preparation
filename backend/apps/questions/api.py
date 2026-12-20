from django.db.models import Q
from django.shortcuts import get_object_or_404
from ninja import Query, Router, Schema

from apps.syllabus.models import Subtopic, SyllabusTopic
from .models import Question
from .csat_pages import PAGES

router = Router()


class TopicTagOut(Schema):
    id: int
    name: str
    slug: str


class SubtopicTagOut(Schema):
    id: int
    name: str
    slug: str
    parent_id: int | None


class QuestionOut(Schema):
    is_verified: bool
    id: int
    year: int
    exam_type: str
    paper: str
    paper_label: str
    question_number: int | None
    question_text: str
    options: dict[str, str] | None
    official_answer: str
    marks: int | None
    scan_pages: list[int]
    source_pdf_url: str
    topics: list[TopicTagOut]
    subtopics: list[SubtopicTagOut]


class QuestionListOut(Schema):
    items: list[QuestionOut]
    total: int
    page: int
    page_size: int


class QuestionFilters(Schema):
    ids: str | None = None
    exam_type: str | None = None
    paper: str | None = None
    year: int | None = None
    year_from: int | None = None
    year_to: int | None = None
    topic_id: int | None = None
    subtopic_id: int | None = None
    q: str | None = None
    sort: str = "desc"
    page: int = 1
    page_size: int = 50


def _serialize_question(q: Question) -> dict:
    subtopics = sorted(q.subtopics.all(), key=lambda s: (0 if s.parent_id is None else 1, s.order))
    return {
        "id": q.id,
        "year": q.year,
        "exam_type": q.exam_type,
        "paper": q.paper,
        "paper_label": q.get_paper_display(),
        "question_number": q.question_number,
        "question_text": q.question_text,
        "options": q.options,
        "official_answer": q.official_answer,
        "is_verified": q.is_verified,
        "marks": q.marks,
        "scan_pages": PAGES.get((q.year, q.question_number), []) if q.paper == "csat" else [],
        "source_pdf_url": q.source_pdf_url,
        "topics": [{"id": t.id, "name": t.name, "slug": t.slug} for t in q.topics.all()],
        "subtopics": [
            {"id": s.id, "name": s.name, "slug": s.slug, "parent_id": s.parent_id}
            for s in subtopics
        ],
    }


@router.get("", response=QuestionListOut)
def list_questions(request, filters: Query[QuestionFilters]):
    qs = Question.objects.prefetch_related("topics", "subtopics").filter(
        exam_type=filters.exam_type or Question.ExamType.PRELIMS
    )
    if filters.ids:
        qs = qs.filter(pk__in=[int(i) for i in filters.ids.split(",") if i.isdecimal() and len(i) < 12])
    if filters.paper:
        qs = qs.filter(paper=filters.paper)
    if filters.year:
        qs = qs.filter(year=filters.year)
    if filters.year_from:
        qs = qs.filter(year__gte=filters.year_from)
    if filters.year_to:
        qs = qs.filter(year__lte=filters.year_to)
    if filters.topic_id:
        child_ids = list(SyllabusTopic.objects.filter(parent_id=filters.topic_id).values_list("id", flat=True))
        qs = qs.filter(topics__id__in=[filters.topic_id, *child_ids]).distinct()
    if filters.subtopic_id:
        child_sub_ids = list(Subtopic.objects.filter(parent_id=filters.subtopic_id).values_list("id", flat=True))
        qs = qs.filter(subtopics__id__in=[filters.subtopic_id, *child_sub_ids]).distinct()
    if filters.q:
        term = filters.q.strip()
        if term:
            qs = qs.filter(
                Q(question_text__icontains=term)
                | Q(topics__name__icontains=term)
                | Q(subtopics__name__icontains=term)
            ).distinct()

    if filters.sort == "asc":
        qs = qs.order_by("year", "paper", "question_number", "id")
    else:
        qs = qs.order_by("-year", "paper", "question_number", "id")

    page = max(1, filters.page)
    page_size = min(500, max(1, filters.page_size))
    total = qs.count()
    offset = (page - 1) * page_size
    items = [_serialize_question(item) for item in qs[offset : offset + page_size]]

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/{question_id}", response=QuestionOut)
def get_question(request, question_id: int):
    question = get_object_or_404(Question.objects.prefetch_related("topics", "subtopics"), id=question_id)
    return _serialize_question(question)
