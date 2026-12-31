import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.auth import router as auth_router
from app.api.v1.billing import router as billing_router
from app.api.v1.campaigns import router as campaigns_router
from app.api.v1.password import router as password_router
from app.api.v1.meta import public as meta_public_router
from app.api.v1.meta import router as channels_router
from app.api.v1.publishing import public as media_public_router
from app.api.v1.publishing import router as publishing_router
from app.api.v1.loop import router as loop_router
from app.api.v1.forms import router as forms_router
from app.api.v1.responses import router as responses_router
from app.api.v1.insights import router as insights_router
from app.api.v1.overview import router as overview_router
from app.api.v1.projects import router as projects_router
from app.api.v1.studio import router as studio_router
from app.api.v1.workspace import router as workspace_router
from app.api.v1.websites import router as websites_router
from app.api.v1.reputation import router as reputation_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.ai import router as ai_router
from app.core.config import settings
from app.services.pipeline import pipeline_loop
from app.services.public_rate_limit import verify_public_rate_limiter
from app.services.social_scheduler import social_sync_loop


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.to_thread(verify_public_rate_limiter)
    tasks = []
    if settings.SOCIAL_SYNC_INTERVAL_MINUTES > 0:
        tasks.append(asyncio.create_task(social_sync_loop()))
    if settings.PIPELINE_INTERVAL_SECONDS > 0:
        tasks.append(asyncio.create_task(pipeline_loop()))
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task


app = FastAPI(
    title="Voquora API",
    description="Business Intelligence for Customer Experience and Growth",
    version="1.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def safe_unexpected_error(_request: Request, exc: Exception):
    """Keep implementation and provider diagnostics in server logs only."""
    logging.getLogger(__name__).exception("Unhandled API error", exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Something went wrong. Please try again shortly."},
    )


@app.middleware("http")
async def allow_public_embed_responses(request, call_next):
    """Let a registered website read public widget responses, including errors.

    The dashboard CORS policy above is intentionally origin-specific. Embedded
    widgets use credential-free simple requests from customer domains, so every
    response on the public routes (including validation errors and honeypot
    acknowledgements) must carry a readable Access-Control-Allow-Origin header.
    """
    response = await call_next(request)
    if (
        request.url.path.startswith("/api/v1/public/")
        and "access-control-allow-origin" not in response.headers
    ):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Vary"] = "Origin"
    return response


@app.middleware("http")
async def protect_cookie_authenticated_writes(request: Request, call_next):
    """Require a trusted browser origin for state changes authenticated by cookie."""
    if (
        request.method in {"POST", "PUT", "PATCH", "DELETE"}
        and request.cookies.get("voquora_access_token")
    ):
        origin = request.headers.get("origin", "").rstrip("/")
        if not origin or origin not in settings.cors_origins:
            return JSONResponse(
                status_code=403,
                content={"detail": "Please refresh the page and try again."},
            )
    return await call_next(request)


@app.middleware("http")
async def bound_public_json_bodies(request: Request, call_next):
    """Reject oversized public payloads before JSON parsing or database work."""
    if request.method != "POST" or not request.url.path.startswith("/api/v1/public/"):
        return await call_next(request)
    path = request.url.path
    limit = 8_192
    if "/website-events/" in path:
        limit = 16_384
    elif "/forms/" in path and path.endswith("/submissions"):
        limit = 24_576
    size = 0
    chunks: list[bytes] = []
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            response = JSONResponse(status_code=413, content={"detail": "This request is too large."})
            response.headers["Access-Control-Allow-Origin"] = "*"
            response.headers["Vary"] = "Origin"
            response.headers["Cache-Control"] = "no-store"
            return response
        chunks.append(chunk)
    body = b"".join(chunks)
    sent = False

    async def replay_body():
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    request._receive = replay_body
    return await call_next(request)


for router in (
    auth_router,
    password_router,
    billing_router,
    workspace_router,
    projects_router,
    forms_router,
    responses_router,
    overview_router,
    campaigns_router,
    insights_router,
    studio_router,
    websites_router,
    reputation_router,
    notifications_router,
    ai_router,
    loop_router,
    channels_router,
    meta_public_router,
    publishing_router,
    media_public_router,
):
    app.include_router(router, prefix="/api/v1")


@app.get("/health")
def health_check():
    return {"status": "healthy"}
