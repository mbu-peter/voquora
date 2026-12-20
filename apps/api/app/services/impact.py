"""Did an action work? Compare the theme's share of unhappy feedback before and after."""

from collections import Counter
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.loop import Action, Signal

WINDOW = 14


def utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def derive_theme(db: Session, organization_id: int, evidence: list[int]) -> str | None:
    if not evidence:
        return None
    themes = Counter(t for s in db.query(Signal).filter(Signal.id.in_(evidence), Signal.organization_id == organization_id) for t in (s.themes or []))
    return themes.most_common(1)[0][0] if themes else None


def impact(db: Session, action: Action) -> dict:
    theme = action.theme or derive_theme(db, action.organization_id, action.evidence or [])
    if not theme:
        return {"status": "no_theme", "note": "Link this action to feedback, or set a theme, to measure its effect."}
    if action.status != "done" or not action.completed_at:
        return {"status": "not_done", "theme": theme, "note": "Impact is measured once the action is marked done."}

    done = utc(action.completed_at)
    rows = db.query(Signal).filter(Signal.organization_id == action.organization_id, Signal.enriched_at.isnot(None), Signal.happened_at >= done - timedelta(days=WINDOW + 1), Signal.happened_at <= done + timedelta(days=WINDOW + 1)).all()
    windows = {"before": [], "after": []}
    for signal in rows:
        when = utc(signal.happened_at)
        if done - timedelta(days=WINDOW) <= when < done:
            windows["before"].append(signal)
        elif done <= when < done + timedelta(days=WINDOW):
            windows["after"].append(signal)

    def measure(items: list[Signal]) -> dict:
        hits = sum(1 for s in items if theme in (s.themes or []) and s.sentiment in ("negative", "mixed"))
        return {"mentions": hits, "total": len(items), "rate": round(100 * hits / len(items), 1) if items else 0.0}

    before, after = measure(windows["before"]), measure(windows["after"])
    days_since = (datetime.now(timezone.utc) - done).days
    out = {"theme": theme, "window_days": WINDOW, "before": before, "after": after, "days_since": days_since}
    if days_since < 7:
        return {**out, "status": "waiting", "note": f"Too soon to judge. Check back in {7 - days_since} day(s)."}
    if before["total"] < 5 or after["total"] < 5 or before["mentions"] == 0:
        return {**out, "status": "early", "note": "Not enough feedback on either side yet for a fair comparison."}
    change = round(100 * (after["rate"] - before["rate"]) / before["rate"])
    verdict = "improved" if change <= -20 else "worse" if change >= 20 else "flat"
    return {**out, "status": "ready", "change_pct": change, "verdict": verdict, "note": "This shows a change after the action, not proof it was the cause."}
