from app.integrations import social_providers
from app.integrations.social_providers import ProviderError
from app.models.reputation import SocialConnection
from app.services.token_crypto import encrypt_token

API = "/api/v1"


def add_connection(client, *, provider, external_account_id, name, active=True):
    org_id = client.get(f"{API}/workspace").json()["id"]
    with client.test_session() as db:
        connection = SocialConnection(
            organization_id=org_id,
            provider=provider,
            external_account_id=external_account_id,
            name=name,
            access_token=encrypt_token("social-token"),
            provider_metadata={},
            is_active=active,
        )
        db.add(connection)
        db.commit()
        db.refresh(connection)
        return connection.id


def test_form_flow_and_isolation(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    body = {"project_id": project["id"], "title": "Review", "questions": [{"id": "a", "label": "Rate us", "type": "rating"}]}

    assert other.post(f"{API}/forms", json=body).status_code == 404
    form = owner.post(f"{API}/forms", json=body).json()
    url = f"{API}/public/forms/{form['public_token']}"

    assert other.get(url).status_code == 404
    assert other.patch(f"{API}/forms/{form['id']}", json={"status": "published"}).status_code == 404
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})

    good = {"answers": {"0": "5"}, "consent_internal": True}
    assert other.post(f"{url}/submissions", json={**good, "answers": {"0": "9"}}).status_code == 422
    assert other.post(f"{url}/submissions", json={**good, "consent_internal": False}).status_code == 422
    assert other.post(f"{url}/submissions", json=good).status_code == 201
    assert other.get(f"{API}/forms").json() == []


def test_sections_conditions_and_multi_choice(make_client):
    client = make_client("a@example.com")
    project = client.post(f"{API}/projects", json={"name": "Website"}).json()
    questions = [
        {"id": "s", "label": "Service", "type": "section"},
        {"id": "a", "label": "Any issues?", "type": "yes_no"},
        {"id": "b", "label": "Which ones?", "type": "multi", "options": ["Delay", "Price"], "show_if": {"question": "a", "equals": "Yes"}},
    ]
    body = {"project_id": project["id"], "title": "Review", "questions": questions}
    form = client.post(f"{API}/forms", json=body).json()
    assert client.put(f"{API}/forms/{form['id']}", json={**body, "title": "New"}).json()["title"] == "New"
    client.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    assert client.put(f"{API}/forms/{form['id']}", json=body).status_code == 409

    url = f"{API}/public/forms/{form['public_token']}/submissions"
    send = lambda answers: client.post(url, json={"answers": answers, "consent_internal": True}).status_code
    assert send({"1": "No"}) == 201
    assert send({"1": "Yes"}) == 422
    assert send({"1": "Yes", "2": ["Delay"]}) == 201
    assert send({"1": "Yes", "2": ["Other"]}) == 422


