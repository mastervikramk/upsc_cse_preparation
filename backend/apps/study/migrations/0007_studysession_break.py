from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("study", "0006_revisionsheet")]

    operations = [
        migrations.AddField(
            model_name="studysession", name="break_started", field=models.DateTimeField(null=True)
        ),
        migrations.AddField(
            model_name="studysession", name="break_minutes", field=models.PositiveIntegerField(null=True)
        ),
    ]
