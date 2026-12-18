import json

import pytest

from app.core.config import settings
from app.models.reputation import ReputationMention
from app.services import ai
from app.services.reputation import analyze_sentiment, extract_topics

API = "/api/v1/ai"


def test_ai_status_and_unconfigured_generation_are_safe(make_client, monkeypatch):
    client = make_client("ai-unconfigured@example.com")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "")
    monkeypatch.setattr(settings, "LLM_API_KEY", None)
    monkeypatch.setattr(settings, "LLM_MODEL", None)
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)

    status = client.get(f"{API}/status")
    assert status.status_code == 200
    assert status.json() == {"configured": False, "provider": "custom", "model": ""}
    refused = client.post(f"{API}/insights")
    assert refused.status_code == 503
    assert "not configured" in refused.json()["detail"]


def test_ai_insights_only_sends_redacted_workspace_signals_and_keeps_valid_citations(make_client, monkeypatch):
    client = make_client("ai-insights@example.com")
    project = client.post("/api/v1/projects", json={"name": "Website"}).json()
    form = client.post("/api/v1/forms", json={
        "project_id": project["id"],
        "title": "Customer feedback",
        "questions": [{"id": "a", "label": "What should we improve?", "type": "long_text"}],
    }).json()
    client.patch(f"/api/v1/forms/{form['id']}", json={"status": "published"})
    client.post(
        f"/api/v1/public/forms/{form['public_token']}/submissions",
        json={
            "answers": {"0": "The app crashes often. Email me at jane@example.com or +254 700 123 456."},
            "consent_internal": True,
        },
    )
    org_id = client.get("/api/v1/workspace").json()["id"]
    content = "Terrible support and rude staff."
    sentiment, score = analyze_sentiment(content)
    with client.test_session() as db:
        mention_row = ReputationMention(
            organization_id=org_id,
            provider="google",
            external_id="google:test-review",
            kind="review",
            author_name="Test Customer",
            content=content,
            rating=1,
            sentiment=sentiment,
            sentiment_score=score,
            topics=extract_topics(content),
            status="new",
        )
        db.add(mention_row)
        db.commit()
        db.refresh(mention_row)
        mention = {"id": mention_row.id}
    submission_id = client.get("/api/v1/responses").json()["items"][0]["id"]

    monkeypatch.setattr(settings, "LLM_PROVIDER", "grok")
    monkeypatch.setattr(settings, "LLM_API_KEY", "test-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "test-model")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)
    captured = {}

    def fake_provider(messages):
        captured["messages"] = messages
        return json.dumps({
            "summary": "Customers report reliability and support problems.",
            "insights": [
                {
                    "title": "Reliability",
                    "detail": "The app is crashing for at least one customer.",
                    "evidence_ids": [f"F{submission_id}", "INVALID"],
                },
                {
                    "title": "Unsupported claim",
                    "detail": "This has no valid customer evidence and must be dropped.",
                    "evidence_ids": ["INVALID"],
                },
            ],
            "recommendations": [{
                "title": "Fix stability",
                "detail": "Review the crash reports and test the failing flow before release.",
                "priority": "high",
                "evidence_ids": [f"F{submission_id}", f"M{mention['id']}"],
            }],
        })

    monkeypatch.setattr(ai, "provider_request", fake_provider)
    response = client.post(f"{API}/insights?days=30")
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["provider"] == "grok"
    assert result["model"] == "test-model"
    assert result["signal_count"] == 2
    assert result["summary"].startswith("Customers report")
    assert len(result["insights"]) == 1
    assert result["insights"][0]["evidence_ids"] == [f"F{submission_id}"]
    assert result["recommendations"][0]["priority"] == "high"
    assert set(result["evidence"]) == {f"F{submission_id}", f"M{mention['id']}"}
    assert result["statistics"]["total_signals"] == 2
    assert result["statistics"]["sentiment"] == {"positive": 0, "neutral": 1, "negative": 1}
    assert result["statistics"]["sentiment_percentages"] == {
        "positive": 0,
        "neutral": 50,
        "negative": 50,
    }
    assert result["statistics"]["sources"][0]["count"] == 1

    system = captured["messages"][0]["content"]
    prompt = captured["messages"][1]["content"]
    assert "business improvement analyst" in system
    assert "Do not write marketing copy" in system
    assert "never suggest creating a campaign" in system
    assert '"statistics"' in prompt
    assert '"sentiment_percentages"' in prompt
    assert "campaign_performance" not in prompt
    assert "jane@example.com" not in prompt
    assert "+254 700 123 456" not in prompt
    assert "[email]" in prompt and "[phone]" in prompt
    assert "Terrible support" in prompt


def test_ai_groq_provider_uses_openai_compatible_endpoint(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(settings, "LLM_API_KEY", "groq-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "llama-3.3-70b-versatile")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)
    assert ai.llm_status() == {
        "configured": True,
        "provider": "groq",
        "model": "llama-3.3-70b-versatile",
    }
    captured = {}

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "{\"summary\": \"ok\"}"}}]}

    def fake_post(url, headers, json, timeout):
        captured.update(url=url, headers=headers, json=json, timeout=timeout)
        return FakeResponse()

    monkeypatch.setattr(ai.requests, "post", fake_post)
    result = ai.provider_request([{"role": "user", "content": "Return JSON"}])
    assert result == "{\"summary\": \"ok\"}"
    assert captured["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer groq-key"
    assert captured["json"]["model"] == "llama-3.3-70b-versatile"


def test_ai_groq_rate_limit_and_bad_key_return_clear_errors(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(settings, "LLM_API_KEY", "groq-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "llama-3.3-70b-versatile")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)

    class FakeResponse:
        def __init__(self, status_code):
            self.status_code = status_code

    for code, expected in ((429, "rate limiting"), (401, "API key")):
        monkeypatch.setattr(ai.requests, "post", lambda *a, _code=code, **k: FakeResponse(_code))
        with pytest.raises(ai.LLMError) as exc:
            ai.provider_request([{"role": "user", "content": "Return JSON"}])
        assert expected in str(exc.value)


def enable_ai(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(settings, "LLM_API_KEY", "groq-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "llama-3.3-70b-versatile")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)


def save_brand_profile(client):
    response = client.put("/api/v1/workspace/profile", json={
        "description": "A neighbourhood coffee roastery and cafe.",
        "industry": "Hospitality",
        "audience": "Remote workers and local coffee lovers",
        "offerings": "Espresso, pour-over and wholesale beans",
        "website": "https://example.com",
        "tone": "Warm, direct and practical",
        "keywords": "freshly roasted, neighbourhood, slow mornings",
        "avoid": "guaranteed results, hype, discount language",
    })
    assert response.status_code == 200, response.text


def test_campaign_copy_generation_uses_brand_voice_and_channel_guides(make_client, monkeypatch):
    client = make_client("copy-ai@example.com")
    save_brand_profile(client)
    enable_ai(monkeypatch)
    captured = {}

    def fake_provider(messages):
        captured["messages"] = messages
        return json.dumps({
            "materials": {
                "facebook": "Fresh single-origin beans are here. Come taste the difference this week.",
                "x": "New single-origin roast just landed. Freshly roasted for slow mornings.",
            }
        })

    monkeypatch.setattr(ai, "provider_request", fake_provider)
    response = client.post("/api/v1/campaigns/generate-copy", json={
        "name": "Bean launch",
        "goal": "Product launch",
        "message": "Try our new single-origin roast this week.",
        "channels": ["facebook", "x"],
    })
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["source"] == "ai"
    assert data["provider"] == "groq"
    assert data["model"] == "llama-3.3-70b-versatile"
    assert "Fresh single-origin beans" in data["materials"]["facebook"]
    assert "{link}" in data["materials"]["facebook"]
    assert "{link}" in data["materials"]["x"]

    system = captured["messages"][0]["content"]
    user = captured["messages"][1]["content"]
    assert "Channel requirements" in system
    assert "Avoid generic filler" in system
    for expected in (
        "Warm, direct and practical",
        "freshly roasted, neighbourhood, slow mornings",
        "guaranteed results, hype, discount language",
        "A neighbourhood coffee roastery and cafe.",
        "Bean launch",
        "Try our new single-origin roast this week.",
    ):
        assert expected in user


def test_campaign_creation_generates_ai_copy_and_keeps_user_edits(make_client, monkeypatch):
    client = make_client("copy-create-ai@example.com")
    save_brand_profile(client)
    enable_ai(monkeypatch)
    calls = []

    def fake_provider(messages):
        calls.append(messages)
        return json.dumps({
            "materials": {
                "facebook": "Facebook AI copy {link}",
                "x": "X AI copy {link}",
                "linkedin": "LinkedIn AI copy {link}",
            }
        })

    monkeypatch.setattr(ai, "provider_request", fake_provider)
    body = {
        "name": "Bean launch",
        "goal": "Product launch",
        "message": "Try our new single-origin roast this week.",
    }
    generated = client.post("/api/v1/campaigns", json={**body, "channels": ["facebook", "x"]})
    assert generated.status_code == 201, generated.text
    materials = generated.json()["materials"]
    assert materials["facebook"] == "Facebook AI copy {link}"
    assert materials["x"] == "X AI copy {link}"
    assert len(calls) == 1

    edited = client.post("/api/v1/campaigns", json={
        **body,
        "name": "Edited launch",
        "channels": ["facebook", "linkedin"],
        "materials": {"facebook": "My own Facebook copy {link}"},
    })
    assert edited.status_code == 201, edited.text
    assert edited.json()["materials"]["facebook"] == "My own Facebook copy {link}"
    assert edited.json()["materials"]["linkedin"] == "LinkedIn AI copy {link}"
    assert len(calls) == 2
    assert '"requested_channels": ["linkedin"]' in calls[1][1]["content"]

    wrong_channel = client.post("/api/v1/campaigns", json={
        **body,
        "channels": ["facebook"],
        "materials": {"x": "Wrong channel {link}"},
    })
    assert wrong_channel.status_code == 422


def test_campaign_copy_preview_is_safe_when_ai_is_unconfigured_or_fails(make_client, monkeypatch):
    client = make_client("copy-errors@example.com")
    body = {
        "name": "Bean launch",
        "goal": "Product launch",
        "message": "Try our new single-origin roast this week.",
        "channels": ["facebook"],
    }
    unconfigured = client.post("/api/v1/campaigns/generate-copy", json=body)
    assert unconfigured.status_code == 503
    assert "not configured" in unconfigured.json()["detail"]

    enable_ai(monkeypatch)

    def fail(messages):
        raise ai.LLMError("The AI provider could not complete this request.")

    monkeypatch.setattr(ai, "provider_request", fail)
    failed_preview = client.post("/api/v1/campaigns/generate-copy", json=body)
    assert failed_preview.status_code == 502
    assert failed_preview.json()["detail"] == "The AI provider could not complete this request."

    fallback = client.post("/api/v1/campaigns", json=body)
    assert fallback.status_code == 201, fallback.text
    assert "{link}" in fallback.json()["materials"]["facebook"]


def test_ai_insights_with_no_signals_does_not_call_the_provider(make_client, monkeypatch):
    client = make_client("ai-empty@example.com")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(settings, "LLM_API_KEY", "groq-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "llama-3.3-70b-versatile")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)

    def fail(messages):
        raise AssertionError("provider should not be called without signals")

    monkeypatch.setattr(ai, "provider_request", fail)
    response = client.post(f"{API}/insights")
    assert response.status_code == 422
    assert "no written feedback" in response.json()["detail"]


def test_ai_provider_failure_returns_a_safe_error(make_client, monkeypatch):
    client = make_client("ai-provider-error@example.com")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "openai")
    monkeypatch.setattr(settings, "LLM_API_KEY", "test-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "test-model")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)
    org_id = client.get("/api/v1/workspace").json()["id"]
    content = "Great service, friendly staff."
    sentiment, score = analyze_sentiment(content)
    with client.test_session() as db:
        db.add(ReputationMention(
            organization_id=org_id,
            provider="x",
            external_id="x:test-mention",
            kind="mention",
            author_name="Test Customer",
            content=content,
            sentiment=sentiment,
            sentiment_score=score,
            topics=extract_topics(content),
            status="new",
        ))
        db.commit()

    def fail(messages):
        raise ai.LLMError("The AI provider could not complete this request.")

    monkeypatch.setattr(ai, "provider_request", fail)
    response = client.post(f"{API}/insights")
    assert response.status_code == 502
    assert response.json()["detail"] == "The AI provider could not complete this request."
