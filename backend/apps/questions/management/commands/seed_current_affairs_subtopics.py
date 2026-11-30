from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

CURRENT_AFFAIRS_TREE = [
    ("General Knowledge", [
        ("Geopolitical Regions & Conflict Zones in News", ("ukraine", "gaza", "israel", "sudan", "myanmar", "afghanistan", "taiwan", "nagorno", "donbas", "sahel", "coup", "conflict")),
        ("Science & Technology Terms in News", ("ai", "chatgpt", "metaverse", "web3", "quantum", "deepfake", "term in news", "recently seen in news")),
        ("International Bodies, Declarations & Summits", ("summit", "declaration", "cop", "g20", "g7", "davos", "global compact")),
        ("Sports Events, Awards & Tournaments", ("olympic", "asian games", "chess", "cricket", "nobel", "padma", "bharat ratna", "jnanpith", "arjun award", "world cup")),
        ("Economy & Energy Terms in News", ("windfall", "green bond", "cbdc", "cryptocurrency", "bitcoin", "de-dollarization", "opec")),
        ("Government Schemes & Digital India Initiatives", ("yojana", "mission", "abhiyan", "pm-", "digital india", "bhashini", "ondc", "scheme")),
        ("India Environment & Heritage in News", ("unesco", "world heritage", "gi tag", "ramsar", "cheetah", "national park")),
        ("People, Books & Cultural Figures in News", ("author", "book", "autobiography", "biography", "nobel laureate", "personality")),
    ]),
    ("International Orgs & Treaties", [
        ("Regional & Economic Blocs (ASEAN, EU, BIMSTEC)", ("asean", "european union", "bimstec", "saarc", "brics", "sco", "au", "african union", "mercosur", "apec")),
        ("Organization HQ, Founders & Functions", ("headquarters", "headquartered", "geneva", "vienna", "paris", "rome", "secretariat")),
        ("UN System, Organs & Charter", ("united nations", "unsc", "unesco", "unicef", "who", "unhcr", "icj", "security council", "general assembly")),
        ("Global Initiatives, Codes & Designations", ("fatf", "grey list", "interpol", "red notice", "blue flag", "global alliance")),
        ("India's Regional Cooperation & Connectivity", ("chabahar", "instc", "kaladan", "bbin", "sagarmala", "neighbourhood first", "act east")),
        ("Rights, Governance Indices & Watchdogs", ("transparency international", "amnesty", "press freedom", "democracy index", "human rights watch")),
        ("Arms Control & Export-Control Regimes", ("wassenaar", "australia group", "mtcr", "chemical weapons", "opcw", "ottawa")),
    ]),
    ("Defence", [
        ("Indigenous Defence Platforms & Equipment", ("tejas", "ins vikrant", "ins arihant", "arjun tank", "pinaka", "drdo", "hal", "submarine", "frigate", "aircraft carrier")),
        ("Missiles & Missile Defence Systems", ("agni", "prithvi", "brahmos", "akash", "nag", "s-400", "thaad", "ballistic", "cruise missile", "hypersonic")),
        ("Defence Organisation, Ranks & Commands", ("chief of defence staff", "cds", "indian coast guard", "paramilitary", "bsf", "crpf", "assam rifles")),
        ("Joint Exercises & Military Operations", ("malabar", "yudh abhyas", "varuna", "garuda", "operation ganga", "operation kaveri", "operation dost", "exercise")),
    ]),
    ("Nuclear Weapons & Treaties", [
        ("ITER & International Nuclear Cooperation", ("iter", "iaea", "international atomic energy")),
        ("India's Nuclear Establishment & Facilities", ("barc", "kalpakkam", "kudankulam", "tarapur", "pokhran", "nuclear doctrine", "no first use")),
        ("NSG, NPT & Non-Proliferation Regimes", ("nsg", "nuclear suppliers group", "npt", "ctbt", "fissile material")),
        ("Nuclear Arms-Control Treaties & Summits", ("start", "new start", "inf treaty", "nuclear security summit")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Current Affairs & GK Level 2 subtopics & Level 3 microthemes and tag all CA questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("current-affairs-gk", CURRENT_AFFAIRS_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Current Affairs & GK subtopics, {micros} microthemes, and tagged {tagged} questions."
            )
        )
