from datetime import datetime, timedelta, timezone

from app.api.v1.overview import locations


def test_locations_is_empty_without_data(make_client):
    from app.db.database import get_db

    client = make_client("a@example.com")
    db = next(client.app.dependency_overrides[get_db]())
    assert locations(db, 1, datetime.now(timezone.utc) - timedelta(days=30)) == []
    assert client.get("/api/v1/overview").json()["locations"] == []
