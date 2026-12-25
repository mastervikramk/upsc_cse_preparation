from django.conf import settings
from django.db import models
from django.utils import timezone


class Owned(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

    class Meta:
        abstract = True


class RevisionSheet(Owned):
    theme = models.ForeignKey("syllabus.Subtopic", on_delete=models.CASCADE)
    reference = models.CharField(max_length=80)
    reviews = models.PositiveIntegerField(default=0)
    due = models.DateField()
    last_review = models.DateField(null=True)

    class Meta:
        unique_together = ("user", "theme")


class StudyProfile(Owned):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    goal = models.PositiveIntegerField(default=60)
    available = models.PositiveIntegerField(default=60)
    focus = models.PositiveIntegerField(default=25)
    short = models.PositiveIntegerField(default=5)
    long = models.PositiveIntegerField(default=15)


class Roadmap(Owned):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    start = models.DateField(default=timezone.localdate)
    deadline = models.DateField(null=True)
    initial = models.PositiveIntegerField()
    history = models.JSONField(default=dict)

    @classmethod
    def for_user(cls, user):
        return cls.objects.select_for_update().get_or_create(
            user=user, defaults={"initial": lambda: cls.count_notes(user)}
        )[0]

    @staticmethod
    def count_notes(user):
        from apps.accounts.models import UserSubtopicProgress
        return UserSubtopicProgress.completed(user).filter(
            subtopic__parent__isnull=False, subtopic__topic__paper="prelims_gs",
            subtopic__topic__order__gt=0, subtopic__topic__parent__isnull=True
        ).count()

    def record(self):
        self.history[timezone.localdate().isoformat()] = self.count_notes(self.user)
        self.save(update_fields=["history"])


class StudyTask(Owned):
    title = models.CharField(max_length=200)
    day = models.DateField()
    kind = models.CharField(max_length=16)
    minutes = models.PositiveIntegerField()
    topic = models.ForeignKey("syllabus.SyllabusTopic", null=True, on_delete=models.SET_NULL)
    subtopic = models.ForeignKey("syllabus.Subtopic", null=True, on_delete=models.SET_NULL)
    completed = models.DateTimeField(null=True)
    suggestion = models.CharField(max_length=100, blank=True)
    dismissed = models.BooleanField(default=False)


class RevisionSchedule(Owned):
    task = models.OneToOneField(StudyTask, on_delete=models.CASCADE)
    source = models.ForeignKey(StudyTask, related_name="reviews", on_delete=models.CASCADE)
    interval = models.PositiveIntegerField()

    class Meta:
        unique_together = ("source", "interval")


class StudySession(Owned):
    history_hidden = models.BooleanField(default=False)
    mode = models.CharField(max_length=16)
    subtopic = models.ForeignKey("syllabus.Subtopic", null=True, on_delete=models.SET_NULL)
    topic = models.ForeignKey("syllabus.SyllabusTopic", null=True, on_delete=models.SET_NULL)
    task = models.ForeignKey(StudyTask, null=True, on_delete=models.SET_NULL)
    started = models.DateTimeField()
    running_since = models.DateTimeField(null=True)
    break_started = models.DateTimeField(null=True)
    break_minutes = models.PositiveIntegerField(null=True)
    ended = models.DateTimeField(null=True)
    target = models.PositiveIntegerField(default=0)
    seconds = models.PositiveIntegerField(default=0)
    segments = models.JSONField(default=list)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user"], condition=models.Q(ended=None), name="one_live_timer")
        ]


class QuestionAttempt(Owned):
    question = models.ForeignKey("questions.Question", on_delete=models.CASCADE)
    choice = models.CharField(max_length=8)
    correct = models.BooleanField(null=True)
    created = models.DateTimeField(default=timezone.now)


class QuestionBookmark(Owned):
    question = models.ForeignKey("questions.Question", on_delete=models.CASCADE)

    class Meta:
        unique_together = ("user", "question")


class AchievementUnlock(Owned):
    code = models.CharField(max_length=32)
    created = models.DateTimeField(default=timezone.now)

    class Meta:
        unique_together = ("user", "code")


class DailyActivity(Owned):
    day = models.DateField()
    seconds = models.PositiveIntegerField()
    questions = models.PositiveIntegerField()
    revisions = models.PositiveIntegerField()

    class Meta:
        unique_together = ("user", "day")
