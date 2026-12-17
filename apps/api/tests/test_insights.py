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
