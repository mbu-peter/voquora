"""Analyse each signal once and store the result.

Every signal gets an instant rule-based reading (English plus basic Swahili) so
the inbox and alerts work with no AI at all. When an LLM is configured, signals
are refined in small batches, identical text is reused, and rate limits back off
instead of failing, which keeps a free Groq key usable.
"""

import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.loop import Signal
from app.services.ai import LLMError, llm_status, parse_json_reply, provider_request
from app.services.reputation import NEGATIVE, POSITIVE, analyze_sentiment, extract_topics

SW_NEG = set("mbaya vibaya ovyo polepole kuchelewa kuchelewesha tatizo shida hasira mbovu fedha_yangu".split())
SW_POS = set("nzuri vizuri asante safi bora poa haraka mzuri sawa".split())
GENERIC = set("want wanted felt sana nobody anything everything something really very much just also".split())
SW_HINT = SW_NEG | SW_POS | set("na ya wa kwa sana huduma".split())
URGENT = ("refund", "scam", "fraud", "lawyer", "sue", "police", "unacceptable", "cancel", "never again", "worst", "urgent", "immediately", "asap", "furious", "stole", "dangerous", "unsafe", "rudisha pesa")
THEMES = {
    "pricing": ("price", "prices", "pricing", "cost", "costly", "expensive", "cheap", "overpriced", "fee", "fees", "bei", "ghali"),
    "waiting time": ("wait", "waiting", "queue", "slow", "late", "delay", "delayed", "polepole", "kuchelewa", "long"),
    "staff & service": ("staff", "nurse", "doctor", "service", "rude", "friendly", "helpful", "polite", "huduma", "mhudumu", "team"),
    "communication": ("told", "inform", "informed", "communication", "reply", "replied", "response", "responded", "call", "called", "update"),
    "quality": ("quality", "broken", "defect", "faulty", "damaged", "mbovu", "perfect", "excellent"),
    "cleanliness": ("clean", "dirty", "hygiene", "messy", "safi", "chafu"),
    "delivery": ("delivery", "delivered", "shipping", "courier", "arrived", "package"),
    "refunds & billing": ("refund", "billing", "invoice", "charged", "payment", "overcharged", "pesa"),
    "support": ("support", "helpdesk", "agent", "ticket", "complaint"),
    "opening hours": ("open", "opening", "closed", "hours", "sundays", "weekend"),
}
EXTRA_NEGATIVE = {"overpriced", "dirty", "ignored", "unprofessional", "chafu"}
SENTIMENTS, INTENTS = {"positive", "neutral", "negative", "mixed"}, {"complaint", "praise", "question", "request", "lead", "other"}


def rules_enrich(signal: Signal) -> dict:
    text = signal.text or ""
    words = set(re.findall(r"[a-z']+", text.lower()))
    sentiment, raw = analyze_sentiment(text) if text else ("neutral", 0)
    swahili = len(words & SW_HINT) >= 2
    if swahili:
        raw += len(words & SW_POS) - len(words & SW_NEG)
        sentiment = "positive" if raw > 0 else "negative" if raw < 0 else sentiment
    if signal.rating_pct is not None:
        if signal.rating_pct <= 40:
            sentiment = "negative"
        elif signal.rating_pct >= 80 and sentiment != "negative":
            sentiment = "positive"
    positive_hits = words & (POSITIVE | SW_POS)
    negative_hits = words & (NEGATIVE | SW_NEG | EXTRA_NEGATIVE)
    if sentiment != "negative" and positive_hits and negative_hits:
        sentiment = "mixed"
    if sentiment == "positive" and signal.rating_pct is not None and signal.rating_pct < 70:
        sentiment = "mixed"
    themes = [name for name, cues in THEMES.items() if words & set(cues)][:3] or [t for t in extract_topics(text, 3) if t not in GENERIC]
    urgency = 1 if sentiment == "negative" else 0
    lowered = text.lower()
    urgency += sum(term in lowered for term in URGENT) > 0
    urgency += signal.rating_pct is not None and signal.rating_pct <= 20
    if any(term in lowered for term in ("lawyer", "sue", "police", "fraud", "scam", "unsafe", "dangerous")):
        urgency = 3
    intent = "lead" if signal.source == "lead" else "question" if "?" in text and sentiment != "negative" else "complaint" if sentiment == "negative" else "praise" if sentiment == "positive" else "other"
    return {"sentiment": sentiment, "score": max(-1.0, min(1.0, raw / 3)), "themes": themes, "urgency": min(3, int(urgency)), "intent": intent, "language": "sw" if swahili else "en"}


