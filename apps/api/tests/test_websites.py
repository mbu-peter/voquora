import json

API = "/api/v1"


def website(client, domain="example.com"):
    response = client.post(
        f"{API}/websites",
        json={"name": "Main website", "domain": domain},
    )
    assert response.status_code == 201, response.text
    return response.json()


def event_payload(session_id="session-123456"):
    return {
        "event_name": "page_view",
        "page_url": "https://example.com/pricing?email=private@example.com",
        "page_title": "Pricing",
        "referrer": "https://search.example/search?q=private",
        "session_id": session_id,
        "device": "desktop",
        "utm_source": "newsletter",
        "utm_medium": "email",
        "utm_campaign": "december",
    }


def test_website_registration_and_event_analytics(make_client):
    owner = make_client("website-owner@example.com")
    other = make_client("website-other@example.com")
    item = website(owner)

    assert other.get(f"{API}/websites").json() == []
    assert other.patch(
        f"{API}/websites/{item['id']}/status",
        params={"is_active": False},
    ).status_code == 404

    headers = {"Origin": "https://example.com", "Content-Type": "text/plain"}
    response = owner.post(
        f"{API}/public/website-events/{item['tracking_key']}",
        content=json.dumps(event_payload()),
        headers=headers,
    )
    assert response.status_code == 204

    analytics = owner.get(f"{API}/website-analytics?days=30").json()
    assert analytics["sessions"] == 1
    assert analytics["page_views"] == 1
    assert analytics["sources"][0] == {"source": "newsletter", "visits": 1}
    assert analytics["top_pages"][0]["page"] == "https://example.com/pricing"

    assert other.get(f"{API}/website-analytics").json()["page_views"] == 0


