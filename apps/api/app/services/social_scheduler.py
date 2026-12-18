"""In-process background scheduler for social connection sync.

Runs inside the API process so reputation monitoring stays automatic without a
separate queue deployment. Set SOCIAL_SYNC_INTERVAL_MINUTES=0 to disable it when
an external cron runner calls the same sync service instead.
"""

import asyncio
import logging

from app.core.config import settings
from app.services.campaign_publishing import (
    publish_due_campaigns,
    sync_all_campaign_posts,
)
from app.services.social_connections import sync_all_workspaces

logger = logging.getLogger(__name__)


async def social_sync_loop() -> None:
    interval = settings.SOCIAL_SYNC_INTERVAL_MINUTES
    if interval <= 0:
        return
    while True:
        try:
            await asyncio.sleep(interval * 60)
            result = await asyncio.to_thread(sync_all_workspaces)
            if result["connections"]:
                logger.info(
                    "Automatic social sync finished: %s synced, %s failed",
                    result["synced"],
                    result["failed"],
                )
            published = await asyncio.to_thread(publish_due_campaigns)
            if published["published"] or published["failed"]:
                logger.info(
                    "Scheduled campaign publishing finished: %s published, %s failed",
                    published["published"],
                    published["failed"],
                )
            posts = await asyncio.to_thread(sync_all_campaign_posts)
            if posts["posts"]:
                logger.info(
                    "Campaign post metrics refreshed for %s posts",
                    posts["updated"],
                )
        except asyncio.CancelledError:
            raise
        except Exception:  # pragma: no cover - keep the worker alive
            logger.exception("Automatic social sync loop failed")
