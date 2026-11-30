from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import Subtopic, SyllabusTopic

# Level 2 Subtopic -> [(Level 3 Microtheme, keyword hints), ...]
ECONOMY_TREE = [
    ("RBI Functions & BoP", [
        ("Monetary Policy Instruments & Money Supply", ("monetary policy", "repo", "reverse repo", "slr", "crr", "bank rate", "open market", "money supply", "m1", "m3", "liquidity", "mpc")),
        ("Inflation, Price Indices & Price Stability", ("inflation", "cpi", "wpi", "consumer price", "wholesale price", "deflation", "stagflation", "price stability", "core inflation")),
        ("Balance of Payments, Trade Balance & CAD", ("balance of payments", "current account", "capital account", "cad", "trade deficit", "invisible")),
        ("Exchange Rate, Rupee Convertibility & Forex", ("exchange rate", "rupee", "convertibility", "forex", "foreign exchange", "devaluation", "appreciation", "reer", "neer")),
        ("RBI Functions & Central Banking Instruments", ("reserve bank", "rbi", "lender of last resort", "central bank", "currency issue", "governor")),
    ]),
    ("Banking System", [
        ("Bank Types, History, Regulation & Capital", ("commercial bank", "scheduled bank", "cooperative bank", "regional rural", "small finance", "payment bank", "basel", "capital adequacy", "nationalization")),
        ("Financial Inclusion, Rural Banking & Priority Sector", ("financial inclusion", "priority sector", "jan dhan", "nabard", "kisan credit", "lead bank", "self help group", "shg")),
        ("Digital Banking, Payments, Pension & Microfinance", ("upi", "npci", "digital payment", "microfinance", "mudra", "pension", "atal pension", "rupay", "cbdc")),
        ("NPA, Stressed Assets, Governance & Oversight", ("npa", "non-performing", "stressed asset", "insolvency", "ibc", "sarfaesi", "arc", "bad bank", "prompt corrective")),
    ]),
    ("Int. Organizations", [
        ("IMF & World Bank", ("imf", "international monetary fund", "sdr", "world bank", "ibrd", "ida", "ifc")),
        ("WTO & Trade Agreements", ("wto", "world trade organization", "amber box", "blue box", "green box", "trips", "gats", "doha", "free trade agreement")),
        ("UN & Other International Bodies", ("unctad", "ilo", "oecd", "fao", "undp", "unep", "united nations", "world economic forum")),
        ("Global Indices & Development Reports", ("ease of doing business", "human development index", "global competitiveness", "gini", "multidimensional poverty", "world development report")),
        ("Development Banks & G20", ("adb", "asian development bank", "aiib", "ndb", "brics bank", "g20", "g-20")),
    ]),
    ("Industries", [
        ("Industrial Policy, PSUs & Economic Reforms", ("industrial policy", "psu", "public sector", "disinvestment", "maharatna", "navratna", "lpg", "1991", "msme", "pli")),
        ("Corporate Finance, Business Concepts & Accounting", ("corporate", "balance sheet", "equity", "dividend", "startup", "unicorn", "venture capital", "angel", "depreciation")),
        ("Oil, Gas, Mining & Minerals", ("petroleum", "crude oil", "natural gas", "coal", "ongc", "mining", "mineral", "shale")),
        ("Power Sector & Electricity", ("electricity", "power sector", "discom", "uday", "thermal power", "tariff")),
        ("Key Industries, Production Statistics & Infrastructure", ("eight core", "iip", "index of industrial production", "steel", "textile", "cement", "sez", "infrastructure", "logistics")),
    ]),
    ("FDI & Markets", [
        ("FDI & Foreign Investment", ("fdi", "foreign direct investment", "fpi", "fii", "foreign portfolio", "participatory note", "p-note")),
        ("Stock Markets & Capital Markets", ("sebi", "stock exchange", "sensex", "nifty", "ipo", "insider trading", "capital market", "share")),
        ("Government Securities & Bonds", ("g-sec", "government securities", "treasury bill", "t-bill", "sovereign gold", "bond", "yield", "dated securities")),
        ("Investment Funds & Alternative Investments", ("mutual fund", "aif", "reit", "invit", "hedge fund", "sovereign wealth", "etf")),
        ("Money Market & Debt Instruments", ("money market", "call money", "commercial paper", "certificate of deposit", "debenture")),
    ]),
    ("Agriculture", [
        ("Agricultural Production & Technology", ("cropping", "kharif", "rabi", "irrigation", "drip", "seed", "fertilizer", "urea", "green revolution", "horticulture")),
        ("MSP & Agricultural Price Policy", ("msp", "minimum support price", "cacp", "fair and remunerative", "frp", "procurement")),
        ("Agricultural Credit & Insurance", ("crop insurance", "fasal bima", "pmfby", "kcc", "kisan credit card", "agricultural credit")),
        ("Agricultural Schemes & Programmes", ("pm-kisan", "rkvy", "e-nam", "soil health card", "paramparagat", "pmksy")),
        ("Agricultural Markets, Reforms & Land Policy", ("apmc", "mandi", "land reform", "tenancy", "fci", "buffer stock", "pds", "public distribution")),
    ]),
    ("Poverty & Human Development", [
        ("Poverty, BPL & Food Security Schemes", ("poverty", "bpl", "tendulkar", "rangarajan", "food security", "nfsa", "antyodaya", "ration")),
        ("Health, Nutrition & Maternal Welfare Schemes", ("ayushman", "janani", "poshan", "nutrition", "icds", "mid-day meal", "health insurance")),
        ("Human Development, Education & Innovation", ("literacy", "education", "samagra shiksha", "nep", "human capital", "r&d")),
        ("Women, Child & Social Protection Schemes", ("beti bachao", "self-help", "social security", "old age", "disability", "maternity")),
    ]),
    ("Budget & Accounts", [
        ("Budget Deficits & Fiscal Management", ("fiscal deficit", "revenue deficit", "primary deficit", "frbm", "fiscal consolidation", "monetized deficit")),
        ("Budget Structure & Parliamentary Procedures", ("annual financial statement", "consolidated fund", "contingency fund", "public account", "appropriation", "finance bill", "vote on account", "capital expenditure", "revenue expenditure")),
        ("Government Funds, Debt & Borrowings", ("public debt", "internal debt", "external debt", "market borrowing", "ways and means", "wma")),
    ]),
    ("Macroeconomy", [
        ("National Income, GDP & Measurement", ("gdp", "gnp", "nnp", "national income", "gva", "gross value added", "per capita", "base year", "nominal", "real gdp")),
        ("Economic Sectors, Growth & Structural Change", ("primary sector", "secondary sector", "tertiary", "services sector", "inclusive growth", "sustainable growth")),
        ("Economic Theory, Concepts & Policy", ("keynesian", "opportunity cost", "public good", "kuznets", "lorenz", "gini", "crowding out", "multiplier", "elasticity")),
        ("Business Cycles, Inflation & Economic Slowdown", ("recession", "depression", "boom", "slowdown", "business cycle", "stimulus")),
    ]),
    ("Institutions & Laws", [
        ("Financial Institutions & Regulators", ("irdai", "pfrda", "sidbi", "exim bank", "nhb", "fsdc", "competition commission", "cci")),
        ("Consumer Laws & Quality Standards", ("consumer protection", "bis", "agmark", "fssai", "isi", "hallmark")),
        ("Planning Commission & NDC", ("niti aayog", "planning commission", "national development council", "ndc")),
        ("IPR & Economic Laws", ("patent", "intellectual property", "gi tag", "geographical indication", "trademark", "copyright", "fema", "fera")),
    ]),
    ("Employment", [
        ("Labour Laws & Worker Protection", ("labour", "labor", "minimum wage", "epfo", "unorganized", "gig worker", "industrial dispute", "trade union")),
        ("Employment Schemes", ("mgnrega", "nrega", "rozgar", "employment guarantee", "pli", "mudra")),
        ("Skill Development", ("skill india", "pmkvy", "apprenticeship", "vocational", "nsdc")),
    ]),
    ("Taxation", [
        ("Tax Types & Distribution", ("direct tax", "indirect tax", "progressive", "regressive", "income tax", "corporate tax", "capital gains", "finance commission", "devolution")),
        ("Tax Reforms, Policy & Evasion", ("kelkar", "gaar", "dtaa", "beps", "laffer", "tax-to-gdp", "black money", "tax evasion")),
        ("GST & VAT", ("gst", "goods and services tax", "vat", "value added tax", "igst", "cgst", "sgst", "gst council")),
    ]),
    ("Trade", [
        ("India's Trade: Commodities & Partners", ("export", "import", "merchandise", "services export", "trading partner", "software export")),
        ("Trade Policy & EXIM", ("foreign trade policy", "exim", "anti-dumping", "countervailing", "customs duty", "tariff", "quota")),
    ]),
    ("Demography", [
        ("Census Data: Population Distribution & Growth", ("census", "population", "decadal growth", "urbanization", "rural population")),
        ("Population Growth, Policy & Demographic Dividend", ("demographic dividend", "total fertility rate", "tfr", "dependency ratio", "working age", "replacement level")),
        ("Census Data: Literacy, Sex Ratio & Density", ("sex ratio", "literacy rate", "population density", "infant mortality", "imr", "mmr")),
    ]),
    ("Five Year Plans", [
        ("Five Year Plans: Objectives & Features", ("five year plan", "five-year plan", "mahalanobis", "rolling plan", "gadgil", "bombay plan")),
    ]),
]


