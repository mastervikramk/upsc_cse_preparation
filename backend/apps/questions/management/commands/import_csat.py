import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic


class Command(BaseCommand):
    help = "Load CSAT in PrepLord booklet order, preserving question and progress IDs."

    @transaction.atomic
    def handle(self, **options):
        path = settings.BASE_DIR.parent / "data/json/csat.json"
        rows = json.loads(path.read_text(encoding="utf8"))
        expected = {(y, n) for y in range(2011, 2027) for n in range(1, 81)}
        if (
            len(rows) != len(expected)
            or {(r["year"], r["number"]) for r in rows} != expected
        ):
            raise CommandError(
                "Expected exactly 80 distinct questions per year from 2011 through 2026."
            )
        subjects, nodes = {}, {}
        for r in rows:
            year, number = r["year"], r["number"]
            subject, group, skill = r["tags"]
            if subject not in subjects:
                subjects[subject], _ = SyllabusTopic.objects.update_or_create(
                    slug="csat-" + slugify(subject),
                    defaults=dict(
                        paper="csat",
                        name=subject,
                        exam_stage="prelims",
                        order=len(subjects) + 1,
                    ),
                )
            topic = subjects[subject]
            parent = None
            for label in (group, skill):
                slug = (parent or topic).slug + "-" + slugify(label)
                if slug not in nodes:
                    nodes[slug], _ = Subtopic.objects.update_or_create(
                        slug=slug, defaults=dict(topic=topic, parent=parent, name=label)
                    )
                parent = nodes[slug]
            if (
                set(r["options"]) != set("ABCD")
                or not all(r["options"].values())
                or not r["question"]
                or r["key"] not in (*"ABCD", "DROPPED")
            ):
                raise CommandError(f"Invalid CSAT item {year} Q{number}")
            scored = subject != "Decision Making" and r["key"] != "DROPPED"
            question, _ = Question.objects.update_or_create(
                exam_type="prelims",
                paper="csat",
                year=year,
                question_number=number,
                defaults=dict(
                    question_text="\n\n".join(
                        filter(None, (r["passage"], r["question"]))
                    ),
                    options=r["options"],
                    official_answer=r["key"] if scored else "",
                    primary_microtheme=parent,
                    is_verified=False,
                    source_pdf_url=f"https://www.preplord.com/pdfs/upsc-prelims-csat-{year}.pdf",
                ),
            )
            question.topics.set([topic])
            question.subtopics.set([parent.parent_id, parent.pk])
        self.stdout.write(
            f"Loaded {len(rows)} CSAT questions in {len(subjects)} subjects."
        )
