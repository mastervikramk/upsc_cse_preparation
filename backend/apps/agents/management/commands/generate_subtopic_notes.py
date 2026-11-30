from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from apps.agents.llm import LLMConfig
from apps.agents.models import SubtopicNote
from apps.agents.service import get_or_generate_subtopic_note
from apps.syllabus.models import Subtopic


class Command(BaseCommand):
    help = "Generate and store AI revision notes for every Level 3 sub-subtopic."

    def add_arguments(self, parser):
        parser.add_argument("--topic", help="Optional topic slug (e.g. economy, polity).")
        parser.add_argument("--api-key", help="Override LLM_API_KEY from .env.")
        parser.add_argument("--base-url", help="Override LLM_BASE_URL from .env.")
        parser.add_argument("--model", help="Override LLM_MODEL from .env.")
        parser.add_argument("--overwrite", action="store_true", help="Regenerate even if real notes exist.")
        parser.add_argument("--limit", type=int, help="Process at most N sub-subtopics.")

    def handle(self, *args, **options):
        cfg = LLMConfig(
            api_key=(options["api_key"] or settings.LLM_API_KEY or "").strip(),
            base_url=(options["base_url"] or settings.LLM_BASE_URL).strip().rstrip("/"),
            model=(options["model"] or settings.LLM_MODEL).strip(),
        )
        if not cfg.is_ready:
            raise CommandError(
                "LLM_API_KEY is not configured. Set LLM_API_KEY, LLM_BASE_URL, and LLM_MODEL in backend/.env "
                "or pass --api-key / --base-url / --model."
            )

        qs = Subtopic.objects.select_related("topic", "parent").filter(parent__isnull=False).order_by(
            "topic__order", "parent__order", "order"
        )
        if options["topic"]:
            qs = qs.filter(topic__slug=slugify(options["topic"]))

        items = list(qs)
        if options["limit"]:
            items = items[: options["limit"]]

        total = len(items)
        generated = 0
        skipped = 0

        for idx, sub in enumerate(items, start=1):
            existing = SubtopicNote.objects.filter(subtopic=sub).first()
            if existing and not options["overwrite"] and existing.model_name != "offline-preview":
                skipped += 1
                continue

            try:
                note = get_or_generate_subtopic_note(sub, refresh=True, cfg=cfg)
                generated += 1
                self.stdout.write(f"[{idx}/{total}] OK: {sub.topic.name} > {sub.name} ({note.model_name})")
            except Exception as exc:
                self.stdout.write(self.style.ERROR(f"[{idx}/{total}] ERR ({sub.name}): {exc}"))

        self.stdout.write(
            self.style.SUCCESS(f"Done. Generated: {generated}, Skipped existing: {skipped}, Total: {total}.")
        )
