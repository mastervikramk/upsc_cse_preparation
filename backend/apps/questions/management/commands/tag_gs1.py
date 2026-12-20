"""Load the supplied GS I hierarchy and reviewed year/question classifications."""
import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic


class Command(BaseCommand):
    paper = "gs1"
    start_year = 2013
    help = "Apply GS I tags after import_mains"

    @transaction.atomic
    def handle(self, *args, **kwargs):
        folder = settings.BASE_DIR.parent / "data/json"
        syllabus = json.loads((folder / f"{self.paper}_syllabus.json").read_text(encoding="utf8"))
        tags = json.loads((folder / f"{self.paper}_tags.json").read_text(encoding="utf8"))
        questions = list(Question.objects.filter(exam_type="mains", paper=self.paper, year__range=(self.start_year, 2026)))
        keys = {f"{q.year}-{q.question_number}" for q in questions}
        if keys != tags.keys() or len(keys) != len(questions):
            raise CommandError(f"{self.paper} question numbers differ from the mapping. Check import_mains.")

        themes = self.load_themes(syllabus)
        for question in questions:
            entry = tags[f"{question.year}-{question.question_number}"]
            primary = themes[entry["primary"]]
            leaves = [primary, *(themes[name] for name in entry["secondary"])]
            question.primary_microtheme = primary
            question.review_microtheme = entry.get("review", False)
            question.save(update_fields=["primary_microtheme", "review_microtheme"])
            question.topics.set({leaf.topic_id for leaf in leaves})
            question.subtopics.set({pk for leaf in leaves for pk in (leaf.pk, leaf.parent_id) if pk})

        pending = sum(q.review_microtheme for q in questions)
        self.stdout.write(f"{len(questions)} questions, {len(themes)} themes, {pending} for review")

    def load_themes(self, syllabus):
        themes = {}
        for order, (subject, groups) in enumerate(syllabus.items(), 1):
            root, _ = SyllabusTopic.objects.update_or_create(
                slug=f"mains-{self.paper}-" + slugify(subject),
                defaults=dict(name=subject, paper=self.paper, exam_stage="mains", order=order),
            )
            for index, (group, names) in enumerate(groups.items(), 1):
                # Keep group identity stable when a display title is corrected.
                parent, _ = Subtopic.objects.update_or_create(
                    slug=root.slug + "-" + slugify(names[0]) + "-group",
                    defaults=dict(name=group, topic=root, order=index),
                )
                for position, name in enumerate(names, 1):
                    if name in themes:
                        raise CommandError(f"Ambiguous microtheme: {name}")
                    themes[name], _ = Subtopic.objects.update_or_create(
                        slug=f"mains-{self.paper}-theme-" + slugify(name),
                        defaults=dict(name=name, parent=parent, topic=root, order=position),
                    )

        return themes
