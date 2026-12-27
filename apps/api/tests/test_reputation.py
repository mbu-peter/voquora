from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient

from app.core.config import settings
from app.integrations import oauth, social_providers
from app.integrations.social_providers import (
    ConnectionDraft,
    ProviderAuthError,
    ProviderError,
)
from app.main import app
from app.models.reputation import OAuthState, ReputationMention, SocialConnection
from app.services.reputation import analyze_sentiment, extract_topics
from app.services.token_crypto import decrypt_token, encrypt_token

API = "/api/v1/reputation"


def configure_providers(monkeypatch):
    monkeypatch.setattr(settings, "META_APP_ID", "meta-app-id")
    monkeypatch.setattr(settings, "META_APP_SECRET", "meta-app-secret")
    monkeypatch.setattr(settings, "X_CLIENT_ID", "x-client-id")
    monkeypatch.setattr(settings, "X_CLIENT_SECRET", "x-client-secret")
    monkeypatch.setattr(settings, "LINKEDIN_CLIENT_ID", "li-client-id")
    monkeypatch.setattr(settings, "LINKEDIN_CLIENT_SECRET", "li-client-secret")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "google-client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "google-client-secret")
    monkeypatch.setattr(settings, "API_PUBLIC_URL", "https://api.voquora.test")
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://app.voquora.test")
    monkeypatch.setattr(settings, "SOCIAL_SYNC_INTERVAL_MINUTES", 15)


def create_campaign(client, name="Winter launch"):
    response = client.post("/api/v1/campaigns", json={
        "name": name,
        "goal": "Offer",
        "message": "A winter offer for our best customers.",
        "channels": ["facebook", "instagram"],
    })
    assert response.status_code == 201, response.text
    return response.json()


def start_oauth(client, provider, campaign_id=None):
    suffix = f"?campaign_id={campaign_id}" if campaign_id else ""
    response = client.get(f"{API}/oauth/{provider}/start{suffix}", follow_redirects=False)
    assert response.status_code == 302, response.text
    location = response.headers["location"]
    query = parse_qs(urlparse(location).query)
    return location, query


def mention(external_id, content, **extra):
    return {
        "external_id": external_id,
        "kind": "mention",
        "author_name": "A Customer",
        "author_handle": "@customer",
        "content": content,
        "url": "https://social.example/post/1",
        "rating": None,
        "published_at": datetime.now(timezone.utc) - timedelta(hours=1),
        "provider_data": {"likes": 2},
        **extra,
    }


class FakeResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self.payload = payload if payload is not None else {}

    def json(self):
        return self.payload


def test_sentiment_is_deterministic_and_understands_negation():
    assert analyze_sentiment("I love Acme Coffee, the best latte in town.")[0] == "positive"
    assert analyze_sentiment("Terrible service and rude staff.")[0] == "negative"
    assert analyze_sentiment("I would not recommend this.")[0] == "negative"
    assert analyze_sentiment("No problems at all")[0] == "positive"
    assert analyze_sentiment("The parcel arrived on Tuesday.")[0] == "neutral"
    topics = extract_topics("Great coffee and friendly staff at the Nairobi cafe")
    assert "coffee" in topics and len(topics) <= 3


def test_oauth_start_requires_configuration_and_builds_secure_redirects(make_client, monkeypatch):
    client = make_client("oauth-start@example.com")
    for name in (
        "META_APP_ID", "META_APP_SECRET", "X_CLIENT_ID", "X_CLIENT_SECRET",
        "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET", "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
    ):
        monkeypatch.setattr(settings, name, None)

    unconfigured = client.get(f"{API}/oauth/meta/start", follow_redirects=False)
    assert unconfigured.status_code == 302
    unconfigured_query = parse_qs(urlparse(unconfigured.headers["location"]).query)
    assert "connect_error" in unconfigured_query
    assert "META_APP_ID" not in unconfigured.headers["location"]

    configure_providers(monkeypatch)
    providers = client.get(f"{API}/providers").json()
    assert providers["automation"]["interval_minutes"] == 15
    meta = next(row for row in providers["providers"] if row["key"] == "meta")
    # Clients only see the social name and key, never server setup details.
    assert set(meta) == {"key", "label"}
    assert "callback_url" not in meta and "scopes" not in meta and "missing_env" not in meta

    campaign = create_campaign(client)
    location, query = start_oauth(client, "meta", campaign["id"])
    assert location.startswith(f"https://www.facebook.com/{settings.META_GRAPH_VERSION}/dialog/oauth?")
    assert query["client_id"] == ["meta-app-id"]
    assert query["redirect_uri"] == ["https://api.voquora.test/api/v1/reputation/oauth/meta/callback"]
    assert query["response_type"] == ["code"]
    assert "pages_show_list" in query["scope"][0]
    assert "pages_manage_posts" in query["scope"][0]
    assert "instagram_content_publish" in query["scope"][0]
    assert query["state"][0]
    with client.test_session() as db:
        state_row = db.query(OAuthState).one()
        assert state_row.provider == "meta"
        assert state_row.campaign_id == campaign["id"]
        assert state_row.state_hash != query["state"][0]

    x_location, x_query = start_oauth(client, "x")
    assert x_location.startswith("https://x.com/i/oauth2/authorize?")
    assert x_query["code_challenge_method"] == ["S256"]
    assert x_query["code_challenge"][0]
    assert "offline.access" in x_query["scope"][0]
    assert "tweet.write" in x_query["scope"][0]
    with client.test_session() as db:
        x_state = db.query(OAuthState).filter_by(provider="x").one()
        assert x_state.code_verifier

    linkedin_location, linkedin_query = start_oauth(client, "linkedin")
    assert linkedin_location.startswith("https://www.linkedin.com/oauth/v2/authorization?")
    assert "w_organization_social" in linkedin_query["scope"][0]

    # X can be configured as a public PKCE client with no client secret.
    monkeypatch.setattr(settings, "X_CLIENT_SECRET", None)
    x_public = client.get(f"{API}/oauth/x/start", follow_redirects=False)
    assert x_public.status_code == 302


