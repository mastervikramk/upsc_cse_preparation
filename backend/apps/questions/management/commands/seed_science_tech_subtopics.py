from django.core.management.base import BaseCommand

from ._subtopic_seeder import seed_topic_subtopics

SCIENCE_TECH_TREE = [
    ("Electronics and IT", [
        ("Emerging Technologies (AI, IoT, Blockchain)", ("artificial intelligence", "blockchain", "web3", "iot", "internet of things", "quantum computing", "metaverse", "3d printing", "augmented reality", "virtual reality")),
        ("Wireless & Networking Technologies", ("5g", "4g", "lte", "wifi", "bluetooth", "nfc", "rfid", "lifi", "optical fibre", "vpn", "voip")),
        ("Digital Governance & e-Services", ("digilocker", "aadhaar", "upi", "cowin", "umang", "ondc", "digital public infrastructure")),
        ("Cybersecurity & Cyber Law", ("ransomware", "malware", "phishing", "spyware", "pegasus", "cert-in", "encryption", "cyber security", "it act")),
        ("Computing Fundamentals & History", ("microprocessor", "transistor", "ram", "operating system", "supercomputer", "param", "open source")),
        ("Drones, UAVs & Sensor Applications", ("drone", "uav", "lidar", "radar", "sonar", "accelerometer", "gyroscope")),
    ]),
    ("Biotechnology", [
        ("GM Crops & Transgenic Plants", ("bt cotton", "gm mustard", "dmh-11", "transgenic", "genetically modified", "geac", "bollguard")),
        ("Genetic Engineering & Gene Technology", ("crispr", "cas9", "gene editing", "recombinant dna", "rna interference", "rnai", "mrna")),
        ("Cloning, Stem Cells & Reproductive Tech", ("cloning", "stem cell", "ivf", "surrogacy", "mitochondrial", "three-parent", "pronuclear")),
        ("DNA Fingerprinting & Molecular Identification", ("dna fingerprinting", "dna barcoding", "pcr", "rt-pcr", "microarray")),
        ("Scientists & Discoveries in Biotech", ("nobel prize", "har gobind khorana", "watson", "crick", "pasteur")),
        ("Vaccines & Immuno-Biotechnology", ("vaccine", "monoclonal antibod", "car-t", "immunotherapy", "covaxin", "covishield", "bivalent")),
        ("Nanotechnology & Biomaterials", ("nanoparticle", "nanotechnology", "graphene", "carbon nanotube", "quantum dot")),
        ("Applied & Agricultural Biotechnology", ("biofortification", "golden rice", "tissue culture", "micropropagation")),
        ("Medical Imaging & Diagnostics", ("mri", "ct scan", "ultrasound", "ecg", "x-ray", "pet scan")),
    ]),
    ("Astrophysics and Space", [
        ("ISRO — Indian Space Missions & Satellites", ("isro", "chandrayaan", "mangalyaan", "aditya-l1", "gaganyaan", "pslv", "gslv", "lvm3", "navic", "irnss", "astrosat")),
        ("Solar System — Planets, Comets & Asteroids", ("planet", "mars", "jupiter", "venus", "saturn", "asteroid", "comet", "kuiper", "meteor")),
        ("Global Space Missions & Agencies", ("nasa", "james webb", "hubble", "voyager", "cassini", "esa", "spacex", "dart mission", "artemis")),
        ("Satellite Technology & Applications", ("geostationary", "geo", "leo", "low earth orbit", "sun-synchronous", "transponder", "remote sensing", "gps")),
        ("Stars, Black Holes & Cosmology", ("black hole", "gravitational wave", "ligo", "nebula", "supernova", "pulsar", "quasar", "dark matter", "big bang", "exoplanet")),
        ("Rocketry, Propulsion & Orbital Mechanics", ("cryogenic", "escape velocity", "ion thruster", "scramjet", "lagrange point")),
        ("Space Weather & Earth-Space Interaction", ("solar flare", "coronal mass ejection", "aurora", "van allen", "magnetosphere")),
    ]),
    ("Physics", [
        ("Optics & Light", ("refraction", "reflection", "total internal reflection", "dispersion", "scattering", "laser", "lens", "mirage", "rainbow", "holography")),
        ("Applied Physics & Everyday Technology", ("microwave", "refrigerator", "led", "oled", "solar cell", "piezoelectric", "ultrasonic")),
        ("Mechanics & Laws of Motion", ("newton", "momentum", "inertia", "friction", "centrifugal", "gravitation", "pendulum")),
        ("Nuclear & Atomic Physics", ("nuclear fission", "nuclear fusion", "uranium", "plutonium", "heavy water", "moderator", "radioactiv", "tokamak", "iter")),
        ("Fluid Mechanics & Properties of Matter", ("surface tension", "capillary", "viscosity", "bernoulli", "archimedes", "buoyancy", "pascal")),
        ("Electricity & Magnetism", ("superconductor", "transformer", "electromagnet", "fuse", "alternating current", "semiconductor")),
        ("Modern & Particle Physics", ("higgs boson", "cern", "neutrino", "quark", "photon", "photoelectric", "relativity")),
        ("Heat & Thermodynamics", ("latent heat", "specific heat", "convection", "radiation", "entropy", "boiling point")),
        ("Astronomy & Earth Physics", ("earth's magnetism", "ionosphere", "radio wave", "doppler")),
        ("History of Science & Inventions", ("c.v. raman", "bose", "bhabha", "vikram sarabhai", "einstein", "faraday")),
    ]),
    ("Biology", [
        ("Plant Biology & Botany", ("photosynthesis", "chlorophyll", "xylem", "phloem", "transpiration", "nitrogen fixation", "fungus", "algae", "bryophyte")),
        ("Nutrition, Vitamins & Deficiency Diseases", ("vitamin", "protein", "carbohydrate", "fatty acid", "trans fat", "probiotic", "micronutrient")),
        ("Other Human Physiology (Skeletal/Nervous)", ("neuron", "brain", "synapse", "kidney", "nephron", "liver", "bone", "muscle")),
        ("Animal Kingdom & Classification", ("mammal", "reptile", "amphibian", "arthropod", "crustacean", "mollusc", "marsupial")),
        ("Circulatory System, Blood & Respiration", ("haemoglobin", "blood group", "rbc", "wbc", "platelet", "artery", "alveoli")),
        ("Hormones & Endocrine System", ("hormone", "insulin", "thyroid", "adrenaline", "pituitary", "estrogen")),
        ("Cell Biology & Organelles", ("mitochondria", "ribosome", "lysosome", "chloroplast", "cell wall", "prokaryote", "eukaryote")),
        ("Genetics, DNA & Heredity", ("chromosome", "mutation", "allele", "mendel", "autosomal", "sex-linked")),
    ]),
    ("Chemistry", [
        ("Fuels, Combustion & Explosives", ("octane", "cetane", "lpg", "cng", "hydrogen fuel", "rdx", "tnt", "dynamite", "methane")),
        ("Industrial Chemistry & Processes", ("polymer", "nylon", "pvc", "teflon", "vulcanization", "haber", "cement", "glass")),
        ("Everyday & Applied Chemistry", ("detergent", "soap", "bleaching powder", "baking soda", "aspirin", "preservative", "artificial sweetener")),
        ("Physical Chemistry & States of Matter", ("colloid", "emulsion", "osmosis", "reverse osmosis", "diffusion", "sublimation", "isotope")),
        ("Metals, Alloys & Metallurgy", ("alloy", "brass", "bronze", "stainless steel", "galvanization", "aluminium", "mercury", "sodium")),
        ("Organic Chemistry & Hydrocarbons", ("alkane", "benzene", "ethanol", "methanol", "acetic acid", "ester", "hydrocarbon")),
        ("Acids, Bases, Salts & Solutions", ("ph value", "acid", "alkali", "litmus", "buffer", "gypsum", "plaster of paris")),
        ("Atomic Structure & Periodic Table", ("electron", "proton", "neutron", "valency", "noble gas", "halogen")),
        ("Environmental & Pollution Chemistry", ("cfc", "chlorofluorocarbon", "photochemical smog", "peroxyacetyl", "heavy metal")),
        ("Gases & Non-Metals", ("nitrogen", "argon", "helium", "phosphorus", "sulphur", "graphite", "diamond")),
    ]),
    ("Diseases", [
        ("Viral Diseases (HIV, Hepatitis, Dengue)", ("hiv", "aids", "hepatitis", "dengue", "zika", "ebola", "nipah", "influenza", "covid", "polio", "rabies")),
        ("Bacterial, Fungal & Parasitic Diseases", ("tuberculosis", "tb", "malaria", "kala-azar", "leprosy", "cholera", "typhoid", "plasmodium")),
        ("Disease Diagnostics & Treatment", ("elisa", "antibiotic", "antiviral", "chemotherapy", "dialysis")),
        ("Deficiency & Lifestyle Diseases", ("diabetes", "anaemia", "goitre", "scurvy", "rickets", "beriberi", "hypertension")),
        ("Public Health, Epidemiology & AMR", ("antimicrobial resistance", "amr", "endemic", "pandemic", "herd immunity", "vector-borne")),
        ("Genetic & Hereditary Disorders", ("sickle cell", "thalassaemia", "haemophilia", "down syndrome", "colour blindness")),
    ]),
]


class Command(BaseCommand):
    help = "Populate Science & Tech Level 2 subtopics & Level 3 microthemes and tag all Science & Tech questions."

    def handle(self, *args, **options):
        subs, micros, tagged = seed_topic_subtopics("science-tech", SCIENCE_TECH_TREE)
        self.stdout.write(
            self.style.SUCCESS(
                f"Populated {subs} Science & Tech subtopics, {micros} microthemes, and tagged {tagged} Science & Tech questions."
            )
        )
