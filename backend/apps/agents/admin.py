from django.contrib import admin

from .models import SubtopicNote, TopicNote


@admin.register(TopicNote)
class TopicNoteAdmin(admin.ModelAdmin):
    list_display = ("topic", "model_name", "updated_at")
    search_fields = ("topic__name", "content_markdown")


@admin.register(SubtopicNote)
class SubtopicNoteAdmin(admin.ModelAdmin):
    list_display = ("subtopic", "model_name", "updated_at")
    search_fields = ("subtopic__name", "content_markdown")
