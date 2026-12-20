from django.db.models import Count

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic
from .llm import LLMConfig, chat_complete, chat_messages
from .models import SubtopicNote, TopicNote

BATCH_SIZE = 45
MAX_BATCHES = 10


def _format_pyq_line(q: Question) -> str:
    opts = " ".join(f"{k}) {v}" for k, v in (q.options or {}).items())
    ans = q.official_answer or "?"
    status = "verified" if q.is_verified else "unverified"
    return f"[{q.year}] {q.question_text.strip()} | {opts} | Key ({status}): {ans}"


def _build_pyq_context(label: str, pyqs: list[Question], cfg: LLMConfig) -> str:
    if not pyqs:
        return "No PYQs tagged yet."

    if len(pyqs) <= 50:
        return "\n".join(_format_pyq_line(q) for q in pyqs)

    # For larger sets (e.g. 76+ questions), summarize each batch of 45 questions first.
    batch_summaries: list[str] = []
    chunks = [pyqs[i : i + BATCH_SIZE] for i in range(0, len(pyqs), BATCH_SIZE)][:MAX_BATCHES]

    extract_system = (
        "You analyze UPSC Prelims PYQs. Extract every tested fact, concept, year reference, "
        "and why wrong options are traps. Be concise and factual."
    )
    if pyqs[0].paper == "csat":
        extract_system = (
            "Analyse UPSC CSAT problems by skill, method, year and distractor. "
            "Identify shortcuts and passage evidence. Flag missing figures and uncertain keys."
        )
    for idx, chunk in enumerate(chunks, start=1):
        lines = "\n".join(_format_pyq_line(q) for q in chunk)
        summary = chat_complete(
            extract_system,
            f"Subject/Subtopic: {label} (Batch {idx}/{len(chunks)}, {len(chunk)} questions)\n\n{lines}",
            cfg=cfg,
        )
        batch_summaries.append(f"### Batch {idx} Insights\n{summary}")

    return "\n\n".join(batch_summaries)


def _synthesize_notes(label: str, total_pyqs: int, pyq_context: str, cfg: LLMConfig, csat=False) -> str:
    system_prompt = (
        "You are a UPSC CSE Prelims mentor creating exam-focused revision notes in simple, easy-to-read language. "
        "Use short sentences and clear bullet points. Treat unverified keys as tentative. "
        "Use the following Markdown headings exactly.\n"
        "## 1. Core Revision Notes\n"
        "- Explain each concept in detail with examples, definitions and exceptions.\n"
        "## 2. PYQ Patterns and Option Traps\n"
        "- **Repeatedly Tested Facts & Concepts** (cite years like [2014, 2019, 2024])\n"
        "- **Common UPSC Option Traps** (subtle twists and eliminations from the options)\n"
        "- **Trend & Evolution (1995–2026)** (how UPSC's framing shifted over time)\n"
        "## 3. Compare and Contrast\n"
        "- Contrast easily confused concepts in a Markdown table.\n"
        "## 4. Quick Revision\n"
        "- Give five concise takeaways for handwritten notes. Do not invent dates or citations."
    )
    if csat:
        system_prompt = (
            "Create concise UPSC CSAT revision notes. Teach the method with worked examples, "
            "time-saving checks and common traps. For comprehension, distinguish textual evidence "
            "from assumptions. Use only supplied years. Treat unverified answers as tentative. "
            "Do not invent missing diagrams. End with a short practice checklist."
        )
    user_prompt = f"Topic: {label}\nTotal PYQs: {total_pyqs}\n\nPYQ Data & Insights:\n{pyq_context}"
    return chat_complete(system_prompt, user_prompt, cfg=cfg)


