import base64
import hashlib
import hmac
import json

import pytest

from app.core.config import settings
from app.integrations import oauth
from app.integrations.social_providers import ConnectionDraft
from app.models.meta import ChannelSnapshot
from app.models.reputation import ReputationMention, SocialConnection
from app.services import meta as meta_service
from app.services.social_connections import upsert_connection

API = "/api/v1"
SECRET = "meta-app-secret"


class Fake:
    def __init__(self, payload, status=200):
        self.payload, self.status_code = payload, status

    def json(self):
        return self.payload


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    for name, value in {"META_APP_ID": "123", "META_APP_SECRET": SECRET, "META_WEBHOOK_VERIFY_TOKEN": "verify-me", "API_PUBLIC_URL": "https://api.voquora.test"}.items():
        monkeypatch.setattr(settings, name, value)


@pytest.fixture
def graph(monkeypatch):
    """Route every outgoing Meta request to a fake, and record what was called."""
    calls, routes = [], {}

    def respond(method):
        def handler(url, **kwargs):
            calls.append((method, url, kwargs))
            for fragment, payload in routes.items():
                if fragment in url:
                    return payload if isinstance(payload, Fake) else Fake(payload)
            return Fake({"error": {"message": f"unrouted {url}"}}, 404)
        return handler

    import requests
    monkeypatch.setattr(requests, "get", respond("GET"))
    monkeypatch.setattr(requests, "post", respond("POST"))
    return type("Graph", (), {"routes": routes, "calls": calls})


def db_and_org(client):
    from app.db.database import get_db
    from app.main import app
    return next(app.dependency_overrides[get_db]()), client.get(f"{API}/workspace").json()["id"]


def add_connection(db, org, provider="facebook", account="555", **meta):
    draft = ConnectionDraft(provider=provider, external_account_id=account, name="Clinic Page", access_token="page-token", scopes=None, metadata={"page_id": account, **meta})
    item = upsert_connection(db, organization_id=org, draft=draft, created_by_user_id=None, campaign_id=None)
    db.commit()
    return item


def test_version_and_optional_scopes(monkeypatch):
    assert settings.META_GRAPH_VERSION.startswith("v")
    assert oauth.feature_scopes() == ()
    monkeypatch.setattr(settings, "META_FEATURES", "engage, nonsense")
    assert oauth.feature_scopes() == ("pages_manage_engagement",)
    assert settings.META_GRAPH_VERSION in oauth.OAUTH_PROVIDERS["meta"].authorize_url


def test_health_reports_missing_permissions_and_dead_tokens(make_client, graph):
    client = make_client("a@example.com")
    db, org = db_and_org(client)
    item = add_connection(db, org)
    graph.routes["debug_token"] = {"data": {"is_valid": True, "scopes": ["pages_show_list", "pages_read_engagement"], "expires_at": 0, "data_access_expires_at": 1893456000, "user_id": "9001"}}

    response = client.post(f"{API}/channels/{item.id}/check")
    assert response.status_code == 200, response.text
    health = response.json()
    assert health["valid"] is True and health["verified"] is True and health["expires_at"] is None
    assert "pages_manage_posts" in health["missing"] and "pages_show_list" not in health["missing"]
    db.refresh(item)
    assert item.provider_metadata["meta_user_id"] == "9001"

    graph.routes["debug_token"] = {"data": {"is_valid": False, "scopes": []}}
    assert client.post(f"{API}/channels/{item.id}/check").json()["valid"] is False
    db.refresh(item)
    assert item.needs_reconnect is True


def test_stats_snapshot_and_growth(make_client, graph):
    from datetime import date, timedelta
    client = make_client("a@example.com")
    db, org = db_and_org(client)
    item = add_connection(db, org)
    graph.routes["/555/posts"] = {"data": [
        {"created_time": "2999-01-01T00:00:00+0000", "reactions": {"summary": {"total_count": 40}}, "comments": {"summary": {"total_count": 6}}, "shares": {"count": 4}},
        {"created_time": "2001-01-01T00:00:00+0000", "reactions": {"summary": {"total_count": 999}}, "comments": {"summary": {"total_count": 999}}}]}
    graph.routes["/555"] = {"followers_count": 1200, "fan_count": 1100}
    db.add(ChannelSnapshot(organization_id=org, connection_id=item.id, day=date.today() - timedelta(days=20), followers=1000))
    db.commit()

    from app.services.social_connections import ensure_fresh_token
    meta_service.snapshot_account(db, item, ensure_fresh_token(db, item))
    meta_service.snapshot_account(db, item, "page-token")
    db.commit()
    assert db.query(ChannelSnapshot).filter_by(connection_id=item.id).count() == 2

    row = client.get(f"{API}/channels/stats").json()["connections"][0]
    assert (row["followers"], row["followers_change_30d"], row["engagement_30d"], row["posts_30d"]) == (1200, 200, 50, 1)
    assert row["engagement_rate"] == 4.17


