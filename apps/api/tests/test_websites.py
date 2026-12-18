import json
from datetime import datetime, timedelta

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


def test_website_list_reports_real_event_activity_per_workspace(make_client):
    owner = make_client("website-activity-owner@example.com")
    other = make_client("website-activity-other@example.com")
    item = website(owner)
    other_item = website(other, "other-example.com")

    before = owner.get(f"{API}/websites").json()[0]
    assert before["events_count"] == 0
    assert before["last_event_at"] is None

    response = owner.post(
        f"{API}/public/website-events/{item['tracking_key']}",
        content=json.dumps(event_payload()),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 204

    after = owner.get(f"{API}/websites").json()[0]
    assert after["events_count"] == 1
    assert after["last_event_at"] is not None
    assert after["last_event_at"].endswith(("Z", "+00:00"))

    untouched = other.get(f"{API}/websites").json()
    assert [row["id"] for row in untouched] == [other_item["id"]]
    assert untouched[0]["events_count"] == 0
    assert untouched[0]["last_event_at"] is None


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


def test_malformed_utm_source_does_not_break_analytics(make_client):
    client = make_client("utm-robust@example.com")
    item = website(client)
    payload = event_payload()
    payload["utm_source"] = "https://["
    response = client.post(
        f"{API}/public/website-events/{item['tracking_key']}",
        content=json.dumps(payload),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 204, response.text

    analytics = client.get(f"{API}/website-analytics?days=30")
    assert analytics.status_code == 200, analytics.text
    assert analytics.json()["sources"] == [{"source": "https://[", "visits": 1}]


def test_lead_does_not_create_analytics_session_without_analytics_consent(make_client):
    client = make_client("lead-no-analytics@example.com")
    item = website(client)
    payload = {
        "name": "Jane Customer",
        "email": "jane@example.com",
        "page_url": "https://example.com/contact",
        "utm_source": "linkedin",
        "consent_to_contact": True,
    }
    response = client.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps(payload),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 202, response.text

    analytics = client.get(f"{API}/website-analytics?days=30").json()
    assert analytics["leads"] == 1
    assert analytics["events"] == 0
    assert analytics["sessions"] == 0
    assert analytics["page_views"] == 0
    assert analytics["widget_interactions"] == 0


def test_widget_update_rejects_explicit_null_values(make_client):
    client = make_client("widget-null@example.com")
    item = website(client)
    created = client.post(
        f"{API}/websites/{item['id']}/widgets",
        json={"property_id": item["id"], "name": "Contact us", "settings": {}},
    )
    widget = created.json()

    for body in ({"name": None}, {"is_active": None}, {"settings": None}):
        response = client.patch(f"{API}/website-widgets/{widget['id']}", json=body)
        assert response.status_code == 422, (body, response.text)

    unchanged = client.get(f"{API}/websites/{item['id']}/widgets").json()[0]
    assert unchanged["name"] == "Contact us"
    assert unchanged["is_active"] is False


def test_public_lead_responses_are_cross_origin_readable_including_errors(make_client):
    client = make_client("lead-cors@example.com")
    item = website(client)
    url = f"{API}/public/websites/{item['tracking_key']}/leads"
    headers = {"Origin": "https://example.com", "Content-Type": "text/plain"}
    payload = {
        "name": "Jane Customer",
        "email": "jane@example.com",
        "page_url": "https://example.com/contact",
        "consent_to_contact": False,
    }

    invalid = client.post(url, content=json.dumps(payload), headers=headers)
    assert invalid.status_code == 422
    assert invalid.headers["access-control-allow-origin"] == "*"

    payload["consent_to_contact"] = True
    payload["website"] = "filled-by-a-bot"
    honeypot = client.post(url, content=json.dumps(payload), headers=headers)
    assert honeypot.status_code == 202
    assert honeypot.headers["access-control-allow-origin"] == "*"
    assert client.get(f"{API}/leads").json() == []


def test_lead_timestamps_are_returned_as_utc(make_client):
    client = make_client("lead-time@example.com")
    item = website(client)
    payload = {
        "name": "Jane Customer",
        "email": "jane@example.com",
        "page_url": "https://example.com/contact",
        "consent_to_contact": True,
    }
    created = client.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps(payload),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert created.status_code == 202, created.text

    lead = client.get(f"{API}/leads").json()[0]
    parsed = datetime.fromisoformat(lead["created_at"].replace("Z", "+00:00"))
    assert parsed.tzinfo is not None
    assert parsed.utcoffset() == timedelta(0)


def test_widget_cannot_submit_through_another_website_property(make_client):
    client = make_client("widget-cross-property@example.com")
    first = website(client, "first-example.com")
    second = website(client, "second-example.com")
    created = client.post(
        f"{API}/websites/{first['id']}/widgets",
        json={"property_id": first["id"], "name": "Contact us", "settings": {}},
    )
    widget = created.json()
    client.patch(f"{API}/website-widgets/{widget['id']}", json={"is_active": True})

    payload = {
        "name": "Alex Visitor",
        "email": "alex@example.com",
        "page_url": "https://second-example.com/contact",
        "consent_to_contact": True,
        "widget_id": widget["id"],
    }
    response = client.post(
        f"{API}/public/websites/{second['tracking_key']}/leads",
        content=json.dumps(payload),
        headers={"Origin": "https://second-example.com", "Content-Type": "text/plain"},
    )
    assert response.status_code == 422, response.text
    assert client.get(f"{API}/leads").json() == []


def test_pausing_a_website_stops_public_tracking_and_widgets(make_client):
    client = make_client("website-paused@example.com")
    item = website(client)
    created = client.post(
        f"{API}/websites/{item['id']}/widgets",
        json={"property_id": item["id"], "name": "Contact us", "settings": {}},
    )
    client.patch(f"{API}/website-widgets/{created.json()['id']}", json={"is_active": True})

    paused = client.patch(f"{API}/websites/{item['id']}/status", params={"is_active": False})
    assert paused.status_code == 200
    assert paused.json()["is_active"] is False

    headers = {"Origin": "https://example.com", "Content-Type": "text/plain"}
    assert client.get(
        f"{API}/public/websites/{item['tracking_key']}/widgets",
        headers={"Origin": "https://example.com"},
    ).status_code == 404
    assert client.post(
        f"{API}/public/website-events/{item['tracking_key']}",
        content=json.dumps(event_payload()),
        headers=headers,
    ).status_code == 404
    assert client.post(
        f"{API}/public/websites/{item['tracking_key']}/leads",
        content=json.dumps({
            "name": "Jane Customer",
            "email": "jane@example.com",
            "page_url": "https://example.com/contact",
            "consent_to_contact": True,
        }),
        headers=headers,
    ).status_code == 404


def test_website_analytics_includes_audience_and_lead_breakdowns(make_client):
    client = make_client("analytics-breakdown@example.com")
    item = website(client)
    event_url = f"{API}/public/website-events/{item['tracking_key']}"

    def send_event(payload, **extra_headers):
        response = client.post(
            event_url,
            content=json.dumps(payload),
            headers={"Origin": "https://example.com", "Content-Type": "text/plain", **extra_headers},
        )
        assert response.status_code == 204, response.text

    first = {**event_payload("loc-session-1"), "device": "mobile", "page_url": "https://example.com/pricing"}
    second = {**event_payload("loc-session-1"), "device": "mobile", "page_url": "https://example.com/contact"}
    third = {**event_payload("loc-session-2"), "device": "desktop", "page_url": "https://example.com/pricing"}
    send_event(first, **{"CF-IPCountry": "KE", "CF-IPCity": "Nairobi"})
    send_event(second, **{"CF-IPCountry": "KE", "CF-IPCity": "Nairobi"})
    send_event(third, **{"X-Vercel-IP-Country": "US", "X-Vercel-IP-City": "New York"})

    lead_url = f"{API}/public/websites/{item['tracking_key']}/leads"
    lead_headers = {
        "newsletter@example.com": {"CF-IPCountry": "KE", "CF-IPCity": "Nairobi"},
        "referral@example.com": {"X-Vercel-IP-Country": "US", "X-Vercel-IP-City": "New York"},
    }
    for email, source in (("newsletter@example.com", "newsletter"), ("referral@example.com", "referral")):
        response = client.post(
            lead_url,
            content=json.dumps({
                "name": "Website Visitor",
                "email": email,
                "page_url": "https://example.com/contact",
                "utm_source": source,
                "utm_campaign": "winter",
                "consent_to_contact": True,
            }),
            headers={
                "Origin": "https://example.com",
                "Content-Type": "text/plain",
                **lead_headers[email],
            },
        )
        assert response.status_code == 202, response.text
    leads = client.get(f"{API}/leads").json()
    assert {
        lead["email"]: (lead["city"], lead["country"]) for lead in leads
    } == {
        "newsletter@example.com": ("Nairobi", "KE"),
        "referral@example.com": ("New York", "US"),
    }
    converted = next(lead for lead in leads if lead["email"] == "referral@example.com")
    assert client.patch(
        f"{API}/leads/{converted['id']}/status", json={"status": "converted"}
    ).status_code == 200

    analytics = client.get(f"{API}/website-analytics?days=30").json()
    assert analytics["page_views"] == 3
    assert analytics["sessions"] == 2
    assert analytics["bounce_rate"] == 50.0
    assert analytics["pages_per_session"] == 1.5
    assert {row["device"]: row["sessions"] for row in analytics["devices"]} == {"mobile": 1, "desktop": 1}
    assert {row["country"]: row["sessions"] for row in analytics["countries"]} == {"KE": 1, "US": 1}
    assert {row["city"]: row["sessions"] for row in analytics["cities"]} == {"Nairobi": 1, "New York": 1}
    assert analytics["lead_statuses"]["converted"] == 1
    assert analytics["lead_statuses"]["new"] == 1
    assert {row["source"]: row["leads"] for row in analytics["lead_sources"]} == {"newsletter": 1, "referral": 1}
    assert analytics["top_campaigns"] == [{"campaign": "winter", "leads": 2}]
    assert sum(row["views"] for row in analytics["daily"]) == 3
    assert sum(row["leads"] for row in analytics["daily"]) == 2
