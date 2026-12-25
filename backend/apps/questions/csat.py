"""Read original CSAT booklets without lossy OCR of diagrams or passages."""
from functools import lru_cache
from typing import Literal

import pymupdf
from django.conf import settings
from django.http import FileResponse, HttpResponse
from ninja import Router, Schema
from ninja.errors import HttpError
from pydantic import Field

from apps.accounts.auth import StudentAuth
from .models import CsatSheet

router = Router()
Kind = Literal["paper", "key"]


def document(year, kind):
    if not 2011 <= year <= 2026:
        raise HttpError(404, "Unknown CSAT paper")
    return settings.BASE_DIR.parent / "data" / "pdfs" / str(year) / f"csat_{kind}.pdf"


@lru_cache(maxsize=64)
def count_pages(path, modified):
    with pymupdf.open(path) as pdf:
        return len(pdf)


def pages(path):
    return count_pages(path, path.stat().st_mtime_ns) if path.is_file() else 0


@router.get("/papers")
def papers(request):
    return [dict(year=y, paper=pages(document(y, "paper")), key=pages(document(y, "key")))
            for y in range(2026, 2010, -1) if document(y, "paper").is_file()]


@router.get("/papers/{year}/{kind}")
def booklet(request, year: int, kind: Kind):
    path = document(year, kind)
    if not path.is_file():
        raise HttpError(404, "PDF unavailable")
    return FileResponse(path.open("rb"), content_type="application/pdf", filename=f"CSAT-{year}-{kind}.pdf")


@router.get("/papers/{year}/{kind}/{number}")
def page(request, year: int, kind: Kind, number: int):
    path = document(year, kind)
    if not 1 <= number <= pages(path):
        raise HttpError(404, "Page unavailable")
    with pymupdf.open(path) as pdf:
        source = pdf[number - 1]
        scale = 1800 / max(source.rect.width, source.rect.height)
        pix = source.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB)
        response = HttpResponse(pix.tobytes("jpeg", jpg_quality=90), content_type="image/jpeg")
        response["Cache-Control"] = "private, max-age=86400"
        return response


class SheetIn(Schema):
    answers: str = Field(pattern=r"^[ABCD-]{80}$")


@router.get("/sheets", auth=StudentAuth())
def sheets(request):
    return {str(s.year): s.answers for s in CsatSheet.objects.filter(user=request.auth)}


@router.put("/sheets/{year}", auth=StudentAuth())
def save_sheet(request, year: int, payload: SheetIn):
    if not document(year, "paper").is_file():
        raise HttpError(404, "Paper unavailable")
    CsatSheet.objects.update_or_create(user=request.auth, year=year, defaults={"answers": payload.answers})
    return {"ok": True}
