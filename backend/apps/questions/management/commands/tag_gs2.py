from .tag_gs1 import Command as TagPaper


class Command(TagPaper):
    paper = "gs2"
    help = "Apply GS II tags after import_mains"
