from django.core.management.base import BaseCommand

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic
from .seed_ancient_history_subtopics import ANCIENT_HISTORY_TREE
from .seed_art_culture_subtopics import ART_CULTURE_TREE
from .seed_current_affairs_subtopics import CURRENT_AFFAIRS_TREE
from .seed_economy_subtopics import ECONOMY_TREE
from .seed_environment_subtopics import ENVIRONMENT_TREE
from .seed_geography_subtopics import GEOGRAPHY_TREE
from .seed_medieval_history_subtopics import MEDIEVAL_HISTORY_TREE
from .seed_modern_history_subtopics import MODERN_HISTORY_TREE
from .seed_polity_subtopics import POLITY_TREE
from .seed_science_tech_subtopics import SCIENCE_TECH_TREE

ALL_TREES = {
    "economy": ECONOMY_TREE,
    "environment": ENVIRONMENT_TREE,
    "polity": POLITY_TREE,
    "geography": GEOGRAPHY_TREE,
    "science-tech": SCIENCE_TECH_TREE,
    "current-affairs-gk": CURRENT_AFFAIRS_TREE,
    "ancient-indian-history": ANCIENT_HISTORY_TREE,
    "modern-history": MODERN_HISTORY_TREE,
    "art-culture": ART_CULTURE_TREE,
    "medieval-history": MEDIEVAL_HISTORY_TREE,
}


class Command(BaseCommand):
    help = "Re-classify every Prelims question (1995-2026) with exact Topic, Subtopic, and Sub-subtopic."

    def handle(self, *args, **options):
        topics_by_slug = {t.slug: t for t in SyllabusTopic.objects.all()}

        # Build lookup: topic_slug -> list of (subtopic_obj, micro_obj, keywords)
        candidates_by_topic: dict[str, list[tuple[Subtopic, Subtopic, tuple[str, ...]]]] = {}
        all_candidates: list[tuple[SyllabusTopic, Subtopic, Subtopic, tuple[str, ...]]] = []

        for topic_slug, tree in ALL_TREES.items():
            topic = topics_by_slug.get(topic_slug)
            if not topic:
                continue
            sub_map = {
                s.name: s
                for s in Subtopic.objects.filter(topic=topic, parent__isnull=True)
            }
            micro_map = {
                (s.parent_id, s.name): s
                for s in Subtopic.objects.filter(topic=topic, parent__isnull=False)
            }

            topic_list = []
            for sub_name, children in tree:
                sub_obj = sub_map.get(sub_name)
                if not sub_obj:
                    continue
                for micro_name, keywords in children:
                    micro_obj = micro_map.get((sub_obj.id, micro_name))
                    if not micro_obj:
                        continue
                    topic_list.append((sub_obj, micro_obj, keywords))
                    all_candidates.append((topic, sub_obj, micro_obj, keywords))
            candidates_by_topic[topic_slug] = topic_list

        questions = Question.objects.prefetch_related("topics").filter(exam_type=Question.ExamType.PRELIMS)
        topic_counts = {t.name: 0 for t in topics_by_slug.values()}

        for q in questions:
            blob = q.question_text.lower()
            if q.options:
                blob += " " + " ".join(str(v).lower() for v in q.options.values())

            existing_topic = q.topics.first()
            # For 2011-2026 (sourced from CSV with curated Subject) keep the subject unless it's the generic fallback.
            if existing_topic and q.year >= 2011 and existing_topic.slug != "current-affairs-gk":
                pool = candidates_by_topic.get(existing_topic.slug, [])
                best_sub, best_micro = pool[0][0], pool[0][1]
                best_score = 0
                for sub_obj, micro_obj, keywords in pool:
                    score = sum(1 for kw in keywords if kw in blob)
                    if score > best_score:
                        best_score = score
                        best_sub, best_micro = sub_obj, micro_obj
                target_topic = existing_topic
            else:
                # Score across all 10 subjects and 431 microthemes for 1995-2010 OCR & uncategorized questions.
                target_topic = existing_topic or topics_by_slug["current-affairs-gk"]
                pool = candidates_by_topic.get(target_topic.slug, [])
                best_sub, best_micro = pool[0][0], pool[0][1]
                best_score = 0

                for t_obj, sub_obj, micro_obj, keywords in all_candidates:
                    score = sum(1 for kw in keywords if kw in blob)
                    if score > best_score:
                        best_score = score
                        target_topic = t_obj
                        best_sub, best_micro = sub_obj, micro_obj

            q.topics.set([target_topic])
            q.subtopics.set([best_sub, best_micro])
            topic_counts[target_topic.name] = topic_counts.get(target_topic.name, 0) + 1

        for name, count in sorted(topic_counts.items(), key=lambda kv: -kv[1]):
            self.stdout.write(f"  {name}: {count}")
        self.stdout.write(self.style.SUCCESS(f"Re-classified {sum(topic_counts.values())} Prelims questions (1995-2026)."))
