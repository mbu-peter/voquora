"""Bluesky public search adapter.

Bluesky exposes a public AppView search endpoint that does not require an
account. That lets reputation monitoring ship without waiting for an OAuth app
review. Provider-specific details stay in this module so the rest of Voquora
works with a single normalized mention shape.
"""

from datetime import datetime, timezone
from typing import Any

import requests

BLUESKY_SEARCH_URL = "https://api.bsky.app/xrpc/app.bsky.feed.searchPosts"

# Posts carrying these server-side labels are skipped. A business monitoring
# tool should not pull explicit, violent or spam content into its inbox.
SENSITIVE_LABELS = {
    "porn", "nudity", "sexual", "graphic-media", "gore", "violence",
    "self-harm", "hate", "harassment", "impersonation", "scam", "spam",
}


class BlueskyError(Exception):
    """A search could not be completed; the message is safe to show to users."""


def _parse_date(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)


def _is_sensitive(post: dict[str, Any]) -> bool:
    labels = post.get("labels")
    if not isinstance(labels, list):
        return False
    return any(
        isinstance(label, dict) and label.get("val") in SENSITIVE_LABELS
        for label in labels
    )


def fetch_bluesky_mentions(query: str, limit: int = 50) -> list[dict[str, Any]]:
    """Search public Bluesky posts and return Voquora's normalized shape."""
    try:
        response = requests.get(
            BLUESKY_SEARCH_URL,
            params={"q": query, "limit": max(1, min(limit, 100)), "sort": "latest"},
            headers={
                "Accept": "application/json",
                "User-Agent": "Voquora/1.0 reputation monitoring",
            },
            timeout=10,
        )
        if response.status_code == 429:
            raise BlueskyError("Bluesky is rate limiting searches. Try again in a few minutes.")
        response.raise_for_status()
        payload = response.json()
    except BlueskyError:
        raise
    except (requests.RequestException, ValueError) as exc:
        raise BlueskyError("Bluesky search is unavailable right now.") from exc

    posts = payload.get("posts") if isinstance(payload, dict) else None
    if not isinstance(posts, list):
        raise BlueskyError("Bluesky returned an unreadable response.")

    mentions: list[dict[str, Any]] = []
    for post in posts:
        if not isinstance(post, dict) or _is_sensitive(post):
            continue
        record = post.get("record") if isinstance(post.get("record"), dict) else {}
        author = post.get("author") if isinstance(post.get("author"), dict) else {}
        uri = post.get("uri")
        text = record.get("text")
        if not isinstance(uri, str) or not uri or not isinstance(text, str) or not text.strip():
            continue

        handle = author.get("handle") if isinstance(author.get("handle"), str) else None
        display = author.get("displayName") if isinstance(author.get("displayName"), str) else None
        rkey = uri.rsplit("/", 1)[-1]
        url = (
            f"https://bsky.app/profile/{handle}/post/{rkey}"
            if handle and rkey and "/" in uri else None
        )
        mentions.append({
            "external_id": uri[:300],
            "kind": "mention",
            "author_name": (display or handle or "Bluesky user")[:150],
            "author_handle": (f"@{handle}" if handle else None),
            "content": text.strip()[:5000],
            "url": url,
            "rating": None,
            "published_at": _parse_date(record.get("createdAt")) or datetime.now(timezone.utc),
            "provider_data": {
                "likes": post.get("likeCount"),
                "replies": post.get("replyCount"),
                "reposts": post.get("repostCount"),
                "quotes": post.get("quoteCount"),
                "cid": post.get("cid"),
            },
        })
    return mentions