def get_or_generate_topic_note(
    topic: SyllabusTopic,
    refresh: bool = False,
    cfg: LLMConfig | None = None,
) -> TopicNote:
    if not refresh and hasattr(topic, "ai_note"):
        return topic.ai_note

    cfg = cfg or LLMConfig()
    pyqs = list(Question.objects.filter(topics=topic).distinct().order_by("-year"))
    year_counts = list(
        Question.objects.filter(topics=topic).values("year").annotate(count=Count("id")).order_by("-year")
    )
    pyq_summary = {"total_questions": len(pyqs), "years": year_counts}

    if not cfg.is_ready:
        lines = [
            f"### {topic.name} — PYQ Trend Notes (Preview)",
            f"- **PYQ Coverage:** {len(pyqs)} questions (1995–2026).",
            "- Add your LLM API key in **AI Settings** to analyze all questions and synthesize full notes.",
        ]
        for q in pyqs[:5]:
            lines.append(f"- **[{q.year}]** {q.question_text[:150]}...")
        markdown = "\n".join(lines)
        model_name = "offline-preview"
    else:
        pyq_context = _build_pyq_context(topic.name, pyqs, cfg)
        markdown = _synthesize_notes(topic.name, len(pyqs), pyq_context, cfg, topic.paper == "csat")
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

    pyqs = list(Question.objects.filter(subtopics__id__in=scope_ids).distinct().order_by("-year"))
    year_counts = list(
        Question.objects.filter(subtopics__id__in=scope_ids)
        .values("year")
        .annotate(count=Count("id"))
        .order_by("-year")
    )
    pyq_summary = {"total_questions": len(pyqs), "years": year_counts}
    label = f"{subtopic.topic.name} > {subtopic.name}"

    if not cfg.is_ready:
        lines = [
            f"### {subtopic.name} — Revision Notes (Preview)",
            f"- **Topic:** {label}",
            f"- **PYQ Coverage:** {len(pyqs)} questions.",
            "- Add your LLM API key in **AI Settings** to analyze all questions and generate full notes.",
        ]
        for q in pyqs[:5]:
            lines.append(f"- **[{q.year}]** {q.question_text[:150]}...")
        markdown = "\n".join(lines)
        model_name = "offline-preview"
    else:
        pyq_context = _build_pyq_context(label, pyqs, cfg)
        markdown = _synthesize_notes(label, len(pyqs), pyq_context, cfg, subtopic.topic.paper == "csat")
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
    if question is not None and question.exam_type == "mains":
        context_parts = [
            "You are a UPSC Mains tutor. Discuss the question, directives, argument structure, "
            "evidence, counterpoints and examples. Do not invent official answers or citations.",
            f"{question.year} {question.get_paper_display()}: {question.question_text}",
        ]
    elif question is not None:
        if question.paper == "csat":
            context_parts.append(
                "Teach the quickest reliable CSAT method. Explain eliminations using passage evidence "
                "or calculations. Ask for missing figure data if necessary. Check the key independently."
            )
        opts = "\n".join(f"{k}. {v}" for k, v in (question.options or {}).items())
        context_parts.append(
            f"Active Question ({question.year} {question.get_paper_display()}):\n{question.question_text}\n"
            f"Options:\n{opts}\nKey: {question.official_answer or 'Unknown'}. "
            f"Verified: {question.is_verified}. Flag uncertainty for unverified or missing keys."
        )
    elif subtopic is not None:
        sample_qs = list(Question.objects.filter(subtopics=subtopic).order_by("-year")[:6])
        samples = "\n".join(f"- [{q.year}] {q.question_text[:160]}" for q in sample_qs)
        context_parts.append(f"Active Subtopic: {subtopic.topic.name} > {subtopic.name}\nRecent PYQs:\n{samples}")
    elif topic is not None:
        sample_qs = list(Question.objects.filter(topics=topic).order_by("-year")[:6])
        samples = "\n".join(f"- [{q.year}] {q.question_text[:160]}" for q in sample_qs)
        context_parts.append(f"Active Topic: {topic.name}\nRecent PYQs:\n{samples}")

    full_messages = [{"role": "system", "content": "\n\n".join(context_parts)}, *messages[-12:]]
    reply = chat_messages(full_messages, cfg=cfg)
    return reply, cfg.model
