from datetime import datetime, timedelta, timezone
from collections import Counter

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.loop import Action, LoopState, Signal
from app.models.membership import OrganizationMember
from app.models.organization import Organization
from app.models.user import User
from app.services.impact import impact, utc
from app.services.mailer import queue_email


def build_digest(db: Session, organization_id: int, now: datetime | None = None) -> tuple[str, str] | None:
    now = now or datetime.now(timezone.utc)
    rows = [s for s in db.query(Signal).filter(Signal.organization_id == organization_id, Signal.enriched_at.isnot(None), Signal.happened_at >= now - timedelta(days=14)).all()]
    this_week = [s for s in rows if utc(s.happened_at) >= now - timedelta(days=7)]
    last_week = [s for s in rows if utc(s.happened_at) < now - timedelta(days=7)]
    if not this_week:
        return None

    def unhappy(items): return round(100 * sum(s.sentiment == "negative" for s in items) / len(items)) if items else None

    themes = Counter(t for s in this_week if s.sentiment in ("negative", "mixed") for t in (s.themes or []))
    urgent = [s for s in this_week if s.urgency >= 2]
    actions = db.query(Action).filter(Action.organization_id == organization_id).all()
    overdue = [a for a in actions if a.status in ("todo", "doing") and a.due_date and a.due_date < now.date()]
    closed = [a for a in actions if a.status == "done" and a.completed_at and utc(a.completed_at) >= now - timedelta(days=7)]
    previous = unhappy(last_week)

    lines = [f"Your week in customer feedback", "", f"{len(this_week)} new signals ({len(last_week)} the week before)."]
    lines.append(f"{unhappy(this_week)}% were unhappy" + (f", compared with {previous}% the week before." if previous is not None else "."))
    if themes:
        lines += ["", "What unhappy customers mention most:"] + [f"  - {name} ({n})" for name, n in themes.most_common(3)]
    if urgent:
        lines += ["", f"{len(urgent)} urgent item(s) need attention:"] + [f"  - {s.text[:90] or s.label}" for s in urgent[:3]]
    lines += ["", f"Actions: {len(overdue)} overdue, {len(closed)} closed this week."]
    for action in closed[:3]:
        result = impact(db, action)
        if result.get("status") == "ready":
            lines.append(f"  - \"{action.title[:60]}\": {result['theme']} complaints {result['verdict']} ({result['change_pct']:+d}%).")
    lines += ["", f"Open Voquora: {settings.FRONTEND_URL}/signals"]
    return "Voquora weekly digest", "\n".join(lines)


def due(state: LoopState | None, now: datetime) -> bool:
    last = utc(state.last_digest_at) if state and state.last_digest_at else None
    enabled = state.digest_enabled if state else True
    return enabled and now.weekday() == 0 and now.hour >= 6 and (last is None or now - last >= timedelta(days=6))


def recipients(db: Session, organization_id: int) -> list[str]:
    rows = db.query(User.email).join(OrganizationMember, OrganizationMember.user_id == User.id).filter(OrganizationMember.organization_id == organization_id, OrganizationMember.role.in_(["owner", "admin"]))
    return [email for (email,) in rows]


def send_due_digests(db: Session, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    sent = 0
    for (org_id,) in db.query(Organization.id).all():
        state = db.get(LoopState, org_id)
        if not due(state, now):
            continue
        digest = build_digest(db, org_id, now)
        if digest:
            for email in recipients(db, org_id):
                queue_email(db, org_id, email, *digest)
            sent += 1
        db.merge(LoopState(organization_id=org_id, rules_seeded=state.rules_seeded if state else False, digest_enabled=state.digest_enabled if state else True, last_digest_at=now))
        db.commit()
    return sent
