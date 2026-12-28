from datetime import datetime, timedelta, timezone

from app.db.database import get_db
from app.models.lead import Lead
from app.models.membership import OrganizationMember


def test_hundreds_of_leads_are_paged_searched_and_counted(make_client):
    client = make_client("a@example.com")
    db = next(client.app.dependency_overrides[get_db]())
    org = db.query(OrganizationMember).first().organization_id
    old = datetime.now(timezone.utc) - timedelta(days=3)
    for i in range(230):
        db.add(Lead(organization_id=org, name=f"Lead {i}", email=f"l{i}@example.com", status="new", created_at=old, consent_to_contact=True))
    db.add(Lead(organization_id=org, name="Zed Buyer", email="zed@example.com", status="converted", consent_to_contact=True))
    db.commit()

    counts = client.get("/api/v1/leads/counts").json()
    assert counts["new"] == 230 and counts["converted"] == 1 and counts["waiting"] == 230
    ids = [lead["id"] for offset in (0, 100, 200) for lead in client.get(f"/api/v1/leads?status=new&limit=100&offset={offset}").json()]
    assert len(ids) == len(set(ids)) == 230
    assert [lead["name"] for lead in client.get("/api/v1/leads?q=zed").json()] == ["Zed Buyer"]
    assert client.get("/api/v1/leads/counts?q=zed").json()["new"] == 0
    assert make_client("b@example.com").get("/api/v1/leads/counts").json()["new"] == 0
