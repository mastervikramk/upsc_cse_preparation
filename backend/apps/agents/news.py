"""Short extractive briefs from publisher text, independent of the chat provider."""
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree

import httpx
from bs4 import BeautifulSoup
from django.core.cache import cache
from django.utils import timezone
from ninja.errors import HttpError

PIB = "https://www.pib.gov.in/"
RBI = "https://www.rbi.org.in/pressreleases_rss.xml"
RELATED = {
    "economy": "economic trade exports imports finance financial inflation banking monetary investment gdp rbi",
    "environment": "climate emissions biodiversity pollution conservation forest wildlife renewable",
    "polity": "constitution parliament election judicial governance judiciary",
    "geography": "monsoon rivers rainfall cyclone weather",
    "science": "technology research space satellite isro scientific",
    "banking": "banks bank rbi deposit lending loans credit",
    "agriculture": "farmers agricultural crops farming",
    "culture": "heritage museum monuments archaeology",
}
STOP = set("of on for in and the to with a an india indian system functions issues general".split())


def words(text):
    return set(re.findall(r"[a-z]{3,}", text.lower())) - STOP


def terms(label):
    tokens = words(label)
    return tokens.union(*(RELATED.get(word, "").split() for word in tokens))


def paragraphs(body):
    for tag in body.select("script, style, nav, footer, p.head"):
        tag.decompose()
    return [" ".join(p.get_text().split()) for p in body.select("p, li") if not p.find("p")]


def pib_release(client, entry):
    title, prid = entry
    key = "pib-release:" + prid
    saved = cache.get(key)
    if saved is not None:
        return saved
    try:
        response = client.get(PIB + "PressReleasePage.aspx", params={"PRID": prid, "reg": 3, "lang": 1})
        response.raise_for_status()
        soup = BeautifulSoup(response.text, "html.parser")
        body = soup.select_one("#pibReleaseBody")
        stamp = soup.select_one("#PrDateTime")
        if not body or not stamp:
            return None
        match = re.search(r"\d{1,2}\s+[A-Za-z]{3}\s+\d{4}", stamp.get_text(" ", strip=True))
        if not match:
            return None
        date = datetime.strptime(match.group(), "%d %b %Y").date()
        result = (title, "PIB", date, paragraphs(body))
        cache.set(key, result, 86400)
        return result
    except (httpx.HTTPError, ValueError):
        return None


def pib_index(client):
    saved = cache.get("pib-index")
    if saved is not None:
        return saved
    response = client.get(PIB + "allRel.aspx?reg=3&lang=1")
    response.raise_for_status()
    soup = BeautifulSoup(response.text, "html.parser")
    entries = []
    for link in soup.select("a[href*='PRID=']"):
        match = re.search(r"PRID=(\d+)", link["href"])
        if match:
            entries.append((link.get_text(" ", strip=True), match[1]))
    cache.set("pib-index", entries, 3600)
    return entries


def rbi_releases(client):
    saved = cache.get("rbi-releases")
    if saved is not None:
        return saved
    response = client.get(RBI)
    response.raise_for_status()
    entries = []
    for item in ElementTree.fromstring(response.content).findall(".//item"):
        try:
            date = parsedate_to_datetime(item.findtext("pubDate") or "").date()
        except (TypeError, ValueError, OverflowError):
            continue
        body = BeautifulSoup(item.findtext("description") or "", "html.parser")
        entries.append((item.findtext("title") or "", "RBI", date, paragraphs(body)))
    cache.set("rbi-releases", entries, 3600)
    return entries


def brief(entry, keywords):
    title, source, date, paragraphs_text = entry
    if not 0 <= (timezone.localdate() - date).days <= 30:
        return None
    candidates = []
    for paragraph in paragraphs_text:
        paragraph = re.sub(r"^\d+\.\s+", "", paragraph)
        if not paragraph or not paragraph[0].isalpha():
            continue
        for sentence in re.split(r"(?<!Shri\.)(?<!Dr\.)(?<!Mr\.)(?<![A-Z]\.)(?<=[.!?])\s+(?=[A-Z])", paragraph):
            if not 65 <= len(sentence) <= 400 or not sentence.endswith((".", "!", "?")):
                continue
            if re.search(r"https?://|www\.|click here|press release:|manager \(communications\)", sentence, re.I):
                continue
            candidates.append(sentence)
    if not candidates or (keywords and not (words(title) & keywords or any(words(s) & keywords for s in candidates))):
        return None
    first = candidates[0]
    def importance(sentence):
        actions = {"approved", "announced", "introduced", "increased", "reduced", "launched", "decided"}
        return len(words(sentence) & keywords) + 2 * bool(words(sentence) & actions)
    others = [s for s in sorted(candidates[1:], key=importance, reverse=True)
              if s != first and len(s) + len(first) < 500]
    return {"source_name": source, "published_date": date.isoformat(),
            "summary": " ".join([first, *others[:1]])}


def official_news(label):
    keywords = set() if label.lower() == "current affairs & gk" else terms(label)
    releases = []
    failures = 0
    with httpx.Client(timeout=8) as client:
        try:
            entries = pib_index(client)
            matches = [(title, prid) for title, prid in entries if not keywords or words(title) & keywords]
            matches.sort(key=lambda pair: len(words(pair[0]) & keywords), reverse=True)
            with ThreadPoolExecutor(max_workers=3) as pool:
                pages = list(pool.map(lambda entry: pib_release(client, entry), matches[:6]))
                releases.extend(page for page in pages if page)
                if pages and not any(pages):
                    failures += 1
        except httpx.HTTPError:
            failures += 1
        try:
            releases.extend(rbi_releases(client))
        except (httpx.HTTPError, ElementTree.ParseError):
            failures += 1
    results = {}
    for entry in releases:
        item = brief(entry, keywords)
        if item:
            results[item["summary"]] = item
    if failures and not results:
        raise HttpError(503, "Could not check all publishers. Please try again later.")
    return sorted(results.values(), key=lambda item: item["published_date"], reverse=True)[:6]
