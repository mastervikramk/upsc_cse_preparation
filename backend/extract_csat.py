"""Run from the repository root after caching PrepLord's CSAT PDFs and text indexes."""

import json
import pathlib
import re

import pymupdf as f


def doc(y):
    return f.open(f"data/pdfs/{y}/csat_text.pdf")


def raw(y):
    return "\n".join(
        re.split(r"Page \d+\n", p.get_text(), maxsplit=1)[-1].strip() for p in doc(y)
    )


def idx(y):
    t = pathlib.Path(f"data/pdfs/{y}/csat_index.txt").read_text("utf8")
    return re.findall(r"CSAT\|\d+\|. Q\|(\d+)\|([^|]+)\|.\|([^|]+)\|([^|]+)", t)


def rows(y):
    s = raw(y).split("Verified Answer Key")[0]
    parts = re.split(r"(?m)^Q(\d+)\.\s*", s)
    for i in range(1, len(parts), 2):
        n = int(parts[i])
        stem = parts[i + 1].split("\nPassage:")[0].strip()
        before = parts[i - 1].split("\nPassage:")
        yield n, stem, before[-1].strip() if len(before) > 1 else ""


# Last question sharing each reading passage in the extracted booklet order.
ENDS = {
    2011: {1: 5, 6: 8, 17: 19, 20: 22, 27: 30, 44: 47, 52: 56, 64: 66, 67: 69, 70: 72},
    2012: {
        1: 3,
        4: 9,
        10: 15,
        28: 32,
        33: 35,
        36: 38,
        51: 53,
        54: 56,
        66: 68,
        69: 71,
        72: 73,
    },
    2013: {
        1: 2,
        3: 4,
        5: 6,
        7: 8,
        24: 27,
        32: 33,
        37: 41,
        42: 43,
        58: 59,
        67: 68,
        69: 71,
        72: 74,
    },
    2014: {1: 3, 4: 5, 13: 14, 15: 18, 26: 29, 30: 33, 52: 54, 55: 58, 70: 71, 72: 75},
    2015: {6: 8, 27: 28, 45: 46, 64: 67},
    2016: {1: 4, 5: 6, 21: 24, 68: 71},
    2018: {17: 20, 27: 29, 30: 31, 79: 80},
    2019: {1: 2, 22: 23, 24: 25, 41: 42, 61: 62, 63: 64},
    2020: {4: 5, 6: 7, 15: 16, 42: 43, 55: 56},
    2022: {1: 2, 12: 14, 21: 23, 31: 33, 41: 42, 43: 44, 52: 53, 61: 62, 71: 72},
    2023: {1: 2, 3: 4},
    2024: {1: 2, 3: 4, 11: 12, 13: 14, 21: 22, 31: 32, 33: 34, 41: 42, 43: 44},
    2025: {
        1: 2,
        3: 4,
        11: 12,
        13: 14,
        21: 22,
        23: 24,
        31: 32,
        33: 34,
        51: 52,
        61: 62,
        63: 64,
        71: 72,
        73: 74,
    },
    2026: {
        6: 8,
        11: 12,
        19: 20,
        26: 27,
        32: 33,
        34: 35,
        41: 42,
        43: 44,
        66: 67,
        71: 72,
        76: 77,
    },
}


def classify(subject, label, stem, reading):
    text = stem.lower()
    if reading:
        skill = "Passage details"
        for term, name in [
            ("assumption", "Assumptions"),
            ("infer|implie|conclusion", "Inference"),
            ("main|central|crux|message|best reflect", "Central idea"),
        ]:
            if re.search(term, text):
                skill = name
                break
        return "Comprehension", "Reading comprehension", skill
    if subject == "Decision Making":
        return subject, "Situational judgement", "Interpersonal decisions"
    if label in (
        "Data Interpretation",
        "Charts, Graphs & Visual Reasoning",
        "Charts, Tables & Visual Reasoning",
    ):
        return (
            "Data Interpretation",
            "Data analysis",
            "Tables" if "table" in text else "Charts and graphs",
        )
    if label == "Quantitative Aptitude":
        for pattern, name in [
            ("remainder|digit|divis|integer|prime number|multiple", "Number System"),
            ("speed|km/h|train", "Time, Speed & Distance"),
            ("profit|loss|discount", "Profit & Loss"),
            ("average", "Average"),
            ("ratio|proportion", "Ratio & Proportion"),
            ("%|per cent|percent", "Percentage"),
            ("age of|years old", "Problems Based on Ages"),
            ("work|pipe", "Time & Work"),
            ("area|circle|square|triangle|rectangle", "Geometry & Mensuration"),
            ("how many ways|different ways", "Permutations & Combinations"),
        ]:
            if re.search(pattern, text):
                label = name
                break
    if label in (
        "Geometry & Mensuration",
        "Number System",
        "Permutations & Combinations",
        "Arithmetic & Geometric Progression",
    ):
        return "Basic Numeracy", "Mathematics", label
    if label in (
        "Percentage",
        "Average",
        "Ratio & Proportion",
        "Time, Speed & Distance",
        "Trains",
        "Mixture & Alligation",
        "Problems Based on Ages",
        "Time & Work",
        "Profit & Loss",
        "Quantitative Aptitude",
    ):
        return (
            "Basic Numeracy",
            "Arithmetic",
            label if label != "Quantitative Aptitude" else "Mixed arithmetic",
        )
    if label in (
        "Analytical & Logical Reasoning",
        "Logical & Analytical Reasoning",
        "Analytical Reasoning",
        "Reading Comprehension",
        "General Mental Ability",
    ):
        label = "Analytical reasoning"
        for pattern, name in [
            ("sufficient", "Data sufficiency"),
            ("conclusion|statements follow", "Statement and conclusion"),
            ("code", "Coding Decoding"),
            ("sitting|seated", "Seating Arrangements"),
            ("sequence|series", "Number Series"),
        ]:
            if re.search(pattern, text):
                label = name
                break
    return (
        "Logical Reasoning",
        "Spatial reasoning"
        if label
        in ("Direction Sense", "Cube & Dice", "Non-Verbal Reasoning", "Venn Diagrams")
        else "Mental ability",
        label,
    )


