API = "/api/v1"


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
