API = "/api/v1"


def setup(owner, consent=True):
    project = owner.post(f"{API}/projects", json={"name": "Website"}).json()
    questions = [
        {"id": "r", "label": "How was it?", "type": "rating", "scale": 5},
        {"id": "c", "label": "Comments", "type": "long_text"},
    ]
    form = owner.post(f"{API}/forms", json={"project_id": project["id"], "title": "Review", "questions": questions}).json()
    owner.patch(f"{API}/forms/{form['id']}", json={"status": "published"})
    owner.post(
        f"{API}/public/forms/{form['public_token']}/submissions",
        json={"name": "Amina Kamau Njeri", "answers": {"0": "5", "1": "The team was quick and kind. We would book again, honestly."}, "consent_internal": True, "consent_publish": consent},
    )
    return owner.get(f"{API}/responses").json()["items"][0]["id"]


def design(response_id, quote, **extra):
    return {"title": "Amina", "response_id": response_id, "quote": quote, **extra}


def test_quotes_stay_faithful_and_private(make_client):
    owner, other = make_client("a@example.com"), make_client("b@example.com")
    response = setup(owner)
    url = f"{API}/studio/assets"

    asset = owner.post(url, json=design(response, "The team was quick and kind…We would book again", attribution="first")).json()
    assert asset["verified"] and asset["config"]["author"] == "Amina N."
    assert asset["config"]["rating"] == 5

    assert owner.post(url, json=design(response, "The team was outstanding and brilliant")).status_code == 422
    assert other.post(url, json=design(response, "The team was quick and kind")).status_code == 404
    assert other.get(url).json() == []
    assert other.delete(f"{url}/{asset['id']}").status_code == 404


def test_no_consent_no_content(make_client):
    owner = make_client("a@example.com")
    response = setup(owner, consent=False)
    assert owner.post(f"{API}/studio/assets", json=design(response, "The team was quick and kind")).status_code == 403


def test_manage_and_cascade(make_client):
    owner = make_client("a@example.com")
    response = setup(owner)
    url = f"{API}/studio/assets"
    asset = owner.post(url, json=design(response, "The team was quick and kind", attribution="anonymous")).json()
    assert asset["config"]["author"] == "A customer"

    assert owner.patch(f"{url}/{asset['id']}", json={"status": "approved"}).json()["status"] == "approved"
    updated = owner.put(f"{url}/{asset['id']}", json=design(response, "We would book again", attribution="full", template="night")).json()
    assert updated["config"]["author"] == "Amina Kamau Njeri" and updated["config"]["template"] == "night"

    hand = owner.post(url, json={"title": "Own", "quote": "Written by the team itself.", "author": "Our team", "rating": 4}).json()
    assert not hand["verified"] and hand["config"]["author"] == "Our team"

    owner.delete(f"{API}/responses/{response}")
    assert [a["id"] for a in owner.get(url).json()] == [hand["id"]]
