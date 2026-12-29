import json

from app.services.reputation import analyze_sentiment, extract_topics

API = "/api/v1"


def test_events_are_aggregated_and_isolated(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    form = owner.post(f"{API}/forms", json={"project_id": project["id"], "title": "Review", "questions": [{"id": "a", "label": "Comments", "type": "text"}]}).json()
    url = f"{API}/public/events/{form['public_token']}"

    assert other.post(url, json={"kind": "form_view"}).status_code == 404
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    phone = {"user-agent": "Mozilla/5.0 (iPhone) Mobile"}
    for kind, seconds in [("form_view", None), ("form_start", None), ("form_submit", 40)]:
        body = {"kind": kind, "seconds": seconds, "referrer": "https://wa.me/path?phone=123"}
        assert other.post(url, json=body, headers=phone).status_code == 204

    other.post(f"{API}/public/forms/{form['public_token']}/submissions", json={"answers": {"0": "Good"}, "consent_internal": True})
    data = owner.get(f"{API}/insights?offset=-180").json()
    assert (data["opened"], data["started"], data["sent"], data["median_seconds"]) == (1, 1, 1, 40)
    assert data["series"][-1] == {**data["series"][-1], "opened": 1, "replies": 1}
    assert sum(map(sum, data["heat"])) == 1
    assert data["devices"] == [["mobile", 1]] and data["sources"] == [["wa.me", 1]]
    assert other.get(f"{API}/insights").json()["opened"] == 0


def test_insights_reports_growth_signals_locations_and_worth_looking_into(make_client):
    owner = make_client("insights-growth@example.com")
    other = make_client("insights-other@example.com")
    site = owner.post(
        f"{API}/websites", json={"name": "Main website", "domain": "example.com"}
    ).json()
    origin_headers = {"Origin": "https://example.com", "Content-Type": "text/plain"}

    def send_event(session_id, **extra):
        response = owner.post(
            f"{API}/public/website-events/{site['tracking_key']}",
            content=json.dumps({
                "event_name": "page_view",
                "page_url": "https://example.com/contact",
                "session_id": session_id,
                "device": "mobile",
            }),
            headers={**origin_headers, **extra},
        )
        assert response.status_code == 204, response.text

    for index in range(8):
        send_event(f"nairobi-session-{index}", **{"CF-IPCountry": "KE", "CF-IPCity": "Nairobi"})
    for index in range(4):
        send_event(f"new-york-session-{index}", **{"X-Vercel-IP-Country": "US", "X-Vercel-IP-City": "New York"})

    lead_url = f"{API}/public/websites/{site['tracking_key']}/leads"
    for email, location in (
        ("first@example.com", {"CF-IPCountry": "KE", "CF-IPCity": "Nairobi"}),
        ("second@example.com", {"CF-IPCountry": "KE", "CF-IPCity": "Nairobi"}),
        ("third@example.com", {"X-Vercel-IP-Country": "US", "X-Vercel-IP-City": "New York"}),
    ):
        response = owner.post(
            lead_url,
            content=json.dumps({
                "name": "Website Visitor",
                "email": email,
                "page_url": "https://example.com/contact",
                "consent_to_contact": True,
            }),
            headers={**origin_headers, **location},
        )
        assert response.status_code == 202, response.text
    leads = owner.get(f"{API}/leads").json()
    assert owner.patch(
        f"{API}/leads/{leads[0]['id']}/status", json={"status": "contacted"}
    ).status_code == 200

    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    form = owner.post(
        f"{API}/forms",
        json={
            "project_id": project["id"],
            "title": "Customer feedback",
            "questions": [
                {"id": "rate", "label": "Rate us", "type": "rating"},
                {"id": "comments", "label": "What should we improve?", "type": "long_text"},
            ],
        },
    ).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    submit_url = f"{API}/public/forms/{form['public_token']}/submissions"
    for rating, comment in (
        ("1", "Delivery was late and the support was rude. Delivery was terrible."),
        ("2", "Delivery was delayed again and the team was rude."),
        ("5", "Great service and friendly team."),
    ):
        response = owner.post(
            submit_url,
            json={
                "name": "Customer",
                "answers": {"0": rating, "1": comment},
                "consent_internal": True,
            },
        )
        assert response.status_code == 201, response.text

    org_id = owner.get(f"{API}/workspace").json()["id"]
    content = "Slow delivery and cold food."
    sentiment, score = analyze_sentiment(content)
    with owner.test_session() as db:
        from app.models.reputation import ReputationMention

        db.add(ReputationMention(
            organization_id=org_id,
            provider="google",
            external_id="google:insights-review",
            kind="review",
            author_name="Customer",
            content=content,
            rating=1,
            sentiment=sentiment,
            sentiment_score=score,
            topics=extract_topics(content),
            status="new",
        ))
        db.commit()

    data = owner.get(f"{API}/insights?days=30").json()
    assert data["leads"] == 3
    assert data["previous_leads"] == 0
    assert data["leads_waiting"] == 2
    assert data["replies"] == 3
    assert data["ratings"] == 3
    assert data["happiness"] == 53
    assert data["website_sessions"] == 12
    assert data["leads_with_location"] == 3
    assert data["lead_locations"][0] == {"city": "Nairobi", "country": "KE", "leads": 2}
    assert {"city": "New York", "country": "US", "leads": 1} in data["lead_locations"]
    assert data["visitor_locations"][0] == {"city": "Nairobi", "country": "KE", "sessions": 8}
    assert data["negative_mentions"] == 1
    assert data["mentions"] == 1

    notes = data["worth_looking_into"]
    titles = [item["title"] for item in notes]
    assert any(title == "Follow up with 2 new leads" for title in titles)
    assert any(title == "Review 1 negative mention" for title in titles)
    assert any("waiting time" in title.lower() for title in titles)
    assert any("rating" in title.lower() for title in titles)
    assert any(title == "Most leads come from Nairobi, KE" for title in titles)
    assert all(item["detail"] and item["href"].startswith("/") for item in notes)

    card = next(item for item in notes if item["theme"] == "waiting time")
    assert len(card["evidence"]) == 2 and card["has_action"] is False
    created = owner.post(f"{API}/actions", json={"title": card["title"], "theme": card["theme"], "evidence": card["evidence"]})
    assert created.status_code == 201, created.text
    again = owner.get(f"{API}/insights?days=30").json()["worth_looking_into"]
    assert next(item for item in again if item["theme"] == "waiting time")["has_action"] is True

    isolated = other.get(f"{API}/insights?days=30").json()
    assert isolated["leads"] == 0 and isolated["lead_locations"] == []
    assert isolated["worth_looking_into"] == []


def test_insights_uses_visitor_locations_until_leads_have_location(make_client):
    client = make_client("insights-visitors@example.com")
    site = client.post(
        f"{API}/websites", json={"name": "Website", "domain": "example.com"}
    ).json()
    response = client.post(
        f"{API}/public/website-events/{site['tracking_key']}",
        content=json.dumps({
            "event_name": "page_view",
            "page_url": "https://example.com/",
            "session_id": "visitor-session-1",
            "device": "desktop",
        }),
        headers={
            "Origin": "https://example.com",
            "Content-Type": "text/plain",
            "CF-IPCountry": "KE",
            "CF-IPCity": "Nairobi",
        },
    )
    assert response.status_code == 204

    data = client.get(f"{API}/insights?days=30").json()
    assert data["lead_locations"] == []
    assert data["visitor_locations"] == [{"city": "Nairobi", "country": "KE", "sessions": 1}]
    assert data["website_sessions"] == 1
