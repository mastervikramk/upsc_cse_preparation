from django.contrib import admin

from .models import Question


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("id", "year", "exam_type", "paper", "question_number", "short_text", "is_verified")
    list_filter = ("exam_type", "paper", "year", "is_verified")
    search_fields = ("question_text",)
    filter_horizontal = ("topics", "subtopics")
    list_editable = ("is_verified",)
    ordering = ("-year", "paper", "question_number")

    @admin.display(description="Question")
    def short_text(self, obj):
        return (obj.question_text[:90] + "...") if len(obj.question_text) > 90 else obj.question_text