def test_meta_oauth_callback_connects_accounts_syncs_and_preserves_workflow(make_client, monkeypatch):
    client = make_client("oauth-meta@example.com")
    configure_providers(monkeypatch)
    campaign = create_campaign(client)
    _, query = start_oauth(client, "meta", campaign["id"])
    state = query["state"][0]

    monkeypatch.setattr(
        oauth,
        "exchange_code",
        lambda provider, code, verifier=None: {
            "access_token": "user-token",
            "refresh_token": None,
            "expires_in": None,
            "scope": "pages_show_list pages_read_engagement",
        },
    )
    drafts = [
        ConnectionDraft(
            provider="facebook",
            external_account_id="page-1",
            name="Acme Coffee Page",
            access_token="page-token",
            scopes="pages_show_list pages_read_engagement",
            metadata={"page_id": "page-1"},
        ),
        ConnectionDraft(
            provider="instagram",
            external_account_id="ig-1",
            name="@acmecoffee",
            handle="@acmecoffee",
            access_token="page-token",
            scopes="instagram_basic",
            metadata={"page_id": "page-1", "instagram_user_id": "ig-1"},
        ),
    ]
    monkeypatch.setattr(social_providers, "discover_connections", lambda provider, payload: drafts)
    calls = []

    def fake_fetch(connection, access_token):
        calls.append((connection.provider, access_token))
        if connection.provider == "facebook":
            return [
                mention(
                    "fb-review:1",
                    "Terrible service and rude staff at the counter.",
                    kind="review",
                    rating=1,
                    author_name="Unhappy Customer",
                ),
                mention("fb-comment:1", "Great latte and very friendly baristas.", kind="comment"),
            ]
        return [mention("ig-comment:1", "Loved the new seasonal menu, thank you!", kind="comment")]

    monkeypatch.setattr(social_providers, "fetch_mentions", fake_fetch)

    callback = client.get(
        f"{API}/oauth/meta/callback?code=auth-code&state={state}",
        follow_redirects=False,
    )
    assert callback.status_code == 302
    location = callback.headers["location"]
    assert location.startswith("https://app.voquora.test/reputation?")
    params = parse_qs(urlparse(location).query)
    assert params["connected"] == ["2"]
    assert params["added"] == ["3"]
    assert params["provider"] == ["meta"]
    assert calls == [("facebook", "page-token"), ("instagram", "page-token")]

    listed = client.get(f"{API}/connections").json()
    assert listed["automation"]["interval_minutes"] == 15
    assert len(listed["items"]) == 2
    assert {item["provider"] for item in listed["items"]} == {"facebook", "instagram"}
    assert all(item["status"] == "active" for item in listed["items"])
    assert all(item["last_synced_at"] is not None for item in listed["items"])
    assert all(item["campaign_id"] == campaign["id"] for item in listed["items"])
    assert "access_token" not in listed["items"][0]
    assert "refresh_token" not in listed["items"][0]

    with client.test_session() as db:
        rows = db.query(SocialConnection).order_by(SocialConnection.id).all()
        assert all(row.access_token.startswith("enc:v1:") for row in rows)
        assert decrypt_token(rows[0].access_token) == "page-token"

    mentions = client.get(f"{API}/mentions").json()
    assert mentions["total"] == 3
    negative = next(row for row in mentions["items"] if row["external_id"] == "fb-review:1")
    assert negative["sentiment"] == "negative"
    assert negative["provider"] == "facebook"
    assert negative["connection_id"] is not None
    assert negative["campaign_id"] == campaign["id"]
    assert negative["author_name"] == "Unhappy Customer"
    assert all(row["sentiment"] != "negative" for row in mentions["items"] if row["id"] != negative["id"])

    notes = client.get("/api/v1/notifications").json()["items"]
    assert [note["kind"] for note in notes].count("reputation.negative") == 1
    assert "Facebook" in notes[0]["title"]

    summary = client.get(f"{API}/summary").json()
    assert summary["total"] == 3
    assert summary["negative"] == 1
    assert summary["positive"] == 2
    assert summary["sources"] == 2
    assert summary["active_connections"] == 2
    assert summary["needs_reconnect"] == 0
    assert summary["last_synced_at"] is not None

    actioned = client.patch(f"{API}/mentions/{negative['id']}", json={"status": "actioned"})
    assert actioned.status_code == 200
    assert actioned.json()["status"] == "actioned"

    facebook_id = next(item["id"] for item in listed["items"] if item["provider"] == "facebook")

    def fake_fetch_second(connection, access_token):
        if connection.provider == "facebook":
            return [
                mention(
                    "fb-review:1",
                    "Terrible service and rude staff at the counter.",
                    kind="review",
                    rating=1,
                    author_name="Unhappy Customer",
                ),
                mention("fb-comment:2", "The parcel arrived on Tuesday.", kind="comment"),
            ]
        return [mention("ig-comment:1", "Loved the new seasonal menu, thank you!", kind="comment")]

    monkeypatch.setattr(social_providers, "fetch_mentions", fake_fetch_second)
    resynced = client.post(f"{API}/connections/{facebook_id}/sync")
    assert resynced.status_code == 200, resynced.text
    assert resynced.json()["added"] == 1
    assert resynced.json()["updated"] == 1
    preserved = next(
        row for row in client.get(f"{API}/mentions").json()["items"]
        if row["external_id"] == "fb-review:1"
    )
    assert preserved["status"] == "actioned"
    assert client.get(f"{API}/mentions").json()["total"] == 4

    # Pausing a connection excludes it from sync-all.
    paused = client.patch(f"{API}/connections/{facebook_id}", json={"is_active": False})
    assert paused.json()["status"] == "paused"
    sync_all = client.post(f"{API}/connections/sync")
    assert sync_all.status_code == 200
    assert sync_all.json()["connections"] == 1
    assert sync_all.json()["synced"] == 1

    # State is single-use and provider errors redirect back safely.
    replay = client.get(
        f"{API}/oauth/meta/callback?code=auth-code&state={state}",
        follow_redirects=False,
    )
    assert replay.status_code == 302
    replay_params = parse_qs(urlparse(replay.headers["location"]).query)
    assert "connect_error" in replay_params
    cancelled = client.get(
        f"{API}/oauth/meta/callback?error=access_denied&state=anything",
        follow_redirects=False,
    )
    assert parse_qs(urlparse(cancelled.headers["location"]).query)["connect_error"] == [
        "Connection was cancelled."
    ]