def test_responses_search_filter_and_isolation(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    body = {"project_id": project["id"], "title": "Review", "questions": [{"id": "a", "label": "Comments", "type": "text"}]}
    form = owner.post(f"{API}/forms", json=body).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    url = f"{API}/public/forms/{form['public_token']}/submissions"
    for text, publish in [("Fast delivery 100%", True), ("Slow replies", False)]:
        owner.post(url, json={"answers": {"0": text}, "consent_internal": True, "consent_publish": publish})

    get = lambda client, query="": client.get(f"{API}/responses{query}").json()
    assert get(owner)["total"] == 2 and get(owner)["publishable"] == 1
    assert get(owner, "?q=FAST")["total"] == 1
    assert get(owner, "?q=%25")["total"] == 1
    assert get(owner, "?consent=internal")["items"][0]["answers"][0]["answer"] == "Slow replies"
    assert get(owner)["items"][0]["submitted_at"].endswith("+00:00")
    assert get(other, f"?form_id={form['id']}")["total"] == 0


def test_export_delete_and_spam_protection(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    body = {"project_id": project["id"], "title": "Review", "questions": [{"id": "a", "label": "Comments", "type": "text"}]}
    form = owner.post(f"{API}/forms", json=body).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    url = f"{API}/public/forms/{form['public_token']}/submissions"
    good = {"answers": {"0": "=1+1"}, "consent_internal": True}

    assert owner.post(url, json={**good, "website": "spam"}).status_code == 201
    assert owner.get(f"{API}/responses").json()["total"] == 0
    owner.post(url, json=good)
    assert "'=1+1" in owner.get(f"{API}/responses/export").text
    assert "=1+1" not in other.get(f"{API}/responses/export").text

    item = owner.get(f"{API}/responses").json()["items"][0]["id"]
    assert other.delete(f"{API}/responses/{item}").status_code == 404
    assert owner.delete(f"{API}/responses/{item}").status_code == 204
    assert 429 in [owner.post(url, json=good).status_code for _ in range(12)]


def test_custom_scale_ranges_and_overview(make_client):
    client = make_client("a@example.com")
    project = client.post(f"{API}/projects", json={"name": "Website"}).json()
    questions = [
        {"id": "a", "label": "Score", "type": "rating", "scale": 10},
        {"id": "b", "label": "Age", "type": "range", "options": ["18-35", "36-50"]},
    ]
    form = client.post(f"{API}/forms", json={"project_id": project["id"], "title": "Review", "questions": questions}).json()
    client.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    url = f"{API}/public/forms/{form['public_token']}/submissions"

    assert client.post(url, json={"answers": {"0": "11", "1": "18-35"}, "consent_internal": True}).status_code == 422
    assert client.post(url, json={"answers": {"0": "8", "1": "18-35"}, "consent_internal": True}).status_code == 201
    summary = client.get(f"{API}/overview").json()
    assert summary["responses"] == 1 and summary["rating_percent"] == 80
    assert summary["activity"][-1]["count"] == 1


def test_form_kind_and_reply_count(make_client):
    client = make_client("a@example.com")
    project = client.post(f"{API}/projects", json={"name": "Website"}).json()
    body = {"project_id": project["id"], "title": "Vote", "kind": "Poll", "questions": [{"id": "a", "label": "Pick", "type": "text"}]}
    assert client.post(f"{API}/forms", json={**body, "kind": "Nonsense"}).status_code == 422
    form = client.post(f"{API}/forms", json=body).json()
    client.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    client.post(f"{API}/public/forms/{form['public_token']}/submissions", json={"answers": {"0": "A"}, "consent_internal": True})
    listed = client.get(f"{API}/forms").json()[0]
    assert (listed["kind"], listed["responses"]) == ("Poll", 1)


def test_form_share_to_selected_or_all_connected_accounts(make_client, monkeypatch):
    owner, other = make_client("form-share-a@example.com"), make_client("form-share-b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    body = {
        "project_id": project["id"],
        "title": "Coffee feedback",
        "description": "Tell us how we did.",
        "questions": [{"id": "a", "label": "Comments", "type": "text"}],
    }
    form = owner.post(f"{API}/forms", json=body).json()
    fb_id = add_connection(owner, provider="facebook", external_account_id="page-1", name="Cafe Page")
    x_id = add_connection(owner, provider="x", external_account_id="44", name="Cafe X")
    paused_id = add_connection(
        owner, provider="linkedin", external_account_id="123", name="Cafe LinkedIn", active=False
    )
    other_fb_id = add_connection(other, provider="facebook", external_account_id="page-2", name="Other Page")

    # Drafts cannot be shared until they are published.
    draft = owner.post(f"{API}/forms/{form['id']}/share", json={"connection_ids": [fb_id]})
    assert draft.status_code == 409
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})

    calls = []

    def fake_publish(connection, token, *, text, link=None, media_url=None):
        calls.append((connection.provider, token, text, link))
        return {
            "external_id": f"{connection.provider}-post-1",
            "url": f"https://social.example/{connection.provider}/1",
            "provider_data": {},
        }

    monkeypatch.setattr(social_providers, "publish_post", fake_publish)

    assert owner.post(
        f"{API}/forms/{form['id']}/share", json={"connection_ids": [other_fb_id]}
    ).status_code == 404
    assert other.post(
        f"{API}/forms/{form['id']}/share", json={"connection_ids": [other_fb_id]}
    ).status_code == 404
    assert owner.post(f"{API}/forms/{form['id']}/share", json={}).status_code == 422

    selected = owner.post(
        f"{API}/forms/{form['id']}/share",
        json={"connection_ids": [fb_id], "message": "We would love your feedback"},
    )
    assert selected.status_code == 200
    data = selected.json()
    assert data["share_summary"]["published"] == 1
    share = next(item for item in data["shares"] if item["connection_id"] == fb_id)
    assert share["status"] == "published"
    assert share["post_url"] == "https://social.example/facebook/1"
    assert len(calls) == 1
    provider, token, text, link = calls[0]
    assert (provider, token) == ("facebook", "social-token")
    assert "We would love your feedback" in text
    assert f"/f/{form['public_token']}" in link
    assert link in text

    everything = owner.post(
        f"{API}/forms/{form['id']}/share", json={"all_connections": True}
    ).json()
    statuses = {item["connection_id"]: item["status"] for item in everything["shares"]}
    assert statuses == {fb_id: "published", x_id: "published", paused_id: "failed"}
    assert len(calls) == 3
    listed = owner.get(f"{API}/forms").json()[0]
    assert len(listed["shares"]) == 3
    assert listed["shares"][0]["connection_name"] == "Cafe Page"


def test_form_share_records_provider_failure_and_can_retry(make_client, monkeypatch):
    owner = make_client("form-share-retry@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    form = owner.post(
        f"{API}/forms",
        json={
            "project_id": project["id"],
            "title": "Survey",
            "questions": [{"id": "a", "label": "Comments", "type": "text"}],
        },
    ).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    li_id = add_connection(owner, provider="linkedin", external_account_id="123", name="Cafe Ltd")

    def fail(connection, token, *, text, link=None, media_url=None):
        raise ProviderError("LinkedIn rejected this share.")

    monkeypatch.setattr(social_providers, "publish_post", fail)
    failed = owner.post(
        f"{API}/forms/{form['id']}/share", json={"connection_ids": [li_id]}
    ).json()
    share = failed["shares"][0]
    assert share["status"] == "failed"
    assert "rejected" in share["last_error"]

    monkeypatch.setattr(
        social_providers,
        "publish_post",
        lambda connection, token, *, text, link=None, media_url=None: {
            "external_id": "urn:li:share:2",
            "url": "https://www.linkedin.com/feed/update/urn:li:share:2/",
            "provider_data": {},
        },
    )
    retried = owner.post(
        f"{API}/forms/{form['id']}/share", json={"connection_ids": [li_id]}
    ).json()
    share = retried["shares"][0]
    assert share["status"] == "published"
    assert share["last_error"] is None
    assert share["post_url"].endswith("urn:li:share:2/")
