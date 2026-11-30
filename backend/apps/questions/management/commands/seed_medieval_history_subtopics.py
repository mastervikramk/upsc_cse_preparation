from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

MEDIEVAL_HISTORY_TREE = [
    ("Politics and Society", [
        ("Mughal Empire — Political History", ("babur", "humayun", "akbar", "jahangir", "shah jahan", "aurangzeb", "sher shah", "mughal")),
        ("Delhi Sultanate — Political History", ("qutbuddin aibak", "iltutmish", "razzia", "balban", "alauddin khalji", "muhammad bin tughlaq", "firoz shah", "lodi", "delhi sultanate")),
        ("Medieval Economy, Trade & Society", ("hundi", "araghatta", "persian wheel", "karkhana", "banjara", "tanka", "jital", "rupiya", "dam", "coin")),
        ("Sultanate Administration & Revenue", ("iqta", "iqtadar", "diwan-i-arz", "diwan-i-kohi", "diwan-i-bandagan", "amils", "muqaddam", "khuts", "barid")),
        ("Vijayanagara, Bahmani & Deccan States", ("vijayanagara", "krishnadevaraya", "harihara", "bukka", "bahmani", "mahmud gawan", "golconda", "bijapur", "ahmadnagar", "nayankara", "amara-nayaka")),
        ("Regional Dynasties, Chronology & Sites", ("ahom", "gajapati", "mewar", "rana pratap", "solanki", "hoysala", "kakatiya", "rudramadevi")),
        ("Mughal Administration & Mansabdari", ("mansabdar", "zat", "sawar", "jagirdar", "zabti", "dahsala", "todar mal", "subah", "sarkar", "pargana", "mir bakshi")),
        ("Major Battles & Invasions", ("panipat", "khanwa", "talikota", "haldighati", "tarain", "nadir shah", "timur")),
        ("Marathas & Shivaji's Administration", ("shivaji", "ashtapradhan", "chauth", "sardeshmukhi", "peshwa", "sambhaji", "maratha")),
    ]),
    ("Art, Architecture & Literature", [
        ("Medieval Literature, Historians & Chronicles", ("abulfazl", "akbarnama", "ain-i-akbari", "baburnama", "tuzuk", "barani", "amir khusrau", "ibn battuta", "al-biruni", "farishta", "badayuni")),
        ("Medieval Architecture & Monuments", ("qutb minar", "alai darwaza", "fatehpur sikri", "buland darwaza", "taj mahal", "humayun's tomb", "gol gumbaz", "hampi", "pietra dura")),
        ("Medieval Music & Performing Arts", ("amir khusrau", "tansen", "sitar", "tabla", "qawwali", "khayal")),
        ("Mughal & Deccan Painting", ("daswanth", "basawan", "mansur", "hamzanama", "razmnama", "deccani painting", "mughal painting")),
    ]),
    ("Advent of Europeans in India", [
        ("English EIC — Early Factories & Charters", ("east india company", "hawkins", "thomas roe", "masulipatnam", "surat", "fort st george", "calcutta", "farrukhsiyar")),
        ("Portuguese in India", ("vasco da gama", "albuquerque", "almeida", "blue water", "cartaze", "goa", "diu", "portuguese")),
        ("Dutch in India", ("dutch", "pulicat", "nagapattinam", "chinsurah", "voc")),
        ("French in India", ("french", "pondicherry", "dupleix", "chandernagore", "mahe")),
    ]),
    ("Religion and Philosophy", [
        ("Bhakti Movement & Saints", ("kabir", "nanak", "mirabai", "tulsidas", "surdas", "chaitanya", "ramananda", "vallabhacharya", "tukaram", "namdev", "basavanna", "bhakti")),
        ("Sufism & Sufi Orders", ("chishti", "suhrawardi", "naqshbandi", "nizamuddin auliya", "moinuddin chishti", "baba farid", "silsila", "khanqah", "sama", "sufi")),
        ("Sikhism & Sikh Gurus", ("guru nanak", "guru arjan", "guru gobind singh", "khalsa", "adi granth", "guru granth", "sikh")),
        ("Medieval Religion & Philosophy", ("din-i-ilahi", "sulh-i-kul", "ibadat khana", "dara shikoh", "dvaita", "visishtadvaita")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Medieval History Level 2 subtopics & Level 3 microthemes and tag all Medieval History questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("medieval-history", MEDIEVAL_HISTORY_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Medieval History subtopics, {micros} microthemes, and tagged {tagged} questions."
            )
        )
