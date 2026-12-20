from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.loop import Action, LoopState, Rule, Signal
from app.models.membership import OrganizationMember
from app.models.user import User
from app.services.mailer import queue_email
from app.services.notifications import notify

DEFAULTS = [
    ("Urgent issue: alert the owners", {"min_urgency": 2}, [{"type": "notify"}, {"type": "email", "roles": ["owner", "admin"]}, {"type": "create_action", "title": "Resolve urgent issue", "priority": "urgent", "due_hours": 24}]),
    ("Unhappy customer: create a follow-up", {"sentiment": ["negative"], "max_urgency": 1}, [{"type": "notify"}, {"type": "create_action", "title": "Follow up with unhappy customer", "priority": "medium", "due_hours": 72}]),
    ("New lead: follow up fast", {"sources": ["lead"]}, [{"type": "email", "roles": ["owner", "admin", "manager"]}, {"type": "create_action", "title": "Contact new lead", "priority": "high", "due_hours": 4}]),
]


def ensure_defaults(db: Session, organization_id: int, force: bool = False) -> None:
    state = db.get(LoopState, organization_id) or LoopState(organization_id=organization_id, rules_seeded=False)
    if state.rules_seeded and not force:
        return
    for name, conditions, actions in DEFAULTS:
        db.add(Rule(organization_id=organization_id, name=name, conditions=conditions, actions=actions))
    state.rules_seeded = True
    db.merge(state)
    db.commit()


def matches(conditions: dict, signal: Signal) -> bool:
    c = conditions
    haystack = " ".join(signal.themes or []) + " " + signal.text.lower()
    checks = [
        not c.get("sentiment") or signal.sentiment in c["sentiment"],
        signal.urgency >= c.get("min_urgency", 0),
        signal.urgency <= c.get("max_urgency", 3),
        not c.get("intent") or signal.intent in c["intent"],
        not c.get("sources") or signal.source in c["sources"],
        not c.get("theme") or c["theme"].lower() in haystack,
        c.get("max_rating") is None or (signal.rating_pct is not None and signal.rating_pct <= c["max_rating"]),
    ]
    return all(checks)


def run_rules(db: Session) -> int:
    fired = 0
    for org_id in {row[0] for row in db.query(Signal.organization_id).filter(Signal.enriched_at.isnot(None)).distinct()}:
        ensure_defaults(db, org_id)
        rules = db.query(Rule).filter_by(organization_id=org_id, enabled=True).all()
        owners = db.query(OrganizationMember).filter_by(organization_id=org_id, role="owner").order_by(OrganizationMember.id).first()
        for signal in db.query(Signal).filter(Signal.organization_id == org_id, Signal.enriched_at.isnot(None)).order_by(Signal.id.desc()).limit(300):
            done = list(signal.applied or [])
            for rule in rules:
                if rule.id in done or not matches(rule.conditions, signal):
                    continue
                done.append(rule.id)
                fired += 1
                excerpt = (signal.text[:200] + "...") if len(signal.text) > 200 else signal.text
                link = f"{settings.FRONTEND_URL}/signals?open={signal.id}"
                for step in rule.actions:
                    if step["type"] == "notify":
                        notify(db, org_id, "signal", f"{rule.name}", excerpt or "Rating only", "/signals", f"signal-{signal.id}-{rule.id}")
                    elif step["type"] == "email":
                        people = db.query(User.email).join(OrganizationMember, OrganizationMember.user_id == User.id).filter(OrganizationMember.organization_id == org_id, OrganizationMember.role.in_(step.get("roles", ["owner"])))
                        for (email,) in people:
                            queue_email(db, org_id, email, f"Voquora: {rule.name}", f"{excerpt or 'A rating needs attention.'}\n\nSource: {signal.label}\nSentiment: {signal.sentiment}, urgency {signal.urgency}/3\n\nOpen it: {link}")
                    elif step["type"] == "create_action":
                        db.add(Action(organization_id=org_id, title=f"{step.get('title') or rule.name}: {(signal.text[:70] or signal.label)}"[:160], detail=excerpt, priority=step.get("priority", "medium"), owner_id=owners.user_id if owners else None, due_date=(datetime.now(timezone.utc) + timedelta(hours=step.get("due_hours", 48))).date(), evidence=[signal.id], theme=(signal.themes or [None])[0], origin="rule"))
            signal.applied = done
        db.commit()
    return fired
