from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

ANCIENT_HISTORY_TREE = [
    ("Politics and Society", [
        ("Ancient Sites, Geography & Chronology", ("burzahom", "chalcolithic", "megalith", "mesolithic", "neolithic", "palaeolithic", "bhimbetka", "chronology")),
        ("Ancient Trade, Economy & Guilds", ("shreni", "guild", "punch-marked", "coin", "port", "tamralipti", "sopara", "barygaza", "roman trade", "vishti")),
        ("Gupta Empire — Polity & Society", ("gupta", "chandragupta ii", "samudragupta", "kumargupta", "vikramaditya", "bhukti", "vishaya", "nalanda")),
        ("Mauryan Empire & Ashoka", ("maurya", "chandragupta maurya", "ashoka", "bindusara", "arthashastra", "kautilya", "chanakya", "dhamma", "megasthenes", "indica")),
        ("Post-Gupta North India (Harsha to Rajputs)", ("harshavardhana", "harsha", "kannauj", "pratihara", "pala", "rajput", "chalukya", "rashtrakuta")),
        ("Indus Valley & Harappan Civilization", ("harappa", "mohenjodaro", "lothal", "dholavira", "kalibangan", "rakhigarhi", "indus valley", "seal", "dockyard")),
        ("South Indian & Deccan Kingdoms", ("satavahana", "chola", "chera", "pandya", "pallava", "sangam", "kakatiya", "hoysala", "tamilakam")),
        ("Post-Mauryan States & Foreign Invasions", ("shunga", "kanva", "kushana", "kanishka", "indo-greek", "saka", "parthian", "gandhara")),
        ("Vedic Age & Aryan Society", ("rigveda", "vedic", "aryan", "sabha", "samiti", "dasarajna", "varna", "ashrama", "rajan")),
        ("Mahajanapadas & Rise of Magadha", ("mahajanapada", "magadha", "avanti", "kosala", "vajji", "bimbisara", "ajatashatru", "nanda")),
    ]),
    ("Architecture", [
        ("Temple Architecture & Styles", ("nagara", "dravida", "vesara", "shikhara", "garbhagriha", "panchayatan", "khajuraho", "konark", "brihadisvara", "kailasanatha")),
        ("Ashokan Pillars, Edicts & Inscriptions", ("rock edict", "pillar edict", "ashokan pillar", "lauriya", "sarnath", "maski", "kalsi", "inscription")),
        ("Buddhist Architecture — Stupas & Caves", ("stupa", "chaitya", "vihara", "sanchi", "bharhut", "amaravati", "karle", "barabar")),
        ("Ancient Sculpture & Art Schools", ("gandhara", "mathura", "amaravati school", "yaksha", "didarganj", "bronze", "nataraja")),
        ("Archaeology, ASI & Excavation Sites", ("excavation", "asi", "archaeological", "cunningham", "john marshall")),
        ("Cave & Mural Paintings", ("ajanta", "ellora", "elephanta", "bagh", "sittanavasal", "badami", "mural")),
        ("Indo-Asian & Engineering Heritage", ("stepwell", "rani ki vav", "angkor vat", "borobudur", "iron pillar", "mehrauli")),
    ]),
    ("Religion and Philosophy", [
        ("Buddhism — Doctrine, Sects & Councils", ("buddha", "buddhism", "nirvana", "bodhisattva", "hinayana", "mahayana", "theravada", "vajrayana", "buddhist council", "ashtangika")),
        ("Jainism — Doctrine, Sects & Literature", ("mahavira", "jain", "tirthankara", "syadvada", "anekantavada", "digambara", "shvetambara", "ahimsa")),
        ("Bhakti, Vaishnavism & Shaivism", ("alvar", "nayanar", "vaishnavism", "shaivism", "bhagavatism", "pashupata")),
        ("Hindu Philosophy & Six Schools", ("samkhya", "yoga", "nyaya", "vaisheshika", "mimamsa", "vedanta", "advaita", "shankara", "charvaka", "lokayata")),
        ("Religious Texts, Terms & Persons", ("paramita", "arhat", "sthavira", "mahasanghika", "upasaka", "shramana")),
        ("Buddhism–Jainism Comparison & Sramana", ("ajivika", "makkhali gosala", "sramana", "karma", "rebirth")),
    ]),
    ("Literature", [
        ("Sanskrit Drama, Kavya & Playwrights", ("kalidasa", "banabhatta", "vishakhadatta", "mudrarakshasa", "shudraka", "mrichchhakatika", "bhasa", "ashvaghosha", "panini", "patanjali")),
        ("Vedic & Upanishadic Literature", ("upanishad", "brahmana", "aranyaka", "samhita", "yajurveda", "atharvaveda", "satyameva jayate")),
        ("Scripts, Languages & Philology", ("brahmi", "kharoshthi", "prakrit", "pali", "sanskrit", "james prinsep")),
        ("Buddhist & Jain Texts", ("tripitaka", "sutta pitaka", "vinaya pitaka", "abhidhamma", "jataka", "milinda panho", "dipavamsa", "kalpasutra")),
        ("Foreign Travellers' Accounts", ("fa-hien", "faxian", "hsuan tsang", "xuanzang", "megasthenes", "periplus", "pliny", "ptolemy")),
        ("Sangam & Tamil Literature", ("tolkappiyam", "silappadikaram", "manimekalai", "tirukkural", "ettuthokai", "pattuppattu")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Ancient Indian History Level 2 subtopics & Level 3 microthemes and tag questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("ancient-indian-history", ANCIENT_HISTORY_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Ancient Indian History subtopics, {micros} microthemes, and tagged {tagged} questions."
            )
        )
