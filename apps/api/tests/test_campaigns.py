API = "/api/v1"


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

    assert other.post(f"{API}/public/campaigns/{token}/visit").json()["form_token"] == form["public_token"]
    other.post(f"{API}/public/forms/{form['public_token']}/submissions", json={"answers": {"0": "Good"}, "consent_internal": True, "ref": token})
    link = owner.get(f"{API}/campaigns").json()[0]["links"][0]
    assert (link["visits"], link["responses"]) == (1, 1)

    assert other.delete(f"{API}/campaigns/{campaign['id']}").status_code == 404
    assert owner.delete(f"{API}/campaigns/{campaign['id']}").status_code == 204
