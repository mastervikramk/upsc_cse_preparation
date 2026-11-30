import csv
import json
import re
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

YEAR_RE = re.compile(r"(\d{4})")


def _split_topics(subject: str, topics_raw: str) -> list[str]:
    names: list[str] = []
    if subject.strip():
        names.append(subject.strip())
    for part in topics_raw.split("|"):
        item = part.strip()
        if item and item not in names:
            names.append(item)
    return names


class Command(BaseCommand):
    help = "Convert data/csv/UPSC_PYQ_*_GS.csv files into data/json/<year>_prelims_gs.json."

    def handle(self, *args, **options):
        data_dir = Path(settings.BASE_DIR).parent / "data"
        csv_dir = data_dir / "csv"
        json_dir = data_dir / "json"
        json_dir.mkdir(parents=True, exist_ok=True)

        csv_files = sorted(csv_dir.glob("*.csv"))
        total = 0

        for csv_path in csv_files:
            match = YEAR_RE.search(csv_path.name)
            if not match:
                continue
            year = int(match.group(1))

            items = []
            with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
                reader = csv.DictReader(f)
                for idx, row in enumerate(reader, start=1):
                    q_text = (row.get("Question") or "").strip()
                    if not q_text:
                        continue

                    options_map = {}
                    for key in ("A", "B", "C", "D"):
                        val = (row.get(f"Option_{key}") or "").strip()
                        if val:
                            options_map[key] = val

                    items.append(
                        {
                            "year": int(row.get("Year") or year),
                            "exam_type": "prelims",
                            "paper": "prelims_gs",
                            "question_number": idx,
                            "question_text": q_text,
                            "options": options_map or None,
                            "official_answer": (row.get("Correct_Answer") or "").strip()[:8],
                            "topics": _split_topics(row.get("Subject") or "", row.get("Topics") or ""),
                            "explanation": (row.get("Explanation") or "").strip(),
                        }
                    )

            out_path = json_dir / f"{year}_prelims_gs.json"
            out_path.write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")
            total += len(items)
            self.stdout.write(f"  [OK] {csv_path.name} -> {out_path.name} ({len(items)} questions)")

        self.stdout.write(self.style.SUCCESS(f"Converted {total} questions across {len(csv_files)} CSV files."))
