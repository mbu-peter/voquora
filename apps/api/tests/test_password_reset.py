from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.database import Base
from app.models.user import User
from app.services import password_reset


def setup():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine)
    user = User(id=1, email="a@example.com", full_name="Ann", password_hash="x")
    db.add(user)
    db.commit()
    return db, user


def test_code_works_once():
    db, user = setup()
    code = password_reset.issue_code(user, db)
    assert password_reset.use_code(user, code, db)
    assert not password_reset.use_code(user, code, db)


def test_code_locks_after_five_wrong_guesses():
    db, user = setup()
    code = password_reset.issue_code(user, db)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        assert not password_reset.use_code(user, wrong, db)
    assert not password_reset.use_code(user, code, db)


def test_cannot_ask_twice_in_a_minute():
    db, user = setup()
    assert password_reset.issue_code(user, db)
    assert password_reset.issue_code(user, db) is None
