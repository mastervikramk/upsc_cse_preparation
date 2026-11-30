from django.core.management.base import CommandError
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic


def _match_microtheme(q: Question, microthemes: list[tuple[Subtopic, Subtopic, tuple[str, ...]]]) -> tuple[Subtopic, Subtopic]:
    blob = q.question_text.lower()
    if q.options:
        blob += " " + " ".join(str(v).lower() for v in q.options.values())

    best_pair = (microthemes[0][0], microthemes[0][1])
    best_score = 0
    for subtopic, micro, keywords in microthemes:
        score = sum(1 for kw in keywords if kw in blob)
        if score > best_score:
            best_score = score
            best_pair = (subtopic, micro)
    return best_pair


def seed_topic_subtopics(topic_slug: str, tree: list[tuple[str, list[tuple[str, tuple[str, ...]]]]]) -> tuple[int, int, int]:
    topic = SyllabusTopic.objects.filter(slug=topic_slug).first()
    if not topic:
        raise CommandError(f"Topic '{topic_slug}' not found. Run `normalize_prelims_topics` first.")

    flat_microthemes: list[tuple[Subtopic, Subtopic, tuple[str, ...]]] = []

    for s_idx, (sub_name, children) in enumerate(tree, start=1):
        sub_slug = slugify(f"{topic_slug}-{sub_name}")[:220]
        subtopic, _ = Subtopic.objects.update_or_create(
            slug=sub_slug,
            defaults={"topic": topic, "parent": None, "name": sub_name, "order": s_idx},
        )
        for m_idx, (micro_name, keywords) in enumerate(children, start=1):
            micro_slug = slugify(f"{topic_slug}-{micro_name}")[:220]
            micro, _ = Subtopic.objects.update_or_create(
                slug=micro_slug,
                defaults={"topic": topic, "parent": subtopic, "name": micro_name, "order": m_idx},
            )
            flat_microthemes.append((subtopic, micro, keywords))

    questions = Question.objects.filter(topics=topic).distinct()
    tagged = 0
    for q in questions:
        subtopic, micro = _match_microtheme(q, flat_microthemes)
        q.subtopics.set([subtopic, micro])
        tagged += 1

    return len(tree), len(flat_microthemes), tagged
