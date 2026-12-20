"""Run from backend. Cache one UTF-8 JSON file per public Mains paper."""
import json
import re
import time
from pathlib import Path

import httpx
from bs4 import BeautifulSoup

CACHE = Path(__file__).resolve().parents[1] / "data/json/mains"


def parse(html, url):
    records = []
    for item in BeautifulSoup(html, "html.parser").select("li.apyq-q"):
        title = item.select_one(".apyq-q-title")
        meta = item.select_one(".apyq-q-meta").get_text(" ", strip=True)
        marks = re.search(r"(\d+(?:\.\d+)?) marks?", meta)
        words = re.search(r"(\d+) words?", meta)
        records.append(dict(
            label=item.select_one(".apyq-q-num").get_text(strip=True),
            text=title.get_text(" ", strip=True),
            marks=marks[1] if marks else None,
            words=int(words[1]) if words else None,
            answer=title["href"], source=url,
        ))
    if not records:
        raise ValueError("No questions")
    return records


def crawl():
    CACHE.mkdir(parents=True, exist_ok=True)
    with httpx.Client(follow_redirects=True, timeout=25) as client:
        for year in range(2026, 2012, -1):
            for paper in ("gs1", "gs2", "gs3", "gs4", "essay"):
                path = CACHE / f"{year}-{paper}.json"
                if path.exists():
                    continue
                slug = paper.replace("gs", "gs-paper-")
                url = f"https://anantamias.com/upsc-mains-{year}-{slug}-question-paper/"
                try:
                    response = client.get(url)
                    response.raise_for_status()
                    rows = parse(response.text, url)
                    path.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf8")
                    print(path.name, len(rows), flush=True)
                except (httpx.HTTPError, ValueError, AttributeError, KeyError) as error:
                    print(path.name, error, flush=True)
                time.sleep(1)


if __name__ == "__main__":
    crawl()
