import base64
import io
import json
import re
import shutil
from pathlib import Path

import httpx
import pymupdf
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.agents.llm import chat_complete, is_llm_configured

QUESTION_START_RE = re.compile(r"(?m)^\s*(\d{1,3})\.\s+")
PAREN_OPTION_RE = re.compile(r"\(([a-dA-D])\)\s*")
LINE_OPTION_RE = re.compile(r"(?m)^\s*([a-dA-D])[.)]\s+")
DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")

SKIP_PAGE_MARKERS = (
    "DO NOT OPEN THIS TEST BOOKLET",
    "IMPORTANT INSTRUCTIONS",
    "SPACE FOR ROUGH WORK",
)

DEFAULT_TESSERACT_PATHS = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
]


def _find_tesseract() -> str | None:
    on_path = shutil.which("tesseract")
    if on_path:
        return on_path
    for candidate in DEFAULT_TESSERACT_PATHS:
        if Path(candidate).exists():
            return candidate
    return None


def _ocr_with_tesseract(image_bytes: bytes, tesseract_cmd: str) -> str:
    import pytesseract
    from PIL import Image

    pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
    img = Image.open(io.BytesIO(image_bytes))
    return pytesseract.image_to_string(img, lang="eng")


def _is_ollama_ready() -> bool:
    try:
        r = httpx.get(f"{settings.OLLAMA_BASE_URL}/api/tags", timeout=2.0)
        if r.status_code != 200:
            return False
        models = [m.get("name", "") for m in r.json().get("models", [])]
        return any(settings.GLM_OCR_MODEL in name for name in models)
    except Exception:
        return False


def _ocr_with_glm(image_bytes: bytes) -> str:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    resp = httpx.post(
        f"{settings.OLLAMA_BASE_URL}/api/chat",
        json={
            "model": settings.GLM_OCR_MODEL,
            "stream": False,
            "messages": [
                {
                    "role": "user",
                    "content": "Text Recognition:",
                    "images": [b64],
                }
            ],
        },
        timeout=120.0,
    )
    resp.raise_for_status()
    return resp.json()["message"]["content"]


def _split_options(block: str) -> tuple[str, dict[str, str]]:
    parts = PAREN_OPTION_RE.split(block)
    if len(parts) < 3:
        parts = LINE_OPTION_RE.split(block)

    q_text = parts[0].strip()
    options: dict[str, str] = {}
    for i in range(1, len(parts) - 1, 2):
        key = parts[i].upper()
        val = parts[i + 1].strip()
        if key in {"A", "B", "C", "D"} and val:
            options[key] = val
    return q_text, options


def _parse_json_array(raw: str) -> list[dict]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned)
    data = json.loads(cleaned)
    return data if isinstance(data, list) else []


def _extract_with_regex(text: str, year: int, paper: str) -> list[dict]:
    matches = list(QUESTION_START_RE.finditer(text))
    items = []
    for idx, match in enumerate(matches):
        q_num = int(match.group(1))
        if q_num < 1 or q_num > 150:
            continue
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(text)
        block = text[start:end].strip()
        q_text, options = _split_options(block)

        if q_text:
            items.append(
                {
                    "year": year,
                    "exam_type": "prelims",
                    "paper": paper,
                    "question_number": q_num,
                    "question_text": q_text,
                    "options": options or None,
                    "official_answer": "",
                    "topics": [],
                }
            )
    return items


def _extract_page_with_vision(image_bytes: bytes, year: int, paper: str) -> list[dict]:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    prompt = (
        f"Extract all English-language UPSC Prelims ({year}, {paper}) multiple-choice questions from this page. "
        "Skip Hindi text and instructions. Return ONLY a JSON array where each object has: "
        '{"question_number": int, "question_text": str, "options": {"A": str, "B": str, "C": str, "D": str}}.'
    )
    resp = httpx.post(
        f"{settings.LLM_BASE_URL}/chat/completions",
        headers={"Authorization": f"Bearer {settings.LLM_API_KEY}"},
        json={
            "model": settings.LLM_MODEL,
            "temperature": 0.0,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                    ],
                }
            ],
        },
        timeout=60.0,
    )
    resp.raise_for_status()
    rows = _parse_json_array(resp.json()["choices"][0]["message"]["content"])
    for row in rows:
        row["year"] = year
        row["exam_type"] = "prelims"
        row["paper"] = paper
        row.setdefault("official_answer", "")
        row.setdefault("topics", [])
    return rows


def _extract_text_with_llm(text: str, year: int, paper: str) -> list[dict]:
    system_prompt = (
        "You extract UPSC Prelims MCQs into strict JSON. "
        "Return ONLY a JSON array of objects with keys: "
        "question_number (int), question_text (str), options (dict A-D), topics (list of 1-2 short UPSC subject tags)."
    )
    raw = chat_complete(system_prompt, f"Year: {year}, Paper: {paper}\n\nText:\n{text}")
    rows = _parse_json_array(raw)
    for row in rows:
        row["year"] = year
        row["exam_type"] = "prelims"
        row["paper"] = paper
        row.setdefault("official_answer", "")
        row.setdefault("topics", [])
    return rows