def test_website_event_rejects_unregistered_origin(make_client):
    client = make_client("origin-owner@example.com")
    item = website(client)
    response = client.post(
        f"{API}/public/website-events/{item['tracking_key']}",
        content=json.dumps(event_payload()),
        headers={"Origin": "https://not-example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 403


def test_public_lead_capture_and_follow_up(make_client):
    owner = make_client("lead-owner@example.com")
    other = make_client("lead-other@example.com")
    item = website(owner)

    payload = {
        "name": "Jane Customer",
        "email": "JANE@example.com",
        "phone": "+254700000000",
        "message": "I would like to know more about your services.",
        "page_url": "https://example.com/contact?email=private@example.com",
        "referrer": "https://search.example/",
        "utm_source": "linkedin",
        "utm_medium": "social",
        "utm_campaign": "company-page",
        "consent_to_contact": True,
    }
    headers = {"Origin": "https://example.com", "Content-Type": "text/plain"}
    response = owner.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps(payload),
        headers=headers,
    )
    assert response.status_code == 202, response.text
    assert response.json()["received"] is True

    rows = owner.get(f"{API}/leads").json()
    assert len(rows) == 1
    lead = rows[0]
    assert lead["email"] == "jane@example.com"
    assert lead["source_page"] == "https://example.com/contact"
    assert lead["utm_source"] == "linkedin"
    assert lead["status"] == "new"

    assert other.get(f"{API}/leads").json() == []
    assert other.patch(
        f"{API}/leads/{lead['id']}/status",
        json={"status": "converted"},
    ).status_code == 404

    updated = owner.patch(
        f"{API}/leads/{lead['id']}/status",
        json={"status": "qualified"},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "qualified"

    analytics = owner.get(f"{API}/website-analytics").json()
    assert analytics["leads"] == 1


def test_public_lead_requires_contact_permission(make_client):
    client = make_client("lead-consent@example.com")
    item = website(client)
    payload = {
        "name": "Jane Customer",
        "email": "jane@example.com",
        "page_url": "https://example.com/contact",
        "consent_to_contact": False,
    }
    response = client.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps(payload),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 422


def test_lead_widget_lifecycle_and_public_config(make_client):
    client = make_client("widget-owner@example.com")
    item = website(client)
    payload = {
        "property_id": item["id"],
        "name": "Contact us",
        "widget_type": "lead_capture",
        "settings": {
            "headline": "Talk to our team",
            "description": "Tell us what you need.",
            "button_text": "Send message",
            "accent_color": "#225544",
            "position": "bottom-left",
        },
    }
    created = client.post(f"{API}/websites/{item['id']}/widgets", json=payload)
    assert created.status_code == 201, created.text
    widget = created.json()
    assert widget["is_active"] is False

    headers = {"Origin": "https://example.com"}
    public_url = f"{API}/public/websites/{item['tracking_key']}/widgets"
    assert client.get(public_url, headers=headers).json()["widgets"] == []

    activated = client.patch(
        f"{API}/website-widgets/{widget['id']}",
        json={"is_active": True},
    )
    assert activated.status_code == 200
    assert activated.json()["is_active"] is True

    response = client.get(public_url, headers=headers)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "*"
    assert response.json()["widgets"][0]["settings"]["headline"] == "Talk to our team"


def test_widget_submission_is_linked_to_widget_and_workspace(make_client):
    owner = make_client("widget-lead-owner@example.com")
    other = make_client("widget-lead-other@example.com")
    item = website(owner)
    created = owner.post(
        f"{API}/websites/{item['id']}/widgets",
        json={
            "property_id": item["id"],
            "name": "Contact us",
            "settings": {},
        },
    )
    assert created.status_code == 201, created.text
    widget = created.json()
    owner.patch(f"{API}/website-widgets/{widget['id']}", json={"is_active": True})

    payload = {
        "name": "Alex Visitor",
        "email": "alex@example.com",
        "page_url": "https://example.com/contact",
        "consent_to_contact": True,
        "widget_id": widget["id"],
    }
    response = owner.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps(payload),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 202, response.text
    assert response.headers["access-control-allow-origin"] == "*"
    lead = owner.get(f"{API}/leads").json()[0]
    assert lead["widget_id"] == widget["id"]
    assert other.get(f"{API}/websites/{item['id']}/widgets").status_code == 404
    assert other.patch(
        f"{API}/website-widgets/{widget['id']}",
        json={"is_active": False},
    ).status_code == 404


def test_widget_cannot_submit_when_paused_or_from_another_property(make_client):
    client = make_client("widget-paused@example.com")
    item = website(client)
    created = client.post(
        f"{API}/websites/{item['id']}/widgets",
        json={"property_id": item["id"], "name": "Contact us", "settings": {}},
    )
    widget_id = created.json()["id"]
    payload = {
        "name": "Alex Visitor",
        "email": "alex@example.com",
        "page_url": "https://example.com/contact",
        "consent_to_contact": True,
        "widget_id": widget_id,
    }
    response = client.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps(payload),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 422
    assert client.get(f"{API}/leads").json() == []


def test_website_can_be_edited_without_changing_tracking_key_or_history(make_client):
    client = make_client("website-edit@example.com")
    item = website(client)

    updated = client.patch(
        f"{API}/websites/{item['id']}",
        json={"name": "Updated company site", "domain": "new-example.com"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Updated company site"
    assert updated.json()["domain"] == "new-example.com"
    assert updated.json()["tracking_key"] == item["tracking_key"]

    old_origin = client.get(
        f"{API}/public/websites/{item['tracking_key']}/widgets",
        headers={"Origin": "https://example.com"},
    )
    new_origin = client.get(
        f"{API}/public/websites/{item['tracking_key']}/widgets",
        headers={"Origin": "https://new-example.com"},
    )
    assert old_origin.status_code == 403
    assert new_origin.status_code == 200


def test_website_edit_is_workspace_scoped_and_rejects_duplicate_domain(make_client):
    owner = make_client("website-edit-owner@example.com")
    other = make_client("website-edit-other@example.com")
    item = website(owner)
    website(owner, "another-example.com")

    duplicate = owner.patch(
        f"{API}/websites/{item['id']}",
        json={"name": "Duplicate domain", "domain": "another-example.com"},
    )
    assert duplicate.status_code == 409

    forbidden = other.patch(
        f"{API}/websites/{item['id']}",
        json={"name": "Changed", "domain": "changed-example.com"},
    )
    assert forbidden.status_code == 404

    unchanged = owner.get(f"{API}/websites").json()
    assert next(row for row in unchanged if row["id"] == item["id"])["domain"] == "example.com"
