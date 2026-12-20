from apps.syllabus.models import Subtopic, SyllabusTopic
from .tag_gs1 import Command as TagPaper


class Command(TagPaper):
    paper = "essay"
    start_year = 1995
    help = "Apply the four Essay themes after import_mains"

    def load_themes(self, syllabus):
        root, _ = SyllabusTopic.objects.update_or_create(
            slug="mains-essay",
            defaults=dict(name="Essay", exam_stage="mains", paper=self.paper, order=1),
        )
        return {
            name: Subtopic.objects.update_or_create(
                slug=f"mains-essay-gs{i}",
                defaults=dict(topic=root, parent=None, name=name, order=i),
            )[0]
            for i, name in enumerate(syllabus, 1)
        }
