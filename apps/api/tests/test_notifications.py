import json

from fastapi.testclient import TestClient

from app.main import app

API = "/api/v1/notifications"


def test_new_lead_creates_an_unread_workspace_notification(make_client):
    owner = make_client("notify-lead-owner@example.com")
    other = make_client("notify-lead-other@example.com")
    item = owner.post(
        "/api/v1/websites", json={"name": "Main website", "domain": "example.com"}
    ).json()
    response = owner.post(
        f"/api/v1/public/websites/{item['tracking_key']}/leads",
        content=json.dumps({
            "name": "Jane Customer",
            "email": "jane@example.com",
            "message": "I would like a quote for three sites.",
            "page_url": "https://example.com/contact",
            "consent_to_contact": True,
        }),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 202, response.text

    listed = owner.get(API).json()
    assert listed["unread_count"] == 1
    assert listed["items"][0]["kind"] == "lead.new"
    assert "Jane Customer" in listed["items"][0]["title"]
    assert listed["items"][0]["link"] == "/leads"
    assert listed["items"][0]["is_read"] is False

    assert other.get(API).json() == {"items": [], "unread_count": 0}
    assert other.post(f"{API}/{listed['items'][0]['id']}/read").status_code == 404
    assert owner.get(f"{API}?unread_only=true").json()["unread_count"] == 1
    marked = owner.post(f"{API}/{listed['items'][0]['id']}/read")
    assert marked.status_code == 200
    assert marked.json()["is_read"] is True
    assert owner.get(API).json()["unread_count"] == 0
    assert owner.get(f"{API}?unread_only=true").json()["items"] == []


def test_new_form_response_and_negative_mention_create_notifications(make_client):
    client = make_client("notify-events@example.com")
    project = client.post("/api/v1/projects", json={"name": "Website"}).json()
    form = client.post("/api/v1/forms", json={
        "project_id": project["id"],
        "title": "Customer feedback",
        "questions": [{"id": "a", "label": "What should we improve?", "type": "text"}],
    }).json()
    client.patch(f"/api/v1/forms/{form['id']}", json={"status": "published"})
    submitted = client.post(
        f"/api/v1/public/forms/{form['public_token']}/submissions",
        json={"answers": {"0": "The delivery was late and broken."}, "consent_internal": True},
    )
    assert submitted.status_code == 201, submitted.text

    negative = client.post("/api/v1/reputation/mentions", json={
        "content": "Terrible service and rude staff.",
        "kind": "review",
        "rating": 1,
    })
    assert negative.status_code == 201
    client.post("/api/v1/reputation/mentions", json={
        "content": "Great service and friendly staff.",
        "kind": "review",
        "rating": 5,
    })

    listed = client.get(API).json()
    kinds = [item["kind"] for item in listed["items"]]
    assert kinds.count("response.new") == 1
    assert kinds.count("reputation.negative") == 1
    assert listed["unread_count"] == 2
    response_note = next(item for item in listed["items"] if item["kind"] == "response.new")
    assert "Customer feedback" in response_note["title"]
    assert "delivery was late" in response_note["body"]
    assert all(item["is_read"] is False for item in listed["items"])

    result = client.post(f"{API}/read-all")
    assert result.status_code == 200
    assert result.json() == {"updated": 2}
    assert client.get(API).json()["unread_count"] == 0
    assert client.post(f"{API}/read-all").json() == {"updated": 0}


def test_notifications_require_authentication():
    anonymous = TestClient(app)
    assert anonymous.get(API).status_code == 401
    assert anonymous.post(f"{API}/read-all").status_code == 401
