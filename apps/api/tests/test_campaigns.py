import json
from datetime import date, datetime, timezone

from app.integrations import social_providers
from app.integrations.social_providers import ProviderError
from app.models.campaign import CampaignSocialAccount
from app.models.reputation import ReputationMention, SocialConnection
from app.services.campaign_publishing import sync_campaign_post_metrics
from app.services.token_crypto import encrypt_token

API = "/api/v1"


def add_connection(client, *, provider, external_account_id, name, token="social-token", metadata=None):
    org_id = client.get(f"{API}/workspace").json()["id"]
    with client.test_session() as db:
        connection = SocialConnection(
            organization_id=org_id,
            provider=provider,
            external_account_id=external_account_id,
            name=name,
            access_token=encrypt_token(token),
            provider_metadata=metadata or {},
            is_active=True,
        )
        db.add(connection)
        db.commit()
        db.refresh(connection)
        return connection.id, org_id


def test_post_metrics_do_not_fill_unreturned_values_with_zero(monkeypatch):
    monkeypatch.setattr(
        social_providers,
        "_get_json",
        lambda *args, **kwargs: {
            "reactions": {"summary": {"total_count": 4}},
            "comments": {"summary": {"total_count": 2}},
        },
    )
    connection = type("Connection", (), {"provider": "facebook"})()
    metrics = social_providers.fetch_post_metrics(connection, "token", "post-1")
    assert metrics == {"likes": 4, "comments": 2}
    assert "shares" not in metrics
    assert "impressions" not in metrics


