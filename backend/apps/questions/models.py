from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.common.fields import embedding_field
from apps.syllabus.models import Subtopic, SyllabusTopic


class Question(models.Model):
    class ExamType(models.TextChoices):
        PRELIMS = "prelims", "Prelims"
        MAINS = "mains", "Mains"

    class Paper(models.TextChoices):
        PRELIMS_GS = "prelims_gs", "Prelims GS"
        CSAT = "csat", "CSAT"
        GS1 = "gs1", "Mains GS 1"
        GS2 = "gs2", "Mains GS 2"
        GS3 = "gs3", "Mains GS 3"
        GS4 = "gs4", "Mains GS 4"
        ESSAY = "essay", "Essay"

    year = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1995), MaxValueValidator(2026)],
        db_index=True,
    )
    exam_type = models.CharField(max_length=16, choices=ExamType.choices, db_index=True)
    paper = models.CharField(max_length=24, choices=Paper.choices, db_index=True)
    question_number = models.PositiveSmallIntegerField(null=True, blank=True)
    question_text = models.TextField()
    options = models.JSONField(null=True, blank=True, help_text="For Prelims MCQs: {'A': '...', 'B': '...'}")
    official_answer = models.CharField(max_length=8, blank=True, default="")
    marks = models.PositiveSmallIntegerField(null=True, blank=True)
    source_pdf_url = models.URLField(blank=True, default="")
    is_verified = models.BooleanField(default=False, db_index=True)
    topics = models.ManyToManyField(SyllabusTopic, blank=True, related_name="questions")
    subtopics = models.ManyToManyField(Subtopic, blank=True, related_name="questions")
    embedding = embedding_field()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-year", "paper", "question_number", "id"]
        indexes = [
            models.Index(fields=["exam_type", "year"]),
            models.Index(fields=["paper", "year"]),
        ]

    def __str__(self):
        num = f"Q{self.question_number}" if self.question_number else f"#{self.id}"
        return f"[{self.year} {self.get_paper_display()}] {num}"