def test_stats_are_workspace_scoped(make_client, graph):
    mine, other = make_client("a@example.com"), make_client("b@example.com")
    db, org = db_and_org(mine)
    item = add_connection(db, org)
    assert other.get(f"{API}/channels/stats").json()["connections"] == []
    assert other.post(f"{API}/channels/{item.id}/check").status_code == 404


def sign(body: bytes) -> str:
    return "sha256=" + hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()


def test_webhook_verification_and_signed_events(make_client, monkeypatch):
    import app.api.v1.meta as meta_api
    client = make_client("a@example.com")
    db, org = db_and_org(client)
    item = add_connection(db, org, account="777")
    good = {"hub.mode": "subscribe", "hub.verify_token": "verify-me", "hub.challenge": "4242"}
    assert client.get(f"{API}/meta/webhook", params=good).text == "4242"
    assert client.get(f"{API}/meta/webhook", params={**good, "hub.verify_token": "nope"}).status_code == 403

    seen = []
    monkeypatch.setattr(meta_api, "run_background_sync", seen.append)
    body = json.dumps({"object": "page", "entry": [{"id": "777", "changes": []}, {"id": "no-such-page"}]}).encode()
    assert client.post(f"{API}/meta/webhook", content=body, headers={"X-Hub-Signature-256": "sha256=bad"}).status_code == 403
    assert client.post(f"{API}/meta/webhook", content=body).status_code == 403
    assert client.post(f"{API}/meta/webhook", content=body, headers={"X-Hub-Signature-256": sign(body)}).text == "EVENT_RECEIVED"
    assert seen == [item.id]


def signed_request(payload: dict, secret=SECRET) -> str:
    encode = lambda raw: base64.urlsafe_b64encode(raw).decode().rstrip("=")
    body = encode(json.dumps(payload).encode())
    return encode(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest()) + "." + body


def test_deauthorize_and_data_deletion(make_client, graph):
    client = make_client("a@example.com")
    db, org = db_and_org(client)
    item = add_connection(db, org, meta_user_id="9001")
    graph.routes["revoke"] = {"success": True}

    assert client.post(f"{API}/meta/deauthorize", data={"signed_request": signed_request({"user_id": "9001"}, "wrong")}).status_code == 400
    assert client.post(f"{API}/meta/deauthorize", data={"signed_request": signed_request({"user_id": "9001"})}).json() == {"success": True}
    db.refresh(item)
    assert (item.is_active, item.needs_reconnect, item.access_token) == (False, True, None)

    result = client.post(f"{API}/meta/data-deletion", data={"signed_request": signed_request({"user_id": "9001"})}).json()
    assert result["url"].endswith(result["confirmation_code"])
    assert client.get(f"{API}/meta/data-deletion/{result['confirmation_code']}").json()["status"] == "completed"
    assert db.query(SocialConnection).filter_by(id=item.id).count() == 0
    assert client.get(f"{API}/meta/data-deletion/unknown").status_code == 404


def make_comment(db, org, connection, kind="comment", provider="facebook", external_id="fb-comment:c1_99"):
    from datetime import datetime, timezone
    mention = ReputationMention(organization_id=org, connection_id=connection.id, provider=provider, external_id=external_id, kind=kind, content="Is it open Sunday?", published_at=datetime.now(timezone.utc))
    db.add(mention)
    db.commit()
    return mention


def test_replying_to_a_comment(make_client, graph):
    client = make_client("a@example.com")
    other = make_client("b@example.com")
    db, org = db_and_org(client)
    item = add_connection(db, org)
    comment = make_comment(db, org, item)
    review = make_comment(db, org, item, kind="review", external_id="fb-review:1")

    assert client.get(f"{API}/channels/mentions/{comment.id}/reply").json()["can_reply"] is True
    assert client.get(f"{API}/channels/mentions/{review.id}/reply").json()["can_reply"] is False
    assert client.post(f"{API}/channels/mentions/{review.id}/reply", json={"message": "Hi"}).status_code == 422
    assert other.post(f"{API}/channels/mentions/{comment.id}/reply", json={"message": "Hi"}).status_code == 404

    graph.routes["/c1_99/comments"] = {"id": "c1_100"}
    done = client.post(f"{API}/channels/mentions/{comment.id}/reply", json={"message": "Yes, 9am to 1pm."}).json()
    assert done["id"] == "c1_100"
    method, url, kwargs = graph.calls[-1]
    assert method == "POST" and url.endswith("/c1_99/comments") and kwargs["data"] == {"message": "Yes, 9am to 1pm."}
    assert client.get(f"{API}/channels/mentions/{comment.id}/reply").json()["replied"]["id"] == "c1_100"


def test_missing_reply_permission_is_explained(make_client, graph):
    client = make_client("a@example.com")
    db, org = db_and_org(client)
    comment = make_comment(db, org, add_connection(db, org))
    graph.routes["/c1_99/comments"] = Fake({"error": {"message": "(#200) Requires pages_manage_engagement permission", "code": 200}}, 403)
    response = client.post(f"{API}/channels/mentions/{comment.id}/reply", json={"message": "Hello"})
    assert response.status_code == 502 and "META_FEATURES=engage" in response.json()["detail"]
