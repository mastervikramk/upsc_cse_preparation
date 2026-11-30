from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

ART_CULTURE_TREE = [
    ("Art and Craft in India", [
        ("Classical & Folk Dance Forms", ("bharatanatyam", "kathak", "kathakali", "kuchipudi", "odissi", "manipuri", "mohiniyattam", "sattriya", "chhau", "garba", "bihu", "dance")),
        ("Music — Ragas, Traditions & Musicians", ("hindustani", "carnatic", "raga", "dhrupad", "khayal", "thumri", "tansen", "thyagaraja", "tyagaraja", "purandara dasa", "sitar", "tabla", "music")),
        ("Folk Traditions, Festivals & Martial Arts", ("kalaripayattu", "silambam", "gatka", "thang-ta", "hornbill", "chapchar kut", "losar", "pongal", "onam", "kumbh", "puppet", "yakshagana", "koodiyattam")),
        ("Painting Schools & Styles", ("madhubani", "warli", "pattachitra", "kalamkari", "phad", "gond", "mughal painting", "pahari", "kangra", "kishangarh", "bani thani", "tanjore", "miniature")),
        ("Artists, Performers & Cultural Personalities", ("rukmini devi", "birju maharaj", "ravi shankar", "bismillah khan", "bhimsen joshi", "m.s. subbulakshmi", "amrita sher-gil", "raja ravi varma")),
        ("Cultural Institutions & UNESCO Heritage", ("unesco", "intangible cultural heritage", "sangeet natak", "lalit kala", "sahitya akademi", "ccrt", "world heritage")),
        ("Handicrafts, Textiles & Regional Crafts", ("banarasi", "kanjeevaram", "chanderi", "pochampally", "ikat", "pashmina", "bidriware", "blue pottery", "gi tag", "textile", "embroidery")),
    ]),
    ("Indian Culture and Heritage", [
        ("Tribes & Indigenous Communities", ("tribe", "pvgt", "pvtg", "gond", "bhil", "santhal", "toda", "jarawa", "sentinelese", "shompen", "changpa", "bonda")),
        ("Indian Languages & Linguistic Heritage", ("classical language", "eighth schedule", "tamil", "sanskrit", "kannada", "telugu", "malayalam", "odia", "pali", "prakrit")),
        ("Ancient Indian Science & Mathematics", ("aryabhata", "varahamihira", "brahmagupta", "charaka", "sushruta", "bhaskaracharya", "lilavati", "zero", "decimal")),
        ("National Symbols & Emblems", ("national emblem", "satyameva jayate", "national flag", "national anthem", "national song", "ashoka chakra", "sarnath")),
        ("Calendars, Eras & Chronology Systems", ("saka era", "vikram samvat", "gupta era", "hijri", "national calendar", "chaitra")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Art & Culture Level 2 subtopics & Level 3 microthemes and tag all Art & Culture questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("art-culture", ART_CULTURE_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Art & Culture subtopics, {micros} microthemes, and tagged {tagged} questions."
            )
        )
