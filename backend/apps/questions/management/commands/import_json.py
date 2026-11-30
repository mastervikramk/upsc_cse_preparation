import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import SyllabusTopic


class Command(BaseCommand):
    help = "Bulk import UPSC questions from a JSON file or a folder of year-wise JSON files."

    def add_arguments(self, parser):
        parser.add_argument("--file", help="Path to a single JSON file.")
        parser.add_argument("--dir", help="Path to a folder containing *.json files.")
        parser.add_argument("--dry-run", action="store_true", help="Validate without writing to DB.")

    def handle(self, *args, **options):
        if not options["file"] and not options["dir"]:
            raise CommandError("Provide either --file or --dir.")

        files: list[Path] = []
        if options["file"]:
            p = Path(options["file"])
            if not p.exists():
                raise CommandError(f"File not found: {p}")
            files.append(p)
        if options["dir"]:
            d = Path(options["dir"])
            if not d.is_dir():
                raise CommandError(f"Directory not found: {d}")
            files.extend(sorted(d.glob("*.json")))

        imported = 0
        for path in files:
            records = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(records, list):
                raise CommandError(f"Expected a JSON array in {path}")

            for row in records:
                year = int(row["year"])
                exam_type = row.get("exam_type", "prelims").lower()
                paper = row.get("paper", "prelims_gs").lower()
                text = row["question_text"].strip()
                if not text:
                    continue

                if options["dry_run"]:
                    imported += 1
                    continue

                q_num = row.get("question_number")
                lookup = {"year": year, "exam_type": exam_type, "paper": paper}
                if q_num is not None:
                    lookup["question_number"] = q_num
                else:
                    lookup["question_text"] = text

                q, _ = Question.objects.update_or_create(
                    **lookup,
                    defaults={
                        "question_number": q_num,
                        "question_text": text,
                        "options": row.get("options"),
                        "official_answer": row.get("official_answer", ""),
                        "marks": row.get("marks"),
                        "source_pdf_url": row.get("source_pdf_url", ""),
                    },
                )

                topic_objs = []
                for topic_name in row.get("topics", []):
                    clean_name = topic_name.strip()[:200]
                    if not clean_name:
                        continue
                    topic, _ = SyllabusTopic.objects.get_or_create(
                        slug=slugify(clean_name)[:220],
                        defaults={"name": clean_name},
                    )
                    topic_objs.append(topic)
                if topic_objs:
                    q.topics.set(topic_objs)

                imported += 1

        label = "Validated" if options["dry_run"] else "Imported"
        self.stdout.write(self.style.SUCCESS(f"{label} {imported} questions from {len(files)} file(s)."))
