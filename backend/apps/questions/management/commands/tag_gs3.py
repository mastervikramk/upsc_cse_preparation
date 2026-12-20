from .tag_gs1 import Command as TagPaper


class Command(TagPaper):
    paper = "gs3"
    help = "Apply GS III tags after import_mains"
