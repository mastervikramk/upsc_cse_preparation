# CSAT question bank

From the backend directory run `python manage.py migrate` and `python manage.py import_csat` with the project virtual environment active. The import uses `data/json/csat.json`, validates all 16 papers and updates existing questions by paper, year and question number. Keep the extracted booklet order stable to preserve attempt history.

The bank uses the [PrepLord text editions](https://www.preplord.com/upsc-pyq/download-papers) and their matching keys. Treat the keys as provisional. The seven dropped questions and 21 early decision-making questions have no binary score. Subject and skill tags combine source categories with rule-based classification.

The PDF reader uses separate answer sheets. Original booklets may use different numbering. The inline figures need local files at `data/pdfs/{year}/csat_paper.pdf`. Page mappings are in `apps/questions/csat_pages.py`.

For extraction maintenance, run `python backend/extract_csat.py` from the repository root. For each year it expects the following local inputs in `data/pdfs/{year}/`.

- `csat_text.pdf` from `https://www.preplord.com/pdfs/upsc-prelims-csat-{year}.pdf`
- `csat_index.txt` containing pipe-separated visible text from `https://www.preplord.com/upsc-pyq/csat/{year}` using BeautifulSoup's `get_text("|", strip=True)`

Review changes in shared passage boundaries, superscripts, figures and answer order before reimporting. The extraction script includes corrections for the local text editions.
