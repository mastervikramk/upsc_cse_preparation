from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

ENVIRONMENT_TREE = [
    ("Biodiversity in India", [
        ("Indian Fauna", ("tiger", "elephant", "rhino", "lion", "snow leopard", "gharial", "dolphin", "bustard", "dugong", "red panda", "hangul", "sangai", "cheetah", "mammal", "bird")),
        ("Indian Flora", ("plant", "tree", "orchid", "neem", "sandalwood", "red sanders", "bamboo", "medicinal", "invasive species", "lantana", "prosopis")),
        ("Biodiversity Hotspots & Concepts", ("biodiversity hotspot", "endemism", "keystone species", "umbrella species", "indicator species", "alpha diversity", "beta diversity")),
        ("Global Fauna & Flora", ("orangutan", "polar bear", "penguin", "african", "amazon", "iucn red list", "critically endangered")),
        ("Coral Reefs", ("coral", "bleaching", "atoll", "zooxanthellae", "great barrier")),
        ("Mangroves", ("mangrove", "sundarbans", "pichavaram", "bhitarkanika", "pneumatophore")),
    ]),
    ("Indian Initiatives", [
        ("Protected Areas of India", ("national park", "wildlife sanctuary", "biosphere reserve", "tiger reserve", "community reserve", "conservation reserve", "eco-sensitive zone")),
        ("Forest Laws & Schemes", ("indian forest act", "forest conservation act", "forest rights act", "campa", "compensatory afforestation", "green india mission", "social forestry")),
        ("Biodiversity & Environmental Governance", ("biological diversity act", "nba", "national biodiversity", "eia", "environmental impact assessment", "ngt", "national green tribunal")),
        ("Wildlife Protection Laws", ("wildlife protection act", "schedule i", "cites", "project tiger", "project elephant", "wccb")),
        ("Wetlands & Ramsar (India)", ("ramsar", "wetland", "montreux record", "chilika", "keoladeo", "loktak")),
        ("River & Water Conservation", ("namami gange", "ganga action", "jal shakti", "river conservation")),
    ]),
    ("Pollution and Remedies", [
        ("Air Pollution & Emissions", ("air quality index", "aqi", "pm2.5", "pm10", "particulate", "smog", "stubble burning", "bs-vi", "bharat stage", "fly ash")),
        ("Toxic Chemicals & Heavy Metals", ("mercury", "lead", "arsenic", "cadmium", "dioxin", "bisphenol", "pfas", "persistent organic", "stockholm convention", "minamata")),
        ("Industrial Pollution", ("thermal power", "tannery", "brick kiln", "steel", "effluent", "acid rain", "so2", "nox")),
        ("Pollution Control Tech & Remediation", ("bioremediation", "phytoremediation", "catalytic converter", "scrubber", "electrostatic precipitator", "bio-toilets")),
        ("Waste Management", ("e-waste", "electronic waste", "plastic waste", "solid waste", "biomedical waste", "extended producer responsibility", "epr", "basel convention")),
        ("Water Pollution", ("bod", "biochemical oxygen demand", "cod", "eutrophication", "algal bloom", "oil spill", "microplastic")),
    ]),
    ("Global Initiatives", [
        ("Other Climate/Sustainability Initiatives", ("isa", "international solar alliance", "cdri", "global alliance", "net zero", "panchamrit")),
        ("Biodiversity Conventions", ("cbd", "convention on biological diversity", "nagoya", "cartagena", "aichi", "kunming-montreal", "cms", "bonn convention")),
        ("Carbon Markets & Mechanisms", ("kyoto", "cdm", "clean development mechanism", "carbon credit", "carbon trading", "article 6", "cbam", "carbon border")),
        ("Climate & Atmospheric Treaties", ("unfccc", "paris agreement", "montreal protocol", "kigali", "vienna convention", "ozone")),
        ("Sustainable Development Summits", ("rio", "earth summit", "agenda 21", "sdg", "sustainable development goal", "stockholm", "brundtland")),
        ("Forest & REDD Initiatives", ("redd", "redd+", "bonn challenge", "glasgow leaders")),
        ("Climate Finance & Funds", ("green climate fund", "gcf", "gef", "global environment facility", "loss and damage", "adaptation fund")),
    ]),
    ("Environment Ecology", [
        ("Animal Biology & Behavior", ("hibernation", "nocturnal", "migration", "echolocation", "amphibian", "reptile", "insect", "pollinator")),
        ("Food Chains & Trophic Dynamics", ("food chain", "food web", "trophic level", "ecological pyramid", "biomagnification", "bioaccumulation", "detritivore")),
        ("Adaptations & Symbiosis", ("symbiosis", "mutualism", "commensalism", "parasitism", "mycorrhiza", "lichen", "xerophyte", "halophyte")),
        ("Ecological Concepts & Succession", ("ecological succession", "climax community", "ecotone", "edge effect", "niche", "biome")),
        ("Ecosystem Productivity & Services", ("primary productivity", "npp", "gpp", "ecosystem service", "millennium ecosystem")),
        ("Biogeochemical Cycles", ("nitrogen cycle", "carbon cycle", "phosphorus cycle", "sulphur cycle", "nitrogen fixation", "denitrification")),
    ]),
    ("Renewable Energy", [
        ("Biofuels & Bioenergy", ("biofuel", "ethanol", "biodiesel", "jatropha", "biogas", "biomass", "compressed biogas")),
        ("Hydrogen & Fuel Cells", ("green hydrogen", "grey hydrogen", "blue hydrogen", "fuel cell", "electrolyser")),
        ("Energy Storage & Distributed Resources", ("battery", "pumped hydro", "smart grid", "microgrid", "energy storage")),
        ("Solar Energy", ("solar", "photovoltaic", "csp", "rooftop solar")),
        ("RE Policy & Institutions", ("ireda", "mnre", "renewable purchase obligation", "rpo", "kusum")),
    ]),
    ("Climate Change", [
        ("Greenhouse Gases & Sources", ("greenhouse gas", "methane", "nitrous oxide", "co2", "carbon dioxide", "hfc", "pfc", "sf6", "black carbon", "global warming potential")),
        ("Climate Mitigation & Carbon Solutions", ("carbon sequestration", "carbon capture", "ccs", "geoengineering", "biochar", "blue carbon")),
        ("Climate Impacts & Vulnerability", ("permafrost", "glacier melt", "sea level rise", "ocean acidification", "ipcc", "heatwave")),
    ]),
    ("Agriculture and Environment", [
        ("Eco-Friendly & Sustainable Practices", ("organic farming", "natural farming", "zero budget", "permaculture", "agroforestry", "conservation agriculture")),
        ("Biofertilizers, Biopesticides & Legumes", ("biofertilizer", "rhizobium", "azotobacter", "azolla", "blue-green algae", "mycorrhizal", "biopesticide", "neem-coated")),
        ("Irrigation & Water Management", ("micro-irrigation", "drip", "sprinkler", "rainwater harvesting", "check dam")),
        ("Climate-Smart Agriculture", ("climate-smart", "system of rice intensification", "sri", "dsr", "direct seeded rice", "methane from paddy")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Environment Level 2 subtopics & Level 3 microthemes and tag all Environment questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("environment", ENVIRONMENT_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Environment subtopics, {micros} microthemes, and tagged {tagged} Environment questions."
            )
        )
