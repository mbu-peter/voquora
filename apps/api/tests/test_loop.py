import pytest

from app.models.loop import OutboxEmail
from app.services import enrichment, mailer

API = "/api/v1"


@pytest.fixture
def workspace(make_client):
    def build(email="a@example.com"):
        client = make_client(email)
        project = client.post(f"{API}/projects", json={"name": "Site"}).json()
        questions = [{"id": "t", "label": "Comments", "type": "long_text", "required": False}, {"id": "r", "label": "Rate", "type": "rating"}]
        form = client.post(f"{API}/forms", json={"project_id": project["id"], "title": "Review", "questions": questions}).json()
        client.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
        url = f"{API}/public/forms/{form['public_token']}/submissions"
        send = lambda text, rating: client.post(url, json={"answers": {"0": text, "1": rating}, "consent_internal": True})
        return client, send
    return build


def test_pipeline_enriches_alerts_and_is_idempotent(workspace):
    client, send = workspace()
    assert send("I want a refund, this is unacceptable service!", "1").status_code == 201
    run = client.post(f"{API}/pipeline/run").json()
    assert run["new_signals"] == 1 and run["rules_fired"] >= 1

    signal = client.get(f"{API}/signals").json()["items"][0]
    assert (signal["sentiment"], signal["method"]) == ("negative", "rules") and signal["urgency"] >= 2
    actions = client.get(f"{API}/actions").json()
    assert actions[0]["priority"] == "urgent" and actions[0]["evidence"][0]["id"] == signal["id"]

    again = client.post(f"{API}/pipeline/run").json()
    assert again["new_signals"] == 0 and again["rules_fired"] == 0
    assert len(client.get(f"{API}/actions").json()) == 1


def test_swahili_is_understood_without_ai(workspace):
    client, send = workspace()
    send("Huduma mbaya sana na polepole", "3")
    send("Huduma nzuri sana, asante", "5")
    client.post(f"{API}/pipeline/run")
    items = {s["text"]: s for s in client.get(f"{API}/signals").json()["items"]}
    assert items["Huduma mbaya sana na polepole"]["sentiment"] == "negative"
    assert items["Huduma nzuri sana, asante"]["sentiment"] == "positive"
    assert items["Huduma nzuri sana, asante"]["language"] == "sw"


def test_themes_and_mixed_feelings(workspace):
    client, send = workspace()
    send("The price felt high but the doctor was good", "3")
    send("Nobody told us anything about the long wait", "2")
    client.post(f"{API}/pipeline/run")
    items = {s["text"][:9]: s for s in client.get(f"{API}/signals").json()["items"]}
    assert items["The price"]["sentiment"] == "mixed" and {"pricing", "staff & service"} <= set(items["The price"]["themes"])
    assert {"waiting time", "communication"} <= set(items["Nobody to"]["themes"])


def test_llm_batches_reuses_identical_text_and_backs_off(workspace, monkeypatch):
    client, send = workspace()
    calls = []

    def fake(messages):
        calls.append(1)
        import json
        ids = [i["id"] for i in json.loads(messages[1]["content"])]
        return json.dumps({"items": [{"id": i, "sentiment": "mixed", "score": 0.1, "themes": ["Pricing"], "urgency": 1, "intent": "question", "language": "en"} for i in ids]})

    monkeypatch.setattr(enrichment, "llm_status", lambda: {"configured": True})
    monkeypatch.setattr(enrichment, "provider_request", fake)
    send("Delivery was fine but the price felt high", "4")
    client.post(f"{API}/pipeline/run")
    first = client.get(f"{API}/signals").json()["items"][0]
    assert (first["method"], first["themes"]) == ("llm", ["pricing"]) and len(calls) == 1

    send("Delivery was fine but the price felt high", "4")
    client.post(f"{API}/pipeline/run")
    assert len(calls) == 1
    assert {s["method"] for s in client.get(f"{API}/signals").json()["items"]} == {"llm"}

    def limited(messages):
        raise enrichment.LLMError("The AI provider is rate limiting requests. Wait a moment.")

    monkeypatch.setattr(enrichment, "provider_request", limited)
    send("Support replied slowly but politely to me", "3")
    run = client.post(f"{API}/pipeline/run").json()
    assert run["enrichment"]["failed"] == 1
    assert client.get(f"{API}/signals?q=slowly").json()["items"][0]["method"] == "rules"


