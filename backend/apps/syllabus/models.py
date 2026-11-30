from django.db import models


class SyllabusTopic(models.Model):
    class ExamStage(models.TextChoices):
        PRELIMS = "prelims", "Prelims"
        MAINS = "mains", "Mains"
        BOTH = "both", "Both"

    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="children",
    )
    exam_stage = models.CharField(max_length=16, choices=ExamStage.choices, default=ExamStage.BOTH)
    paper = models.CharField(max_length=32, blank=True, default="")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "syllabus_topic"
        ordering = ["order", "name"]
        indexes = [models.Index(fields=["parent", "order"])]

    def __str__(self):
        return f"{self.parent.name} > {self.name}" if self.parent else self.name


class Subtopic(models.Model):
    topic = models.ForeignKey(SyllabusTopic, on_delete=models.CASCADE, related_name="subtopics")
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="children",
    )
    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "syllabus_topic_subtopic"
        ordering = ["topic__order", "order", "name"]
        indexes = [models.Index(fields=["topic", "parent", "order"])]

    def __str__(self):
        if self.parent:
            return f"{self.topic.name} > {self.parent.name} > {self.name}"
        return f"{self.topic.name} > {self.name}"
