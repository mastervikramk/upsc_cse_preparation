import re
from pathlib import Path

import httpx
from django.conf import settings
from django.core.management.base import BaseCommand

SOURCE_URL = "https://educationprovince.com/upsc-prelims-previous-year-question-papers/"
ROW_RE = re.compile(r"<tr[^>]*>(.*?)</tr>", re.I | re.S)
CELL_RE = re.compile(r"<t[dh][^>]*>(.*?)</t[dh]>", re.I | re.S)
LINK_RE = re.compile(
    r'href=["\'](https://drive\.google\.com/file/d/([^/"\']+)[^"\']*)["\'][^>]*>(.*?)</a>',
    re.I | re.S,
)


def _strip_tags(html: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html)).strip()


def _download_drive_file(client: httpx.Client, file_id: str, dest: Path) -> bool:
    if dest.exists() and dest.stat().st_size > 1000:
        return True

    url = f"https://drive.google.com/uc?export=download&id={file_id}"
    resp = client.get(url, follow_redirects=True, timeout=60.0)
    resp.raise_for_status()

    # Handle Google Drive virus-scan confirmation page for larger files.
    if not resp.content.startswith(b"%PDF"):
        confirm_match = re.search(r"confirm=([0-9A-Za-z_-]+)", resp.text)
        uuid_match = re.search(r'name="uuid"\s+value="([^"]+)"', resp.text)
        if confirm_match:
            params = {"export": "download", "id": file_id, "confirm": confirm_match.group(1)}
            if uuid_match:
                params["uuid"] = uuid_match.group(1)
            resp = client.get("https://drive.usercontent.google.com/download", params=params, follow_redirects=True, timeout=60.0)
            resp.raise_for_status()

    if not resp.content.startswith(b"%PDF"):
        return False

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(resp.content)
    return True


def _parse_entries(html: str) -> list[dict]:
    entries = []
    seen_gs_years = set()

    for row in ROW_RE.findall(html):
        if "drive.google.com" not in row:
            continue
        cells = [_strip_tags(c) for c in CELL_RE.findall(row)]
        if not cells or not re.fullmatch(r"\d{4}", cells[0]):
            continue

        year = int(cells[0])
        # The page lists GS (2026-2011) first, then CSAT (2026-2011), then GS (2010-1995).
        if year >= 2011 and year in seen_gs_years:
            paper = "csat"
        else:
            paper = "prelims_gs"
            seen_gs_years.add(year)

        for _, file_id, raw_label in LINK_RE.findall(row):
            label = _strip_tags(raw_label).lower()
            kind = "key" if "key" in label else "paper"
            entries.append({"year": year, "paper": paper, "kind": kind, "file_id": file_id})

    return entries


class Command(BaseCommand):
    help = "Scrape and download UPSC Prelims PDFs (1995-2026) into data/pdfs/<year>/."

    def add_arguments(self, parser):
        parser.add_argument("--years", nargs="*", type=int, help="Optional list of years to download.")
        parser.add_argument("--paper", choices=["prelims_gs", "csat"], help="Download only one paper type.")
        parser.add_argument("--skip-keys", action="store_true", help="Skip downloading answer key PDFs.")

    def handle(self, *args, **options):
        out_root = Path(settings.BASE_DIR).parent / "data" / "pdfs"
        headers = {"User-Agent": "Mozilla/5.0"}

        with httpx.Client(headers=headers) as client:
            page = client.get(SOURCE_URL, follow_redirects=True, timeout=20.0)
            page.raise_for_status()
            entries = _parse_entries(page.text)

            if options["years"]:
                target_years = set(options["years"])
                entries = [e for e in entries if e["year"] in target_years]
            if options["paper"]:
                entries = [e for e in entries if e["paper"] == options["paper"]]
            if options["skip_keys"]:
                entries = [e for e in entries if e["kind"] != "key"]

            self.stdout.write(f"Found {len(entries)} PDFs to sync into {out_root}")
            ok_count = 0
            for item in entries:
                dest = out_root / str(item["year"]) / f"{item['paper']}_{item['kind']}.pdf"
                try:
                    if _download_drive_file(client, item["file_id"], dest):
                        ok_count += 1
                        self.stdout.write(f"  [OK] {dest.relative_to(out_root.parent)}")
                    else:
                        self.stdout.write(self.style.WARNING(f"  [SKIP] Not a PDF: {item['file_id']}"))
                except Exception as exc:
                    self.stdout.write(self.style.ERROR(f"  [ERR] {dest.name}: {exc}"))

        self.stdout.write(self.style.SUCCESS(f"Downloaded/verified {ok_count}/{len(entries)} PDFs."))
