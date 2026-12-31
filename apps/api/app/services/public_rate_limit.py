"""Shared fixed-window limits for unauthenticated public endpoints."""

import hashlib
import logging
import threading
from collections import defaultdict, deque
from time import monotonic

from fastapi import HTTPException, Request

from app.core.config import settings

logger = logging.getLogger(__name__)
_lock = threading.Lock()
_recent: dict[str, deque[float]] = defaultdict(deque)
_redis = None


def verify_public_rate_limiter() -> None:
    """Fail production startup when the shared limiter cannot be reached."""
    global _redis
    if not settings.REDIS_URL:
        if settings.ENVIRONMENT.lower() == "production":
            raise RuntimeError("The shared public rate limiter is not configured.")
        return
    try:
        from redis import Redis

        _redis = Redis.from_url(settings.REDIS_URL, socket_connect_timeout=2, socket_timeout=2)
        _redis.ping()
    except Exception as exc:
        _redis = None
        raise RuntimeError("The shared public rate limiter is unavailable.") from exc


def _client_key(request: Request) -> str:
    # Use the address resolved by the ASGI server's trusted-proxy config.
    # Reading X-Forwarded-For directly here would let clients spoof their key.
    return request.client.host if request.client else "unknown"


def check_public_rate_limit(request: Request, resource: str, *, limit: int, window: int = 60) -> None:
    """Limit by client and public resource without storing raw IPs or tokens."""
    raw_key = f"{_client_key(request)}:{resource}"
    digest = hashlib.sha256(raw_key.encode()).hexdigest()
    if settings.REDIS_URL:
        try:
            global _redis
            if _redis is None:
                from redis import Redis

                _redis = Redis.from_url(settings.REDIS_URL, socket_connect_timeout=2, socket_timeout=2)
            key = f"voquora:public-rate:{digest}"
            pipe = _redis.pipeline()
            pipe.incr(key)
            pipe.expire(key, window, nx=True)
            count, _ = pipe.execute()
            if count > limit:
                raise HTTPException(429, "Please wait a moment before trying again.", headers={"Retry-After": str(window)})
            return
        except HTTPException:
            raise
        except Exception:
            logger.exception("Shared public rate limiter unavailable")
            # Never silently disable protection when Redis was explicitly configured.
            raise HTTPException(503, "This service is temporarily unavailable. Please try again shortly.")

    if settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(503, "This service is temporarily unavailable. Please try again shortly.")

    now = monotonic()
    with _lock:
        hits = _recent[digest]
        while hits and now - hits[0] >= window:
            hits.popleft()
        if len(hits) >= limit:
            raise HTTPException(429, "Please wait a moment before trying again.", headers={"Retry-After": str(window)})
        hits.append(now)
        # Bound development memory when many one-off clients hit a local server.
        if len(_recent) > 20_000:
            cutoff = now - window
            for key in list(_recent):
                bucket = _recent[key]
                while bucket and bucket[0] < cutoff:
                    bucket.popleft()
                if not bucket:
                    del _recent[key]


def public_rate_limit(request: Request, resource: str, *, limit: int, window: int = 60) -> None:
    """Convenience wrapper with opaque resource identifiers."""
    check_public_rate_limit(request, resource, limit=limit, window=window)
