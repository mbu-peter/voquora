import json

from app.core.config import settings
from app.services import ai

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
    mention = client.post("/api/v1/reputation/mentions", json={
        "content": "Terrible support and rude staff.",
        "kind": "review",
        "rating": 1,
    }).json()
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
            "insights": [{
                "title": "Reliability",
                "detail": "The app is crashing for at least one customer.",
                "evidence_ids": [f"F{submission_id}", "INVALID"],
            }],
            "recommendations": [{
                "title": "Fix stability",
                "detail": "Investigate crashes and follow up with support complaints.",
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
    assert result["insights"][0]["evidence_ids"] == [f"F{submission_id}"]
    assert result["recommendations"][0]["priority"] == "high"
    assert set(result["evidence"]) == {f"F{submission_id}", f"M{mention['id']}"}

    prompt = captured["messages"][1]["content"]
    assert "jane@example.com" not in prompt
    assert "+254 700 123 456" not in prompt
    assert "[email]" in prompt and "[phone]" in prompt
    assert "Terrible support" in prompt


def test_ai_provider_failure_returns_a_safe_error(make_client, monkeypatch):
    client = make_client("ai-provider-error@example.com")
    monkeypatch.setattr(settings, "LLM_PROVIDER", "openai")
    monkeypatch.setattr(settings, "LLM_API_KEY", "test-key")
    monkeypatch.setattr(settings, "LLM_MODEL", "test-model")
    monkeypatch.setattr(settings, "LLM_BASE_URL", None)
    client.post("/api/v1/reputation/mentions", json={"content": "Great service, friendly staff."})

    def fail(messages):
        raise ai.LLMError("The AI provider could not complete this request.")

    monkeypatch.setattr(ai, "provider_request", fail)
    response = client.post(f"{API}/insights")
    assert response.status_code == 502
    assert response.json()["detail"] == "The AI provider could not complete this request."
