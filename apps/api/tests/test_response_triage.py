from app.api.v1.forms import derived, search_text
from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.membership import OrganizationMember


def test_many_responses_are_counted_grouped_summarised_and_marked_read(make_client):
    client = make_client("a@example.com")
    db = next(client.app.dependency_overrides[get_db]())
    org = db.query(OrganizationMember).first().organization_id
    project = client.post("/api/v1/projects", json={"name": "Shop"}).json()["id"]
    form = FeedbackForm(organization_id=org, project_id=project, title="Visit", public_token="t1", questions=[])
    db.add(form)
    db.commit()
    for i in range(150):
        answers = [{"question": "Rate us", "type": "rating", "scale": 5, "answer": "1" if i < 30 else "5"}]
        db.add(FeedbackSubmission(organization_id=org, form_id=form.id, respondent_email=f"p{i % 3}@example.com", answers=answers,
                                  search_text=search_text(None, None, answers), consent_internal=True, consent_publish=False, **derived(answers)))
    db.commit()

    page = client.get("/api/v1/responses?limit=50").json()
    assert (page["total"], page["unread"], page["unhappy"], len(page["items"])) == (150, 150, 30, 50)
    assert client.get("/api/v1/responses?mood=unhappy").json()["total"] == 30
    assert [(g["key"], g["count"]) for g in client.get("/api/v1/responses/groups?by=mood").json()] == [("happy", 120), ("unhappy", 30)]
    assert client.get("/api/v1/responses/groups?by=form").json()[0]["label"] == "Visit"
    assert len(client.get("/api/v1/responses/groups?by=person").json()) == 3
    month = client.get("/api/v1/responses/groups?by=month").json()[0]["key"]
    assert client.get(f"/api/v1/responses?month={month}").json()["total"] == 150
    summary = client.get(f"/api/v1/responses/summary?form_id={form.id}").json()
    assert summary["total"] == 150 and dict(summary["questions"][0]["counts"]) == {"5": 120, "1": 30}

    assert client.post("/api/v1/responses/review?mood=unhappy", json={}).json()["changed"] == 30
    assert client.get("/api/v1/responses?unread=true").json()["total"] == 120
    other = make_client("b@example.com")
    assert other.post("/api/v1/responses/review", json={}).json()["changed"] == 0
    assert other.get("/api/v1/responses/groups").json() == []
