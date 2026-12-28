import base64
import io
from datetime import datetime, timedelta, timezone

import pytest
from PIL import Image

from app.core.config import settings
from app.integrations import social_providers
from app.integrations.social_providers import ConnectionDraft, ProviderError
from app.models.publishing import SocialPost
from app.services import posting
from app.services.social_connections import upsert_connection

API = "/api/v1"


@pytest.fixture(autouse=True)
def storage(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "MEDIA_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "API_PUBLIC_URL", "https://api.voquora.test")


def png(width, height, mode="RGBA"):
    buffer = io.BytesIO()
    Image.new(mode, (width, height), (20, 90, 60, 128) if mode == "RGBA" else (20, 90, 60)).save(buffer, "PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def session(client):
    from app.db.database import get_db
    from app.main import app
    return next(app.dependency_overrides[get_db]()), client.get(f"{API}/workspace").json()["id"]


def account(db, org, provider="facebook", name="Clinic", account_id="555", **extra):
    meta = {"page_id": "555", "instagram_user_id": "888", **extra}
    item = upsert_connection(db, organization_id=org, draft=ConnectionDraft(provider=provider, external_account_id=account_id, name=name, access_token="tok", scopes=None, metadata=meta), created_by_user_id=None, campaign_id=None)
    db.commit()
    return item


def upload(client, width=1080, height=1350):
    return client.post(f"{API}/publishing/media", json={"filename": "poster.png", "data_url": png(width, height)})


def test_upload_converts_to_jpeg_and_serves_publicly(make_client):
    client = make_client("a@example.com")
    asset = upload(client).json()
    assert (asset["width"], asset["height"], asset["instagram_ok"]) == (1080, 1350, True)
    assert asset["url"].startswith("https://api.voquora.test/api/v1/public/media/") and asset["url"].endswith(".jpg")

    served = client.get("/api/v1/public/media/" + asset["url"].rsplit("/", 1)[1])
    assert served.status_code == 200 and served.headers["content-type"] == "image/jpeg"
    assert served.content[:2] == b"\xff\xd8" and "immutable" in served.headers["cache-control"]


def test_upload_resizes_flags_shapes_and_rejects_bad_files(make_client, monkeypatch):
    client = make_client("a@example.com")
    big = upload(client, 3000, 1500).json()
    assert (big["width"], big["height"]) == (1440, 720) and big["instagram_ok"] is False
    assert upload(client, 1000, 1500).json()["instagram_ok"] is False
    assert upload(client, 1080, 566).json()["instagram_ok"] is True

    assert client.post(f"{API}/publishing/media", json={"filename": "x", "data_url": "data:image/png;base64,AAAA"}).status_code == 422
    assert client.post(f"{API}/publishing/media", json={"filename": "x", "data_url": "data:text/html;base64,PGI+"}).status_code == 422
    monkeypatch.setattr(settings, "MEDIA_MAX_MB", 0)
    assert upload(client).status_code == 422


def test_media_is_private_to_the_workspace_but_urls_are_unguessable(make_client):
    mine, other = make_client("a@example.com"), make_client("b@example.com")
    upload(mine)
    assert other.get(f"{API}/publishing/media").json() == []
    assert len(mine.get(f"{API}/publishing/media").json()) == 1
    for bad in ["../secret.jpg", "short.jpg", "x" * 24 + ".png", "%2e%2e%2f" + "a" * 20 + ".jpg"]:
        assert mine.get(f"{API}/public/media/{bad}").status_code == 404


def test_posting_rules_are_checked_before_anything_is_sent(make_client):
    client = make_client("a@example.com")
    db, org = session(client)
    fb, ig = account(db, org), account(db, org, "instagram", "Clinic IG", "888")
    good, tall = upload(client).json(), upload(client, 600, 1500).json()
    post = lambda **body: client.post(f"{API}/publishing/posts", json={"caption": "Hello", **body})

    assert post(connection_ids=[ig.id]).status_code == 422
    assert "4:5" in post(connection_ids=[ig.id], media_id=tall["id"]).json()["detail"]
    assert "2,200" in post(connection_ids=[ig.id], media_id=good["id"], caption="x" * 2201).json()["detail"]
    assert "30 hashtags" in post(connection_ids=[ig.id], media_id=good["id"], caption=" ".join(f"#t{i}" for i in range(31))).json()["detail"]
    assert post(connection_ids=[fb.id], caption="").status_code == 422
    assert post(connection_ids=[fb.id], media_id=9999).status_code == 422
    assert post(connection_ids=[777]).status_code == 422
    yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    assert "75 days" in post(connection_ids=[fb.id], scheduled_at=yesterday).json()["detail"]

    fb.needs_reconnect = True
    db.commit()
    assert "reconnected" in post(connection_ids=[fb.id]).json()["detail"]
    assert db.query(SocialPost).count() == 0


def test_publishing_now_sends_the_public_image_and_link(make_client, monkeypatch):
    import app.api.v1.publishing as api
    client = make_client("a@example.com")
    db, org = session(client)
    fb, ig = account(db, org), account(db, org, "instagram", "Clinic IG", "888")
    asset = upload(client).json()
    sent = []

    def fake(connection, token, *, text, link=None, media_url=None):
        sent.append((connection.provider, text, link, media_url))
        return {"external_id": f"{connection.provider}-1", "url": f"https://social.test/{connection.provider}"}

    monkeypatch.setattr(social_providers, "publish_post", fake)
    monkeypatch.setattr(api, "run_publish", lambda pid: posting.publish_row(db, db.get(SocialPost, pid)))
    rows = client.post(f"{API}/publishing/posts", json={"connection_ids": [fb.id, ig.id], "caption": "Open day!", "link": "https://voquora.test/c/abc", "media_id": asset["id"]}).json()
    assert len(rows) == 2 and {r["group_id"] for r in rows} == {rows[0]["group_id"]}
    assert sorted(sent) == sorted([("facebook", "Open day!", "https://voquora.test/c/abc", asset["url"]), ("instagram", "Open day!", "https://voquora.test/c/abc", asset["url"])])
    assert {r["status"] for r in client.get(f"{API}/publishing/posts").json()} == {"published"}


def test_failures_are_explained_and_retryable(make_client, monkeypatch):
    import app.api.v1.publishing as api
    client = make_client("a@example.com")
    db, org = session(client)
    fb = account(db, org)
    monkeypatch.setattr(api, "run_publish", lambda pid: posting.publish_row(db, db.get(SocialPost, pid)))

    def broken(*args, **kwargs):
        raise ProviderError("(#200) Requires pages_manage_posts permission")

    monkeypatch.setattr(social_providers, "publish_post", broken)
    row = client.post(f"{API}/publishing/posts", json={"connection_ids": [fb.id], "caption": "Hi"}).json()[0]
    failed = client.get(f"{API}/publishing/posts?status=failed").json()[0]
    assert "Reconnect" in failed["error"] and failed["id"] == row["id"]
    assert client.post(f"{API}/publishing/posts/{row['id']}/cancel").status_code == 409

    monkeypatch.setattr(social_providers, "publish_post", lambda *a, **k: {"external_id": "p1", "url": "https://social.test/p1"})
    assert client.post(f"{API}/publishing/posts/{row['id']}/retry").json()["status"] in {"publishing", "published"}
    assert client.get(f"{API}/publishing/posts").json()[0]["status"] == "published"
    assert client.post(f"{API}/publishing/posts/{row['id']}/retry").status_code == 409


def test_scheduled_posts_wait_then_publish_and_can_be_cancelled(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    fb = account(db, org)
    monkeypatch.setattr(social_providers, "publish_post", lambda *a, **k: {"external_id": "p9", "url": None})
    when = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    first = client.post(f"{API}/publishing/posts", json={"connection_ids": [fb.id], "caption": "Later", "scheduled_at": when}).json()[0]
    second = client.post(f"{API}/publishing/posts", json={"connection_ids": [fb.id], "caption": "Never", "scheduled_at": when}).json()[0]
    assert first["status"] == "scheduled" and posting.publish_due(db)["published"] == 0

    assert client.post(f"{API}/publishing/posts/{second['id']}/cancel").json()["status"] == "cancelled"
    db.query(SocialPost).update({"scheduled_at": datetime.now(timezone.utc) - timedelta(minutes=1)})
    db.commit()
    assert posting.publish_due(db)["published"] == 1
    statuses = {p["caption"]: p["status"] for p in client.get(f"{API}/publishing/posts").json()}
    assert statuses == {"Later": "published", "Never": "cancelled"}


def test_stuck_publishing_posts_are_recovered(make_client):
    client = make_client("a@example.com")
    db, org = session(client)
    fb = account(db, org)
    db.add(SocialPost(organization_id=org, group_id="g", connection_id=fb.id, provider="facebook", caption="x", status="publishing", created_at=datetime.now(timezone.utc) - timedelta(minutes=30)))
    db.commit()
    assert posting.publish_due(db)["recovered"] == 1
    assert client.get(f"{API}/publishing/posts").json()[0]["status"] == "failed"


def test_what_works_needs_enough_posts_then_ranks_honestly(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    fb = account(db, org)
    base = datetime(2026, 12, 7, 9, 0, tzinfo=timezone.utc)  # a Monday morning
    for i in range(5):
        db.add(SocialPost(organization_id=org, group_id=str(i), connection_id=fb.id, provider="facebook", caption=f"Post {i}", status="published", published_at=base + timedelta(days=i), external_id=str(i), metrics={"likes": 10 * (i + 1), "comments": i, "shares": 0}))
    db.commit()
    early = client.get(f"{API}/publishing/performance").json()
    assert early["posts"] == 5 and early["needed"] == 1 and early["by_weekday"] == [] and early["top"][0]["caption"] == "Post 4"

    db.add(SocialPost(organization_id=org, group_id="x", connection_id=fb.id, provider="facebook", caption="Weekend", status="published", published_at=base + timedelta(days=5, hours=10), external_id="x", metrics={"likes": 1, "comments": 0, "shares": 0}))
    db.commit()
    full = client.get(f"{API}/publishing/performance?offset=0").json()
    assert full["needed"] == 0 and full["by_weekday"][0]["label"] == "Friday" and full["by_weekday"][-1]["label"] == "Saturday"
    assert all(row["posts"] >= 1 for row in full["by_slot"])

    monkeypatch.setattr(social_providers, "fetch_post_metrics", lambda *a, **k: {"likes": 99, "comments": 1, "shares": 0})
    db.query(SocialPost).update({"published_at": datetime.now(timezone.utc), "metrics_at": None})
    db.commit()
    assert posting.refresh_metrics(db) == 6
    assert posting.refresh_metrics(db) == 0


def test_readiness_warns_when_meta_cannot_reach_images(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    account(db, org)
    ready = client.get(f"{API}/publishing/readiness").json()
    assert ready["images_reachable"] is True and ready["accounts"][0]["ready"] is True
    monkeypatch.setattr(settings, "API_PUBLIC_URL", "http://localhost:8000")
    assert client.get(f"{API}/publishing/readiness").json()["images_reachable"] is False


def test_friendly_errors():
    assert "4:5" in posting.friendly_error("The aspect ratio is not supported")
    assert "Retry" in posting.friendly_error("Media ID is not available")
    assert posting.friendly_error("Something unusual") == "Something unusual"


class TestInstagramPublishing:
    def conn(self):
        return type("C", (), {"provider": "instagram", "external_account_id": "888", "provider_metadata": {"instagram_user_id": "888"}, "metadata_": {}})()

    def wire(self, monkeypatch, states):
        calls, queue = [], list(states)
        monkeypatch.setattr(social_providers.time, "sleep", lambda s: None)
        monkeypatch.setattr(social_providers, "_post_json", lambda url, **k: (calls.append(url), {"id": "c1" if url.endswith("/media") else "m1"})[1])
        monkeypatch.setattr(social_providers, "_get_json", lambda url, **k: {"status_code": queue.pop(0)} if "c1" in url else {})
        monkeypatch.setattr(social_providers, "_optional_get_json", lambda url, **k: {"permalink": "https://instagram.com/p/x"})
        return calls

    def test_waits_for_processing_before_publishing(self, monkeypatch):
        calls = self.wire(monkeypatch, ["IN_PROGRESS", "IN_PROGRESS", "FINISHED"])
        out = social_providers.publish_post(self.conn(), "t", text="Hi", media_url="https://x.test/a.jpg")
        assert out["external_id"] == "m1" and calls[-1].endswith("/media_publish")

    def test_stops_when_instagram_rejects_the_image(self, monkeypatch):
        calls = self.wire(monkeypatch, ["ERROR"])
        with pytest.raises(ProviderError, match="could not process"):
            social_providers.publish_post(self.conn(), "t", text="Hi", media_url="https://x.test/a.jpg")
        assert not any(url.endswith("/media_publish") for url in calls)

    def test_gives_up_politely_if_it_never_finishes(self, monkeypatch):
        self.wire(monkeypatch, ["IN_PROGRESS"] * 20)
        with pytest.raises(ProviderError, match="still processing"):
            social_providers.publish_post(self.conn(), "t", text="Hi", media_url="https://x.test/a.jpg")


def test_facebook_photo_posts_use_the_photos_endpoint(monkeypatch):
    seen = {}
    monkeypatch.setattr(social_providers, "_post_json", lambda url, **k: (seen.update(url=url, payload=k["payload"]), {"id": "ph1", "post_id": "555_9"})[1])
    page = type("C", (), {"provider": "facebook", "external_account_id": "555", "provider_metadata": {"page_id": "555"}, "metadata_": {}})()
    out = social_providers.publish_post(page, "t", text="Sale", link="https://voquora.test/c/1", media_url="https://x.test/a.jpg")
    assert seen["url"].endswith("/555/photos") and seen["payload"] == {"url": "https://x.test/a.jpg", "caption": "Sale\n\nhttps://voquora.test/c/1"}
    assert out["external_id"] == "555_9" and out["url"].endswith("/555_9")


def due_post(db, org, connection, **extra):
    values = {"status": "scheduled", "scheduled_at": datetime.now(timezone.utc) - timedelta(minutes=1), **extra}
    post = SocialPost(organization_id=org, group_id="g", connection_id=connection.id, provider="facebook", caption="x", **values)
    db.add(post)
    db.commit()
    return post


def test_overlapping_runs_publish_a_scheduled_post_once(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    post = due_post(db, org, account(db, org))
    sent = []

    def publish(*args, **kwargs):
        sent.append(1)
        if len(sent) == 1:  # a second run starts while the first is still talking to Meta
            other, _ = session(client)
            posting.publish_due(other)
        return {"external_id": "1", "url": None}

    monkeypatch.setattr(social_providers, "publish_post", publish)
    posting.publish_due(db)
    db.refresh(post)
    assert len(sent) == 1 and post.status == "published"


def test_an_old_post_that_has_only_just_started_is_not_treated_as_stuck(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    post = due_post(db, org, account(db, org), created_at=datetime.now(timezone.utc) - timedelta(days=2))
    recovered = []

    def publish(*args, **kwargs):
        other, _ = session(client)
        recovered.append(posting.publish_due(other)["recovered"])
        return {"external_id": "1", "url": None}

    monkeypatch.setattr(social_providers, "publish_post", publish)
    posting.publish_due(db)
    db.refresh(post)
    assert recovered == [0] and post.status == "published"


def test_a_queued_post_is_only_started_once(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    post = due_post(db, org, account(db, org), status="publishing", scheduled_at=None)
    sent = []

    def publish(*args, **kwargs):
        sent.append(1)
        if len(sent) == 1:
            other, _ = session(client)
            posting.publish_queued(other, post.id)
        return {"external_id": "1", "url": None}

    monkeypatch.setattr(social_providers, "publish_post", publish)
    posting.publish_queued(db, post.id)
    posting.publish_queued(db, post.id)
    assert len(sent) == 1


def test_retrying_an_old_post_gives_it_a_fresh_stuck_timer(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    post = due_post(db, org, account(db, org), status="failed", created_at=datetime.now(timezone.utc) - timedelta(days=2))
    monkeypatch.setattr(posting, "publish_queued", lambda *args: None)  # leave it waiting in the queue
    assert client.post(f"{API}/publishing/posts/{post.id}/retry").status_code == 200
    assert client.post(f"{API}/publishing/posts/{post.id}/retry").status_code == 409
    assert posting.publish_due(db)["recovered"] == 0


def test_library_pages_searches_and_removes_without_breaking_history(make_client, monkeypatch):
    client = make_client("a@example.com")
    db, org = session(client)
    used, unused = upload(client).json(), upload(client).json()
    post = due_post(db, org, account(db, org), media_id=used["id"], status="published")

    page = client.get(f"{API}/publishing/media?limit=1").json()
    assert [m["id"] for m in page] == [unused["id"]]
    assert [m["id"] for m in client.get(f"{API}/publishing/media?before={unused['id']}").json()] == [used["id"]]
    assert client.get(f"{API}/publishing/media?q=nothing").json() == []

    assert make_client("b@example.com").delete(f"{API}/publishing/media/{used['id']}").status_code == 404
    for item in (used, unused):
        assert client.delete(f"{API}/publishing/media/{item['id']}").status_code == 204
    assert client.get(f"{API}/publishing/media").json() == []

    path = lambda m: "/api/v1/public/media/" + m["url"].rsplit("/", 1)[1]
    assert client.get(path(used)).status_code == 200  # History still shows it
    assert client.get(path(unused)).status_code == 404
    assert client.get(f"{API}/publishing/posts").json()[0]["image"] == used["url"]


def test_queue_and_history_page_and_filter(make_client):
    client = make_client("a@example.com")
    db, org = session(client)
    first, second = account(db, org), account(db, org, name="Shop", account_id="777")
    soon, later = datetime.now(timezone.utc) + timedelta(hours=1), datetime.now(timezone.utc) + timedelta(days=9)
    far = due_post(db, org, first, scheduled_at=later)
    near = due_post(db, org, second, scheduled_at=soon)
    for _ in range(120):
        db.add(SocialPost(organization_id=org, group_id="g", connection_id=first.id, provider="facebook", caption="old news", status="published"))
    db.commit()

    def get(query):
        return client.get(f"{API}/publishing/posts?{query}").json()

    assert [p["id"] for p in get("view=queue")] == [near.id, far.id]  # not buried under newer history
    assert len(get("view=history")) == 25 and len(get("view=history&offset=100")) == 20
    assert [p["id"] for p in get(f"view=queue&connection_id={second.id}")] == [near.id]
    assert get("view=history&q=missing") == [] and len(get("view=history&q=NEWS&limit=100")) == 100
    assert client.get(f"{API}/publishing/posts/counts").json() == {"queue": 2, "publishing": 0}