def test_actions_evidence_ownership_and_isolation(workspace):
    owner, send = workspace("a@example.com")
    other, other_send = workspace("b@example.com")
    send("Rude staff and a long wait", "2")
    other_send("Lovely and quick service", "5")
    owner.post(f"{API}/pipeline/run")
    mine = owner.get(f"{API}/signals?sentiment=negative").json()["items"][0]
    theirs = other.get(f"{API}/signals").json()["items"][0]

    assert other.get(f"{API}/signals").json()["total"] == 1
    assert owner.post(f"{API}/actions", json={"title": "Call them", "evidence": [theirs["id"]]}).status_code == 422
    team = owner.get(f"{API}/team").json()
    assert owner.post(f"{API}/actions", json={"title": "Call them", "owner_id": 9999}).status_code == 422

    made = owner.post(f"{API}/actions", json={"title": "Call them", "owner_id": team[0]["user_id"], "evidence": [mine["id"]]}).json()
    assert other.patch(f"{API}/actions/{made['id']}", json={"status": "done"}).status_code == 404
    done = owner.patch(f"{API}/actions/{made['id']}", json={"status": "done", "outcome": "Refunded"}).json()
    assert done["completed_at"] and owner.get(f"{API}/signals?status=actioned").json()["total"] == 1


def test_rules_can_be_customised(workspace):
    client, send = workspace()
    rules = client.get(f"{API}/rules").json()
    assert len(rules) == 3
    body = {"name": "Price complaints", "conditions": {"theme": "price"}, "actions": [{"type": "create_action", "priority": "low", "due_hours": 5}]}
    assert client.post(f"{API}/rules", json=body).status_code == 201
    assert client.post(f"{API}/rules", json={**body, "actions": [{"type": "launch_rocket"}]}).status_code == 422
    send("The price is too high for what you offer", "3")
    client.post(f"{API}/pipeline/run")
    assert any(a["priority"] == "low" for a in client.get(f"{API}/actions").json())


