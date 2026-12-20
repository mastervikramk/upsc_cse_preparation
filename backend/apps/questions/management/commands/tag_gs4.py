from .tag_gs1 import Command as TagPaper


class Command(TagPaper):
    paper = "gs4"
    help = "Apply GS IV tags after import_mains"