def test_connection_failure_marks_reconnect_and_tenant_isolation(make_client, monkeypatch):
    owner, other = make_client("oauth-owner@example.com"), make_client("oauth-other@example.com")
    configure_providers(monkeypatch)
    _, query = start_oauth(owner, "x")
    monkeypatch.setattr(
        oauth,
        "exchange_code",
        lambda provider, code, verifier=None: {
            "access_token": "x-token",
            "refresh_token": "x-refresh",
            "expires_in": 7200,
            "scope": "tweet.read users.read offline.access",
        },
    )
    monkeypatch.setattr(
        social_providers,
        "discover_connections",
        lambda provider, payload: [
            ConnectionDraft(
                provider="x",
                external_account_id="44",
                name="Acme Coffee",
                handle="@acme",
                access_token="x-token",
                refresh_token="x-refresh",
                token_expires_at=datetime.now(timezone.utc) + timedelta(hours=2),
                scopes="tweet.read users.read offline.access",
                metadata={"user_id": "44"},
            )
        ],
    )
    monkeypatch.setattr(
        social_providers,
        "fetch_mentions",
        lambda connection, token: [mention("x:1", "Great service and friendly staff.")],
    )
    callback = owner.get(f"{API}/oauth/x/callback?code=c&state={query['state'][0]}", follow_redirects=False)
    assert callback.status_code == 302
    connection = owner.get(f"{API}/connections").json()["items"][0]
    assert connection["provider"] == "x"
    assert connection["handle"] == "@acme"

    foreign_campaign = create_campaign(other, "Foreign")
    assert owner.patch(
        f"{API}/connections/{connection['id']}",
        json={"campaign_id": foreign_campaign["id"]},
    ).status_code == 404

    def fail(connection, token):
        raise ProviderAuthError("X authorization expired or was revoked. Reconnect this account.")

    monkeypatch.setattr(social_providers, "fetch_mentions", fail)
    failed = owner.post(f"{API}/connections/{connection['id']}/sync")
    assert failed.status_code == 502
    assert "Reconnect" in failed.json()["detail"]
    refreshed = owner.get(f"{API}/connections").json()["items"][0]
    assert refreshed["needs_reconnect"] is True
    assert refreshed["status"] == "reconnect"
    assert "expired" in refreshed["last_error"]
    blocked = owner.post(f"{API}/connections/{connection['id']}/sync")
    assert blocked.status_code == 409
    owner.patch(f"{API}/connections/{connection['id']}", json={"is_active": False})
    resume = owner.patch(f"{API}/connections/{connection['id']}", json={"is_active": True})
    assert resume.status_code == 409
    assert "Reconnect" in resume.json()["detail"]

    assert other.get(f"{API}/connections").json()["items"] == []
    assert other.patch(f"{API}/connections/{connection['id']}", json={"is_active": False}).status_code == 404
    assert other.post(f"{API}/connections/{connection['id']}/sync").status_code == 404
    assert other.delete(f"{API}/connections/{connection['id']}").status_code == 404
    assert other.get(f"{API}/mentions").json()["total"] == 0

    removed = owner.delete(f"{API}/connections/{connection['id']}")
    assert removed.status_code == 200
    assert owner.get(f"{API}/connections").json()["items"] == []
    kept = owner.get(f"{API}/mentions").json()
    assert kept["total"] == 1
    assert kept["items"][0]["connection_id"] is None


