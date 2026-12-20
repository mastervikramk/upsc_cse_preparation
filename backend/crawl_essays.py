from crawl_mains import CACHE, BeautifulSoup, httpx, json, re

archive = "https://www.writiyias.com/2024/06/essay-questions-upsc-cse-mains-1995-to.html"
latest = "https://www.insightsonindia.com/2026/08/21/upsc-mains-2026-essay-question-paper-pdf-download-essay-paper/"


def save(year, prompts, source):
    rows = [dict(label=f"Q{i}", text=t, marks=None, words=None, source=source, answer="")
            for i, t in enumerate(prompts, 1)]
    print(year, len(rows))
    if rows:
        (CACHE / f"{year}-essay.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf8")


if __name__ == "__main__":
    CACHE.mkdir(exist_ok=True, parents=True)
    page = BeautifulSoup(httpx.get(archive, follow_redirects=True, timeout=25).raise_for_status().text, "html.parser")
    lines = list(page.select_one(".post-body").stripped_strings)
    for year in range(1995, 2013):
        if str(year) in lines and str(year+1) in lines:
            block = lines[lines.index(str(year))+1:lines.index(str(year+1))]
            prompts = []
            for line in re.split(r"\n|(?<=\?)(?=4\. Globalisation)", "\n".join(block)):
                match = re.match(r"^(\d+)[.)]\s*(.+)", line)
                if not match or int(match[1]) != len(prompts)+1:
                    print(year, "review", ascii(line[:45]))
                    break
                prompts.append(match[2])
            else:
                save(year, prompts, archive)
    page = BeautifulSoup(httpx.get(latest, follow_redirects=True, timeout=25).raise_for_status().text, "html.parser")
    lines = list(page.stripped_strings)
    start = lines.index("Section A")
    prompts = [lines[lines.index(f"{i}.", start)+1] for i in range(1,9)]
    save(2026, prompts, latest)
