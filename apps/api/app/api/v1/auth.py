
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.db.database import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    GoogleAuthRequest,
    LoginRequest,
    RegisterRequest,
    UserResponse,
)
from app.services.auth_service import (
    google_login,
    login_user,
    register_user,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key="voquora_access_token",
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(
    data: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    result = register_user(data, db)
    set_auth_cookie(response, result.access_token)
    return result


@router.post("/login", response_model=AuthResponse)
def login(
    data: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    result = login_user(data, db)
    set_auth_cookie(response, result.access_token)
    return result


@router.post("/google", response_model=AuthResponse)
def google_auth(
    data: GoogleAuthRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    result = google_login(data, db)
    set_auth_cookie(response, result.access_token)
    return result


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(
        key="voquora_access_token",
        path="/",
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )
    return {"message": "Successfully logged out."}


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
):
    return current_user