def test_expired_token_is_refreshed_before_sync(make_client, monkeypatch):
    client = make_client("oauth-refresh@example.com")
    configure_providers(monkeypatch)
    org_id = client.get("/api/v1/workspace").json()["id"]
    with client.test_session() as db:
        connection = SocialConnection(
            organization_id=org_id,
            provider="google",
            external_account_id="123:456",
            name="Acme Downtown",
            access_token=encrypt_token("stale-token"),
            refresh_token=encrypt_token("refresh-token"),
            token_expires_at=datetime.now(timezone.utc) - timedelta(minutes=5),
            provider_metadata={"account_id": "123", "location_id": "456"},
            is_active=True,
        )
        db.add(connection)
        db.commit()
        db.refresh(connection)
        connection_id = connection.id

    captured = {}

    def fake_refresh(provider, refresh_token):
        captured["refresh"] = (provider, refresh_token)
        return {"access_token": "fresh-token", "expires_in": 3600, "refresh_token": "new-refresh"}

    def fake_fetch(connection, token):
        captured["token"] = token
        return [mention("google:1", "Wonderful team and quick service.", kind="review", rating=5)]

    monkeypatch.setattr(oauth, "refresh_access_token", fake_refresh)
    monkeypatch.setattr(social_providers, "fetch_mentions", fake_fetch)
    result = client.post(f"{API}/connections/{connection_id}/sync")
    assert result.status_code == 200, result.text
    assert captured == {
        "refresh": ("google", "refresh-token"),
        "token": "fresh-token",
    }
    with client.test_session() as db:
        stored = db.query(SocialConnection).filter_by(id=connection_id).one()
        assert decrypt_token(stored.access_token) == "fresh-token"
        assert decrypt_token(stored.refresh_token) == "new-refresh"
        assert stored.token_expires_at is not None
        assert stored.last_error is None


def test_manual_import_and_bluesky_endpoints_are_removed(make_client):
    client = make_client("no-manual@example.com")
    assert client.post(f"{API}/mentions", json={"content": "Typed by hand"}).status_code == 405
    assert client.post(f"{API}/import", json={"items": [{"content": "Imported"}]}).status_code == 404
    assert client.get(f"{API}/sources").status_code == 404
    assert client.post(
        f"{API}/sources",
        json={"provider": "bluesky", "name": "Brand", "query": "acme"},
    ).status_code == 404
    assert client.get(f"{API}/oauth/meta/callback?code=x&state=bad", follow_redirects=False).status_code == 302


