from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from apps.accounts.auth import TokenAuth
from ninja.errors import HttpError

from apps.syllabus.models import Subtopic
from .models import PersonalAnswer, Question

router = Router()


class AnswerIn(Schema):
    content: str


@router.get("/answer/{pk}", auth=TokenAuth())
def personal_answer(request, pk: int):
    entry = PersonalAnswer.objects.filter(user=request.auth, question_id=pk).first()
    return {"content": entry.content if entry else ""}


@router.put("/answer/{pk}", auth=TokenAuth())
def save_answer(request, pk: int, payload: AnswerIn):
    question = get_object_or_404(Question, pk=pk, exam_type="mains")
    content = payload.content.strip()
    if not content or len(content) > 100000:
        raise HttpError(400, "Enter between 1 and 100,000 characters.")
    PersonalAnswer.objects.update_or_create(
        user=request.auth, question=question, defaults={"content": content}
    )
    return {"content": content}


@router.get("/{paper}")
def paper_bank(request, paper: str):
    if paper not in {"essay", "gs1", "gs2", "gs3", "gs4"}:
        raise HttpError(404, "Unknown Mains paper")
    leaves = Subtopic.objects.filter(topic__paper=paper, topic__exam_stage="mains")
    if paper != "essay":
        leaves = leaves.filter(parent__isnull=False)
    themes = [
        dict(id=t.id, name=t.name, subject=t.topic.name, group=t.parent.name if t.parent else "")
        for t in leaves.select_related("parent", "topic").order_by("topic__order", "parent__order", "order")
    ]
    ids = {t["id"] for t in themes}
    questions = Question.objects.filter(exam_type="mains", paper=paper).select_related(
        "mains_source"
    ).defer("embedding").prefetch_related("subtopics").order_by("-year", "question_number")
    rows = []
    for q in questions:
        src = getattr(q, "mains_source", None)
        marks = src.reported_marks if src else q.marks
        rows.append(dict(
            id=q.id, year=q.year, number=q.question_number, text=q.question_text,
            marks=float(marks) if marks else None, words=src.word_limit if src else None,
            answer=src.answer_url if src and src.answer_url.startswith("https://anantamias.com/") else "",
            primary=q.primary_microtheme_id, tags=[t.id for t in q.subtopics.all() if t.id in ids],
            review=q.review_microtheme, check_marks=bool(src and src.review_marks),
        ))
    return dict(themes=themes, questions=rows)