def test_outbox_retries_then_sends(workspace, monkeypatch):
    client, send = workspace()
    # The Monday digest would add a second email, so this test must not depend on the day.
    monkeypatch.setattr("app.services.pipeline.send_due_digests", lambda db: 0)
    send("This is a scam, I want a refund", "1")
    client.post(f"{API}/pipeline/run")
    status = client.get(f"{API}/pipeline/status").json()
    assert status["email_configured"] is False and status["email"] == {"pending": 1}

    monkeypatch.setattr(mailer.settings, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(mailer.settings, "SMTP_FROM", "hello@voquora.test")
    monkeypatch.setattr(mailer, "deliver", lambda item: (_ for _ in ()).throw(OSError("connection refused")))
    assert client.post(f"{API}/pipeline/run").json()["email"]["failed"] == 1
    monkeypatch.setattr(mailer, "deliver", lambda item: None)
    from datetime import datetime, timedelta, timezone
    from app.db.database import get_db
    from app.main import app
    db = next(app.dependency_overrides[get_db]())
    for item in db.query(OutboxEmail):
        item.next_attempt_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()
    assert client.post(f"{API}/pipeline/run").json()["email"]["sent"] == 1


def _db():
    from app.db.database import get_db
    from app.main import app
    return next(app.dependency_overrides[get_db]())


def _org(client):
    return client.get(f"{API}/workspace").json()["id"]


def _signal(db, org, text, sentiment, themes, when, urgency=0):
    from datetime import datetime, timezone
    from app.models.loop import Signal
    from app.services.signals import content_hash
    n = db.query(Signal).count() + 1
    db.add(Signal(organization_id=org, source="form", source_id=n, label="Form", text=text, content_hash=content_hash(text + str(n)), happened_at=when, sentiment=sentiment, themes=themes, urgency=urgency, intent="other", method="rules", enriched_at=datetime.now(timezone.utc), applied=[]))
    db.commit()


def test_impact_compares_before_and_after(workspace):
    from datetime import datetime, timedelta, timezone
    from app.models.loop import Action
    client, _ = workspace()
    db, org, now = _db(), None, datetime.now(timezone.utc)
    org = _org(client)
    done_at = now - timedelta(days=20)
    for i in range(10):
        _signal(db, org, f"Long wait {i}", "negative" if i < 6 else "positive", ["waiting time"] if i < 6 else [], done_at - timedelta(days=2 + i))
        _signal(db, org, f"Quick visit {i}", "negative" if i < 1 else "positive", ["waiting time"] if i < 1 else [], done_at + timedelta(days=1 + i))
    action = client.post(f"{API}/actions", json={"title": "Add a second receptionist", "theme": "Waiting Time"}).json()
    assert client.get(f"{API}/actions/{action['id']}/impact").json()["status"] == "not_done"
    client.patch(f"{API}/actions/{action['id']}", json={"status": "done"})
    db.query(Action).filter_by(id=action["id"]).update({"completed_at": done_at})
    db.commit()

    result = client.get(f"{API}/actions/{action['id']}/impact").json()
    assert (result["status"], result["verdict"]) == ("ready", "improved")
    assert result["before"]["mentions"] == 6 and result["after"]["mentions"] == 1 and result["change_pct"] < -50


def test_impact_refuses_to_judge_too_early(workspace):
    client, _ = workspace()
    action = client.post(f"{API}/actions", json={"title": "Fix pricing page", "theme": "pricing"}).json()
    client.patch(f"{API}/actions/{action['id']}", json={"status": "done"})
    assert client.get(f"{API}/actions/{action['id']}/impact").json()["status"] == "waiting"


def test_rule_preview_counts_past_matches(workspace):
    from datetime import datetime, timedelta, timezone
    client, _ = workspace()
    db, org = _db(), _org(client)
    for i in range(4):
        _signal(db, org, f"Slow {i}", "negative", ["waiting time"], datetime.now(timezone.utc) - timedelta(days=i))
    _signal(db, org, "Lovely", "positive", [], datetime.now(timezone.utc))
    preview = client.post(f"{API}/rules/preview", json={"conditions": {"sentiment": ["negative"], "theme": "waiting"}}).json()
    assert (preview["matches"], preview["of"]) == (4, 5) and len(preview["examples"]) == 3


def test_ask_uses_only_this_workspace_and_validates_citations(workspace, monkeypatch):
    from datetime import datetime, timezone
    from app.services import ask
    mine, _ = workspace("a@example.com")
    other, _ = workspace("b@example.com")
    db, now = _db(), datetime.now(timezone.utc)
    _signal(db, _org(mine), "The price is far too high", "negative", ["pricing"], now)
    _signal(db, _org(other), "SECRET competitor feedback about pricing", "negative", ["pricing"], now)

    plain = mine.post(f"{API}/ask", json={"question": "What do customers say about price?"}).json()
    assert plain["method"] == "data" and plain["stats"]["signals"] == 1
    assert [e["text"] for e in plain["evidence"]] == ["The price is far too high"]

    import json
    monkeypatch.setattr(ask, "llm_status", lambda: {"configured": True})
    monkeypatch.setattr(ask, "provider_request", lambda m: json.dumps({"answer": "Pricing is the main complaint.", "cited": [plain["evidence"][0]["id"], 9999], "follow_ups": ["Why?"]}))
    smart = mine.post(f"{API}/ask", json={"question": "What do customers say about price?"}).json()
    assert smart["method"] == "ai" and smart["cited"] == [plain["evidence"][0]["id"]]

    def fail(messages):
        raise ask.LLMError("The AI provider is rate limiting requests.")

    monkeypatch.setattr(ask, "provider_request", fail)
    fallback = mine.post(f"{API}/ask", json={"question": "price?"}).json()
    assert fallback["method"] == "data" and "rate limiting" in fallback["note"]


def test_weekly_digest_goes_out_once_on_monday(workspace):
    from datetime import datetime, timezone
    from app.services.digest import send_due_digests
    client, _ = workspace()
    db, org = _db(), _org(client)
    monday = datetime(2026, 12, 21, 8, 0, tzinfo=timezone.utc)
    _signal(db, org, "Rude front desk", "negative", ["staff & service"], monday, urgency=2)
    assert send_due_digests(db, datetime(2026, 12, 22, 8, 0, tzinfo=timezone.utc)) == 0
    assert send_due_digests(db, monday) == 1 and send_due_digests(db, monday) == 0
    assert db.query(OutboxEmail).filter(OutboxEmail.subject == "Voquora weekly digest").count() == 1
    assert "staff & service" in db.query(OutboxEmail).first().body


def test_digest_setting_and_test_email(workspace):
    from datetime import datetime, timezone
    client, _ = workspace()
    assert client.post(f"{API}/digest/test").status_code == 422
    _signal(_db(), _org(client), "Great", "positive", [], datetime.now(timezone.utc))
    assert client.post(f"{API}/digest/test").json()["queued_to"] == "a@example.com"
    assert client.put(f"{API}/digest", json={"enabled": False}).json() == {"enabled": False}
    assert client.get(f"{API}/digest").json()["enabled"] is False
