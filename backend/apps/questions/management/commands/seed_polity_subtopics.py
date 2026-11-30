from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

POLITY_TREE = [
    ("Union & State Legislature", [
        ("Parliamentary Bills & Legislation", ("money bill", "finance bill", "ordinary bill", "joint sitting", "amendment bill", "private member")),
        ("Parliamentary Procedures", ("question hour", "zero hour", "adjournment", "no-confidence", "censure motion", "quorum", "prorogue", "dissolution")),
        ("Parliamentary Committees", ("public accounts committee", "estimates committee", "public undertakings", "standing committee", "parliamentary committee")),
        ("Lok Sabha & Rajya Sabha Composition", ("lok sabha", "rajya sabha", "council of states", "house of the people", "seat", "nominated member")),
        ("Speaker & Presiding Officers", ("speaker", "deputy speaker", "chairman of rajya sabha", "pro tem", "presiding officer")),
        ("Parliament's Legislative Powers", ("residuary power", "concurrent list", "parliament may", "article 249", "legislate")),
        ("State Legislature", ("legislative assembly", "legislative council", "vidhan sabha", "vidhan parishad", "mla", "mlc")),
    ]),
    ("Indian Constitution", [
        ("Constitutional Schedules", ("schedule", "fifth schedule", "sixth schedule", "seventh schedule", "eighth schedule", "tenth schedule", "anti-defection")),
        ("Constitutional Amendment Process", ("article 368", "special majority", "ratification", "amendment of the constitution")),
        ("Key Constitutional Articles & Provisions", ("article ", "provision", "constitutional")),
        ("Union-State Lists", ("union list", "state list", "concurrent list", "seventh schedule")),
        ("Emergency & Ordinance Powers", ("emergency", "article 352", "article 356", "president's rule", "article 360", "ordinance", "article 123", "article 213")),
        ("Constitutional Structure & Parts", ("part iii", "part iv", "part ix", "part x", "constituent assembly", "borrowing")),
        ("Union-State Relations", ("centre-state", "inter-state council", "zonal council", "sarkaria", "punchhi", "administrative relations")),
    ]),
    ("DPSPs & Fundamental Duties", [
        ("Nature and Scope of DPSPs", ("directive principle", "dpsp", "part iv", "non-justiciable", "welfare state")),
        ("Preamble", ("preamble", "sovereign", "socialist", "secular", "democratic", "republic", "fraternity")),
        ("Fundamental Duties", ("fundamental dut", "article 51a", "swaran singh", "42nd amendment")),
        ("Socialist DPSPs", ("equal pay", "article 39", "free legal aid", "living wage", "workers")),
        ("Liberal DPSPs", ("uniform civil code", "article 44", "article 45", "article 50", "separation of judiciary", "article 51")),
        ("Gandhian DPSPs", ("village panchayat", "article 40", "cottage industries", "article 43", "article 47", "article 48", "cow slaughter")),
        ("UDHR", ("universal declaration of human rights", "udhr")),
    ]),
    ("Important Bodies", [
        ("Finance Commission", ("finance commission", "article 280", "tax devolution")),
        ("Constitutional vs Non-Constitutional Bodies", ("constitutional body", "statutory body", "upsc", "public service commission")),
        ("Planning, Tribunals & Advisory Bodies", ("tribunal", "article 323", "cat", "ngt", "law commission", "niti aayog")),
        ("CAG & Attorney General", ("cag", "comptroller and auditor general", "attorney general", "advocate general", "article 148", "article 76")),
        ("Human Rights & Minority Bodies", ("nhrc", "human rights commission", "minorities commission", "ncsc", "ncst", "ncbc")),
        ("Legal Services & Consumer Redressal", ("nalsa", "legal services", "consumer dispute", "lok adalat")),
        ("Lokpal & Vigilance Bodies", ("lokpal", "lokayukta", "cvc", "central vigilance", "cbi")),
    ]),
    ("International Relations", [
        ("India's Foreign Policy", ("foreign policy", "panchsheel", "non-aligned", "bilateral", "diplomatic")),
        ("International Organisations & Groupings", ("united nations", "unsc", "asean", "bimstec", "saarc", "quad", "sco", "brics")),
        ("International Conventions & Treaties", ("treaty", "convention", "rome statute", "geneva", "unclos")),
    ]),
    ("Political Theory", [
        ("Liberty, Rights, Democracy & Political Concepts", ("liberty", "equality", "justice", "democracy", "rights", "sovereignty")),
        ("Constitutionalism & Rule of Law", ("constitutionalism", "rule of law", "constitutional government", "limited government")),
        ("Electoral Systems", ("first past the post", "proportional representation", "single transferable vote")),
        ("Political Ideologies", ("liberalism", "socialism", "marxism", "welfare state", "anarchism")),
    ]),
    ("Acts & Amendments", [
        ("Constitutional Amendments", ("42nd amendment", "44th amendment", "73rd amendment", "86th amendment", "91st amendment", "101st", "103rd", "106th")),
        ("Social & Rights Legislation", ("right to information", "rti", "right to education", "rte", "forest rights", "pesa", "domestic violence")),
        ("Security, Criminal & Administrative Acts", ("uapa", "afspa", "preventive detention", "official secrets", "contempt of courts")),
    ]),
    ("Judiciary", [
        ("High Courts", ("high court", "article 214", "article 226")),
        ("Supreme Court — Jurisdiction & Powers", ("supreme court", "original jurisdiction", "appellate", "advisory jurisdiction", "article 131", "article 143", "article 142")),
        ("PIL, Contempt & Judicial Activism", ("public interest litigation", "pil", "contempt of court", "judicial activism")),
        ("Judicial Independence & Appointments", ("collegium", "njac", "impeachment", "removal of judge", "tenure")),
        ("Judicial Review & Basic Structure", ("judicial review", "basic structure", "kesavananda", "minerva mills", "ninth schedule")),
        ("Lok Adalats & Alternative Justice", ("lok adalat", "gram nyayalaya", "arbitration")),
        ("Writs", ("habeas corpus", "mandamus", "prohibition", "certiorari", "quo warranto", "writ", "article 32")),
        ("Subordinate Courts & District Judiciary", ("district judge", "subordinate court", "article 233")),
    ]),
    ("President, VP, Governor", [
        ("Governor's Powers & Position", ("governor", "discretionary power", "article 163", "article 200", "reserve bill")),
        ("President's Powers & Position", ("president", "pardon", "veto", "pocket veto", "article 72", "article 74")),
        ("Presidential Election", ("electoral college", "election of president", "impeachment of president", "article 54", "article 61")),
        ("Vice President", ("vice-president", "vice president", "article 63", "article 66")),
    ]),
    ("Fundamental Rights", [
        ("Right to Equality", ("article 14", "article 15", "article 16", "article 17", "article 18", "equality before law", "untouchability")),
        ("Right to Freedom", ("article 19", "freedom of speech", "freedom of assembly", "freedom of movement")),
        ("Right to Privacy", ("privacy", "puttaswamy", "article 21")),
        ("Cultural and Educational Rights", ("article 29", "article 30", "minority educational")),
        ("Right against Exploitation", ("article 23", "article 24", "forced labour", "child labour", "trafficking")),
        ("Right to Life and Liberty", ("article 21", "due process", "procedure established by law", "personal liberty")),
        ("Right to Property", ("right to property", "article 300a", "44th amendment")),
    ]),
    ("Ministers & Secretariat", [
        ("Ministries & Departments", ("ministry of", "department of", "nodal ministry", "attached office")),
        ("Council of Ministers & PM", ("council of ministers", "prime minister", "collective responsibility", "article 75", "91st amendment")),
        ("Cabinet Secretariat & Administrative Setup", ("cabinet secretary", "cabinet committee", "secretariat", "allocation of business")),
    ]),
    ("Panchayati Raj", [
        ("Panchayati Raj & 73rd Amendment", ("panchayat", "gram sabha", "73rd amendment", "eleventh schedule", "panchayati raj")),
        ("Urban Local Bodies", ("municipality", "municipal corporation", "74th amendment", "twelfth schedule", "ward committee", "mayor")),
        ("PESA & Tribal Self-Governance", ("pesa", "scheduled area", "autonomous district council", "sixth schedule")),
    ]),
    ("Indian Political System", [
        ("Parliamentary System & Features", ("parliamentary system", "parliamentary form", "executive responsible", "westminster")),
        ("Order of Precedence", ("order of precedence", "table of precedence")),
        ("Citizenship", ("citizenship", "overseas citizen", "oci", "nrc", "article 5", "article 11")),
        ("Federalism", ("federal", "quasi-federal", "unitary", "cooperative federalism")),
    ]),
    ("Elections", [
        ("Election Commission & Process", ("election commission", "chief election commissioner", "evm", "vvpat", "model code of conduct", "article 324")),
        ("Electoral Laws & Disqualification", ("representation of the people", "disqualification", "office of profit", "nota", "anti-defection")),
        ("Electoral Reforms & Representation", ("electoral bond", "state funding", "tarkunde", "dinesh goswami", "indrajit gupta")),
        ("Delimitation", ("delimitation", "article 82", "reserved constituency")),
        ("Political Parties & Recognition", ("national party", "state party", "election symbol", "registered party")),
    ]),
    ("Post-Independence History", [
        ("States Reorganisation & Integration", ("states reorganisation", "fazl ali", "linguistic state", "princely state", "sardar patel")),
        ("Post-Independence Political Events", ("post-independence", "tashkent", "shimla agreement", "1975 emergency")),
        ("Inquiry Commissions", ("shah commission", "nanavati", "mandal commission", "kothari")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Polity Level 2 subtopics & Level 3 microthemes and tag all Polity questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("polity", POLITY_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Polity subtopics, {micros} microthemes, and tagged {tagged} Polity questions."
            )
        )
