from types import SimpleNamespace

from app.services import planner


def test_cause_needs_real_evidence(monkeypatch):
    signals = [SimpleNamespace(id=1, text="Too slow")]
    monkeypatch.setattr(planner, "llm_status", lambda: {"configured": True})
    monkeypatch.setattr(planner, "provider_request", lambda messages: "")
    monkeypatch.setattr(planner, "parse_json_reply", lambda _: {"title": "Cut waits", "cause": "Too few staff", "cited": [99], "steps": ["Time the queue"]})
    plan = planner.draft_plan(signals, "waiting time")
    assert plan["cause"] == "" and plan["cited"] == [] and plan["steps"] == ["Time the queue"]


def test_without_ai_the_plan_is_manual(monkeypatch):
    monkeypatch.setattr(planner, "llm_status", lambda: {"configured": False})
    assert planner.draft_plan([], None)["method"] == "manual"