def apply(signal: Signal, result: dict, method: str, model: str = "") -> None:
    signal.sentiment, signal.score, signal.themes = result["sentiment"], result["score"], result["themes"]
    signal.urgency, signal.intent, signal.language = result["urgency"], result["intent"], result["language"]
    signal.method, signal.model, signal.enriched_at = method, model, datetime.now(timezone.utc)


PROMPT = (
    "You analyse customer feedback for a business. For every item return its sentiment "
    "(positive, neutral, negative or mixed), score from -1 to 1, up to 3 short lowercase themes, "
    "urgency 0-3 (3 = legal, safety or churn risk needing action today), intent (complaint, praise, "
    "question, request, lead or other) and language code. Items may be English, Swahili or mixed. "
    'Reply with only JSON: {"items":[{"id":number,"sentiment":"","score":0,"themes":[],"urgency":0,"intent":"","language":""}]}'
)


def clean(item: dict) -> dict | None:
    try:
        themes = [str(t).strip().lower()[:30] for t in item.get("themes", []) if str(t).strip()][:3]
        result = {"sentiment": item["sentiment"], "score": max(-1.0, min(1.0, float(item["score"]))), "themes": themes, "urgency": max(0, min(3, int(item["urgency"]))), "intent": item["intent"], "language": str(item.get("language", "en"))[:12]}
    except (KeyError, TypeError, ValueError):
        return None
    return result if result["sentiment"] in SENTIMENTS and result["intent"] in INTENTS else None


def llm_batch(batch: list[Signal]) -> dict[int, dict]:
    payload = [{"id": s.id, "text": s.text[:600], "rating_percent": s.rating_pct, "source": s.source} for s in batch]
    reply = parse_json_reply(provider_request([{"role": "system", "content": PROMPT}, {"role": "user", "content": __import__("json").dumps(payload)}]))
    ids = {s.id for s in batch}
    out = {}
    for item in reply.get("items", []) if isinstance(reply.get("items"), list) else []:
        if isinstance(item, dict) and item.get("id") in ids and (cleaned := clean(item)):
            out[item["id"]] = cleaned
    return out


def enrich_waiting(db: Session, organization_id: int) -> None:
    """Rule-based pass so a page can show new feedback at once; the AI pass still upgrades it later."""
    for signal in db.query(Signal).filter(Signal.organization_id == organization_id, Signal.enriched_at.is_(None)).limit(500):
        apply(signal, rules_enrich(signal), "rules")
    db.commit()


def run_enrichment(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    stats = {"rules": 0, "cached": 0, "llm": 0, "failed": 0}
    for signal in db.query(Signal).filter(Signal.enriched_at.is_(None)).order_by(Signal.happened_at.desc()).limit(500):
        twin = None
        if len(signal.text) >= 15:
            twin = db.query(Signal).filter(Signal.organization_id == signal.organization_id, Signal.content_hash == signal.content_hash, Signal.method == "llm").first()
        if twin:
            apply(signal, {"sentiment": twin.sentiment, "score": twin.score, "themes": twin.themes or [], "urgency": twin.urgency, "intent": twin.intent, "language": twin.language or "en"}, "llm", twin.model or "")
            stats["cached"] += 1
        else:
            apply(signal, rules_enrich(signal), "rules")
            stats["rules"] += 1
    db.commit()

    if not llm_status()["configured"]:
        return stats
    due = db.query(Signal).filter(Signal.method == "rules", func.length(Signal.text) >= 15, Signal.llm_attempts < 3, (Signal.llm_after.is_(None)) | (Signal.llm_after <= now)).order_by(Signal.happened_at.desc()).limit(settings.AI_BATCH_SIZE * settings.AI_MAX_BATCHES_PER_RUN).all()
    for start in range(0, len(due), settings.AI_BATCH_SIZE):
        batch = due[start:start + settings.AI_BATCH_SIZE]
        try:
            results = llm_batch(batch)
        except LLMError as error:
            slow = "rate limiting" in str(error)
            for signal in batch:
                signal.llm_attempts += 0 if slow else 1
                signal.llm_after = now + timedelta(minutes=5 if slow else 2 ** signal.llm_attempts)
            stats["failed"] += len(batch)
            db.commit()
            if slow:
                break
            continue
        for signal in batch:
            if signal.id in results:
                apply(signal, results[signal.id], "llm", settings.LLM_MODEL or "")
                stats["llm"] += 1
            else:
                signal.llm_attempts += 1
                signal.llm_after = now + timedelta(minutes=2 ** signal.llm_attempts)
        db.commit()
    return stats
