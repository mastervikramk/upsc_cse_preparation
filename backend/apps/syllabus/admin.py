from django.contrib import admin

from .models import Subtopic, SyllabusTopic


@admin.register(SyllabusTopic)
class SyllabusTopicAdmin(admin.ModelAdmin):
    list_display = ("name", "parent", "exam_stage", "paper", "order")
    list_filter = ("exam_stage", "paper")
    search_fields = ("name", "slug")
    prepopulated_fields = {"slug": ("name",)}
    ordering = ("paper", "order", "name")


@admin.register(Subtopic)
class SubtopicAdmin(admin.ModelAdmin):
    list_display = ("name", "topic", "parent", "order")
    list_filter = ("topic",)
    search_fields = ("name", "slug")
    prepopulated_fields = {"slug": ("name",)}
    ordering = ("topic", "order", "name")
