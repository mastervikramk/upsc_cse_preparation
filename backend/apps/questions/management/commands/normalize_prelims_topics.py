from django.core.management.base import BaseCommand
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import SyllabusTopic

CANONICAL_TOPICS = [
    "Economy",
    "Environment",
    "Polity",
    "Geography",
    "Science & Tech",
    "Current Affairs & GK",
    "Ancient Indian History",
    "Modern History",
    "Art & Culture",
    "Medieval History",
]

SUBJECT_MAP = {
    "economy": "Economy",
    "indian economy": "Economy",
    "environment & ecology": "Environment",
    "environment": "Environment",
    "indian polity": "Polity",
    "polity": "Polity",
    "indian polity & governance": "Polity",
    "indian geography": "Geography",
    "physical geography": "Geography",
    "world geography": "Geography",
    "geography": "Geography",
    "science & technology": "Science & Tech",
    "science & tech": "Science & Tech",
    "international relations": "Current Affairs & GK",
    "social issues & schemes": "Current Affairs & GK",
    "current affairs": "Current Affairs & GK",
    "ancient history": "Ancient Indian History",
    "ancient indian history": "Ancient Indian History",
    "modern history": "Modern History",
    "modern indian history": "Modern History",
    "art & culture": "Art & Culture",
    "medieval history": "Medieval History",
}

KEYWORD_RULES = [
    ("Polity", (
        "constitution", "parliament", "lok sabha", "rajya sabha", "president of india",
        "supreme court", "high court", "fundamental right", "directive principle",
        "panchayat", "municipality", "amendment", "governor", "election commission",
        "article ", "schedule", "cabinet", "attorney general", "comptroller", "bill",
    )),
    ("Economy", (
        "rbi", "reserve bank", "repo rate", "inflation", "gdp", "fiscal", "budget",
        "monetary policy", "balance of payments", "rupee", "sebi", "tax", "gst",
        "bank", "credit", "subsidy", "wto", "imf", "world bank", "poverty", "unemployment",
    )),
    ("Environment", (
        "biodiversity", "national park", "wildlife", "sanctuary", "biosphere", "wetland",
        "ramsar", "iucn", "endangered", "climate change", "carbon", "ozone", "mangrove",
        "forest", "ecology", "ecosystem", "pollution", "greenhouse", "species",
    )),
    ("Geography", (
        "river", "monsoon", "latitude", "longitude", "equator", "tropic", "plateau",
        "mountain", "himalaya", "soil", "ocean", "current", "earthquake", "volcano",
        "cyclone", "climate", "mineral", "coal", "petroleum", "peninsula", "glacier",
    )),
    ("Science & Tech", (
        "satellite", "isro", "orbit", "dna", "rna", "gene", "vaccine", "virus",
        "bacteria", "nuclear", "reactor", "laser", "quantum", "semiconductor",
        "hydrogen", "battery", "radiation", "enzyme", "vitamin", "alloy", "telescope",
    )),
    ("Ancient Indian History", (
        "harappa", "indus valley", "vedic", "rigveda", "buddha", "buddhism", "jain",
        "mahavira", "maurya", "ashoka", "gupta", "sangam", "chola", "satavahana",
        "kushana", "upanishad", "stupa", "chalcolithic", "megalith",
    )),
    ("Medieval History", (
        "mughal", "akbar", "aurangzeb", "babur", "sultanate", "delhi sultan", "alauddin",
        "tuglaq", "tughlaq", "vijayanagara", "bahmani", "maratha", "shivaji", "bhakti",
        "sufi", "kabir", "nanak", "mansabdari", "iqta", "zamindar",
    )),
    ("Modern History", (
        "gandhi", "nehru", "congress", "1857", "revolt", "satyagraha", "quit india",
        "swadeshi", "partition", "viceroy", "governor-general", "east india company",
        "act of 19", "act, 19", "cabinet mission", "simon commission", "tilak", "bose",
        "british", "champaran", "non-cooperation", "civil disobedience",
    )),
    ("Art & Culture", (
        "temple", "architecture", "sculpture", "painting", "fresco", "ajanta", "ellora",
        "classical dance", "bharatanatyam", "kathak", "music", "raga", "carnatic",
        "hindustani", "unesco", "handicraft", "festival", "nagara", "dravida",
    )),
]


def _classify_question(q: Question) -> str:
    for topic in q.topics.all():
        mapped = SUBJECT_MAP.get(topic.name.strip().lower())
        if mapped:
            return mapped

    blob = q.question_text.lower()
    if q.options:
        blob += " " + " ".join(str(v).lower() for v in q.options.values())

    best_topic = "Current Affairs & GK"
    best_score = 0
    for topic_name, keywords in KEYWORD_RULES:
        score = sum(1 for kw in keywords if kw in blob)
        if score > best_score:
            best_score = score
            best_topic = topic_name
    return best_topic


class Command(BaseCommand):
    help = "Create the 10 canonical Prelims topics and tag every Prelims question with one."

    def handle(self, *args, **options):
        canonical_map: dict[str, SyllabusTopic] = {}
        for idx, name in enumerate(CANONICAL_TOPICS, start=1):
            topic, _ = SyllabusTopic.objects.update_or_create(
                slug=slugify(name),
                defaults={
                    "name": name,
                    "parent": None,
                    "exam_stage": SyllabusTopic.ExamStage.PRELIMS,
                    "paper": "prelims_gs",
                    "order": idx,
                },
            )
            canonical_map[name] = topic

        questions = Question.objects.prefetch_related("topics").filter(exam_type=Question.ExamType.PRELIMS)
        counts = {name: 0 for name in CANONICAL_TOPICS}

        for q in questions:
            target_name = _classify_question(q)
            q.topics.add(canonical_map[target_name])
            counts[target_name] += 1

        # Keep only the 10 canonical rows in syllabus_topic.
        canonical_ids = [t.id for t in canonical_map.values()]
        SyllabusTopic.objects.exclude(id__in=canonical_ids).delete()

        for name in CANONICAL_TOPICS:
            self.stdout.write(f"  {name}: {counts[name]} questions")
        self.stdout.write(self.style.SUCCESS(f"Tagged {sum(counts.values())} Prelims questions."))
