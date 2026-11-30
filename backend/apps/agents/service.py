from django.db.models import Count

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic
from .llm import LLMConfig, chat_complete, chat_messages
from .models import SubtopicNote, TopicNote


def get_or_generate_topic_note(
    topic: SyllabusTopic,
    refresh: bool = False,
    cfg: LLMConfig | None = None,
) -> TopicNote:
    if not refresh and hasattr(topic, "ai_note"):
        return topic.ai_note

    cfg = cfg or LLMConfig()
    pyqs = Question.objects.filter(topics=topic).distinct().order_by("-year")
    year_counts = list(pyqs.values("year").annotate(count=Count("id")).order_by("-year"))
    pyq_summary = {"total_questions": pyqs.count(), "years": year_counts}

    if not cfg.is_ready:
        lines = [
            f"### {topic.name} — PYQ Trend Notes (Preview)",
            f"- **PYQ Coverage:** {pyq_summary['total_questions']} questions (1995–2026).",
            "- Add your LLM API key in **AI Settings** to synthesize full revision notes from these PYQs.",
        ]
        if pyqs.exists():
            lines.append("")
            lines.append("### Recent PYQ Focus")
            for q in pyqs[:5]:
                lines.append(f"- **[{q.year}]** {q.question_text[:150]}...")
        markdown = "\n".join(lines)
        model_name = "offline-preview"
    else:
        pyq_context = "\n".join(f"- [{q.year}] {q.question_text}" for q in pyqs[:12]) or "No PYQs tagged yet."
        system_prompt = (
            "You are a UPSC CSE Prelims mentor creating concise, high-yield revision notes "
            "based on Previous Year Questions and exam trends. Highlight core concepts and common traps."
        )
        user_prompt = f"Topic: {topic.name}\n\nSample PYQs ({pyq_summary['total_questions']} total):\n{pyq_context}"
        markdown = chat_complete(system_prompt, user_prompt, cfg=cfg)
        model_name = cfg.model

    obj, _ = TopicNote.objects.update_or_create(
        topic=topic,
        defaults={
            "content_markdown": markdown,
            "pyq_summary": pyq_summary,
            "citations": [],
            "model_name": model_name,
        },
    )
    return obj


def get_or_generate_subtopic_note(
    subtopic: Subtopic,
    refresh: bool = False,
    cfg: LLMConfig | None = None,
) -> SubtopicNote:
    if not refresh and hasattr(subtopic, "ai_note"):
        return subtopic.ai_note

    cfg = cfg or LLMConfig()
    child_ids = list(subtopic.children.values_list("id", flat=True))
    scope_ids = [subtopic.id, *child_ids]

    pyqs = Question.objects.filter(subtopics__id__in=scope_ids).distinct().order_by("-year")
    year_counts = list(pyqs.values("year").annotate(count=Count("id")).order_by("-year"))
    pyq_summary = {"total_questions": pyqs.count(), "years": year_counts}

    if not cfg.is_ready:
        lines = [
            f"### {subtopic.name} — Revision Notes (Preview)",
            f"- **Topic:** {subtopic.topic.name}" + (f" › {subtopic.parent.name}" if subtopic.parent else ""),
            f"- **PYQ Coverage:** {pyq_summary['total_questions']} questions.",
            "- Add your LLM API key in **AI Settings** to generate full AI-synthesized notes.",
        ]
        if pyqs.exists():
            lines.append("")
            lines.append("### Recent PYQ Focus")
            for q in pyqs[:5]:
                lines.append(f"- **[{q.year}]** {q.question_text[:150]}...")
        markdown = "\n".join(lines)
        model_name = "offline-preview"
    else:
        pyq_context = "\n".join(f"- [{q.year}] {q.question_text}" for q in pyqs[:12]) or "No PYQs tagged yet."
        system_prompt = (
            "You are a UPSC CSE Prelims mentor creating focused, high-yield revision notes "
            "for a specific subtopic/microtheme based on PYQ trends. Cover key definitions, facts, and UPSC traps."
        )
        user_prompt = (
            f"Topic: {subtopic.topic.name}\n"
            f"Subtopic: {subtopic.name}\n\n"
            f"PYQs ({pyq_summary['total_questions']} total):\n{pyq_context}"
        )
        markdown = chat_complete(system_prompt, user_prompt, cfg=cfg)
        model_name = cfg.model

    obj, _ = SubtopicNote.objects.update_or_create(
        subtopic=subtopic,
        defaults={
            "content_markdown": markdown,
            "pyq_summary": pyq_summary,
            "citations": [],
            "model_name": model_name,
        },
    )
    return obj


def chat_with_context(
    messages: list[dict[str, str]],
    question: Question | None = None,
    topic: SyllabusTopic | None = None,
    subtopic: Subtopic | None = None,
    cfg: LLMConfig | None = None,
) -> tuple[str, str]:
    cfg = cfg or LLMConfig()
    if not cfg.is_ready:
        return (
            "Please add your LLM API key in **AI Settings** (top right) to chat about this topic or question.",
            "offline-preview",
        )

    context_parts = ["You are a concise UPSC CSE Prelims tutor. Answer based on the context below."]
    if question is not None:
        opts = "\n".join(f"{k}. {v}" for k, v in (question.options or {}).items())
        context_parts.append(
            f"Active Question ({question.year} Prelims GS):\n{question.question_text}\n"
            f"Options:\n{opts}\nOfficial Answer: {question.official_answer or 'Unknown'}"
        )
    elif subtopic is not None:
        sample_qs = list(
            Question.objects.filter(subtopics=subtopic).order_by("-year")[:6]
        )
        samples = "\n".join(f"- [{q.year}] {q.question_text[:160]}" for q in sample_qs)
        context_parts.append(f"Active Subtopic: {subtopic.topic.name} > {subtopic.name}\nRecent PYQs:\n{samples}")
    elif topic is not None:
        sample_qs = list(Question.objects.filter(topics=topic).order_by("-year")[:6])
        samples = "\n".join(f"- [{q.year}] {q.question_text[:160]}" for q in sample_qs)
        context_parts.append(f"Active Topic: {topic.name}\nRecent PYQs:\n{samples}")

    full_messages = [{"role": "system", "content": "\n\n".join(context_parts)}, *messages[-12:]]
    reply = chat_messages(full_messages, cfg=cfg)
    return reply, cfg.model
