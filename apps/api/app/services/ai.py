"""Grounded customer-insight generation through an OpenAI-compatible provider.

Both xAI Grok and OpenAI expose the same ``/chat/completions`` shape, so the
provider choice is configuration only. Only the supplied workspace's feedback
and reputation signals are sent, never raw respondent names or emails.
"""

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any

import requests
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.reputation import ReputationMention
from app.services.reputation import analyze_sentiment

PROVIDER_BASE_URLS = {
    "grok": "https://api.x.ai/v1",
    "xai": "https://api.x.ai/v1",
    "openai": "https://api.openai.com/v1",
}
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RE = re.compile(r"\+?\d[\d\s().-]{7,}\d")


class LLMError(Exception):
    """A provider error with a message safe to return to the user."""


def llm_status() -> dict:
    provider = (settings.LLM_PROVIDER or "").strip().lower()
    base_url = settings.LLM_BASE_URL or PROVIDER_BASE_URLS.get(provider)
    return {
        "configured": bool(settings.LLM_API_KEY and settings.LLM_MODEL and base_url),
        "provider": provider or "custom",
        "model": settings.LLM_MODEL or "",
    }


def redact(text: str) -> str:
    text = EMAIL_RE.sub("[email]", text or "")
    return PHONE_RE.sub("[phone]", text)


def collect_signals(db: Session, organization_id: int, days: int = 30, limit: int = 60) -> list[dict[str, Any]]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    forms = dict(
        db.query(FeedbackForm.id, FeedbackForm.kind).filter_by(organization_id=organization_id).all()
    )
    signals: list[dict[str, Any]] = []
    for submission in db.query(FeedbackSubmission).filter(
        FeedbackSubmission.organization_id == organization_id,
        FeedbackSubmission.submitted_at >= cutoff,
    ).order_by(FeedbackSubmission.submitted_at.desc()).limit(40).all():
        parts = []
        for answer in submission.answers:
            if answer.get("type") not in ("text", "long_text"):
                continue
            value = answer.get("answer")
            if isinstance(value, list):
                value = ", ".join(str(item) for item in value)
            if isinstance(value, str) and value.strip():
                parts.append(f"{answer.get('question', 'Feedback')}: {value.strip()}")
        text = " | ".join(parts)
        if not text:
            continue
        text = redact(text)[:1200]
        sentiment, _ = analyze_sentiment(text)
        signals.append({
            "id": f"F{submission.id}",
            "source": forms.get(submission.form_id) or "Feedback",
            "text": text,
            "sentiment": sentiment,
            "published_at": submission.submitted_at,
        })
    for mention in db.query(ReputationMention).filter(
        ReputationMention.organization_id == organization_id,
        ReputationMention.published_at >= cutoff,
    ).order_by(ReputationMention.published_at.desc()).limit(40).all():
        signals.append({
            "id": f"M{mention.id}",
            "source": mention.provider,
            "text": redact(mention.content)[:1200],
            "sentiment": mention.sentiment,
            "published_at": mention.published_at,
        })
    signals.sort(key=lambda item: item["published_at"], reverse=True)
    return signals[:limit]


def provider_request(messages: list[dict[str, str]]) -> str:
    status = llm_status()
    provider = (settings.LLM_PROVIDER or "").strip().lower()
    base_url = settings.LLM_BASE_URL or PROVIDER_BASE_URLS.get(provider)
    if not status["configured"] or not base_url:
        raise LLMError("AI is not configured. Set LLM_PROVIDER, LLM_API_KEY and LLM_MODEL on the server.")
    try:
        response = requests.post(
            f"{base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {settings.LLM_API_KEY}", "Content-Type": "application/json"},
            json={
                "model": settings.LLM_MODEL,
                "messages": messages,
                "temperature": 0.2,
            },
            timeout=45,
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise LLMError("The AI provider returned an empty response. Try again.")
        return content
    except LLMError:
        raise
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError) as exc:
        raise LLMError("The AI provider could not complete this request. Check its key and quota, then try again.") from exc


def parse_json_reply(text: str) -> dict:
    cleaned = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end <= start:
        raise LLMError("The AI provider returned a response Voquora could not read. Try again.")
    try:
        parsed = json.loads(cleaned[start:end + 1])
    except json.JSONDecodeError as exc:
        raise LLMError("The AI provider returned a response Voquora could not read. Try again.") from exc
    if not isinstance(parsed, dict):
        raise LLMError("The AI provider returned a response Voquora could not read. Try again.")
    return parsed


def generate_insights(db: Session, organization_id: int, days: int = 30) -> dict:
    status = llm_status()
    if not status["configured"]:
        raise LLMError("AI is not configured. Set LLM_PROVIDER, LLM_API_KEY and LLM_MODEL on the server.")
    signals = collect_signals(db, organization_id, days=days)
    if not signals:
        raise LLMError("There is no written feedback or reputation content in this period to analyze.")
    valid_ids = {item["id"] for item in signals}
    prompt_signals = [
        {"id": item["id"], "source": item["source"], "sentiment_hint": item["sentiment"], "text": item["text"]}
        for item in signals
    ]
    system = (
        "You are Voquora's customer insight analyst. Use ONLY the supplied customer signals. "
        "Never invent numbers, quotes, causes or facts. If evidence is thin, say so. "
        "Every insight and recommendation must cite one or more signal ids from the supplied list. "
        "Return JSON only: {\"summary\": string, "
        "\"insights\": [{\"title\": string, \"detail\": string, \"evidence_ids\": [string]}], "
        "\"recommendations\": [{\"title\": string, \"detail\": string, "
        "\"priority\": \"high\"|\"medium\"|\"low\", \"evidence_ids\": [string]}]}. "
        "Limit each list to five items. Be specific, practical and concise."
    )
    user = f"Analyze these customer signals from the last {days} days:\n" + json.dumps(prompt_signals, ensure_ascii=False)
    raw = parse_json_reply(provider_request([
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]))

    def clean(items: Any, recommendations: bool = False) -> list[dict]:
        result = []
        for item in items if isinstance(items, list) else []:
            if not isinstance(item, dict):
                continue
            title, detail = item.get("title"), item.get("detail")
            if not isinstance(title, str) or not isinstance(detail, str):
                continue
            evidence = [
                str(value) for value in item.get("evidence_ids", [])
                if isinstance(value, str) and value in valid_ids
            ][:5]
            entry: dict[str, Any] = {"title": title[:160], "detail": detail[:600], "evidence_ids": evidence}
            if recommendations:
                priority = item.get("priority")
                entry["priority"] = priority if priority in ("high", "medium", "low") else "medium"
            result.append(entry)
            if len(result) >= 5:
                break
        return result

    insights = clean(raw.get("insights"))
    recommendations = clean(raw.get("recommendations"), recommendations=True)
    mentioned_ids = {
        evidence for item in [*insights, *recommendations] for evidence in item["evidence_ids"]
    }
    by_id = {item["id"]: item for item in signals}
    evidence = {
        key: {"source": by_id[key]["source"], "text": by_id[key]["text"][:220]}
        for key in mentioned_ids
    }
    summary = raw.get("summary")
    return {
        "summary": summary[:800] if isinstance(summary, str) else "",
        "insights": insights,
        "recommendations": recommendations,
        "evidence": evidence,
        "signal_count": len(signals),
        "period_days": days,
        "provider": status["provider"],
        "model": status["model"],
    }