def _should_skip_page(page: pymupdf.Page, ocr_fn) -> bool:
    rect = page.rect
    header_clip = pymupdf.Rect(0, 0, rect.width, rect.height * 0.20)
    header_bytes = page.get_pixmap(dpi=120, clip=header_clip).tobytes("png")
    sample = ocr_fn(header_bytes)

    if len(DEVANAGARI_RE.findall(sample)) >= 3:
        return True
    upper = sample.upper()
    if any(marker in upper for marker in SKIP_PAGE_MARKERS):
        return True
    return False


def _ocr_two_columns(page: pymupdf.Page, ocr_fn) -> str:
    rect = page.rect
    top = rect.height * 0.03
    bottom = rect.height * 0.94
    left_clip = pymupdf.Rect(0, top, rect.width * 0.51, bottom)
    right_clip = pymupdf.Rect(rect.width * 0.49, top, rect.width, bottom)

    left_text = ocr_fn(page.get_pixmap(dpi=180, clip=left_clip).tobytes("png"))
    right_text = ocr_fn(page.get_pixmap(dpi=180, clip=right_clip).tobytes("png"))
    combined = f"{left_text}\n{right_text}"

    # Drop any stray Devanagari lines if a bilingual page sneaks through.
    clean_lines = [line for line in combined.splitlines() if len(DEVANAGARI_RE.findall(line)) < 3]
    return "\n".join(clean_lines)


class Command(BaseCommand):
    help = "Extract English UPSC Prelims questions from a PDF into a year-wise JSON file."

    def add_arguments(self, parser):
        parser.add_argument("--pdf", required=True, help="Path to the UPSC Prelims PDF file.")
        parser.add_argument("--year", type=int, required=True, help="Exam year (1995-2026).")
        parser.add_argument("--paper", default="prelims_gs", choices=["prelims_gs", "csat"])
        parser.add_argument("--out", help="Output JSON path (defaults to ../data/json/<year>_<paper>.json).")
        parser.add_argument(
            "--ocr-engine",
            default="auto",
            choices=["auto", "glm-ocr", "tesseract", "vision"],
            help="OCR engine for scanned pages.",
        )

    def handle(self, *args, **options):
        pdf_path = Path(options["pdf"])
        if not pdf_path.exists():
            raise CommandError(f"PDF not found: {pdf_path}")

        year = options["year"]
        paper = options["paper"]
        engine = options["ocr_engine"]
        out_path = Path(options["out"]) if options["out"] else (
            Path(settings.BASE_DIR).parent / "data" / "json" / f"{year}_{paper}.json"
        )
        out_path.parent.mkdir(parents=True, exist_ok=True)

        tesseract_cmd = _find_tesseract()
        ollama_ready = _is_ollama_ready()

        use_glm = engine == "glm-ocr" or (engine == "auto" and ollama_ready)
        use_vision = engine == "vision" or (engine == "auto" and not use_glm and is_llm_configured())
        use_tesseract = engine == "tesseract" or (
            engine == "auto" and not use_glm and not use_vision and tesseract_cmd is not None
        )

        ocr_fn = None
        if use_glm:
            ocr_fn = _ocr_with_glm
        elif use_tesseract and tesseract_cmd:
            ocr_fn = lambda img: _ocr_with_tesseract(img, tesseract_cmd)

        doc = pymupdf.open(pdf_path)
        all_questions: list[dict] = []
        ocr_text_pages: list[str] = []
        skipped_scanned = 0
        skipped_hindi_or_instr = 0

        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text").strip()
            if len(text) < 80:
                if use_vision:
                    pix = page.get_pixmap(dpi=180)
                    all_questions.extend(_extract_page_with_vision(pix.tobytes("png"), year, paper))
                elif ocr_fn is not None:
                    if _should_skip_page(page, ocr_fn):
                        skipped_hindi_or_instr += 1
                        continue
                    ocr_text_pages.append(_ocr_two_columns(page, ocr_fn))
                    if idx % 5 == 0:
                        self.stdout.write(f"  OCR processed {idx}/{len(doc)} pages (skipped {skipped_hindi_or_instr} Hindi/instr)...")
                else:
                    skipped_scanned += 1
                continue

            if len(DEVANAGARI_RE.findall(text)) > 30:
                skipped_hindi_or_instr += 1
                continue
            if any(marker in text.upper() for marker in SKIP_PAGE_MARKERS):
                skipped_hindi_or_instr += 1
                continue

            if is_llm_configured() and engine not in {"tesseract", "glm-ocr"}:
                all_questions.extend(_extract_text_with_llm(text, year, paper))
            else:
                all_questions.extend(_extract_with_regex(text, year, paper))

        if ocr_text_pages:
            combined_ocr = "\n".join(ocr_text_pages)
            all_questions.extend(_extract_with_regex(combined_ocr, year, paper))

        if skipped_scanned:
            raise CommandError(
                f"{skipped_scanned} scanned page(s) need OCR, but no OCR engine is ready. "
                "Run `ollama pull glm-ocr` (recommended), install Tesseract, or set LLM_API_KEY."
            )

        seen = set()
        deduped = []
        for q in all_questions:
            num = q.get("question_number")
            if num is not None and num in seen:
                continue
            if num is not None:
                seen.add(num)
            deduped.append(q)

        out_path.write_text(json.dumps(deduped, indent=2, ensure_ascii=False), encoding="utf-8")
        self.stdout.write(
            self.style.SUCCESS(
                f"Saved {len(deduped)} English questions to {out_path} "
                f"(skipped {skipped_hindi_or_instr} Hindi/instruction pages)"
            )
        )
