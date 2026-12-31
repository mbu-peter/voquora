import json
import re
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy import case, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc
from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.lead import Lead
from app.models.membership import OrganizationMember
from app.models.website import WebsiteEvent, WebsiteProperty
from app.models.website_widget import WebsiteWidget
from app.services.notifications import notify
from app.services.public_rate_limit import public_rate_limit

router = APIRouter(tags=["Website analytics"])
can_write = require_roles("owner", "admin", "manager")

ALLOWED_EVENTS = {
    "page_view",
    "widget_impression",
    "widget_interaction",
    "feedback_started",
    "feedback_submitted",
    "testimonial_clicked",
    "lead_submitted",
    "conversion",
}
LEAD_STATUSES = {"new", "contacted", "qualified", "converted", "archived"}


def readable_source(source: str) -> str:
    """Turn a stored referrer or UTM source into a display label.

    UTM values are visitor-controlled text. A malformed value such as
    ``https://[`` must never be able to break the workspace analytics report.
    """
    if source.startswith(("http://", "https://")):
        try:
            return urlsplit(source).hostname or source
        except ValueError:
            return source
    return source


async def read_limited_body(request: Request, limit: int) -> bytes:
    """Read a public request body without buffering an unbounded upload."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise HTTPException(status_code=413, detail="Payload is too large.")
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise HTTPException(status_code=413, detail="Payload is too large.")
        chunks.append(chunk)
    return b"".join(chunks)


def visitor_location(request: Request) -> dict[str, str | None]:
    """Read coarse location from trusted edge headers without storing an IP.

    Cloudflare, Vercel and CloudFront add these headers when Voquora is deployed
    behind them. Local development has no location and stays unknown.
    """

    def header(names: tuple[str, ...], limit: int) -> str | None:
        for name in names:
            value = request.headers.get(name)
            if not value:
                continue
            cleaned = " ".join(unquote(value).split())
            if cleaned and len(cleaned) <= limit and all(
                char.isalnum() or char in " .'-," for char in cleaned
            ):
                return cleaned
        return None

    country = header(
        ("CF-IPCountry", "X-Vercel-IP-Country", "CloudFront-Viewer-Country"), 60
    )
    if country and len(country) == 2 and country.isalpha():
        country = country.upper()
    if country in {"XX", "T1"}:
        country = None
    return {
        "country": country,
        "region": header(
            ("X-Vercel-IP-Country-Region", "CloudFront-Viewer-Country-Region"), 80
        ),
        "city": header(("X-Vercel-IP-City", "CF-IPCity"), 100),
    }


class WebsitePropertyCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=120)
    domain: str = Field(min_length=3, max_length=253)

    @field_validator("domain")
    @classmethod
    def normalize_domain(cls, value: str) -> str:
        # People paste whatever is in their address bar, so keep just the host name.
        value = value.lower().strip()
        try:
            value = urlsplit(value if "://" in value else f"//{value}").hostname or ""
        except ValueError:
            value = ""
        value = value.rstrip(".").removeprefix("www.")
        if " " in value:
            raise ValueError("Enter a valid website domain.")
        if value not in {"localhost", "127.0.0.1"}:
            parts = value.split(".")
            if len(parts) < 2 or any(
                not part or len(part) > 63
                or not part[0].isalnum() or not part[-1].isalnum()
                or any(not (char.isalnum() or char == "-") for char in part)
                for part in parts
            ):
                raise ValueError("Enter a valid website domain.")
        return value


class WebsiteEventIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    event_name: str = Field(min_length=1, max_length=40)
    page_url: str = Field(min_length=1, max_length=2048)
    page_title: str | None = Field(default=None, max_length=300)
    referrer: str | None = Field(default=None, max_length=2048)
    session_id: str = Field(min_length=8, max_length=64)
    device: str = Field(default="unknown", pattern=r"^(desktop|mobile|tablet|unknown)$")
    utm_source: str | None = Field(default=None, max_length=150)
    utm_medium: str | None = Field(default=None, max_length=150)
    utm_campaign: str | None = Field(default=None, max_length=150)
    utm_term: str | None = Field(default=None, max_length=150)
    utm_content: str | None = Field(default=None, max_length=150)

    @field_validator("event_name")
    @classmethod
    def validate_event_name(cls, value: str) -> str:
        if value not in ALLOWED_EVENTS:
            raise ValueError("Unsupported website event.")
        return value

    @field_validator("page_url", "referrer")
    @classmethod
    def validate_http_url(cls, value: str | None) -> str | None:
        if value is None:
            return value
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("URLs must use HTTP or HTTPS.")
        return urlunsplit((parsed.scheme, parsed.netloc, parsed.path, "", ""))


class PublicLeadIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(min_length=2, max_length=160)
    email: str = Field(min_length=5, max_length=254)
    phone: str | None = Field(default=None, max_length=40)
    message: str | None = Field(default=None, max_length=3000)
    page_url: str = Field(min_length=1, max_length=2048)
    referrer: str | None = Field(default=None, max_length=2048)
    utm_source: str | None = Field(default=None, max_length=150)
    utm_medium: str | None = Field(default=None, max_length=150)
    utm_campaign: str | None = Field(default=None, max_length=150)
    utm_content: str | None = Field(default=None, max_length=150)
    consent_to_contact: bool
    widget_id: int | None = Field(default=None, ge=1)
    website: str = Field(default="", max_length=120)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.lower().strip()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("page_url", "referrer")
    @classmethod
    def validate_http_url(cls, value: str | None) -> str | None:
        if value is None:
            return value
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("URLs must use HTTP or HTTPS.")
        return urlunsplit((parsed.scheme, parsed.netloc, parsed.path, "", ""))


class LeadStatusUpdate(BaseModel):
    status: str

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        if value not in LEAD_STATUSES:
            raise ValueError("Choose a valid lead status.")
        return value


def property_data(
    item: WebsiteProperty,
    events_count: int = 0,
    last_event_at: datetime | None = None,
) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "domain": item.domain,
        "tracking_key": item.tracking_key,
        "is_active": item.is_active,
        "created_at": as_utc(item.created_at),
        "events_count": events_count,
        "last_event_at": as_utc(last_event_at) if last_event_at else None,
        "last_seen_at": as_utc(item.last_seen_at) if item.last_seen_at else None,
        "blocked_host": item.last_blocked_host,
    }


def lead_data(item: Lead) -> dict:
    return {
        "id": item.id,
        "widget_id": item.widget_id,
        "name": item.name,
        "email": item.email,
        "phone": item.phone,
        "message": item.message,
        "source_page": item.source_page,
        "referrer": item.referrer,
        "country": item.country,
        "region": item.region,
        "city": item.city,
        "utm_source": item.utm_source,
        "utm_medium": item.utm_medium,
        "utm_campaign": item.utm_campaign,
        "utm_content": item.utm_content,
        "status": item.status,
        "created_at": as_utc(item.created_at),
    }


def get_public_property(tracking_key: str, request: Request, db: Session) -> WebsiteProperty:
    origin = request.headers.get("origin")
    parsed_origin = urlsplit(origin) if origin else None
    host = (
        parsed_origin.hostname.lower()
        if parsed_origin and parsed_origin.scheme in {"http", "https"} and parsed_origin.hostname
        else None
    )
    if not host:
        raise HTTPException(status_code=403, detail="A valid website origin is required.")

    item = db.query(WebsiteProperty).filter_by(
        tracking_key=tracking_key,
        is_active=True,
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Website connection is unavailable.")

    if host != item.domain and not host.endswith("." + item.domain):
        # Remembered so the owner can be told why their install is not working.
        if item.last_blocked_host != host[:253]:
            item.last_blocked_host = host[:253]
            db.commit()
        raise HTTPException(status_code=403, detail="Origin is not registered for this website.")
    return item


@router.get("/websites")
def list_websites(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    properties = (
        db.query(WebsiteProperty)
        .filter_by(organization_id=membership.organization_id)
        .order_by(WebsiteProperty.id.desc())
        .all()
    )
    activity = {
        property_id: (count, last_event)
        for property_id, count, last_event in db.query(
            WebsiteEvent.property_id,
            func.count(WebsiteEvent.id),
            func.max(WebsiteEvent.created_at),
        )
        .filter(WebsiteEvent.organization_id == membership.organization_id)
        .group_by(WebsiteEvent.property_id)
        .all()
    }
    return [
        property_data(item, *activity.get(item.id, (0, None)))
        for item in properties
    ]


@router.post("/websites", status_code=status.HTTP_201_CREATED)
def create_website(
    data: WebsitePropertyCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = WebsiteProperty(
        organization_id=membership.organization_id,
        name=data.name,
        domain=data.domain,
        tracking_key=secrets.token_urlsafe(32),
    )
    db.add(item)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This domain is already registered in the workspace.",
        )
    db.refresh(item)
    return property_data(item)


@router.patch("/websites/{website_id}")
def update_website(
    website_id: int,
    data: WebsitePropertyCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = db.query(WebsiteProperty).filter_by(
        id=website_id,
        organization_id=membership.organization_id,
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Website not found.")

    item.name = data.name
    item.domain = data.domain
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This domain is already registered in the workspace.",
        )
    db.refresh(item)
    return property_data(item)


@router.patch("/websites/{website_id}/status")
def update_website_status(
    website_id: int,
    is_active: bool,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = db.query(WebsiteProperty).filter_by(
        id=website_id,
        organization_id=membership.organization_id,
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Website not found.")
    item.is_active = is_active
    db.commit()
    db.refresh(item)
    return property_data(item)


@router.get("/website-analytics")
def website_analytics(
    days: int = Query(default=30, ge=7, le=90),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    base = db.query(WebsiteEvent).filter(
        WebsiteEvent.organization_id == membership.organization_id,
        WebsiteEvent.created_at >= cutoff,
    )
    event_count = base.count()
    sessions = (
        db.query(func.count(func.distinct(WebsiteEvent.session_id)))
        .filter(
            WebsiteEvent.organization_id == membership.organization_id,
            WebsiteEvent.created_at >= cutoff,
        )
        .scalar() or 0
    )
    page_views = base.filter(WebsiteEvent.event_name == "page_view").count()
    conversions = base.filter(WebsiteEvent.event_name == "conversion").count()
    widget_interactions = base.filter(
        WebsiteEvent.event_name.in_(["widget_interaction", "feedback_started", "feedback_submitted", "testimonial_clicked", "lead_submitted"])
    ).count()
    leads_query = db.query(Lead).filter(
        Lead.organization_id == membership.organization_id,
        Lead.created_at >= cutoff,
    )
    lead_count = leads_query.count()
    lead_statuses = {name: 0 for name in LEAD_STATUSES}
    for lead_status, count in leads_query.with_entities(
        Lead.status, func.count(Lead.id)
    ).group_by(Lead.status).all():
        if lead_status in lead_statuses:
            lead_statuses[lead_status] = count
    lead_sources = leads_query.with_entities(
        func.coalesce(Lead.utm_source, "Direct / untagged").label("source"),
        func.count(Lead.id).label("leads"),
    ).group_by(func.coalesce(Lead.utm_source, "Direct / untagged")).order_by(
        func.count(Lead.id).desc()
    ).limit(6).all()
    top_campaigns = leads_query.filter(Lead.utm_campaign.isnot(None)).with_entities(
        Lead.utm_campaign, func.count(Lead.id).label("leads")
    ).group_by(Lead.utm_campaign).order_by(func.count(Lead.id).desc()).limit(5).all()
    lead_days = {
        str(day): count
        for day, count in leads_query.with_entities(
            func.date(Lead.created_at), func.count(Lead.id)
        ).group_by(func.date(Lead.created_at)).all()
    }

    page_view_base = base.filter(WebsiteEvent.event_name == "page_view")
    devices = page_view_base.with_entities(
        WebsiteEvent.device,
        func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
    ).group_by(WebsiteEvent.device).order_by(
        func.count(func.distinct(WebsiteEvent.session_id)).desc()
    ).all()
    country_label = func.coalesce(WebsiteEvent.country, "Unknown")
    countries = page_view_base.with_entities(
        country_label.label("country"),
        func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
    ).group_by(country_label).order_by(
        func.count(func.distinct(WebsiteEvent.session_id)).desc()
    ).limit(8).all()
    cities = page_view_base.filter(WebsiteEvent.city.isnot(None)).with_entities(
        WebsiteEvent.city,
        func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
    ).group_by(WebsiteEvent.city).order_by(
        func.count(func.distinct(WebsiteEvent.session_id)).desc()
    ).limit(8).all()

    session_views = page_view_base.with_entities(
        WebsiteEvent.session_id.label("session_id"),
        func.count(WebsiteEvent.id).label("views"),
    ).group_by(WebsiteEvent.session_id).subquery()
    viewed_sessions = db.query(func.count()).select_from(session_views).scalar() or 0
    single_view_sessions = db.query(func.count()).select_from(session_views).filter(
        session_views.c.views == 1
    ).scalar() or 0
    bounce_rate = round(100 * single_view_sessions / viewed_sessions, 1) if viewed_sessions else 0

    top_pages = (
        db.query(WebsiteEvent.page_url, func.count(WebsiteEvent.id).label("views"))
        .filter(
            WebsiteEvent.organization_id == membership.organization_id,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
        )
        .group_by(WebsiteEvent.page_url)
        .order_by(func.count(WebsiteEvent.id).desc())
        .limit(6)
        .all()
    )
    source_label = case(
        (WebsiteEvent.utm_source.isnot(None), WebsiteEvent.utm_source),
        (WebsiteEvent.referrer.isnot(None), WebsiteEvent.referrer),
        else_="Direct / untagged",
    )
    sources = (
        db.query(source_label.label("source"), func.count(WebsiteEvent.id).label("visits"))
        .filter(
            WebsiteEvent.organization_id == membership.organization_id,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
        )
        .group_by(source_label)
        .order_by(func.count(WebsiteEvent.id).desc())
        .limit(6)
        .all()
    )
    daily = (
        db.query(func.date(WebsiteEvent.created_at).label("day"), func.count(WebsiteEvent.id).label("views"))
        .filter(
            WebsiteEvent.organization_id == membership.organization_id,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
        )
        .group_by(func.date(WebsiteEvent.created_at))
        .order_by(func.date(WebsiteEvent.created_at))
        .all()
    )
    recent_leads = (
        leads_query.order_by(Lead.created_at.desc()).limit(5).all()
    )

    website_count = db.query(WebsiteProperty).filter_by(
        organization_id=membership.organization_id
    ).count()

    return {
        "websites": website_count,
        "period_days": days,
        "events": event_count,
        "sessions": sessions,
        "page_views": page_views,
        "leads": lead_count,
        "conversions": conversions,
        "widget_interactions": widget_interactions,
        "lead_conversion_percent": round(100 * lead_count / sessions, 1) if sessions else 0,
        "bounce_rate": bounce_rate,
        "pages_per_session": round(page_views / sessions, 2) if sessions else 0,
        "devices": [{"device": device or "unknown", "sessions": count} for device, count in devices],
        "countries": [{"country": country, "sessions": count} for country, count in countries],
        "cities": [{"city": city, "sessions": count} for city, count in cities],
        "lead_statuses": lead_statuses,
        "lead_sources": [{"source": source, "leads": count} for source, count in lead_sources],
        "top_campaigns": [{"campaign": campaign, "leads": count} for campaign, count in top_campaigns],
        "top_pages": [{"page": page, "views": views} for page, views in top_pages],
        "sources": [{"source": readable_source(source), "visits": visits} for source, visits in sources],
        "daily": [
            {"date": str(day), "views": views, "leads": lead_days.get(str(day), 0)}
            for day, views in daily
        ],
        "recent_leads": [lead_data(lead) for lead in recent_leads],
    }


def lead_query(db: Session, organization_id: int, q: str):
    query = db.query(Lead).filter(Lead.organization_id == organization_id)
    if q.strip():
        columns = (Lead.name, Lead.email, Lead.phone, Lead.message, Lead.utm_source, Lead.city, Lead.country)
        query = query.filter(or_(*(column.icontains(q.strip(), autoescape=True) for column in columns)))
    return query


@router.get("/leads")
def list_leads(
    status_filter: str | None = Query(default=None, alias="status"),
    q: str = Query(default="", max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = lead_query(db, membership.organization_id, q)
    if status_filter:
        if status_filter not in LEAD_STATUSES:
            raise HTTPException(status_code=422, detail="Invalid lead status.")
        query = query.filter(Lead.status == status_filter)
    return [lead_data(item) for item in query.order_by(Lead.created_at.desc(), Lead.id.desc()).offset(offset).limit(limit).all()]


@router.get("/leads/counts")
def lead_stage_counts(
    q: str = Query(default="", max_length=100),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = lead_query(db, membership.organization_id, q)
    totals = dict(query.with_entities(Lead.status, func.count(Lead.id)).group_by(Lead.status).all())
    waiting = lead_query(db, membership.organization_id, "").filter(Lead.status == "new", Lead.created_at < datetime.now(timezone.utc) - timedelta(days=1)).count()
    return {**{name: totals.get(name, 0) for name in LEAD_STATUSES}, "waiting": waiting}


@router.patch("/leads/{lead_id}/status")
def update_lead_status(
    lead_id: int,
    data: LeadStatusUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = db.query(Lead).filter_by(
        id=lead_id,
        organization_id=membership.organization_id,
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Lead not found.")
    item.status = data.status
    db.commit()
    db.refresh(item)
    return lead_data(item)


@router.post("/public/website-events/{tracking_key}", status_code=204)
async def collect_website_event(
    tracking_key: str,
    request: Request,
    db: Session = Depends(get_db),
):
    public_rate_limit(request, f"website-event:{tracking_key}", limit=240)
    raw_body = await read_limited_body(request, 16_384)

    item = get_public_property(tracking_key, request, db)
    try:
        payload = WebsiteEventIn.model_validate(json.loads(raw_body))
    except (json.JSONDecodeError, UnicodeDecodeError, ValidationError):
        raise HTTPException(status_code=422, detail="Invalid website event payload.")

    page_host = urlsplit(payload.page_url).hostname
    origin_host = urlsplit(request.headers["origin"]).hostname
    if page_host != origin_host:
        raise HTTPException(status_code=422, detail="Page URL must belong to the sending website.")

    db.add(WebsiteEvent(
        organization_id=item.organization_id,
        property_id=item.id,
        **visitor_location(request),
        **payload.model_dump(),
    ))
    db.commit()
    return Response(status_code=204)


@router.post("/public/websites/{tracking_key}/leads", status_code=202)
async def collect_public_lead(
    tracking_key: str,
    request: Request,
    db: Session = Depends(get_db),
):
    public_rate_limit(request, f"website-lead:{tracking_key}", limit=8)
    raw_body = await read_limited_body(request, 8_192)

    item = get_public_property(tracking_key, request, db)
    try:
        payload = PublicLeadIn.model_validate(json.loads(raw_body))
    except (json.JSONDecodeError, UnicodeDecodeError, ValidationError):
        raise HTTPException(status_code=422, detail="Please check the details and try again.")

    if payload.website:
        return {"received": True, "message": "Thank you. Your enquiry has been sent."}

    if not payload.consent_to_contact:
        raise HTTPException(status_code=422, detail="Contact permission is required to submit this enquiry.")

    if payload.widget_id is not None:
        widget = db.query(WebsiteWidget).filter_by(
            id=payload.widget_id, property_id=item.id, is_active=True
        ).first()
        if widget is None:
            raise HTTPException(status_code=422, detail="This enquiry form is no longer available.")

    page_host = urlsplit(payload.page_url).hostname
    origin_host = urlsplit(request.headers["origin"]).hostname
    if page_host != origin_host:
        raise HTTPException(status_code=422, detail="Page URL must belong to the sending website.")

    lead = Lead(
        organization_id=item.organization_id,
        property_id=item.id,
        widget_id=payload.widget_id,
        name=payload.name,
        email=payload.email,
        phone=payload.phone,
        message=payload.message,
        source_page=payload.page_url,
        referrer=payload.referrer,
        **visitor_location(request),
        utm_source=payload.utm_source,
        utm_medium=payload.utm_medium,
        utm_campaign=payload.utm_campaign,
        utm_content=payload.utm_content,
        consent_to_contact=payload.consent_to_contact,
    )
    db.add(lead)
    db.flush()
    notify(
        db,
        item.organization_id,
        "lead.new",
        f"New lead: {lead.name}",
        lead.message or "New website enquiry. Open the leads inbox to follow up.",
        "/leads",
        f"lead:{lead.id}",
    )
    db.commit()
    response = JSONResponse({"received": True, "message": "Thank you. Your enquiry has been sent."}, status_code=202)
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Vary"] = "Origin"
    response.headers["Cache-Control"] = "no-store"
    return response


class LeadWidgetSettings(BaseModel):
    headline: str = Field(default="Let's talk", min_length=2, max_length=90)
    description: str = Field(default="Tell us a little about what you need and our team will get back to you.", max_length=240)
    button_text: str = Field(default="Send enquiry", min_length=2, max_length=32)
    launcher_text: str = Field(default="Get in touch", min_length=2, max_length=28)
    accent_color: str = Field(default="#29483d", pattern=r"^#[0-9a-fA-F]{6}$")
    position: str = Field(default="bottom-right", pattern=r"^(bottom-right|bottom-left)$")


class WebsiteWidgetCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    property_id: int = Field(ge=1)
    name: str = Field(default="Website enquiry", min_length=2, max_length=120)
    widget_type: str = Field(default="lead_capture", pattern=r"^lead_capture$")
    settings: LeadWidgetSettings = Field(default_factory=LeadWidgetSettings)


class WebsiteWidgetUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str | None = Field(default=None, min_length=2, max_length=120)
    settings: LeadWidgetSettings | None = None
    is_active: bool | None = None


def widget_data(item: WebsiteWidget) -> dict:
    return {
        "id": item.id,
        "property_id": item.property_id,
        "name": item.name,
        "widget_type": item.widget_type,
        "settings": item.settings,
        "is_active": item.is_active,
        "created_at": as_utc(item.created_at),
        "updated_at": as_utc(item.updated_at),
    }


@router.get("/websites/{website_id}/widgets")
def list_website_widgets(
    website_id: int,
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    website = db.query(WebsiteProperty).filter_by(
        id=website_id, organization_id=membership.organization_id
    ).first()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found.")
    rows = (
        db.query(WebsiteWidget)
        .filter_by(property_id=website.id, organization_id=membership.organization_id)
        .order_by(WebsiteWidget.created_at.desc())
        .all()
    )
    return [widget_data(row) for row in rows]


@router.post("/websites/{website_id}/widgets", status_code=status.HTTP_201_CREATED)
def create_website_widget(
    website_id: int,
    data: WebsiteWidgetCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    if data.property_id != website_id:
        raise HTTPException(status_code=422, detail="The selected website does not match the request.")
    website = db.query(WebsiteProperty).filter_by(
        id=website_id, organization_id=membership.organization_id
    ).first()
    if website is None:
        raise HTTPException(status_code=404, detail="Website not found.")
    item = WebsiteWidget(
        organization_id=membership.organization_id,
        property_id=website.id,
        name=data.name,
        widget_type=data.widget_type,
        settings=data.settings.model_dump(),
        is_active=False,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return widget_data(item)


@router.patch("/website-widgets/{widget_id}")
def update_website_widget(
    widget_id: int,
    data: WebsiteWidgetUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = db.query(WebsiteWidget).filter_by(
        id=widget_id, organization_id=membership.organization_id
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Widget not found.")
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No widget changes were provided.")
    if "name" in changes and changes["name"] is None:
        raise HTTPException(status_code=422, detail="Widget name cannot be empty.")
    if "is_active" in changes and changes["is_active"] is None:
        raise HTTPException(status_code=422, detail="Widget status cannot be empty.")
    if "settings" in changes:
        if data.settings is None:
            raise HTTPException(status_code=422, detail="Widget settings cannot be empty.")
        changes["settings"] = data.settings.model_dump()
    for key, value in changes.items():
        setattr(item, key, value)
    db.commit()
    db.refresh(item)
    return widget_data(item)


@router.get("/public/websites/{tracking_key}/widgets")
def get_public_website_widgets(
    tracking_key: str,
    request: Request,
    db: Session = Depends(get_db),
):
    public_rate_limit(request, f"website-widget-config:{tracking_key}", limit=120)
    website = get_public_property(tracking_key, request, db)
    now = datetime.now(timezone.utc)
    if website.last_seen_at is None or now - as_utc(website.last_seen_at) > timedelta(minutes=1):
        website.last_seen_at, website.last_blocked_host = now, None
        db.commit()
    rows = (
        db.query(WebsiteWidget)
        .filter_by(property_id=website.id, is_active=True, widget_type="lead_capture")
        .order_by(WebsiteWidget.id.asc())
        .all()
    )
    response = JSONResponse({
        "widgets": [
            {"id": row.id, "widget_type": row.widget_type, "settings": row.settings}
            for row in rows
        ]
    })
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Vary"] = "Origin"
    response.headers["Cache-Control"] = "public, max-age=30"
    return response
