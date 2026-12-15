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