def test_reputation_endpoints_require_authentication():
    anonymous = TestClient(app)
    assert anonymous.get(f"{API}/mentions").status_code == 401
    assert anonymous.get(f"{API}/connections").status_code == 401
    assert anonymous.get(f"{API}/providers").status_code == 401
    assert anonymous.get(f"{API}/summary").status_code == 401
    assert anonymous.get(f"{API}/oauth/meta/start", follow_redirects=False).status_code == 401


# ---------------------------------------------------------------------------
# Provider adapter tests (network calls are faked)
# ---------------------------------------------------------------------------


def fake_get_factory(routes):
    captured = []

    class FakeHttp:
        @staticmethod
        def get(url, params=None, headers=None, timeout=None):
            captured.append({"url": url, "params": params or {}, "headers": headers or {}})
            for marker, handler in routes:
                if marker in url:
                    result = handler(params or {}) if callable(handler) else handler
                    if isinstance(result, FakeResponse):
                        return result
                    return FakeResponse(200, result)
            return FakeResponse(404, {"error": {"message": f"unexpected url {url}"}})

    return FakeHttp, captured


def test_meta_adapter_discovers_pages_instagram_and_normalizes_customer_content(monkeypatch):
    routes = [
        ("/me/accounts", {"data": [{
            "id": "page-1",
            "name": "Acme Coffee",
            "access_token": "page-token",
            "instagram_business_account": {"id": "ig-1", "username": "acmecoffee", "name": "Acme Coffee IG"},
        }]}),
        ("/page-1/feed", {"data": [{
            "id": "post-1",
            "message": "New roast",
            "permalink_url": "https://facebook.com/page-1/posts/post-1",
            "comments": {"data": [
                {
                    "id": "c-1",
                    "message": "Best coffee in town!",
                    "created_time": "2026-12-18T10:00:00+0000",
                    "from": {"id": "user-7", "name": "Jane Customer"},
                    "permalink_url": "https://facebook.com/permalink/c-1",
                    "like_count": 3,
                },
                {
                    "id": "c-2",
                    "message": "Thanks for visiting!",
                    "created_time": "2026-12-18T10:05:00+0000",
                    "from": {"id": "page-1", "name": "Acme Coffee"},
                },
            ]},
        }]}),
        ("/page-1/tagged", {"data": [{
            "id": "tag-1",
            "message": "Met @AcmeCoffee today, great service.",
            "created_time": "2026-12-18T11:00:00+0000",
            "permalink_url": "https://facebook.com/page-1/posts/tag-1",
            "from": {"id": "user-8", "name": "Tom"},
        }]}),
        ("/page-1/ratings", {"data": [{
            "reviewer": {"id": "user-9", "name": "Ann"},
            "rating": 2,
            "review_text": "Slow service and cold drink.",
            "created_time": "2026-12-18T12:00:00+0000",
            "recommendation_type": "not_recommended",
        }]}),
        ("/ig-1/media", {"data": [{
            "id": "media-1",
            "caption": "Seasonal menu",
            "permalink": "https://instagram.com/p/media-1",
            "comments": {"data": [
                {
                    "id": "igc-1",
                    "text": "Loved the new menu, thank you!",
                    "timestamp": "2026-12-18T09:00:00+0000",
                    "username": "happy.customer",
                    "like_count": 2,
                },
                {
                    "id": "igc-2",
                    "text": "Thanks for visiting!",
                    "timestamp": "2026-12-18T09:05:00+0000",
                    "username": "acmecoffee",
                },
            ]},
        }]}),
        ("/ig-1/tags", {"data": [{
            "id": "tag-media-1",
            "caption": "Coffee with @acmecoffee",
            "permalink": "https://instagram.com/p/tag-media-1",
            "timestamp": "2026-12-18T13:00:00+0000",
            "username": "fan.account",
        }]}),
    ]
    fake_http, captured = fake_get_factory(routes)
    monkeypatch.setattr(social_providers, "requests", fake_http)

    drafts = social_providers.discover_connections("meta", {
        "access_token": "user-token",
        "scope": "pages_show_list instagram_basic",
    })
    assert [(draft.provider, draft.external_account_id) for draft in drafts] == [
        ("facebook", "page-1"),
        ("instagram", "ig-1"),
    ]
    assert drafts[0].access_token == "page-token"
    assert drafts[1].metadata == {"page_id": "page-1", "instagram_user_id": "ig-1"}
    assert drafts[1].handle == "@acmecoffee"

    facebook = ConnectionDraft(
        provider="facebook", external_account_id="page-1", name="Acme Coffee",
        access_token="page-token", metadata={"page_id": "page-1"},
    )
    facebook_rows = social_providers.fetch_mentions(facebook, "page-token")
    by_id = {row["external_id"]: row for row in facebook_rows}
    review_keys = [key for key in by_id if key.startswith("fb-review:")]
    assert len(review_keys) == 1
    assert set(by_id) == {"fb-comment:c-1", "fb-tag:tag-1", review_keys[0]}
    comment = by_id["fb-comment:c-1"]
    assert comment["kind"] == "comment"
    assert comment["author_name"] == "Jane Customer"
    assert comment["content"] == "Best coffee in town!"
    assert comment["url"] == "https://facebook.com/permalink/c-1"
    assert comment["published_at"].tzinfo is not None
    assert "c-2" not in " ".join(by_id)
    assert by_id["fb-tag:tag-1"]["kind"] == "mention"
    review = next(row for row in facebook_rows if row["kind"] == "review")
    assert review["rating"] == 2
    assert review["external_id"].startswith("fb-review:")

    instagram = ConnectionDraft(
        provider="instagram", external_account_id="ig-1", name="@acmecoffee",
        handle="@acmecoffee", access_token="page-token",
        metadata={"page_id": "page-1", "instagram_user_id": "ig-1"},
    )
    ig_rows = social_providers.fetch_mentions(instagram, "page-token")
    ig_by_id = {row["external_id"]: row for row in ig_rows}
    assert set(ig_by_id) == {"ig-comment:igc-1", "ig-tag:tag-media-1"}
    assert ig_by_id["ig-comment:igc-1"]["author_handle"] == "@happy.customer"
    assert ig_by_id["ig-tag:tag-media-1"]["kind"] == "mention"
    assert any(call["url"].endswith("/page-1/ratings") for call in captured)


