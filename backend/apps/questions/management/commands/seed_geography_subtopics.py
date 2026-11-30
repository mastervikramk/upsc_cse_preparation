from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

GEOGRAPHY_TREE = [
    ("Climatology", [
        ("Atmosphere: Structure, Layers & Heat Budget", ("troposphere", "stratosphere", "ionosphere", "ozone layer", "insolation", "albedo", "heat budget", "atmosphere")),
        ("Climate Types, Biomes & Rainfall Patterns", ("savanna", "equatorial", "mediterranean climate", "taiga", "tundra", "steppe", "biome", "koppen")),
        ("Winds, Pressure Belts & Coriolis Effect", ("trade wind", "westerlies", "jet stream", "coriolis", "itcz", "doldrums", "horse latitude", "pressure belt")),
        ("Cyclones, Thunderstorms & Precipitation", ("cyclone", "anticyclone", "thunderstorm", "cloud", "cumulonimbus", "hail", "frost", "dew", "fog")),
        ("Earth's Revolution, Solstice & Seasons", ("solstice", "equinox", "daylight", "tilt", "axis", "rotation", "revolution", "season")),
        ("Monsoon, ENSO, IOD & Indian Climate", ("monsoon", "el nino", "la nina", "indian ocean dipole", "iod", "western disturbance", "mango shower")),
    ]),
    ("World Geography - Map Based", [
        ("World Water Bodies, Rivers & Physical Features", ("danube", "nile", "amazon", "mekong", "rhine", "aral sea", "caspian", "black sea", "dead sea", "lake")),
        ("Latitudes, Longitudes, Time Zones & Cities", ("latitude", "longitude", "equator", "tropic of cancer", "tropic of capricorn", "meridian", "time zone", "ist")),
        ("World Mountains, Volcanoes & Physical Features", ("andes", "alps", "rockies", "atlas", "urals", "volcano", "rift valley", "plateau")),
        ("European, Central Asian & Post-Soviet Regions", ("ukraine", "kazakhstan", "uzbekistan", "balkan", "baltic", "caucasus", "europe")),
        ("Asia, Africa, Americas & Global Countries", ("africa", "south america", "southeast asia", "horn of africa", "sahel", "congo")),
        ("Middle East, Turkey & Mediterranean Countries", ("mediterranean", "turkey", "syria", "red sea", "persian gulf", "israel", "jordan", "west asia")),
        ("Straits, Canals & Maritime Trade Routes", ("strait", "malacca", "hormuz", "bab-el-mandeb", "bosphorus", "suez canal", "panama canal", "gibraltar")),
    ]),
    ("Rivers, Lakes, Lagoons", [
        ("Himalayan & Northern Rivers", ("ganga", "indus", "brahmaputra", "yamuna", "sutlej", "jhelum", "chenab", "ravi", "beas", "teesta", "kosi")),
        ("Peninsular India Rivers", ("godavari", "krishna", "kaveri", "cauvery", "narmada", "tapti", "mahanadi", "tungabhadra", "periyar")),
        ("Indian Lakes, Lagoons, Wetlands & Reservoirs", ("chilika", "pulicat", "loktak", "kolleru", "wular", "sambhar", "vembanad", "lagoon", "wetland")),
        ("Earth's Freshwater Distribution & Hydrology", ("groundwater", "aquifer", "watershed", "ice cap", "glacier", "freshwater")),
    ]),
    ("Agriculture", [
        ("Crop Cultivation Conditions, Climate & Seasons", ("kharif", "rabi", "zaid", "rice", "wheat", "cotton", "sugarcane", "tea", "coffee", "jute", "millet")),
        ("Crop Production by States & Regional Patterns", ("largest producer", "leading producer", "cultivation", "oilseed", "pulses", "horticulture")),
        ("Agricultural Practices, Soil & Modern Techniques", ("zero tillage", "drip irrigation", "mixed farming", "shifting cultivation", "jhum", "mulching")),
    ]),
    ("Geomorphology", [
        ("Earth's Interior, Structure & Volcanism", ("crust", "mantle", "core", "asthenosphere", "magma", "lava", "basalt", "granite", "caldera")),
        ("Earth's Physical Features & Magnetic Field", ("magnetic field", "geomagnetic", "landform", "karst", "delta", "estuary", "moraine", "meander")),
        ("Earthquakes, Seismology & Plate Tectonics", ("earthquake", "seismic", "p-wave", "s-wave", "plate tectonic", "subduction", "fault", "epicentre")),
        ("Planetary Science & Solar System", ("asteroid", "comet", "meteor", "planet", "sun", "solar", "moon", "eclipse", "galaxy")),
        ("Soil Erosion & Conservation", ("soil erosion", "gully", "contour", "shelter belt", "desertification", "salinization")),
    ]),
    ("Oceanography", [
        ("Ocean Temperature, Sea Level & Marine Relief", ("continental shelf", "abyssal", "trench", "salinity", "thermocline", "sea level", "coral")),
        ("Ocean Currents, Fishing Grounds & Marine Life", ("ocean current", "gulf stream", "kuroshio", "humboldt", "benguela", "upwelling", "fishing ground")),
        ("Tides — Types, Causes & Coastal Effects", ("tide", "spring tide", "neap tide", "tidal")),
    ]),
    ("Indian Geography - Map Based", [
        ("India's State Borders, Union Territories & Neighbours", ("border", "neighbour", "union territory", "shares boundary", "states of india")),
        ("India's Coastline, Islands, Straits & Channels", ("andaman", "nicobar", "lakshadweep", "palk strait", "ten degree channel", "coastline", "island")),
        ("Indian City Locations, Coordinates & Latitudes", ("city", "town", "north to south", "east to west", "tropic of cancer passes")),
        ("State Areas, Geographic Extremities & Landmarks", ("largest state", "smallest state", "indira point", "siachen", "rann of kutch")),
    ]),
    ("Rocks, Soil, Minerals", [
        ("Indian Mineral Deposits & Distribution", ("iron ore", "bauxite", "manganese", "copper", "mica", "chromite", "bailadila", "singhbhum")),
        ("Coal, Oil, Gas & Energy Minerals", ("coal", "gondwana", "lignite", "petroleum", "crude oil", "natural gas", "shale gas", "cbm")),
        ("Nuclear, Strategic & Beach Sand Minerals", ("uranium", "thorium", "monazite", "ilmenite", "lithium", "rare earth", "jaduguda")),
        ("Soils of India — Types & Formation", ("black soil", "regur", "alluvial", "laterite", "red soil", "peaty")),
    ]),
    ("Location, Climate, Forests", [
        ("India's Forest Types, Coverage & Distribution", ("evergreen forest", "deciduous", "mangrove", "shola", "forest cover", "tropical thorn")),
        ("India's Climate, Rainfall & Temperature Patterns", ("annual rainfall", "rain shadow", "western ghats", "cherrapunji", "mawsynram", "loo")),
        ("India's Location, IST & Geological History", ("indian standard time", "82.5", "gondwanaland", "deccan trap", "vindhya", "dharwar")),
    ]),
    ("Mountains & Glaciers", [
        ("Peninsular India — Hills, Ranges, Valleys", ("nilgiri", "anaimalai", "cardamom", "satpura", "vindhya", "aravalli", "eastern ghats", "western ghats", "mahendragiri")),
        ("Himalayan Ranges, Passes, Peaks & Glaciers", ("himalaya", "karakoram", "pir panjal", "zanskar", "ladakh", "shipki la", "nathu la", "zoji la", "pass", "glacier")),
        ("Mountain Peaks, Geological Ages & Volcanoes", ("barren island", "narkondam", "fold mountain", "block mountain", "highest peak")),
    ]),
    ("Roads, Railways, Ports", [
        ("Indian Ports — Major, Minor, Tidal, Riverine", ("port", "kandla", "jnpt", "paradip", "visakhapatnam", "tuticorin", "ennore", "cochin", "haldia")),
        ("National Highways, Road Networks & Corridors", ("national highway", "golden quadrilateral", "expressway", "bharatmala")),
        ("Indian Railways — Zones, Routes & Projects", ("railway", "konkan", "dedicated freight corridor", "gauge")),
    ]),
    ("World Geography - Features & Resources", [
        ("World Mineral, Forest & Agricultural Resources", ("timber", "lumbering", "rubber", "cocoa", "wheat belt", "prairie", "pampas")),
        ("Countries, Regions, Population & Political Geography", ("tribe", "nomad", "enclave", "landlocked", "capital")),
    ]),
    ("Industries & Projects", [
        ("Dams, Irrigation & Hydroelectric Projects", ("dam", "bhakra", "hirakud", "tehri", "sardar sarovar", "nagarjuna", "hydroelectric", "canal")),
        ("Thermal, Nuclear, Oil & Renewable Energy", ("nuclear power", "kudankulam", "tarapur", "thermal", "refinery", "jamnagar")),
        ("Steel, Aluminium & Heavy Industries", ("steel plant", "bhilai", "rourkela", "durgapur", "bokaro", "aluminium", "cotton textile")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Geography Level 2 subtopics & Level 3 microthemes and tag all Geography questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("geography", GEOGRAPHY_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Geography subtopics, {micros} microthemes, and tagged {tagged} Geography questions."
            )
        )
