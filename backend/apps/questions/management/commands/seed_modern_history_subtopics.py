from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

MODERN_HISTORY_TREE = [
    ("Early Gandhian Phase (1917-1925)", [
        ("Gandhi's Early Satyagrahas — Champaran, Kheda, Ahmedabad", ("champaran", "kheda", "ahmedabad mill", "tinkathia", "rajkumar shukla")),
        ("Rowlatt Act, Jallianwala Bagh & Hunter Commission", ("rowlatt", "jallianwala", "hunter committee", "dyer", "satyagraha sabha")),
        ("Montagu-Chelmsford & GoI Act 1919", ("montagu", "chelmsford", "1919", "dyarchy", "bicameral")),
        ("Non-Cooperation & Khilafat Movement", ("non-cooperation", "khilafat", "chauri chaura", "ali brothers", "nagpur session")),
        ("Chronology, Viceroys & Event Matching", ("chronological", "viceroy", "arrange the following")),
        ("Congress Politics, Swaraj & Home Rule", ("swaraj party", "c.r. das", "motilal nehru", "no-changers", "pro-changers")),
    ]),
    ("Last Phase of British Rule (1940-1950)", [
        ("Wartime Missions — Cripps, Cabinet & Wavell", ("cripps", "cabinet mission", "wavell", "august offer", "shimla conference")),
        ("Constituent Assembly — Formation & Members", ("constituent assembly", "objectives resolution")),
        ("Quit India Movement (1942)", ("quit india", "do or die", "1942", "usha mehta", "aruna asaf ali", "parallel government")),
        ("Partition, Mountbatten & Radcliffe", ("mountbatten", "radcliffe", "partition", "3rd june")),
        ("Interim Government 1946", ("interim government", "1946")),
        ("Other Leaders, Labour & Misc Events", ("individual satyagraha", "vinoba bhave", "desai-liaquat", "rajagopalachari formula")),
        ("INA, Bose & Azad Hind", ("azad hind", "indian national army", "ina", "subhas chandra bose", "red fort trial")),
        ("Transfer of Power & Independence", ("indian independence act", "1947", "clement attlee")),
    ]),
    ("Civil Disobedience & Others (1926-1932)", [
        ("Civil Disobedience & Salt Satyagraha", ("dandi", "salt satyagraha", "civil disobedience", "dharsana", "khudai khidmatgar")),
        ("Chronology & Event Matching (1926-1932)", ("1928", "1929", "1930", "1931", "1932")),
        ("Lahore Session, Purna Swaraj & Nehru Report", ("lahore session", "purna swaraj", "nehru report", "26th january")),
        ("Round Table Conferences, Gandhi-Irwin & Poona Pact", ("round table", "gandhi-irwin", "poona pact", "communal award", "ambedkar")),
        ("Colonial Commissions & Acts (Whitley/Butler)", ("butler committee", "whitley commission", "muddiman")),
        ("Regional Movements & Associated Leaders", ("vedaranyam", "vaikom", "bardoli", "vallabhbhai patel", "rajaji")),
        ("Simon Commission & Boycott", ("simon commission", "lala lajpat rai")),
        ("Karachi Session & Fundamental Rights Resolution", ("karachi session", "1931")),
    ]),
    ("Establishment of British Rule (1750-1857)", [
        ("Land Revenue Settlements", ("permanent settlement", "ryotwari", "mahalwari", "cornwallis", "thomas munro", "holt mackenzie")),
        ("British Expansion — Subsidiary Alliance & Doctrine of Lapse", ("subsidiary alliance", "doctrine of lapse", "wellesley", "dalhousie")),
        ("European Trading Companies & Settlements", ("east india company", "portuguese", "dutch", "french", "factory", "surat", "masulipatnam")),
        ("Regulating, Charter & Pitt's Acts", ("regulating act", "pitt's india", "charter act", "1773", "1813", "1833", "1853")),
        ("Governors-General & Administrative Reforms", ("warren hastings", "bentinck", "sati", "thuggee", "cornwallis code")),
        ("Indian Powers — Marathas, Mysore & Sikhs", ("maratha", "peshwa", "tipu sultan", "hyder ali", "ranjit singh", "mysore", "treaty of salbai")),
        ("Early Battles & Carnatic Wars", ("plassey", "buxar", "carnatic", "wandiwash", "panipat", "diwani")),
        ("Economic Impact of Colonial Rule", ("deindustrialization", "commercialization of agriculture", "indigo", "opium")),
    ]),
    ("From Establishment to Split of Congress (1885-1907)", [
        ("Moderates — Ideology & Leaders", ("moderate", "dadabhai naoroji", "gokhale", "pherozeshah mehta", "surendranath banerjea")),
        ("Partition of Bengal & Swadeshi Movement", ("partition of bengal", "swadeshi", "boycott", "1905", "curzon", "amar sonar bangla")),
        ("Extremists & Militant Nationalism", ("lal-bal-pal", "tilak", "lajpat rai", "bipin chandra pal", "aurobindo")),
        ("INC Foundation, Sessions & Presidents", ("indian national congress", "1885", "a.o. hume", "w.c. bonnerjee", "badruddin tyabji")),
        ("Surat Split & Moderate-Extremist Divide", ("surat split", "1907", "rash behari ghosh")),
        ("Social Reform & Cultural Bodies", ("servants of india", "ramakrishna mission", "vivekananda")),
    ]),
    ("Social Reforms", [
        ("Reform Societies & Leaders (Brahmo, Arya, Prarthana)", ("brahmo samaj", "raja rammohan roy", "arya samaj", "dayananda", "prarthana samaj", "theosophical", "aligarh")),
        ("Anti-Caste & Dalit Movements", ("jyotiba phule", "satyashodhak", "narayana guru", "periyar", "self-respect", "mahad", "depressed classes")),
        ("Women's Reform & Social Legislation", ("widow remarriage", "vidyasagar", "age of consent", "sharda act", "pandita ramabai", "rakhmabai")),
    ]),
    ("Events from 1857 to 1885", [
        ("Economic Critique & Drain of Wealth", ("drain of wealth", "poverty and un-british rule", "r.c. dutt", "economic history")),
        ("Lytton-Ripon Era — Press Act, Ilbert Bill", ("vernacular press act", "ilbert bill", "lytton", "ripon", "arms act")),
        ("Crown Rule — Queen's Proclamation & Acts", ("1858", "queen's proclamation", "indian councils act 1861", "secretary of state")),
        ("Factory Acts & Labour Legislation", ("factory act", "n.m. lokhande", "bombay millhands")),
        ("Personalities & Event Matching", ("allan octavian hume", "william wedderburn")),
        ("Pre-Congress Political Associations", ("indian association", "poona sarvajanik sabha", "madras mahajana sabha", "british indian association", "landholders society")),
    ]),
    ("Events from 1933 to 1939", [
        ("Government of India Act 1935", ("government of india act, 1935", "1935", "provincial autonomy", "federal court", "all india federation")),
        ("Congress Socialist Party & Leftist Trends", ("congress socialist party", "jayaprakash narayan", "acharya narendra dev", "m.n. roy", "communist")),
        ("Bose, Forward Bloc & States' Peoples' Conference", ("haripura", "tripuri", "forward bloc", "praja mandal", "states peoples")),
        ("Congress Ministries (1937-1939)", ("1937 election", "congress ministries", "28 months", "pirpur report")),
    ]),
    ("Literature", [
        ("Authors, Works & Literary Attributions", ("wrote", "author of", "book", "hind swaraj", "gitanjali", "discovery of india")),
        ("Patriotic Novels & Literary Works", ("anandamath", "bankim", "nil darpan", "ghare baire", "sarat chandra")),
        ("Nationalist Journals & Newspapers", ("kesari", "maratha", "young india", "harijan", "new india", "commonweal", "al-hilal", "yugantar", "bengalee", "amrita bazar")),
        ("Patriotic Songs, Poetry & National Symbols", ("vande mataram", "jana gana mana", "saare jahan se achha", "subramania bharati", "national flag")),
    ]),
    ("Tribal & Peasant Movements", [
        ("Peasant Movements & Agrarian Revolts", ("indigo revolt", "pabna", "deccan riots", "moplah", "mappila", "tebhaga", "telangana", "eka movement", "kisan sabha", "sahajanand")),
        ("Tribal Uprisings & Revolts", ("santhal", "munda", "birsa", "ulgulan", "kol", "khond", "rampa", "alluri sitarama", "bhil", "sannyasi", "paika")),
    ]),
    ("Education System", [
        ("Education Policy Landmarks & Reports", ("macaulay", "wood's despatch", "hunter commission", "sadler", "hartog", "wardha", "nai talim", "sargent", "downward filtration")),
        ("Colonial Educational Institutions & Founders", ("fort william", "hindu college", "bethune", "sanskrit college", "jonathan duncan", "banaras hindu university", "shantiniketan")),
    ]),
    ("Revolutionary Movements", [
        ("Bengal Revolutionaries & Chittagong Raid", ("anushilan", "jugantar", "chittagong", "surya sen", "alipore", "khudiram bose", "bagha jatin")),
        ("Ghadar Party & Overseas Revolutionaries", ("ghadar", "lala hardayal", "komagata maru", "shyamji krishna varma", "india house", "madame cama", "berlin committee")),
        ("Abhinav Bharat & Savarkar", ("abhinav bharat", "mitra mela", "savarkar", "nasik conspiracy")),
        ("Revolutionary Personalities & Women", ("bhagat singh", "hsra", "hra", "chandrashekhar azad", "kakori", "kalpana dutt", "pritilata", "bina das")),
    ]),
    ("Freedom Struggle before Gandhi (1908-1917)", [
        ("Pre-Gandhi Nationalist Politics & Episodes", ("morley-minto", "1909", "lucknow pact", "1916", "delhi durbar", "1911")),
        ("Home Rule Movement & Annie Besant", ("home rule", "annie besant", "adyar")),
    ]),
    ("Revolt of 1857", [
        ("Leaders & Personalities of 1857", ("rani lakshmibai", "kunwar singh", "nana sahib", "tantya tope", "begum hazrat mahal", "bahadur shah", "mangal pandey")),
        ("Nature, Causes & Social Response", ("greased cartridge", "1857", "first war of independence", "enfield")),
        ("Spread, Centres & British Administration", ("meerut", "barrackpore", "kanpur", "lucknow", "jhansi", "arrah")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Modern History Level 2 subtopics & Level 3 microthemes and tag all Modern History questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("modern-history", MODERN_HISTORY_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Modern History subtopics, {micros} microthemes, and tagged {tagged} questions."
            )
        )
