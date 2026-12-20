import json
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.questions.models import MainsSource, Question


class Command(BaseCommand):
    help = "Import cached Mains listings without overwriting reviewed questions."

    @transaction.atomic
    def handle(self, *args, **kwargs):
        folder = settings.BASE_DIR.parent / "data/json/mains"
        created = 0
        for path in sorted(folder.glob("*.json")):
            year, paper = path.stem.split("-")
            rows = json.loads(path.read_text(encoding="utf8"))
            if path.stem == "2026-gs4":
                # The original listing has six truncated previews after 13 short questions.
                cases = json.loads((folder.parent / "gs4_cases_2026.json").read_text(encoding="utf8"))
                if len(rows) != 19 or len(cases) != 6:
                    raise CommandError("Check 2026 GS IV case numbering")
                for row, case in zip(rows[13:], cases):
                    name = case["text"].split()[0].rstrip(",")
                    if name not in row["text"][:60] or "(b)" not in case["text"]:
                        raise CommandError(f"Check case for {name}")
                    if row["text"].startswith("Ethics Case Study") and len(row["text"]) < 400:
                        row["preview"] = row["text"]
                        row.update(case)
            marks = [Decimal(row["marks"] or 0) for row in rows]
            review = not all(marks) or (paper != "essay" and sum(marks) != 250)
            if review and paper != "essay":
                self.stdout.write(f"Review {path.stem}: {sum(marks)} marks")
            for number, (row, mark) in enumerate(zip(rows, marks), 1):
                if row["label"] != f"Q{number}" or not row["text"].strip():
                    raise CommandError(f"Check {path.name} entry {number}")
                key = dict(exam_type="mains", paper=paper, year=int(year), question_number=number)
                existing = Question.objects.filter(**key).first()
                if existing:
                    if not existing.is_verified and existing.question_text == row.get("preview"):
                        existing.question_text = row["text"]
                        existing.save(update_fields=["question_text", "updated_at"])
                        MainsSource.objects.filter(question=existing).update(listing_url=row["source"])
                    if existing.question_text != row["text"]:
                        raise CommandError(f"Conflicting text for {key}")
                    continue
                question = Question.objects.create(
                    **key, question_text=row["text"],
                    marks=int(mark) if not review and mark == int(mark) else None,
                )
                MainsSource.objects.create(
                    question=question, year=int(year), listing_url=row["source"], label=row["label"],
                    answer_url=row["answer"], word_limit=row["words"],
                    reported_marks=mark or None, review_marks=review,
                )
                created += 1
        self.stdout.write(f"Imported {created} new questions")
