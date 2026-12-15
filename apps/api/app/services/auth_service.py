
from fastapi import HTTPException, status
from google.auth.transport import requests
from google.oauth2 import id_token
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
)
from app.models.user import User
from app.models.user_identity import UserIdentity
from app.services.workspace_service import create_workspace
from app.schemas.auth import (
    AuthResponse,
    GoogleAuthRequest,
    LoginRequest,
    RegisterRequest,
    UserResponse,
)


def _build_auth_response(user: User) -> AuthResponse:
    return AuthResponse(
        access_token=create_access_token(user.id),
        user=UserResponse(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            is_verified=user.is_verified,
        ),
    )


def register_user(data: RegisterRequest, db: Session) -> AuthResponse:
    existing_user = (
        db.query(User)
        .filter(User.email == data.email)
        .first()
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        full_name=data.full_name,
        email=data.email,
        password_hash=hash_password(data.password),
        is_verified=False,
    )

    db.add(user)
    create_workspace(user, db)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    db.refresh(user)

    return _build_auth_response(user)


def login_user(data: LoginRequest, db: Session) -> AuthResponse:
    user = (
        db.query(User)
        .filter(User.email == data.email)
        .first()
    )

    if (
        user is None
        or user.password_hash is None
        or not verify_password(data.password, user.password_hash)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive.",
        )

    return _build_auth_response(user)


def google_login(data: GoogleAuthRequest, db: Session) -> AuthResponse:
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google sign-in is not configured.",
        )

    try:
        claims = id_token.verify_oauth2_token(
            data.credential,
            requests.Request(),
            settings.GOOGLE_CLIENT_ID,
        )
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google credential.",
        )

    google_id = claims.get("sub")
    email = (claims.get("email") or "").lower()
    email_verified = claims.get("email_verified", False)
    full_name = claims.get("name") or "Voquora User"

    if not google_id or not email or not email_verified:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account information could not be verified.",
        )

    identity = (
        db.query(UserIdentity)
        .filter(
            UserIdentity.provider == "google",
            UserIdentity.provider_user_id == google_id,
        )
        .first()
    )

    if identity:
        user = identity.user

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account is inactive.",
            )

        return _build_auth_response(user)

    # Do not automatically link Google to an existing password account.
    existing_user = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "An account with this email already exists. "
                "Sign in using your existing method before linking Google."
            ),
        )

    user = User(
        full_name=full_name,
        email=email,
        password_hash=None,
        is_verified=True,
    )

    db.add(user)
    db.flush()

    identity = UserIdentity(
        user_id=user.id,
        provider="google",
        provider_user_id=google_id,
        provider_email=email,
    )

    db.add(identity)
    create_workspace(user, db)
    db.commit()
    db.refresh(user)

    return _build_auth_response(user)
