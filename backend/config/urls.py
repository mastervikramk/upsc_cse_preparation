from django.contrib import admin
from django.urls import path
from ninja import NinjaAPI

from apps.accounts.api import router as accounts_router
from apps.notifications.webhooks import brevo_webhook
from apps.agents.api import router as agents_router
from apps.questions.api import router as questions_router
from apps.questions.mains import router as mains_router
from apps.questions.csat import router as csat_router
from apps.syllabus.api import router as syllabus_router
from apps.study.api import router as study_router
from apps.study.workspace import search

api = NinjaAPI(title="UPSC Prep API", version="1.0.0")
api.get("/search", tags=["Search"])(search)
api.add_router("/auth", accounts_router, tags=["Auth"])
api.add_router("/syllabus", syllabus_router, tags=["Syllabus"])
api.add_router("/questions", questions_router, tags=["Questions"])
api.add_router("/mains", mains_router, tags=["Mains"])
api.add_router("/csat", csat_router, tags=["CSAT"])
api.add_router("/ai", agents_router, tags=["AI Agents"])
api.add_router("/study", study_router, tags=["Study"])

urlpatterns = [
    path("api/notifications/webhooks/brevo", brevo_webhook),
    path("admin/", admin.site.urls),
    path("api/", api.urls),
]
