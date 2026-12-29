from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write
from app.core.dependencies import get_current_membership, get_current_user, require_roles
from app.db.database import get_db
from app.models.loop import Action, LoopState, OutboxEmail, Rule, Signal
from app.models.membership import OrganizationMember
from app.models.user import User
from app.services.ai import llm_status
from app.services.ask import answer_question
from app.services.digest import build_digest
from app.services.impact import derive_theme, impact
from app.services.mailer import queue_email, smtp_configured
from app.services.planner import draft_plan
from app.services.pipeline import last_run, process
from app.services.rules import ensure_defaults, matches

router = APIRouter(tags=["Loop"])
Priority = Literal["low", "medium", "high", "urgent"]


def signal_data(s: Signal) -> dict:
    keys = ("id", "source", "source_id", "label", "text", "rating_pct", "happened_at", "sentiment", "score", "themes", "urgency", "intent", "language", "method", "status")
    return {k: getattr(s, k) for k in keys}


@router.get("/signals")
def list_signals(
    q: str = Query(default="", max_length=100),
    sentiment: Literal["positive", "neutral", "negative", "mixed"] | None = None,
    source: Literal["form", "lead", "mention"] | None = None,
    min_urgency: int = Query(default=0, ge=0, le=3),
    status: Literal["new", "reviewed", "actioned"] | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    base = db.query(Signal).filter(Signal.organization_id == membership.organization_id)
    query = base
    if q.strip():
        query = query.filter(Signal.text.ilike(f"%{q.strip()}%", escape="\\"))
    if sentiment:
        query = query.filter(Signal.sentiment == sentiment)
    if source:
        query = query.filter(Signal.source == source)
    if status:
        query = query.filter(Signal.status == status)
    if min_urgency:
        query = query.filter(Signal.urgency >= min_urgency)
    counts = {
        "all": base.count(),
        "negative": base.filter(Signal.sentiment == "negative").count(),
        "urgent": base.filter(Signal.urgency >= 2).count(),
        "new": base.filter(Signal.status == "new").count(),
        "leads": base.filter(Signal.source == "lead").count(),
    }
    items = query.order_by(Signal.happened_at.desc()).offset(offset).limit(limit).all()
    return {"total": query.count(), "counts": counts, "items": [signal_data(s) for s in items]}


class SignalStatus(BaseModel):
    status: Literal["new", "reviewed", "actioned"]


@router.patch("/signals/{signal_id}")
def set_signal_status(signal_id: int, body: SignalStatus, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    signal = db.query(Signal).filter_by(id=signal_id, organization_id=membership.organization_id).first()
    if signal is None:
        raise HTTPException(404, "Signal not found.")
    signal.status = body.status
    db.commit()
    return signal_data(signal)


class ActionIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=3, max_length=160)
    detail: str = Field(default="", max_length=2000)
    priority: Priority = "medium"
    owner_id: int | None = None
    due_date: date | None = None
    evidence: list[int] = Field(default=[], max_length=20)
    theme: str | None = Field(default=None, max_length=60)


class ActionPatch(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str | None = Field(default=None, min_length=3, max_length=160)
    detail: str | None = Field(default=None, max_length=2000)
    priority: Priority | None = None
    owner_id: int | None = None
    due_date: date | None = None
    status: Literal["todo", "doing", "done", "dismissed"] | None = None
    outcome: str | None = Field(default=None, max_length=2000)
    theme: str | None = Field(default=None, max_length=60)


def action_data(a: Action, db: Session) -> dict:
    evidence = db.query(Signal).filter(Signal.id.in_(a.evidence or []), Signal.organization_id == a.organization_id).all() if a.evidence else []
    return {
        "id": a.id, "title": a.title, "detail": a.detail, "priority": a.priority, "status": a.status, "owner_id": a.owner_id,
        "due_date": a.due_date, "theme": a.theme, "origin": a.origin, "outcome": a.outcome, "created_at": a.created_at, "completed_at": a.completed_at,
        "evidence": [{"id": s.id, "text": s.text[:300], "label": s.label, "sentiment": s.sentiment} for s in evidence],
    }


def check_refs(db: Session, organization_id: int, owner_id: int | None, evidence: list[int]) -> None:
    if owner_id is not None and not db.query(OrganizationMember).filter_by(organization_id=organization_id, user_id=owner_id).first():
        raise HTTPException(422, "That person is not in this workspace.")
    if evidence and db.query(Signal).filter(Signal.id.in_(evidence), Signal.organization_id == organization_id).count() != len(set(evidence)):
        raise HTTPException(422, "Some evidence does not belong to this workspace.")


@router.get("/actions")
def list_actions(status: Literal["todo", "doing", "done", "dismissed"] | None = None, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    query = db.query(Action).filter_by(organization_id=membership.organization_id)
    if status:
        query = query.filter(Action.status == status)
    return [action_data(a, db) for a in query.order_by(Action.id.desc()).limit(300)]


@router.post("/actions", status_code=201)
def create_action(body: ActionIn, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    check_refs(db, membership.organization_id, body.owner_id, body.evidence)
    fields = body.model_dump()
    fields["theme"] = (fields["theme"] or derive_theme(db, membership.organization_id, body.evidence) or "").strip().lower() or None
    action = Action(organization_id=membership.organization_id, **fields, origin="manual")
    db.add(action)
    db.commit()
    return action_data(action, db)


class PlanIn(BaseModel):
    evidence: list[int] = Field(min_length=1, max_length=20)
    theme: str | None = Field(default=None, max_length=60)


@router.post("/actions/suggest")
def suggest_plan(body: PlanIn, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    check_refs(db, membership.organization_id, None, body.evidence)
    signals = db.query(Signal).filter(Signal.id.in_(body.evidence), Signal.organization_id == membership.organization_id).all()
    plan = draft_plan(signals, body.theme)
    plan["comments"] = [{"id": s.id, "text": s.text, "label": s.label} for s in signals]
    return plan


@router.patch("/actions/{action_id}")
def update_action(action_id: int, body: ActionPatch, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    action = db.query(Action).filter_by(id=action_id, organization_id=membership.organization_id).first()
    if action is None:
        raise HTTPException(404, "Action not found.")
    changes = body.model_dump(exclude_unset=True)
    check_refs(db, membership.organization_id, changes.get("owner_id"), [])
    for key, value in changes.items():
        setattr(action, key, value)
    if changes.get("status") == "done":
        action.completed_at = datetime.now(timezone.utc)
        db.query(Signal).filter(Signal.id.in_(action.evidence or []), Signal.organization_id == action.organization_id).update({"status": "actioned"})
    elif "status" in changes:
        action.completed_at = None
    db.commit()
    return action_data(action, db)


class Conditions(BaseModel):
    sentiment: list[Literal["positive", "neutral", "negative", "mixed"]] = []
    intent: list[Literal["complaint", "praise", "question", "request", "lead", "other"]] = []
    sources: list[Literal["form", "lead", "mention"]] = []
    min_urgency: int = Field(default=0, ge=0, le=3)
    max_urgency: int = Field(default=3, ge=0, le=3)
    theme: str = Field(default="", max_length=40)
    max_rating: int | None = Field(default=None, ge=0, le=100)


class Step(BaseModel):
    type: Literal["notify", "email", "create_action"]
    roles: list[Literal["owner", "admin", "manager"]] = ["owner"]
    title: str = Field(default="", max_length=80)
    priority: Priority = "medium"
    due_hours: int = Field(default=48, ge=1, le=720)


class RuleIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=3, max_length=120)
    enabled: bool = True
    conditions: Conditions
    actions: list[Step] = Field(min_length=1, max_length=5)


def rule_data(r: Rule) -> dict:
    return {"id": r.id, "name": r.name, "enabled": r.enabled, "conditions": r.conditions, "actions": r.actions}


@router.get("/rules")
def list_rules(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    ensure_defaults(db, membership.organization_id)
    return [rule_data(r) for r in db.query(Rule).filter_by(organization_id=membership.organization_id).order_by(Rule.id)]


@router.post("/rules", status_code=201)
def create_rule(body: RuleIn, membership: OrganizationMember = Depends(require_roles("owner", "admin")), db: Session = Depends(get_db)):
    rule = Rule(organization_id=membership.organization_id, name=body.name, enabled=body.enabled, conditions=body.conditions.model_dump(), actions=[s.model_dump() for s in body.actions])
    db.add(rule)
    db.commit()
    return rule_data(rule)


@router.put("/rules/{rule_id}")
def update_rule(rule_id: int, body: RuleIn, membership: OrganizationMember = Depends(require_roles("owner", "admin")), db: Session = Depends(get_db)):
    rule = db.query(Rule).filter_by(id=rule_id, organization_id=membership.organization_id).first()
    if rule is None:
        raise HTTPException(404, "Rule not found.")
    rule.name, rule.enabled, rule.conditions, rule.actions = body.name, body.enabled, body.conditions.model_dump(), [s.model_dump() for s in body.actions]
    db.commit()
    return rule_data(rule)


@router.delete("/rules/{rule_id}", status_code=204)
def delete_rule(rule_id: int, membership: OrganizationMember = Depends(require_roles("owner", "admin")), db: Session = Depends(get_db)):
    rule = db.query(Rule).filter_by(id=rule_id, organization_id=membership.organization_id).first()
    if rule is None:
        raise HTTPException(404, "Rule not found.")
    db.delete(rule)
    db.commit()


@router.get("/team")
def team(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    rows = db.query(User.id, User.full_name, User.email, OrganizationMember.role).join(OrganizationMember, OrganizationMember.user_id == User.id).filter(OrganizationMember.organization_id == membership.organization_id)
    return [{"user_id": i, "name": n, "email": e, "role": r} for i, n, e, r in rows]


@router.get("/pipeline/status")
def pipeline_status(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    org = membership.organization_id
    signals = db.query(Signal).filter(Signal.organization_id == org)
    mail = db.query(OutboxEmail.status, func.count()).filter(OutboxEmail.organization_id == org).group_by(OutboxEmail.status).all()
    return {
        "ai": llm_status(),
        "email_configured": smtp_configured(),
        "waiting": signals.filter(Signal.enriched_at.is_(None)).count(),
        "by_rules": signals.filter(Signal.method == "rules").count(),
        "by_ai": signals.filter(Signal.method == "llm").count(),
        "email": dict(mail),
        "last_run": last_run["at"],
    }


@router.post("/pipeline/run")
def run_pipeline(membership: OrganizationMember = Depends(require_roles("owner", "admin")), db: Session = Depends(get_db)):
    return process(db)


@router.get("/actions/{action_id}/impact")
def action_impact(action_id: int, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    action = db.query(Action).filter_by(id=action_id, organization_id=membership.organization_id).first()
    if action is None:
        raise HTTPException(404, "Action not found.")
    return impact(db, action)


class Preview(BaseModel):
    conditions: Conditions


@router.post("/rules/preview")
def preview_rule(body: Preview, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(days=30)
    rows = db.query(Signal).filter(Signal.organization_id == membership.organization_id, Signal.enriched_at.isnot(None), Signal.happened_at >= since).order_by(Signal.happened_at.desc()).limit(1000).all()
    hits = [s for s in rows if matches(body.conditions.model_dump(), s)]
    return {"matches": len(hits), "of": len(rows), "examples": [{"id": s.id, "text": s.text[:140], "label": s.label} for s in hits[:3]]}


class Question(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    question: str = Field(min_length=3, max_length=300)


@router.post("/ask")
def ask(body: Question, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    return answer_question(db, membership.organization_id, body.question)


class DigestSetting(BaseModel):
    enabled: bool


@router.get("/digest")
def get_digest(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    state = db.get(LoopState, membership.organization_id)
    return {"enabled": state.digest_enabled if state else True, "last_sent": state.last_digest_at if state else None}


@router.put("/digest")
def set_digest(body: DigestSetting, membership: OrganizationMember = Depends(require_roles("owner", "admin")), db: Session = Depends(get_db)):
    state = db.get(LoopState, membership.organization_id) or LoopState(organization_id=membership.organization_id, rules_seeded=False)
    state.digest_enabled = body.enabled
    db.merge(state)
    db.commit()
    return {"enabled": body.enabled}


@router.post("/digest/test")
def test_digest(membership: OrganizationMember = Depends(get_current_membership), user=Depends(get_current_user), db: Session = Depends(get_db)):
    digest = build_digest(db, membership.organization_id)
    if digest is None:
        raise HTTPException(422, "There is no analysed feedback from the last 7 days to summarise yet.")
    queue_email(db, membership.organization_id, user.email, *digest)
    db.commit()
    return {"queued_to": user.email, "email_configured": smtp_configured()}
