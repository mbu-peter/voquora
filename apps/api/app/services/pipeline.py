import asyncio
import logging
from datetime import datetime, timezone

from app.core.config import settings
from app.db.database import SessionLocal
from app.services.digest import send_due_digests
from app.services.enrichment import run_enrichment
from app.services.mailer import send_pending
from app.services.posting import publish_due, refresh_metrics
from app.services.rules import run_rules
from app.services.signals import sync_signals

log = logging.getLogger("voquora.pipeline")
last_run: dict = {"at": None, "result": None}


def process(db) -> dict:
    result = {"new_signals": sync_signals(db)}
    result["enrichment"] = run_enrichment(db)
    result["rules_fired"] = run_rules(db)
    result["digests"] = send_due_digests(db)
    result["posts"] = publish_due(db)
    result["post_metrics"] = refresh_metrics(db)
    result["email"] = send_pending(db)
    last_run.update(at=datetime.now(timezone.utc), result=result)
    return result


def run_once() -> dict:
    with SessionLocal() as db:
        return process(db)


async def pipeline_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(run_once)
        except Exception:  # keep the loop alive; the next tick retries
            log.exception("pipeline run failed")
        await asyncio.sleep(max(15, settings.PIPELINE_INTERVAL_SECONDS))