# Passages omitted by the text edition, transcribed from the local 2021 booklet, pages 9 and 11.
PASSAGES_2021 = {
    21: (
        "Fig trees (genus Ficus) are considered sacred in India, East Asia and Africa and are common in agricultural and urban landscapes where other large trees are absent. In natural forests, fig trees provide food for wildlife when other resources are scarce and support a high density and diversity of frugivores (fruit-eating animals). If frugivorous birds and bats continue to visit fig trees located in sites with high human disturbance, sacred fig trees may promote frugivore abundance. Under favourable microclimate, plenty of seedlings of other tree species would grow around fig trees."
    ),
    22: (
        "At the heart of agroecology is the idea that agroecosystems should mimic the biodiversity levels and functioning of natural ecosystems. Such agricultural mimics, like their natural models, can be productive, pest-resistant, nutrient conserving, and resilient to shocks and stresses. In ecosystems there is no 'waste', nutrients are recycled indefinitely. Agroecology aims at closing nutrient loops, i.e., returning all nutrients that come out of the soil back to the soil such as through application of farmyard manure. It also harnesses natural processes to control pests and build soil fertility i.e., through intercropping. Agroecological practices include integrating trees with livestock and crops."
    ),
    23: (
        'Computers increasingly deal not just with abstract data like credit card details and databases, but also with the real world of physical objects and vulnerable human bodies. A modern car is a computer on wheels; an aeroplane is a computer on wings. The arrival of the "Internet of Things" will see computers baked into everything from road signs and MRI scanners to prosthetics and insulin pumps. There is little evidence that these gadgets will be any more trustworthy than their desktop counterparts. Hackers have already proved that they can take remote control of internet connected cars and pacemakers.'
    ),
    24: (
        "A social and physical environment riddled with poverty, inequities, unhygienic and insanitary conditions generates the risk of infectious diseases. Hygiene has different levels: personal, domestic and community hygiene. There is no doubt that personal cleanliness brings down the rate of infectious diseases. But the entry of the market into this domain has created a false sense of security that gets conditioned and reinforced by the onslaught of advertisements. Experience in Western Europe shows that along with personal hygiene, general improvements in environmental conditions and components like clean water, sanitation and food security have brought down infant/child death/infection rates considerably. The obsession with hand hygiene also brings in the persisting influence of the market on personal health, overriding or marginalising the negative impact on ecology and the emergence of resistant germs."
    ),
}

# Restore typesetting lost in plain text. Use booklet coordinates to avoid global substitutions.
CORRECTIONS = {
    (2021, 35): {"32019": "3²⁰¹⁹"},
    (2022, 74): {"3m x n": "3ᵐ × n"},
    (2023, 38): {"(57242)9×7×5×3×1": "(57242)^(9×7×5×3×1)"},
    (2024, 15): {"222333 + 333222": "222³³³ + 333²²²"},
    (2024, 30): {"1m3": "1 m³", "10000 m2": "10000 m²"},
    (2024, 54): {"325 + 227": "32⁵ + 2²⁷"},
    (2024, 69): {"I50": "₹50", "I16": "₹16"},
    (2025, 5): {"35n": "35ⁿ"},
    (2025, 10): {"N2 =": "N² ="},
}


def extract(y):
    keys = dict(re.findall(r"Q(\d+): \(([A-D]|DROPPED)\)", raw(y)))
    assert len(keys) == 80
    passage = following = ""
    end = 0
    for expected, ((n, stem, p), (i, a, b, _)) in enumerate(
        zip(rows(y), idx(y), strict=True), 1
    ):
        assert expected == n == int(i)
        if following:
            passage, following, end = following, "", n + 2
            reading = False
        if y == 2011 and n in (56, 59):
            stem, tail = stem.split(" Read the following passage and answer the 3")
            following = "Read the following passage and answer the 3" + tail
        if y == 2021 and n in PASSAGES_2021:
            p = PASSAGES_2021[n]
        for old, new in CORRECTIONS.get((y, n), {}).items():
            assert old in stem
            stem = stem.replace(old, new)
        if p:
            passage = p
            direction = re.match(r"Directions? for the following (\d+)", p)
            reading = not direction
            end = n + int(direction[1]) - 1 if direction else ENDS.get(y, {}).get(n, n)
        if n > end:
            passage = ""
            reading = False
        question, *choices = re.split(r"(?m)^\([abcd]\)", stem)
        options = dict(zip("ABCD", [v.strip() for v in choices], strict=True))
        assert all(options.values()) and question.strip()
        yield dict(
            year=y,
            number=n,
            passage=passage,
            question=question.strip(),
            options=options,
            key=keys[i],
            tags=classify(a, b, question, reading),
        )


if __name__ == "__main__":
    bank = [item for year in range(2011, 2027) for item in extract(year)]
    assert len(bank) == 1280
    pathlib.Path("data/json/csat.json").write_text(
        json.dumps(bank, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )
