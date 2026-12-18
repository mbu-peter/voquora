from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.integrations import bluesky
from app.main import app
from app.services.reputation import analyze_sentiment, extract_topics

API = "/api/v1/reputation"


def create_source(client, query="acme coffee"):
    response = client.post(
        f"{API}/sources",
        json={"provider": "bluesky", "name": "Brand mentions", "query": query},
    )
    assert response.status_code == 201, response.text
    return response.json()


def mention(external_id, content, **extra):
    return {
        "external_id": external_id,
        "kind": "mention",
        "author_name": "A Customer",
        "author_handle": "@customer.bsky.social",
        "content": content,
        "url": "https://bsky.app/profile/customer.bsky.social/post/abc",
        "rating": None,
        "published_at": datetime.now(timezone.utc) - timedelta(hours=1),
        "provider_data": {"likes": 2},
        **extra,
    }


def test_sentiment_is_deterministic_and_understands_negation():
    assert analyze_sentiment("I love Acme Coffee, the best latte in town.")[0] == "positive"
    assert analyze_sentiment("Terrible service and rude staff.")[0] == "negative"
    assert analyze_sentiment("I would not recommend this.")[0] == "negative"
    assert analyze_sentiment("No problems at all")[0] == "positive"
    assert analyze_sentiment("The parcel arrived on Tuesday.")[0] == "neutral"
    topics = extract_topics("Great coffee and friendly staff at the Nairobi cafe")
    assert "coffee" in topics and len(topics) <= 3


def test_bluesky_adapter_normalizes_posts_and_skips_sensitive_content(monkeypatch):
    captured = {}

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"posts": [
                {
                    "uri": "at://did:plc:abc/app.bsky.feed.post/rkey1",
                    "cid": "cid1",
                    "author": {"did": "did:plc:abc", "handle": "alice.bsky.social", "displayName": "Alice"},
                    "record": {"text": "Great coffee at Acme!", "createdAt": "2026-12-18T10:00:00.000Z"},
                    "labels": [],
                    "likeCount": 4,
                    "replyCount": 1,
                    "repostCount": 2,
                    "quoteCount": 0,
                },
                {
                    "uri": "at://did:plc:def/app.bsky.feed.post/rkey2",
                    "author": {"handle": "spam.bsky.social"},
                    "record": {"text": "explicit content", "createdAt": "2026-12-18T10:00:00.000Z"},
                    "labels": [{"val": "porn"}],
                },
            ]}

    def fake_get(url, params=None, headers=None, timeout=None):
        captured.update({"url": url, "params": params, "headers": headers, "timeout": timeout})
        return FakeResponse()

    monkeypatch.setattr(bluesky.requests, "get", fake_get)
    rows = bluesky.fetch_bluesky_mentions("acme coffee", limit=20)

    assert captured["url"] == bluesky.BLUESKY_SEARCH_URL
    assert captured["params"] == {"q": "acme coffee", "limit": 20, "sort": "latest"}
    assert captured["timeout"] == 10
    assert len(rows) == 1
    row = rows[0]
    assert row["external_id"] == "at://did:plc:abc/app.bsky.feed.post/rkey1"
    assert row["author_name"] == "Alice"
    assert row["author_handle"] == "@alice.bsky.social"
    assert row["url"] == "https://bsky.app/profile/alice.bsky.social/post/rkey1"
    assert row["content"] == "Great coffee at Acme!"
    assert row["published_at"].tzinfo is not None
    assert row["provider_data"]["likes"] == 4


def test_bluesky_source_sync_dedupes_preserves_status_and_returns_summary(make_client, monkeypatch):
    client = make_client("reputation-sync@example.com")
    source = create_source(client)
    rows = [
        mention("at://post/positive", "I love Acme Coffee, the best latte in town."),
        mention("at://post/negative", "Terrible service and rude staff at this cafe."),
    ]
    monkeypatch.setattr(bluesky, "fetch_bluesky_mentions", lambda query, limit=50: rows)

    synced = client.post(f"{API}/sources/{source['id']}/sync")
    assert synced.status_code == 200, synced.text
    result = synced.json()
    assert result["fetched"] == 2
    assert result["added"] == 2
    assert result["updated"] == 0
    assert result["source"]["last_synced_at"] is not None

    listed = client.get(f"{API}/mentions").json()
    assert listed["total"] == 2
    positive = next(row for row in listed["items"] if row["external_id"] == "at://post/positive")
    negative = next(row for row in listed["items"] if row["external_id"] == "at://post/negative")
    assert positive["sentiment"] == "positive"
    assert negative["sentiment"] == "negative"
    assert positive["status"] == "new"

    updated = client.patch(f"{API}/mentions/{positive['id']}", json={"status": "actioned"})
    assert updated.status_code == 200
    assert updated.json()["status"] == "actioned"

    rows = [
        mention("at://post/positive", "Great coffee and friendly staff at Acme."),
        mention("at://post/new", "The cafe opened a new branch in Nairobi."),
    ]
    second = client.post(f"{API}/sources/{source['id']}/sync").json()
    assert second["fetched"] == 2
    assert second["added"] == 1
    assert second["updated"] == 1
    assert client.get(f"{API}/mentions").json()["total"] == 3
    preserved = next(
        row for row in client.get(f"{API}/mentions").json()["items"]
        if row["external_id"] == "at://post/positive"
    )
    assert preserved["status"] == "actioned"
    assert preserved["content"] == "Great coffee and friendly staff at Acme."

    summary = client.get(f"{API}/summary").json()
    assert summary["total"] == 3
    assert summary["sources"] == 1
    assert summary["new"] == 2
    assert summary["negative"] == 1
    assert summary["positive"] == 1
    assert summary["neutral"] == 1
    assert summary["by_provider"] == [{"provider": "bluesky", "count": 3}]


def test_sync_failure_is_visible_and_cleared_after_a_successful_retry(make_client, monkeypatch):
    client = make_client("reputation-error@example.com")
    source = create_source(client)

    def fail(query, limit=50):
        raise bluesky.BlueskyError("Bluesky is rate limiting searches. Try again in a few minutes.")

    monkeypatch.setattr(bluesky, "fetch_bluesky_mentions", fail)
    failed = client.post(f"{API}/sources/{source['id']}/sync")
    assert failed.status_code == 502
    assert "rate limiting" in failed.json()["detail"]
    row = client.get(f"{API}/sources").json()[0]
    assert "rate limiting" in row["last_error"]
    assert row["last_synced_at"] is None
    assert client.get(f"{API}/mentions").json()["total"] == 0

    monkeypatch.setattr(bluesky, "fetch_bluesky_mentions", lambda query, limit=50: [])
    retried = client.post(f"{API}/sources/{source['id']}/sync")
    assert retried.status_code == 200
    row = client.get(f"{API}/sources").json()[0]
    assert row["last_error"] is None
    assert row["last_synced_at"] is not None


def test_manual_mentions_can_be_reviewed_filtered_and_listed_without_another_tenant(make_client):
    owner = make_client("reputation-owner@example.com")
    other = make_client("reputation-other@example.com")
    first = owner.post(f"{API}/mentions", json={
        "content": "The team was friendly and fixed everything quickly. Great service.",
        "author_name": "Jane Customer",
        "author_handle": "jane@example.com",
        "kind": "review",
        "rating": 5,
        "url": "https://reviews.example/jane",
    })
    assert first.status_code == 201, first.text
    assert first.json()["provider"] == "manual"
    assert first.json()["sentiment"] == "positive"
    assert first.json()["published_at"].endswith(("Z", "+00:00"))

    second = owner.post(f"{API}/mentions", json={
        "content": "Late delivery and a broken package. Very disappointing.",
        "kind": "review",
        "rating": 1,
    }).json()
    assert second["sentiment"] == "negative"

    negative = owner.get(f"{API}/mentions?sentiment=negative").json()
    assert negative["total"] == 1
    assert negative["items"][0]["id"] == second["id"]
    assert owner.get(f"{API}/mentions?status=new").json()["total"] == 2
    assert owner.get(f"{API}/mentions?q=broken").json()["total"] == 1

    changed = owner.patch(f"{API}/mentions/{first.json()['id']}", json={"status": "reviewed"})
    assert changed.status_code == 200
    assert changed.json()["status"] == "reviewed"
    assert owner.get(f"{API}/mentions?status=new").json()["total"] == 1

    summary = owner.get(f"{API}/summary").json()
    assert summary["total"] == 2
    assert summary["new"] == 1
    assert summary["negative_new"] == 1
    assert summary["by_provider"] == [{"provider": "manual", "count": 2}]

    assert other.get(f"{API}/mentions").json() == {"total": 0, "items": []}
    assert other.get(f"{API}/summary").json()["total"] == 0
    assert other.patch(f"{API}/mentions/{first.json()['id']}", json={"status": "archived"}).status_code == 404
    assert owner.post(f"{API}/mentions", json={"content": "Unsafe", "url": "javascript:alert(1)"}).status_code == 422


def test_sources_are_tenant_scoped_unique_per_workspace_and_reject_null_updates(make_client):
    owner = make_client("reputation-source-owner@example.com")
    other = make_client("reputation-source-other@example.com")
    source = create_source(owner)
    assert owner.post(
        f"{API}/sources",
        json={"provider": "bluesky", "name": "Again", "query": source["query"]},
    ).status_code == 409
    assert owner.patch(f"{API}/sources/{source['id']}", json={"name": None}).status_code == 422
    assert owner.patch(f"{API}/sources/{source['id']}", json={"is_active": False}).json()["is_active"] is False

    assert other.get(f"{API}/sources").json() == []
    assert other.post(f"{API}/sources/{source['id']}/sync").status_code == 404
    assert other.patch(f"{API}/sources/{source['id']}", json={"name": "Taken"}).status_code == 404

    # The same saved search can exist independently in another workspace.
    assert other.post(
        f"{API}/sources",
        json={"provider": "bluesky", "name": "Our mentions", "query": source["query"]},
    ).status_code == 201


def test_reputation_endpoints_require_authentication():
    anonymous = TestClient(app)
    assert anonymous.get(f"{API}/mentions").status_code == 401
    assert anonymous.get(f"{API}/sources").status_code == 401
    assert anonymous.get(f"{API}/summary").status_code == 401