def _match_microtheme(q: Question, microthemes: list[tuple[Subtopic, Subtopic, tuple[str, ...]]]) -> tuple[Subtopic, Subtopic]:
    blob = q.question_text.lower()
    if q.options:
        blob += " " + " ".join(str(v).lower() for v in q.options.values())

    best_pair = (microthemes[0][0], microthemes[0][1])
    best_score = 0
    for subtopic, micro, keywords in microthemes:
        score = sum(1 for kw in keywords if kw in blob)
        if score > best_score:
            best_score = score
            best_pair = (subtopic, micro)
    return best_pair


class Command(BaseCommand):
    help = "Populate Economy Level 2 subtopics & Level 3 microthemes and tag all Economy questions."

    def handle(self, *args, **options):
        economy = SyllabusTopic.objects.filter(slug="economy").first()
        if not economy:
            raise CommandError("Economy topic not found. Run `normalize_prelims_topics` first.")

        flat_microthemes: list[tuple[Subtopic, Subtopic, tuple[str, ...]]] = []

        for s_idx, (sub_name, children) in enumerate(ECONOMY_TREE, start=1):
            sub_slug = slugify(f"economy-{sub_name}")[:220]
            subtopic, _ = Subtopic.objects.update_or_create(
                slug=sub_slug,
                defaults={"topic": economy, "parent": None, "name": sub_name, "order": s_idx},
            )
            for m_idx, (micro_name, keywords) in enumerate(children, start=1):
                micro_slug = slugify(f"economy-{micro_name}")[:220]
                micro, _ = Subtopic.objects.update_or_create(
                    slug=micro_slug,
                    defaults={"topic": economy, "parent": subtopic, "name": micro_name, "order": m_idx},
                )
                flat_microthemes.append((subtopic, micro, keywords))

        questions = Question.objects.filter(topics=economy).distinct()
        tagged = 0
        for q in questions:
            subtopic, micro = _match_microtheme(q, flat_microthemes)
            q.subtopics.set([subtopic, micro])
            tagged += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {len(ECONOMY_TREE)} Economy subtopics, {len(flat_microthemes)} microthemes, "
                f"and tagged {tagged} Economy questions."
            )
        )
