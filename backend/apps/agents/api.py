from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from django.core.cache import cache
from ninja.errors import HttpError
from .news import official_news

from apps.accounts.auth import StudentAuth
from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic
from .llm import LLMConfig, chat_complete
from .models import MainsNote
from .service import (
    chat_with_context,
    get_or_generate_subtopic_note,
    get_or_generate_topic_note,
)

router = Router(auth=StudentAuth())


class GenerateIn(Schema):
    refresh: bool = False


@router.get("/mains/{pk}/notes")
def saved_mains_notes(request, pk: int):
    return MainsNote.objects.filter(user=request.auth, theme_id=pk).values(
        "detailed", "revision"
    ).first() or {}


@router.post("/mains/{pk}/notes")
def mains_notes(request, pk: int, payload: GenerateIn):
    theme = get_object_or_404(Subtopic, pk=pk, topic__exam_stage="mains")
    if theme.children.exists():
        raise HttpError(400, "Select a microtheme.")
    key = dict(user=request.auth, theme=theme)
    note = MainsNote.objects.filter(**key).first()
    if not note or payload.refresh:
        cfg = LLMConfig.from_request(request)
        if not cfg.is_ready:
            raise HttpError(400, "Add an AI key in Settings to generate notes.")
        questions = Question.objects.filter(exam_type="mains", subtopics=theme).order_by("-year")
        examples = "\n".join(f"{q.year}: {q.question_text[:650]}" for q in questions[:12])
        focus = {
            "essay": "Include a thesis, counterarguments, anecdotes and a worked essay outline.",
            "gs4": "Include ethical principles, thinkers, stakeholders, dilemmas and a justified decision.",
        }.get(theme.topic.paper, "Include dimensions, challenges, concrete examples, reforms and an answer outline.")
        content = chat_complete(
            "Write descriptive and analytical UPSC Mains study notes in Markdown for this microtheme. "
            "Use clear headings and explanatory paragraphs. Define the concept and describe its context. "
            "Explain causes, consequences, competing perspectives and trade-offs, using concrete Indian examples. "
            "Draw out recurring demands of the supplied past questions and demonstrate how to address them. "
            "Conclude with a balanced synthesis and actionable ways forward where relevant. "
            "give arguments and counterarguments, and avoid invented facts, statistics or citations. "
            + focus + " Then write a separate quick revision sheet of concise bullets. "
            "Separate the two sections with the exact marker <<<REVISION>>>.",
            f"{theme.topic.paper} / {theme.topic.name} / {theme.parent or ''} / {theme.name}\n{examples}", cfg=cfg,
        )
        detailed, _, revision = content.partition("<<<REVISION>>>")
        if not detailed.strip() or not revision.strip():
            raise HttpError(502, "Incomplete notes returned. Please try again.")
        note, _ = MainsNote.objects.update_or_create(
            **key, defaults=dict(detailed=detailed.strip(), revision=revision.strip())
        )
    return dict(detailed=note.detailed, revision=note.revision)


class BriefOut(Schema):
    summary: str
    source_name: str
    published_date: str


class CitationOut(Schema):
    title: str
    source_name: str
    published_date: str
    source_url: str


class TopicNoteOut(Schema):
    topic_id: int
    topic_name: str
    content_markdown: str
    pyq_summary: dict
    citations: list[CitationOut]
    model_name: str
    updated_at: str


class ChatMessageIn(Schema):
    role: str
    content: str


class ChatIn(Schema):
    messages: list[ChatMessageIn]
    question_id: int | None = None
    topic_id: int | None = None
    subtopic_id: int | None = None


class ChatOut(Schema):
    reply: str
    model_name: str


class TestLLMOut(Schema):
    ok: bool
    model: str
    reply: str


@router.get("/reference/{kind}/{pk}")
def saved_reference(request, kind: str, pk: int):
    obj = reference_object(kind, pk)
    note = getattr(obj, "ai_note", None)
    if not note:
        return {"note": None}
    return {"note": {
        "topic_id": pk, "topic_name": obj.name,
        "content_markdown": note.content_markdown, "model_name": note.model_name,
        "updated_at": note.updated_at.isoformat(), "pyq_summary": note.pyq_summary,
    }}


def reference_object(kind, pk):
    if kind not in ("topics", "subtopics"):
        raise HttpError(404, "Unknown reference")
    return get_object_or_404(SyllabusTopic if kind == "topics" else Subtopic, pk=pk)


@router.get("/news/{kind}/{pk}", response=list[BriefOut])
def news(request, kind: str, pk: int):
    obj = reference_object(kind, pk)
    key = f"briefs:{kind}:{pk}"
    articles = cache.get(key)
    if articles is None:
        articles = official_news(obj.name)
        cache.set(key, articles, 3600)
    return articles


@router.post("/test", response=TestLLMOut)
def test_llm_connection(request):
    cfg = LLMConfig.from_request(request)
    if not cfg.is_ready:
        return {"ok": False, "model": cfg.model, "reply": "No API key provided."}
    reply = chat_complete("Reply with a short confirmation.", "Say OK.", cfg=cfg)
    return {"ok": True, "model": cfg.model, "reply": reply}


@router.post("/topics/{topic_id}/notes", response=TopicNoteOut)
def generate_topic_notes(request, topic_id: int, payload: GenerateIn | None = None):
    topic = get_object_or_404(SyllabusTopic, id=topic_id)
    refresh = payload.refresh if payload else False
    obj = get_or_generate_topic_note(topic, refresh=refresh, cfg=LLMConfig.from_request(request))
    return {
        "topic_id": topic.id,
        "topic_name": topic.name,
        "content_markdown": obj.content_markdown,
        "pyq_summary": obj.pyq_summary,
        "citations": obj.citations,
        "model_name": obj.model_name,
        "updated_at": obj.updated_at.isoformat(),
    }


@router.post("/subtopics/{subtopic_id}/notes", response=TopicNoteOut)
def generate_subtopic_notes(request, subtopic_id: int, payload: GenerateIn | None = None):
    subtopic = get_object_or_404(Subtopic, id=subtopic_id)
    refresh = payload.refresh if payload else False
    obj = get_or_generate_subtopic_note(subtopic, refresh=refresh, cfg=LLMConfig.from_request(request))
    return {
        "topic_id": subtopic.id,
        "topic_name": subtopic.name,
        "content_markdown": obj.content_markdown,
        "pyq_summary": obj.pyq_summary,
        "citations": obj.citations,
        "model_name": obj.model_name,
        "updated_at": obj.updated_at.isoformat(),
    }


@router.post("/chat", response=ChatOut)
def chat(request, payload: ChatIn):
    question = Question.objects.filter(id=payload.question_id).first() if payload.question_id else None
    subtopic = Subtopic.objects.filter(id=payload.subtopic_id).first() if payload.subtopic_id else None
    topic = SyllabusTopic.objects.filter(id=payload.topic_id).first() if payload.topic_id else None

    msgs = [{"role": m.role, "content": m.content} for m in payload.messages]
    reply, model_name = chat_with_context(
        msgs,
        question=question,
        topic=topic,
        subtopic=subtopic,
        cfg=LLMConfig.from_request(request),
    )
    return {"reply": reply, "model_name": model_name}
