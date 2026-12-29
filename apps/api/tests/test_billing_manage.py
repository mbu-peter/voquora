import pytest
from fastapi import HTTPException

from app.api.v1 import billing as api
from app.core.config import settings


class Member:
    organization_id = 1


class EmptyDb:
    def get(self, *_):
        return None


def test_free_workspace_cannot_cancel():
    with pytest.raises(HTTPException) as error:
        api.cancel_plan(membership=Member(), db=EmptyDb())
    assert error.value.status_code == 409
