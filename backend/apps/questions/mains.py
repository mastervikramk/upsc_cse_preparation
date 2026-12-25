from collections import defaultdict

from django.db.models import Case, DecimalField, F, Sum, When
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from apps.accounts.auth import StudentAuth
from ninja.errors import HttpError

from apps.syllabus.models import Subtopic
from .models import PersonalAnswer, Question

router = Router()


class AnswerIn(Schema):
    content: str


@router.get("/answer/{pk}", auth=StudentAuth())
def personal_answer(request, pk: int):
    entry = PersonalAnswer.objects.filter(user=request.auth, question_id=pk).first()
    return {"content": entry.content if entry else ""}


@router.put("/answer/{pk}", auth=StudentAuth())
def save_answer(request, pk: int, payload: AnswerIn):
    question = get_object_or_404(Question, pk=pk, exam_type="mains")
    content = payload.content.strip()
    if not content or len(content) > 100000:
        raise HttpError(400, "Enter between 1 and 100,000 characters.")
    PersonalAnswer.objects.update_or_create(
        user=request.auth, question=question, defaults={"content": content}
    )
    return {"content": content}


def gs_marks_max():
    """Common scale for the all-years and last-three-years GS subject bars."""
    # Keep every paper year in the denominator, even years with only provisional tags.
    rows = (
        Question.objects.filter(exam_type="mains", paper__in=("gs1", "gs2", "gs3", "gs4"))
        .values("paper", "year", "primary_microtheme__topic__name",
                "primary_microtheme__topic__paper", "primary_microtheme__topic__exam_stage",
                "primary_microtheme__parent_id", "review_microtheme")
        .annotate(total=Sum(Case(
            When(mains_source__isnull=False, then=F("mains_source__reported_marks")),
            default=F("marks"), output_field=DecimalField(),
        )))
        .order_by()
    )
    years = defaultdict(set)
    marks = defaultdict(lambda: defaultdict(float))
    for row in rows:
        paper, year = row["paper"], row["year"]
        years[paper].add(year)
        if (not row["review_microtheme"] and row["primary_microtheme__parent_id"]
                and row["primary_microtheme__topic__paper"] == paper
                and row["primary_microtheme__topic__exam_stage"] == "mains"):
            marks[paper, row["primary_microtheme__topic__name"]][year] += float(row["total"] or 0)
    peak = 1
    for (paper, _), totals in marks.items():
        dates = sorted(years[paper], reverse=True)
        for period in (dates, dates[:3]):
            peak = max(peak, sum(totals[y] for y in period) / len(period))
    return peak


@router.get("/{paper}")
def paper_bank(request, paper: str, summary: bool = False):
    if paper not in {"essay", "gs1", "gs2", "gs3", "gs4"}:
        raise HttpError(404, "Unknown Mains paper")
    leaves = Subtopic.objects.filter(topic__paper=paper, topic__exam_stage="mains")
    if paper != "essay":
        leaves = leaves.filter(parent__isnull=False)
    themes = [
        dict(id=t.id, name=t.name, topic_id=t.topic_id, subject=t.topic.name, group=t.parent.name if t.parent else "")
        for t in leaves.select_related("parent", "topic").order_by("topic__order", "parent__order", "order")
    ]
    ids = {t["id"] for t in themes}
    questions = Question.objects.filter(exam_type="mains", paper=paper).select_related(
        "mains_source"
    ).defer("embedding").prefetch_related("subtopics").order_by("-year", "question_number")
    if summary:
        questions = questions.defer("question_text", "options")
    rows = []
    for q in questions:
        src = getattr(q, "mains_source", None)
        marks = src.reported_marks if src else q.marks
        rows.append(dict(
            id=q.id, year=q.year, number=q.question_number, text="" if summary else q.question_text,
            marks=float(marks) if marks else None, words=src.word_limit if src else None,
            answer=src.answer_url if not summary and src and src.answer_url.startswith("https://anantamias.com/") else "",
            primary=q.primary_microtheme_id, tags=[t.id for t in q.subtopics.all() if t.id in ids],
            review=q.review_microtheme, check_marks=bool(src and src.review_marks),
        ))
    bank = dict(themes=themes, questions=rows)
    if paper != "essay":
        bank["gs_marks_max"] = gs_marks_max()
    return bank
