import os

os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-123"
os.environ["DATABASE_URL"] = "sqlite://"

os.environ["COOKIE_SECURE"] = "false"
os.environ["META_FEATURES"] = ""
# Keep unit tests deterministic even when the developer's root .env has a live
# LLM provider configured. Tests that exercise AI monkeypatch these settings.
os.environ["LLM_PROVIDER"] = ""
os.environ["LLM_API_KEY"] = ""
os.environ["LLM_MODEL"] = ""
os.environ["LLM_BASE_URL"] = ""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.database import get_db
from app.main import app


@pytest.fixture
def make_client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    def override():
        with Session() as db:
            yield db

    app.dependency_overrides[get_db] = override

    def make(email: str):
        client = TestClient(app)
        response = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Test User",
                "email": email,
                "password": "password123",
                "confirm_password": "password123",
            },
        )
        assert response.status_code == 201, response.text
        # Tests can seed provider-shaped rows directly when no live OAuth app exists.
        client.test_session = Session
        return client

    yield make
    app.dependency_overrides.clear()
