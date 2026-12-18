"""Encrypt OAuth tokens at rest with Fernet keys derived from server secrets."""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

PREFIX = "enc:v1:"


class TokenCryptoError(Exception):
    """A stored token could not be decrypted."""


def _fernet() -> Fernet:
    raw = settings.TOKEN_ENCRYPTION_KEY or settings.SECRET_KEY
    try:
        if settings.TOKEN_ENCRYPTION_KEY:
            key = settings.TOKEN_ENCRYPTION_KEY.encode()
            Fernet(key)
        else:
            digest = hashlib.sha256(raw.encode()).digest()
            key = base64.urlsafe_b64encode(digest)
    except (ValueError, TypeError):
        digest = hashlib.sha256(raw.encode()).digest()
        key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_token(value: str | None) -> str | None:
    if value is None:
        return None
    return PREFIX + _fernet().encrypt(value.encode()).decode()


def decrypt_token(value: str | None) -> str | None:
    if value is None:
        return None
    if not value.startswith(PREFIX):
        # Tolerate unmigrated plaintext only long enough to preserve access.
        return value
    try:
        return _fernet().decrypt(value[len(PREFIX):].encode()).decode()
    except (InvalidToken, ValueError) as exc:
        raise TokenCryptoError("Stored connection token could not be decrypted.") from exc