def test_x_adapter_discovers_user_and_fetches_mentions_with_auth_error(monkeypatch):
    routes = [
        ("/users/me", {"data": {"id": "44", "name": "Acme Coffee", "username": "acme"}}),
        ("/users/44/mentions", {
            "data": [
                {
                    "id": "100",
                    "author_id": "77",
                    "text": "@acme Great coffee, friendly staff!",
                    "created_at": "2026-12-18T10:00:00.000Z",
                    "public_metrics": {"like_count": 5, "reply_count": 1, "retweet_count": 2, "quote_count": 0},
                    "conversation_id": "99",
                    "lang": "en",
                },
                {
                    "id": "101",
                    "author_id": "44",
                    "text": "Our own reply should not appear as a customer mention.",
                    "created_at": "2026-12-18T10:01:00.000Z",
                },
            ],
            "includes": {"users": [{"id": "77", "username": "jane", "name": "Jane"}]},
        }),
    ]
    fake_http, captured = fake_get_factory(routes)
    monkeypatch.setattr(social_providers, "requests", fake_http)

    drafts = social_providers.discover_connections("x", {
        "access_token": "x-token", "refresh_token": "x-refresh", "expires_in": 7200,
        "scope": "tweet.read users.read offline.access",
    })
    assert len(drafts) == 1
    assert drafts[0].external_account_id == "44"
    assert drafts[0].handle == "@acme"
    assert drafts[0].refresh_token == "x-refresh"
    assert drafts[0].token_expires_at is not None
    connection = ConnectionDraft(
        provider="x", external_account_id="44", name="Acme Coffee", handle="@acme",
        metadata={"user_id": "44", "username": "acme"},
    )
    rows = social_providers.fetch_mentions(connection, "x-token")
    assert len(rows) == 1
    row = rows[0]
    assert row["external_id"] == "x:100"
    assert row["author_name"] == "Jane"
    assert row["author_handle"] == "@jane"
    assert row["url"] == "https://x.com/jane/status/100"
    assert row["provider_data"]["likes"] == 5
    assert captured[-1]["headers"]["Authorization"] == "Bearer x-token"

    monkeypatch.setattr(
        social_providers,
        "requests",
        type("AuthFail", (), {"get": staticmethod(
            lambda *a, **k: FakeResponse(401, {"error": {"message": "Unauthorized"}})
        )}),
    )
    try:
        social_providers.fetch_mentions(connection, "expired")
        raise AssertionError("expected auth failure")
    except ProviderAuthError as exc:
        assert "Reconnect" in str(exc)


