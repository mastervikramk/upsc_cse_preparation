from django.db import models

from apps.syllabus.models import Subtopic, SyllabusTopic


class TopicNote(models.Model):
    topic = models.OneToOneField(SyllabusTopic, on_delete=models.CASCADE, related_name="ai_note")
    content_markdown = models.TextField()
    pyq_summary = models.JSONField(default=dict, blank=True)
    citations = models.JSONField(default=list, blank=True)
    model_name = models.CharField(max_length=64, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Notes: {self.topic.name}"


class SubtopicNote(models.Model):
    subtopic = models.OneToOneField(Subtopic, on_delete=models.CASCADE, related_name="ai_note")
    content_markdown = models.TextField()
    pyq_summary = models.JSONField(default=dict, blank=True)
    citations = models.JSONField(default=list, blank=True)
    model_name = models.CharField(max_length=64, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Notes: {self.subtopic.name}"
