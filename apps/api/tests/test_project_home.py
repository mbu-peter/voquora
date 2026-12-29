from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.membership import OrganizationMember


def test_project_figures_cover_only_its_own_work(make_client):
    client = make_client("a@example.com")
    db = next(client.app.dependency_overrides[get_db]())
    org = db.query(OrganizationMember).first().organization_id
    busy = client.post("/api/v1/projects", json={"name": "Shop"}).json()["id"]
    quiet = client.post("/api/v1/projects", json={"name": "Shop"}).json()["id"]  # same name is allowed
    form = FeedbackForm(organization_id=org, project_id=busy, title="Visit", public_token="p1", status="published", questions=[])
    db.add(form)
    db.commit()
    for i in range(8):
        db.add(FeedbackSubmission(organization_id=org, form_id=form.id, consent_internal=True, consent_publish=False, search_text="",
                                  answers=[{"question": "Rate", "type": "rating", "scale": 5, "answer": "4"}, {"question": "Why", "type": "text", "answer": f"note {i}"}]))
    db.commit()

    stats = client.get("/api/v1/projects/stats").json()
    assert (stats[str(busy)]["forms"], stats[str(busy)]["live_forms"], stats[str(busy)]["answers"]) == (1, 1, 8)
    assert str(quiet) not in stats
    home = client.get(f"/api/v1/projects/{busy}/overview").json()
    assert home["rating"] == 80 and home["forms"][0]["answers"] == 8 and len(home["latest"]) == 5
    assert client.get(f"/api/v1/projects/{quiet}/overview").json() == {"forms": [], "rating": None, "latest": []}
    other = make_client("b@example.com")
    assert other.get(f"/api/v1/projects/{busy}/overview").status_code == 404
    assert other.get("/api/v1/projects/stats").json() == {}