def test_linkedin_adapter_discovers_organizations_and_fetches_post_comments(monkeypatch):
    routes = [
        ("/organizationAcls", {"elements": [{
            "role": "ADMINISTRATOR",
            "organization": {"id": 123, "localizedName": "Acme Coffee Ltd", "vanityName": "acme-coffee"},
        }]}),
        ("/ugcPosts", {"elements": [{
            "id": "urn:li:share:999",
            "created": {"time": 1766000000000},
        }]}),
        ("/socialActions/", {"elements": [{
            "$URN": "urn:li:comment:(share:999,1)",
            "actor": "urn:li:person:abc",
            "message": {"text": "Fantastic customer care from the team."},
            "created": {"time": 1766003600000},
        }]}),
    ]
    fake_http, captured = fake_get_factory(routes)
    monkeypatch.setattr(social_providers, "requests", fake_http)

    drafts = social_providers.discover_connections("linkedin", {"access_token": "li-token", "expires_in": 3600})
    assert len(drafts) == 1
    assert drafts[0].external_account_id == "123"
    assert drafts[0].metadata["organization_urn"] == "urn:li:organization:123"
    assert drafts[0].handle == "@acme-coffee"
    connection = ConnectionDraft(
        provider="linkedin", external_account_id="123", name="Acme Coffee Ltd",
        metadata={"organization_urn": "urn:li:organization:123", "organization_id": "123"},
    )
    rows = social_providers.fetch_mentions(connection, "li-token")
    assert len(rows) == 1
    row = rows[0]
    assert row["external_id"] == "li-comment:urn:li:comment:(share:999,1)"
    assert row["kind"] == "comment"
    assert row["content"] == "Fantastic customer care from the team."
    assert row["url"] == "https://www.linkedin.com/feed/update/urn:li:share:999/"
    assert row["published_at"].tzinfo is not None
    assert row["provider_data"]["actor"] == "urn:li:person:abc"
    assert any("/socialActions/" in call["url"] for call in captured)


def test_google_business_adapter_discovers_locations_and_reviews(monkeypatch):
    routes = [
        ("mybusinessaccountmanagement.googleapis.com/v1/accounts", {"accounts": [{"name": "accounts/123", "accountName": "Acme Group"}]}),
        ("mybusinessbusinessinformation.googleapis.com/v1/accounts/123/locations", {"locations": [{"name": "locations/456", "title": "Acme Downtown"}]}),
        ("mybusiness.googleapis.com/v4/accounts/123/locations/456/reviews", {"reviews": [{
            "reviewId": "rev-1",
            "name": "accounts/123/locations/456/reviews/rev-1",
            "reviewer": {"displayName": "Jane Customer"},
            "starRating": "ONE",
            "comment": "Slow service and a cold drink.",
            "createTime": "2026-12-18T10:00:00Z",
            "updateTime": "2026-12-18T10:00:00Z",
            "reviewReply": {"comment": "Sorry!"},
        }, {
            "reviewId": "rev-2",
            "reviewer": {"displayName": "Tom"},
            "starRating": "FIVE",
            "comment": "",
            "createTime": "2026-12-18T11:00:00Z",
        }]}),
    ]
    fake_http, captured = fake_get_factory(routes)
    monkeypatch.setattr(social_providers, "requests", fake_http)

    drafts = social_providers.discover_connections("google", {
        "access_token": "g-token", "refresh_token": "g-refresh", "expires_in": 3600,
        "scope": "https://www.googleapis.com/auth/business.manage",
    })
    assert len(drafts) == 1
    assert drafts[0].provider == "google"
    assert drafts[0].external_account_id == "123:456"
    assert drafts[0].name == "Acme Downtown"
    assert drafts[0].metadata["account_id"] == "123"
    assert drafts[0].metadata["location_id"] == "456"
    connection = ConnectionDraft(
        provider="google", external_account_id="123:456", name="Acme Downtown",
        metadata={"account_id": "123", "location_id": "456"},
    )
    rows = social_providers.fetch_mentions(connection, "g-token")
    assert len(rows) == 2
    first, second = rows
    assert first["external_id"] == "google:456:rev-1"
    assert first["kind"] == "review"
    assert first["rating"] == 1
    assert first["author_name"] == "Jane Customer"
    assert first["content"] == "Slow service and a cold drink."
    assert first["provider_data"]["has_reply"] is True
    assert second["rating"] == 5
    assert second["content"] == "5-star Google review with no comment"
    assert any("/accounts/123/locations/456/reviews" in call["url"] for call in captured)
    assert captured[-1]["headers"]["Authorization"] == "Bearer g-token"


