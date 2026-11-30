import json
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand


def _has_questions(json_path: Path) -> bool:
    if not json_path.exists():
        return False
    try:
        data = json.loads(json_path.read_text(encoding="utf-8"))
        return isinstance(data, list) and len(data) > 0
    except Exception:
        return False


class Command(BaseCommand):
    help = "Run OCR over data/pdfs/<year>/prelims_gs_paper.pdf (1995-2026) and save year-wise JSON."

    def add_arguments(self, parser):
        parser.add_argument("--from-year", type=int, default=1995)
        parser.add_argument("--to-year", type=int, default=2026)
        parser.add_argument("--paper", default="prelims_gs", choices=["prelims_gs", "csat"])
        parser.add_argument(
            "--ocr-engine",
            default="glm-ocr",
            choices=["auto", "glm-ocr", "tesseract", "vision"],
        )
        parser.add_argument("--overwrite", action="store_true", help="Re-run OCR even if JSON already has data.")

    def handle(self, *args, **options):
        data_dir = Path(settings.BASE_DIR).parent / "data"
        pdfs_dir = data_dir / "pdfs"
        json_dir = data_dir / "json"
        json_dir.mkdir(parents=True, exist_ok=True)

        paper = options["paper"]
        engine = options["ocr_engine"]

        for year in range(options["from_year"], options["to_year"] + 1):
            pdf_path = pdfs_dir / str(year) / f"{paper}_paper.pdf"
            out_path = json_dir / f"{year}_{paper}.json"

            if not pdf_path.exists():
                self.stdout.write(f"[{year}] Skipped (missing {pdf_path.name})")
                continue

            if not options["overwrite"] and _has_questions(out_path):
                self.stdout.write(f"[{year}] Skipped (already extracted: {out_path.name})")
                continue

            self.stdout.write(f"[{year}] Running {engine} on {pdf_path.name}...")
            try:
                call_command(
                    "extract_prelims_pdf",
                    pdf=str(pdf_path),
                    year=year,
                    paper=paper,
                    out=str(out_path),
                    ocr_engine=engine,
                )
            except Exception as exc:
                self.stdout.write(self.style.ERROR(f"[{year}] Failed: {exc}"))
