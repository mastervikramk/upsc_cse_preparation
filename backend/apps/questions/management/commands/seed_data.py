from django.core.management.base import BaseCommand
from django.utils.text import slugify

from apps.questions.models import Question
from apps.syllabus.models import SyllabusTopic


SYLLABUS_TREE = [
    ("Indian Polity & Governance", "both", "GS2", [
        "Constitutional Framework & Fundamental Rights",
        "Parliament & State Legislatures",
        "Judiciary & Judicial Review",
        "Federalism & Centre-State Relations",
    ]),
    ("Indian Economy", "both", "GS3", [
        "Monetary Policy & Banking",
        "Fiscal Policy & Budgeting",
        "Agriculture & Food Management",
        "Infrastructure & Energy",
    ]),
    ("Modern Indian History", "both", "GS1", [
        "1857 Revolt & Early Nationalism",
        "Gandhian Era & Mass Movements",
        "Constitutional Developments (1909-1947)",
    ]),
    ("Environment & Ecology", "both", "GS3", [
        "Biodiversity & Protected Areas",
        "Climate Change & International Conventions",
        "Pollution & Environmental Impact Assessment",
    ]),
    ("Science & Technology", "both", "GS3", [
        "Space Technology & Defence",
        "Biotechnology & Health",
        "AI, Quantum & Digital Public Infrastructure",
    ]),
    ("International Relations", "both", "GS2", [
        "India & Neighbourhood",
        "Global Groupings (G20, BRICS, Quad)",
    ]),
]

SAMPLE_QUESTIONS = [
    {
        "year": 1996,
        "exam_type": "prelims",
        "paper": "prelims_gs",
        "question_number": 14,
        "question_text": "Which one of the following Articles of the Constitution of India directs State Governments to organize Village Panchayats?",
        "options": {"A": "Article 32", "B": "Article 40", "C": "Article 48", "D": "Article 51"},
        "official_answer": "B",
        "topics": ["Constitutional Framework & Fundamental Rights", "Federalism & Centre-State Relations"],
    },
    {
        "year": 2004,
        "exam_type": "prelims",
        "paper": "prelims_gs",
        "question_number": 22,
        "question_text": "With reference to the Indian freedom struggle, which one of the following events occurred earliest?",
        "options": {
            "A": "Lucknow Pact",
            "B": "Gandhi-Irwin Pact",
            "C": "Champaran Satyagraha",
            "D": "Quit India Resolution",
        },
        "official_answer": "A",
        "topics": ["Gandhian Era & Mass Movements"],
    },
    {
        "year": 2015,
        "exam_type": "mains",
        "paper": "gs3",
        "question_number": 4,
        "marks": 12,
        "question_text": "In what way could replacement of price subsidy with Direct Benefit Transfer (DBT) change the scenario of subsidies in India? Discuss.",
        "topics": ["Fiscal Policy & Budgeting", "Agriculture & Food Management"],
    },
    {
        "year": 2020,
        "exam_type": "prelims",
        "paper": "prelims_gs",
        "question_number": 31,
        "question_text": "If the RBI decides to adopt an expansionist monetary policy, which of the following would it not do?\n1. Cut and optimize the Statutory Liquidity Ratio\n2. Increase the Marginal Standing Facility Rate\n3. Cut the Bank Rate and Repo Rate",
        "options": {"A": "1 and 3 only", "B": "2 only", "C": "1 and 2 only", "D": "1, 2 and 3"},
        "official_answer": "B",
        "topics": ["Monetary Policy & Banking"],
    },
    {
        "year": 2022,
        "exam_type": "mains",
        "paper": "gs2",
        "question_number": 7,
        "marks": 15,
        "question_text": "While the Indian Constitution gives the Centre overriding powers in times of crisis, cooperative federalism remains the backbone of everyday governance. Examine in the context of GST Council and Centre-State fiscal relations.",
        "topics": ["Federalism & Centre-State Relations", "Fiscal Policy & Budgeting"],
    },
    {
        "year": 2024,
        "exam_type": "prelims",
        "paper": "prelims_gs",
        "question_number": 48,
        "question_text": "With reference to India's Digital Public Infrastructure (DPI), consider the following statements:\n1. Unified Payments Interface (UPI) is built on top of Aadhaar and bank accounts.\n2. DigiLocker provides citizens access to authentic digital documents.",
        "options": {"A": "1 only", "B": "2 only", "C": "Both 1 and 2", "D": "Neither 1 nor 2"},
        "official_answer": "C",
        "topics": ["AI, Quantum & Digital Public Infrastructure"],
    },
    {
        "year": 2025,
        "exam_type": "mains",
        "paper": "gs3",
        "question_number": 11,
        "marks": 15,
        "question_text": "India's transition to net-zero by 2070 requires balancing energy security with green hydrogen and grid-scale storage. Critically evaluate India's current policy framework.",
        "topics": ["Climate Change & International Conventions", "Infrastructure & Energy"],
    },
    {
        "year": 2026,
        "exam_type": "prelims",
        "paper": "prelims_gs",
        "question_number": 9,
        "question_text": "Consider the following statements regarding the Monetary Policy Committee (MPC) of India:\n1. It is a statutory body under the RBI Act, 1934.\n2. The Governor of RBI holds a casting vote in case of a tie.",
        "options": {"A": "1 only", "B": "2 only", "C": "Both 1 and 2", "D": "Neither 1 nor 2"},
        "official_answer": "C",
        "topics": ["Monetary Policy & Banking"],
    },
]

class Command(BaseCommand):
    help = "Seed sample UPSC syllabus topics and Prelims PYQs."

    def handle(self, *args, **options):
        topic_map = {}
        for idx, (root_name, stage, paper, children) in enumerate(SYLLABUS_TREE, start=1):
            root, _ = SyllabusTopic.objects.get_or_create(
                slug=slugify(root_name),
                defaults={"name": root_name, "exam_stage": stage, "paper": paper, "order": idx},
            )
            topic_map[root_name] = root
            for c_idx, child_name in enumerate(children, start=1):
                child, _ = SyllabusTopic.objects.get_or_create(
                    slug=slugify(child_name),
                    defaults={
                        "name": child_name,
                        "parent": root,
                        "exam_stage": stage,
                        "paper": paper,
                        "order": c_idx,
                    },
                )
                topic_map[child_name] = child

        for item in SAMPLE_QUESTIONS:
            topic_names = item["topics"]
            q, created = Question.objects.get_or_create(
                year=item["year"],
                exam_type=item["exam_type"],
                paper=item["paper"],
                question_number=item.get("question_number"),
                defaults={
                    "question_text": item["question_text"],
                    "options": item.get("options"),
                    "official_answer": item.get("official_answer", ""),
                    "marks": item.get("marks"),
                    "is_verified": True,
                },
            )
            if created:
                q.topics.set([topic_map[name] for name in topic_names if name in topic_map])

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {SyllabusTopic.objects.count()} topics, "
                f"{Question.objects.count()} questions."
            )
        )
