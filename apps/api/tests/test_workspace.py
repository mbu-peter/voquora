import pytest
from fastapi.testclient import TestClient

from app.main import app

API = "/api/v1"


def test_registration_creates_owner_workspace(make_client):
    workspace = make_client("a@example.com").get(f"{API}/workspace").json()
    assert workspace["role"] == "owner"


def test_project_lifecycle(make_client):
    client = make_client("a@example.com")
    project = client.post(f"{API}/projects", json={"name": "Website"}).json()
    url = f"{API}/projects/{project['id']}"

    assert client.patch(url, json={"status": "archived"}).status_code == 200
    assert client.get(f"{API}/projects").json() == []
    assert len(client.get(f"{API}/projects?include_archived=true").json()) == 1


def test_tenants_are_isolated(make_client):
    first = make_client("a@example.com")
    second = make_client("b@example.com")
    project = first.post(f"{API}/projects", json={"name": "Private"}).json()
    url = f"{API}/projects/{project['id']}"

    assert second.get(f"{API}/projects").json() == []
    assert second.get(url).status_code == 404
    assert second.patch(url, json={"name": "Stolen"}).status_code == 404
    assert first.get(url).json()["name"] == "Private"


def test_email_is_case_insensitive(make_client):
    client = make_client("a@example.com")
    body = {"email": "A@Example.com", "password": "password123"}
    assert client.post(f"{API}/auth/login", json=body).status_code == 200


@pytest.mark.parametrize("path", ["/workspace", "/projects"])
def test_requires_authentication(make_client, path):
    assert TestClient(app).get(API + path).status_code == 401


@pytest.mark.parametrize("payload", [{"name": None}, {"status": "deleted"}, {"name": " "}])
def test_rejects_bad_updates(make_client, payload):
    client = make_client("a@example.com")
    project = client.post(f"{API}/projects", json={"name": "Website"}).json()
    response = client.patch(f"{API}/projects/{project['id']}", json=payload)
    assert response.status_code == 422


def test_project_details_and_team(make_client):
    client = make_client("a@example.com")
    details = {"client": "Acme", "starts": "2026-12-01", "ends": "2026-12-31", "team": [{"name": "Jane Doe", "role": "Project lead"}]}
    project = client.post(f"{API}/projects", json={"name": "Website", "details": details}).json()
    assert project["details"]["team"][0]["name"] == "Jane Doe"

    url = f"{API}/projects/{project['id']}"
    assert client.patch(url, json={"details": {**details, "ends": "2026-01-01"}}).status_code == 422
    assert client.patch(url, json={"status": "archived"}).json()["details"]["client"] == "Acme"


def test_business_profile_drives_overview_actions_and_campaign_audience(make_client):
    owner, other = make_client("profile-owner@example.com"), make_client("profile-other@example.com")
    empty = owner.get(f"{API}/workspace/profile").json()
    assert empty["complete"] is False
    assert empty["description"] == ""

    overview = owner.get(f"{API}/overview").json()
    assert overview["business"]["complete"] is False
    assert any(action["title"] == "Describe your business" for action in overview["actions"])

    profile = owner.put(
        f"{API}/workspace/profile",
        json={
            "description": "  A neighbourhood coffee roastery and cafe. ",
            "industry": "Hospitality",
            "audience": "Remote workers and local coffee lovers",
            "offerings": "Espresso, pour-over and wholesale beans",
            "website": "https://example.com",
            "tone": "Warm, direct and practical",
            "keywords": "freshly roasted, neighbourhood",
            "avoid": "guaranteed results, hype",
        },
    )
    assert profile.status_code == 200, profile.text
    saved = profile.json()
    assert saved["complete"] is True
    assert saved["description"] == "A neighbourhood coffee roastery and cafe."
    assert saved["audience"] == "Remote workers and local coffee lovers"
    assert saved["tone"] == "Warm, direct and practical"
    assert saved["keywords"] == "freshly roasted, neighbourhood"
    assert saved["avoid"] == "guaranteed results, hype"
    assert owner.get(f"{API}/workspace/profile").json() == saved
    assert other.get(f"{API}/workspace/profile").json()["description"] == ""

    overview = owner.get(f"{API}/overview").json()
    assert overview["business"]["industry"] == "Hospitality"
    assert not any(action["title"] == "Describe your business" for action in overview["actions"])

    campaign = owner.post(
        f"{API}/campaigns",
        json={
            "name": "Bean launch",
            "goal": "Product launch",
            "message": "Try our new single-origin roast this week.",
            "channels": ["facebook"],
        },
    )
    assert campaign.status_code == 201, campaign.text
    assert campaign.json()["brief"]["audience"] == "Remote workers and local coffee lovers"

    too_long = owner.put(f"{API}/workspace/profile", json={"description": "x" * 2001})
    assert too_long.status_code == 422
    assert owner.put(f"{API}/workspace/profile", json={"tone": "x" * 161}).status_code == 422
