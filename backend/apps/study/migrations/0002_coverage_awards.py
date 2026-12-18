from collections import defaultdict

from django.db import migrations


def existing_awards(apps, schema_editor):
    progress = apps.get_model("accounts", "UserSubtopicProgress")
    subtopic = apps.get_model("syllabus", "Subtopic")
    unlock = apps.get_model("study", "AchievementUnlock")
    groups = defaultdict(set)
    for subject, micro in subtopic.objects.filter(parent__isnull=False).values_list("topic_id", "pk"):
        groups[subject].add(micro)
    if not groups:
        return
    users = defaultdict(set)
    for user, micro in progress.objects.values_list("user_id", "subtopic_id"):
        users[user].add(micro)
    for user, done in users.items():
        if any(ids <= done for ids in groups.values()):
            unlock.objects.get_or_create(user_id=user, code="subject")
        if all(ids <= done for ids in groups.values()):
            unlock.objects.get_or_create(user_id=user, code="complete")


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_usersubtopicprogress"), ("study", "0001_initial")]
    operations = [migrations.RunPython(existing_awards, migrations.RunPython.noop)]