def test_campaign_tracking_and_isolation(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    form = owner.post(f"{API}/forms", json={"project_id": project["id"], "title": "Review", "questions": [{"id": "a", "label": "Comments", "type": "text"}]}).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    body = {"name": "Open day", "goal": "Event", "message": "Join us for our open day.", "form_id": form["id"], "channels": ["whatsapp", "sms"]}

    assert other.post(f"{API}/campaigns", json=body).status_code == 404
    assert owner.post(f"{API}/campaigns", json={**body, "cta_url": "javascript:alert(1)"}).status_code == 422
    campaign = owner.post(f"{API}/campaigns", json=body).json()
    token = campaign["links"][0]["token"]
    assert "{link}" in campaign["materials"]["whatsapp"]

    landing = other.post(f"{API}/public/campaigns/{token}/visit").json()
    assert landing["form_token"] == form["public_token"]
    assert landing["channel"] == "whatsapp"
    other.post(f"{API}/public/forms/{form['public_token']}/submissions", json={"answers": {"0": "Good"}, "consent_internal": True, "ref": token})
    link = owner.get(f"{API}/campaigns").json()[0]["links"][0]
    assert (link["visits"], link["responses"]) == (1, 1)

    assert other.delete(f"{API}/campaigns/{campaign['id']}").status_code == 404
    assert owner.delete(f"{API}/campaigns/{campaign['id']}").status_code == 204


def test_channel_scoreboard_is_live_from_tracked_activity(make_client):
    owner, other = make_client("scoreboard-a@example.com"), make_client("scoreboard-b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    form = owner.post(
        f"{API}/forms",
        json={
            "project_id": project["id"],
            "title": "Open day RSVP",
            "questions": [{"id": "a", "label": "Comments", "type": "text"}],
        },
    ).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    body = {
        "name": "Open day",
        "goal": "Event",
        "message": "Join us for our open day.",
        "form_id": form["id"],
        "channels": ["facebook", "whatsapp"],
    }
    campaign = owner.post(f"{API}/campaigns", json=body).json()
    facebook = next(link for link in campaign["links"] if link["channel"] == "facebook")
    token = facebook["token"]

    # Typed post metrics are no longer accepted: the scoreboard only shows tracked activity.
    assert owner.put(
        f"{API}/campaigns/{campaign['id']}/channels/facebook/metrics",
        json={"likes": 12, "reach": 300},
    ).status_code in (404, 405)

    other.post(f"{API}/public/campaigns/{token}/visit")
    other.post(f"{API}/public/events/{token}", json={"kind": "cta_click", "referrer": "https://facebook.com/post"})
    other.post(f"{API}/public/events/{form['public_token']}", json={"kind": "form_view", "ref": token})
    other.post(f"{API}/public/events/{form['public_token']}", json={"kind": "form_start", "ref": token})
    other.post(f"{API}/public/events/{form['public_token']}", json={"kind": "form_submit", "ref": token})
    other.post(
        f"{API}/public/forms/{form['public_token']}/submissions",
        json={"answers": {"0": "Coming"}, "consent_internal": True, "ref": token},
    )

    website = owner.post(
        f"{API}/websites",
        json={"name": "Main website", "domain": "example.com"},
    ).json()
    lead_response = other.post(
        f"{API}/public/websites/{website['tracking_key']}/leads",
        content=json.dumps({
            "name": "Jane Lead",
            "email": "jane@example.com",
            "page_url": "https://example.com/open-day",
            "utm_source": "facebook",
            "utm_medium": "campaign",
            "utm_campaign": "Open day",
            "utm_content": token,
            "consent_to_contact": True,
        }),
        headers={"Origin": "https://example.com", "Content-Type": "text/plain"},
    )
    assert lead_response.status_code == 202, lead_response.text

    links = {link["channel"]: link for link in owner.get(f"{API}/campaigns").json()[0]["links"]}
    assert links["facebook"] == {
        "channel": "facebook",
        "token": token,
        "visits": 1,
        "cta_clicks": 1,
        "form_views": 1,
        "form_starts": 1,
        "responses": 1,
        "leads": 1,
    }
    assert links["whatsapp"]["visits"] == 0

    overview = owner.get(f"{API}/overview").json()
    rows = {row["channel"]: row for row in overview["channels"]}
    assert set(rows) == {"facebook", "whatsapp"}
    facebook_row = rows["facebook"]
    assert facebook_row["visits"] == 1
    assert facebook_row["cta_clicks"] == 1
    assert facebook_row["form_views"] == 1
    assert facebook_row["form_starts"] == 1
    assert facebook_row["responses"] == 1
    assert facebook_row["leads"] == 1
    assert facebook_row["response_rate"] == 100.0
    assert facebook_row["campaigns"] == 1
    assert "reach" not in facebook_row and "likes" not in facebook_row
    assert overview["campaigns"]["visits"] == 1
    assert overview["campaigns"]["cta_clicks"] == 1
    assert overview["leads"]["total"] == 1
    assert overview["leads"]["new"] == 1
    assert any(action["href"] == "/leads" for action in overview["actions"])

    assert other.get(f"{API}/overview").json()["channels"] == []
    assert other.get(f"{API}/overview").json()["leads"]["total"] == 0


def test_campaign_uses_selected_connected_accounts_and_publishes(make_client, monkeypatch):
    owner, other = make_client("publish-a@example.com"), make_client("publish-b@example.com")
    fb_id, _ = add_connection(
        owner, provider="facebook", external_account_id="page-1",
        name="Acme Coffee Page", token="fb-token", metadata={"page_id": "page-1"},
    )
    x_id, _ = add_connection(
        owner, provider="x", external_account_id="44", name="Acme Coffee",
        token="x-token", metadata={"user_id": "44", "username": "acme"},
    )
    other_fb_id, _ = add_connection(
        other, provider="facebook", external_account_id="page-2", name="Other Page",
    )
    calls = []

    def fake_publish(connection, token, *, text, link=None, media_url=None):
        calls.append((connection.provider, token, text, link))
        return {
            "external_id": f"{connection.provider}-post-1",
            "url": f"https://social.example/{connection.provider}/1",
            "provider_data": {},
        }

    monkeypatch.setattr(social_providers, "publish_post", fake_publish)
    base = {
        "name": "Winter launch",
        "goal": "Offer",
        "message": "A winter offer for our best customers.",
        "channels": [],
    }

    missing = owner.post(f"{API}/campaigns", json={**base, "connection_ids": [999999]})
    assert missing.status_code == 404
    foreign = owner.post(f"{API}/campaigns", json={**base, "connection_ids": [other_fb_id]})
    assert foreign.status_code == 404
    assert owner.post(f"{API}/campaigns", json=base).status_code == 422

    campaign = owner.post(f"{API}/campaigns", json={**base, "connection_ids": [fb_id]}).json()
    assert [link["channel"] for link in campaign["links"]] == ["facebook"]
    account = campaign["social_accounts"][0]
    assert account["id"] == fb_id
    assert account["publication"]["status"] == "published"
    assert account["publication"]["post_url"] == "https://social.example/facebook/1"
    assert account["publication"]["external_post_id"] == "facebook-post-1"
    assert len(calls) == 1
    provider, token, text, link = calls[0]
    assert (provider, token) == ("facebook", "fb-token")
    assert "Winter launch" in text
    assert campaign["links"][0]["token"] in link

    second = owner.post(
        f"{API}/campaigns",
        json={**base, "name": "Spring launch", "connection_ids": [fb_id, x_id]},
    ).json()
    assert {item["provider"] for item in second["social_accounts"]} == {"facebook", "x"}
    assert all(item["campaign_id"] is None for item in second["social_accounts"])
    assert len(calls) == 3

    # Publishing is idempotent unless forced.
    again = owner.post(f"{API}/campaigns/{campaign['id']}/publish").json()
    assert len(calls) == 3
    assert again["social_accounts"][0]["publication"]["status"] == "published"
    owner.post(f"{API}/campaigns/{campaign['id']}/publish?force=true")
    assert len(calls) == 4
    history = owner.get(f"{API}/campaigns/{campaign['id']}/publications").json()
    assert history["total"] == 2
    assert history["page_size"] == 25
    assert history["items"][0]["content"]
    assert history["items"][0]["external_post_id"] == "facebook-post-1"


def test_campaign_publish_failure_is_recorded_and_can_retry(make_client, monkeypatch):
    owner = make_client("publish-retry@example.com")
    li_id, _ = add_connection(
        owner, provider="linkedin", external_account_id="123",
        name="Acme Coffee Ltd", metadata={"organization_urn": "urn:li:organization:123"},
    )

    def fail(connection, token, *, text, link=None, media_url=None):
        raise ProviderError("LinkedIn rejected this post.")

    monkeypatch.setattr(social_providers, "publish_post", fail)
    campaign = owner.post(f"{API}/campaigns", json={
        "name": "Hiring day", "goal": "Event",
        "message": "Come meet the team this Friday.",
        "channels": [], "connection_ids": [li_id],
    }).json()
    publication = campaign["social_accounts"][0]["publication"]
    assert publication["status"] == "failed"
    assert "rejected" in publication["last_error"]

    monkeypatch.setattr(
        social_providers,
        "publish_post",
        lambda connection, token, *, text, link=None, media_url=None: {
            "external_id": "urn:li:share:1",
            "url": "https://www.linkedin.com/feed/update/urn:li:share:1/",
            "provider_data": {},
        },
    )
    retried = owner.post(f"{API}/campaigns/{campaign['id']}/publish").json()
    publication = retried["social_accounts"][0]["publication"]
    assert publication["status"] == "published"
    assert publication["last_error"] is None
    assert publication["post_url"].endswith("urn:li:share:1/")


def test_campaign_reports_selected_channel_social_results_and_engagement(make_client, monkeypatch):
    owner = make_client("campaign-social@example.com")
    fb_id, org_id = add_connection(
        owner, provider="facebook", external_account_id="page-1",
        name="Acme Coffee Page", metadata={"page_id": "page-1"},
    )
    other_id, _ = add_connection(
        owner, provider="x", external_account_id="44", name="Acme Coffee X",
        metadata={"user_id": "44", "username": "acme"},
    )
    monkeypatch.setattr(
        social_providers,
        "publish_post",
        lambda connection, token, *, text, link=None, media_url=None: {
            "external_id": "page-1_99",
            "url": "https://www.facebook.com/page-1_99",
            "provider_data": {},
        },
    )
    campaign = owner.post(f"{API}/campaigns", json={
        "name": "Winter launch", "goal": "Offer",
        "message": "A winter offer for our best customers.",
        "starts": date.today().isoformat(),
        "channels": [], "connection_ids": [fb_id],
    }).json()

    monkeypatch.setattr(
        social_providers,
        "fetch_post_metrics",
        lambda connection, token, post_id: {
            "likes": 12, "comments": 3, "shares": 2, "impressions": 150,
        },
    )
    with owner.test_session() as db:
        synced = sync_campaign_post_metrics(db, org_id)
        assert synced == {"posts": 1, "updated": 1, "failed": 0}

    with owner.test_session() as db:
        db.add_all([
            ReputationMention(
                organization_id=org_id, connection_id=fb_id, provider="facebook",
                external_id="fb-comment:1", kind="comment",
                author_name="Jane", content="Great coffee and friendly staff!",
                sentiment="positive", sentiment_score=1.0, status="new",
                published_at=datetime.now(timezone.utc),
            ),
            ReputationMention(
                organization_id=org_id, connection_id=other_id, provider="x",
                external_id="x:1", kind="mention",
                author_name="Tom", content="Unrelated channel comment.",
                sentiment="negative", sentiment_score=-1.0, status="new",
                published_at=datetime.now(timezone.utc),
            ),
        ])
        db.commit()

    listed = owner.get(f"{API}/campaigns").json()[0]
    assert listed["id"] == campaign["id"]
    assert listed["social"]["total"] == 1
    assert listed["social"]["positive"] == 1
    assert listed["social"]["negative"] == 0
    assert listed["social"]["latest"][0]["content"] == "Great coffee and friendly staff!"
    assert listed["social"]["engagement"] == {
        "likes": 12, "comments": 3, "shares": 2, "impressions": 150,
    }
    assert listed["social_accounts"][0]["publication"]["metrics"]["likes"] == 12
    assert listed["social_accounts"][0]["publication"]["last_synced_at"] is not None
    assert listed["social_accounts"][0]["publication"]["content"]
    history = owner.get(f"{API}/campaigns/{campaign['id']}/publications?provider=facebook").json()
    assert history["total"] == 1
    assert history["items"][0]["metrics"]["likes"] == 12
    refreshed = owner.post(
        f"{API}/campaigns/{campaign['id']}/publications/{history['items'][0]['id']}/refresh"
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["last_synced_at"] is not None

    # Campaign deletion removes channel selections but keeps reputation history.
    assert owner.delete(f"{API}/campaigns/{campaign['id']}").status_code == 204
    with owner.test_session() as db:
        assert db.query(CampaignSocialAccount).count() == 0