def test_publish_adapters_send_posts_to_provider_apis(monkeypatch):
    calls = []

    class FakeHttp:
        @staticmethod
        def post(url, json=None, headers=None, timeout=None):
            calls.append({"method": "post", "url": url, "json": json or {}, "headers": headers or {}})
            if url.endswith("/page-1/feed"):
                return FakeResponse(200, {"id": "page-1_99"})
            if url.endswith("/ig-1/media"):
                return FakeResponse(200, {"id": "creation-1"})
            if url.endswith("/ig-1/media_publish"):
                return FakeResponse(200, {"id": "media-1"})
            if url.endswith("/tweets"):
                return FakeResponse(201, {"data": {"id": "555"}})
            if url.endswith("/ugcPosts"):
                return FakeResponse(201, {"id": "urn:li:share:123"})
            if url.endswith("/localPosts"):
                return FakeResponse(200, {"name": "accounts/123/locations/456/localPosts/789"})
            return FakeResponse(404, {"error": {"message": f"unexpected {url}"}})

        @staticmethod
        def get(url, params=None, headers=None, timeout=None):
            calls.append({"method": "get", "url": url, "params": params or {}, "headers": headers or {}})
            if url.endswith("/creation-1"):
                return FakeResponse(200, {"status_code": "FINISHED"})
            if "/media-1" in url:
                return FakeResponse(200, {"permalink": "https://instagram.com/p/media-1"})
            if "/tweets/555" in url:
                return FakeResponse(200, {"data": {"public_metrics": {
                    "like_count": 7, "reply_count": 2, "retweet_count": 3, "quote_count": 1,
                    "impression_count": 100,
                }}})
            return FakeResponse(404, {"error": {"message": f"unexpected {url}"}})

    monkeypatch.setattr(social_providers, "requests", FakeHttp)
    facebook = SimpleNamespace(
        provider="facebook", external_account_id="page-1",
        provider_metadata={"page_id": "page-1"},
    )
    result = social_providers.publish_post(
        facebook, "fb-token", text="Launch day", link="https://app.voquora.test/c/token"
    )
    assert result["external_id"] == "page-1_99"
    assert result["url"] == "https://www.facebook.com/page-1_99"
    feed_call = next(call for call in calls if call["url"].endswith("/page-1/feed"))
    assert feed_call["json"] == {
        "message": "Launch day", "link": "https://app.voquora.test/c/token",
    }
    assert feed_call["headers"]["Authorization"] == "Bearer fb-token"

    instagram = SimpleNamespace(
        provider="instagram", external_account_id="ig-1",
        provider_metadata={"instagram_user_id": "ig-1"},
    )
    try:
        social_providers.publish_post(instagram, "ig-token", text="Launch")
        raise AssertionError("expected Instagram to require an image")
    except ProviderError as exc:
        assert "image URL" in str(exc)
    ig_result = social_providers.publish_post(
        instagram, "ig-token", text="Launch", media_url="https://cdn.example/poster.png"
    )
    assert ig_result["external_id"] == "media-1"
    assert ig_result["url"] == "https://instagram.com/p/media-1"

    x = SimpleNamespace(
        provider="x", external_account_id="44",
        provider_metadata={"user_id": "44", "username": "acme"},
    )
    long_text = "A" * 300 + " https://app.voquora.test/c/token"
    tweet = social_providers.publish_post(
        x, "x-token", text=long_text, link="https://app.voquora.test/c/token"
    )
    assert tweet["external_id"] == "555"
    assert tweet["url"] == "https://x.com/acme/status/555"
    tweet_call = next(call for call in calls if call["url"].endswith("/tweets"))
    assert len(tweet_call["json"]["text"]) <= 280
    assert "https://app.voquora.test/c/token" in tweet_call["json"]["text"]
    x_metrics = social_providers.fetch_post_metrics(x, "x-token", "555")
    assert x_metrics == {"likes": 7, "comments": 2, "shares": 4, "impressions": 100}

    linkedin = SimpleNamespace(
        provider="linkedin", external_account_id="123",
        provider_metadata={"organization_urn": "urn:li:organization:123"},
    )
    li_result = social_providers.publish_post(
        linkedin, "li-token", text="Launch day", link="https://app.voquora.test/c/token"
    )
    assert li_result["external_id"] == "urn:li:share:123"
    li_call = next(call for call in calls if call["url"].endswith("/ugcPosts"))
    assert li_call["json"]["author"] == "urn:li:organization:123"
    share = li_call["json"]["specificContent"]["com.linkedin.ugc.ShareContent"]
    assert share["shareMediaCategory"] == "ARTICLE"
    assert share["media"][0]["originalUrl"] == "https://app.voquora.test/c/token"

    google = SimpleNamespace(
        provider="google", external_account_id="123:456",
        provider_metadata={"account_id": "123", "location_id": "456"},
    )
    google_result = social_providers.publish_post(
        google, "g-token", text="Launch day", link="https://app.voquora.test/c/token"
    )
    assert google_result["external_id"] == "accounts/123/locations/456/localPosts/789"
    google_call = next(call for call in calls if call["url"].endswith("/localPosts"))
    assert google_call["json"]["summary"] == "Launch day"
    assert google_call["json"]["callToAction"]["url"] == "https://app.voquora.test/c/token"
