import re
from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc, filtered
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink
from app.models.form import FeedbackForm, FeedbackSubmission as Submission
from app.models.membership import OrganizationMember

router = APIRouter(prefix="/overview", tags=["Overview"])

STOPWORDS = set("the and for was were are with that this have has had but not you your our they them very would could should from just really about when what which been being there their than then also more some all can will its it's did does good great nice better bad worse need needs much many only still even get got".split())


def recurring(replies: list[dict]) -> list[dict]:
    """Words that appear in two or more written replies, with an example of each."""
    counts, examples = Counter(), {}
    for reply in replies:
        for word in set(re.findall(r"[a-z][a-z'-]{2,}", reply["text"].lower())) - STOPWORDS:
            counts[word] += 1
            examples.setdefault(word, reply["text"][:160])
    return [{"word": w, "count": n, "example": examples[w]} for w, n in counts.most_common(8) if n > 1]


@router.get("")
def overview(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    forms = db.query(FeedbackForm).filter_by(organization_id=membership.organization_id)
    today = datetime.now(timezone.utc).date()
    days = {today - timedelta(days=n): 0 for n in range(13, -1, -1)}
    scores, total, quotable = [], 0, 0
    written, recent = [], []

    for item, title in filtered(None, "", "all", membership, db).order_by(Submission.submitted_at.desc()):
        total += 1
        quotable += item.consent_publish
        day = as_utc(item.submitted_at).date()
        if day in days:
            days[day] += 1
        text = " ".join(a["answer"] for a in item.answers if a["type"] in ("text", "long_text"))
        rated = [int(a["answer"]) / a.get("scale", 5) for a in item.answers if a["type"] == "rating"]
        entry = {"id": item.id, "name": item.respondent_name or "Anonymous", "form": title, "text": text,
                 "score": round(100 * sum(rated) / len(rated)) if rated else None, "at": as_utc(item.submitted_at).isoformat()}
        recent.append(entry)
        if text:
            written.append(entry)
        scores += [int(a["answer"]) / a.get("scale", 5) for a in item.answers if a["type"] == "rating"]

    channels: dict[str, Counter] = {}
    links = db.query(CampaignLink).join(Campaign).filter(Campaign.organization_id == membership.organization_id)
    for link in links:
        row = channels.setdefault(link.channel, Counter())
        row.update(link.metrics or {})
        row["visits"] += link.visits
        row["replies"] += db.query(Submission).filter(Submission.link_id == link.id).count()

    unhappy = [r for r in recent if r["score"] is not None and r["score"] < 60]

    return {
        "channels": [{"channel": name, **{k: row[k] for k in ("reach", "likes", "comments", "shares", "negative", "visits", "replies")}} for name, row in channels.items()],
        "topics": recurring(written),
        "complaints": recurring([r for r in unhappy if r["text"]]),
        "attention": unhappy[:4],
        "unhappy": len(unhappy),
        "recent": recent[:6],
        "responses": total,
        "quotable": quotable,
        "forms": forms.count(),
        "published_forms": forms.filter_by(status="published").count(),
        "rating_percent": round(100 * sum(scores) / len(scores)) if scores else None,
        "ratings": len(scores),
        "activity": [{"date": d.isoformat(), "count": c} for d, c in days.items()],
    }
