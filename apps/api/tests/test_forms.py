API = "/api/v1"


def test_form_flow_and_isolation(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    body = {"project_id": project["id"], "title": "Review", "questions": [{"label": "Rate us", "type": "rating"}]}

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
