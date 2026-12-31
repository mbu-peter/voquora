"""OAuth 2.0 client helpers for the connected social networks.

Each provider has its own authorize/token endpoints and scopes, but all of them
are handled through one authorization-code flow with CSRF state. X additionally
uses PKCE (S256). Provider apps and callback URLs are server configuration only;
workspace clients just see a Connect action for each network. Scopes cover both
automatic mention/review ingestion and publishing campaign posts.
"""

import base64
import hashlib
import secrets
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

import requests

from app.core.config import settings


class OAuthError(Exception):
    """A provider OAuth error with a message safe to show to workspace members."""


@dataclass(frozen=True)
class OAuthProvider:
    key: str
    label: str
    authorize_url: str
    token_url: str
    scopes: tuple[str, ...]
    env_names: tuple[str, str]
    uses_pkce: bool = False
    supports_refresh: bool = True

    def credentials(self) -> tuple[str | None, str | None]:
        first, second = self.env_names
        client_id = getattr(settings, first, None)
        client_secret = getattr(settings, second, None)
        return (client_id or None, client_secret or None)


META_BASE_SCOPES = (
    "pages_show_list",
    "pages_read_engagement",
    "pages_read_user_content",
    "pages_manage_posts",
    "instagram_basic",
    "instagram_manage_comments",
    "instagram_content_publish",
)
# Optional permissions. Request them only after Meta has approved them for your app,
# because asking for an unapproved permission makes the login dialog fail.
META_FEATURE_SCOPES = {"engage": ("pages_manage_engagement",)}


def feature_scopes() -> tuple[str, ...]:
    enabled = {item.strip() for item in settings.META_FEATURES.split(",") if item.strip()}
    return tuple(scope for name, scopes in META_FEATURE_SCOPES.items() if name in enabled for scope in scopes)


OAUTH_PROVIDERS: dict[str, OAuthProvider] = {
    "meta": OAuthProvider(
        key="meta",
        label="Facebook & Instagram",
        authorize_url=f"https://www.facebook.com/{settings.META_GRAPH_VERSION}/dialog/oauth",
        token_url=f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}/oauth/access_token",
        scopes=META_BASE_SCOPES + feature_scopes(),
        env_names=("META_APP_ID", "META_APP_SECRET"),
        supports_refresh=False,
    ),
    "x": OAuthProvider(
        key="x",
        label="X",
        authorize_url="https://x.com/i/oauth2/authorize",
        token_url="https://api.x.com/2/oauth2/token",
        scopes=("tweet.read", "tweet.write", "users.read", "offline.access"),
        env_names=("X_CLIENT_ID", "X_CLIENT_SECRET"),
        uses_pkce=True,
    ),
    "linkedin": OAuthProvider(
        key="linkedin",
        label="LinkedIn",
        authorize_url="https://www.linkedin.com/oauth/v2/authorization",
        token_url="https://www.linkedin.com/oauth/v2/accessToken",
        scopes=("r_organization_social", "r_organization_admin", "w_organization_social"),
        env_names=("LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"),
    ),
    "google": OAuthProvider(
        key="google",
        label="Google Business Profile",
        authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
        token_url="https://oauth2.googleapis.com/token",
        scopes=("https://www.googleapis.com/auth/business.manage",),
        env_names=("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
    ),
}


def provider_info() -> list[dict[str, Any]]:
    """Client-safe list of connectable social networks.

    Server credentials, callback URLs and scopes stay on the server; the
    workspace owner only sees a simple Connect action for each network.
    """
    return [
        {"key": provider.key, "label": provider.label}
        for provider in OAUTH_PROVIDERS.values()
    ]


def provider_readiness() -> list[dict[str, Any]]:
    """Expose customer-safe setup state and product capabilities."""
    result = []
    for provider in OAUTH_PROVIDERS.values():
        client_id, client_secret = provider.credentials()
        result.append({
            "key": provider.key,
            "label": provider.label,
            "configured": bool(client_id and (client_secret or provider.uses_pkce)),
            "capabilities": ["monitoring", "campaign_publishing"],
            "direct_publishing": provider.key == "meta",
        })
    return result


def callback_url(provider_key: str) -> str:
    base = (settings.API_PUBLIC_URL or "http://localhost:8000").rstrip("/")
    return f"{base}/api/v1/reputation/oauth/{provider_key}/callback"


def _provider(provider_key: str) -> OAuthProvider:
    provider = OAUTH_PROVIDERS.get(provider_key)
    if provider is None:
        raise OAuthError("That social network is not supported.")
    return provider


def create_pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)[:96]
    digest = hashlib.sha256(verifier.encode()).digest()
    challenge = base64.urlsafe_b64encode(digest).decode().rstrip("=")
    return verifier, challenge


def build_authorization_url(
    provider_key: str, state: str, code_challenge: str | None = None
) -> str:
    provider = _provider(provider_key)
    client_id, client_secret = provider.credentials()
    if provider_key == "x":
        if not client_id:
            raise OAuthError("X is not configured. Set X_CLIENT_ID on the server.")
    elif not (client_id and client_secret):
        raise OAuthError(
            f"{provider.label} is not configured. Set "
            f"{' and '.join(provider.env_names)} on the server."
        )
    params: dict[str, str] = {
        "client_id": client_id or "",
        "redirect_uri": callback_url(provider_key),
        "response_type": "code",
        "scope": " ".join(provider.scopes),
        "state": state,
    }
    if provider_key == "google":
        params.update({"access_type": "offline", "prompt": "consent"})
    if provider.uses_pkce:
        if not code_challenge:
            raise OAuthError("PKCE challenge is required for this provider.")
        params.update(
            {
                "code_challenge": code_challenge,
                "code_challenge_method": "S256",
            }
        )
    return f"{provider.authorize_url}?{urlencode(params)}"


def _safe_error(response: requests.Response, fallback: str) -> str:
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    message = None
    if isinstance(payload, dict):
        error = payload.get("error")
        if isinstance(error, dict):
            message = error.get("message") or error.get("error_user_msg")
        elif isinstance(error, str):
            message = payload.get("error_description") or error
        message = message or payload.get("message")
    if isinstance(message, str) and message.strip():
        return message.strip()[:300]
    return fallback


def _request_token(
    provider: OAuthProvider, *, data: dict[str, str], auth: Any = None, timeout: int = 15
) -> dict[str, Any]:
    try:
        response = requests.post(
            provider.token_url,
            data=data,
            headers={"Accept": "application/json"},
            auth=auth,
            timeout=timeout,
        )
    except requests.RequestException as exc:
        raise OAuthError(f"{provider.label} could not be reached. Try again.") from exc
    if response.status_code >= 400:
        detail = _safe_error(response, f"{provider.label} rejected the authorization request.")
        raise OAuthError(detail)
    try:
        payload = response.json()
    except ValueError as exc:
        raise OAuthError(f"{provider.label} returned an unreadable token response.") from exc
    if not isinstance(payload, dict) or not payload.get("access_token"):
        detail = _safe_error(response, f"{provider.label} did not return an access token.")
        raise OAuthError(detail)
    return payload


def exchange_code(
    provider_key: str, code: str, code_verifier: str | None = None
) -> dict[str, Any]:
    provider = _provider(provider_key)
    client_id, client_secret = provider.credentials()
    redirect_uri = callback_url(provider_key)
    auth = None

    if provider_key == "meta":
        if not (client_id and client_secret):
            raise OAuthError("Facebook & Instagram is not configured on the server.")
        try:
            short_response = requests.get(
                provider.token_url,
                params={
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": redirect_uri,
                    "code": code,
                },
                headers={"Accept": "application/json"},
                timeout=15,
            )
        except requests.RequestException as exc:
            raise OAuthError("Facebook & Instagram could not be reached. Try again.") from exc
        if short_response.status_code >= 400:
            raise OAuthError(
                _safe_error(short_response, "Facebook & Instagram rejected the authorization.")
            )
        try:
            short_payload = short_response.json()
        except ValueError as exc:
            raise OAuthError(
                "Facebook & Instagram returned an unreadable token response."
            ) from exc
        if not isinstance(short_payload, dict):
            raise OAuthError("Facebook & Instagram returned an unreadable token response.")
        short_token = short_payload.get("access_token")
        if not isinstance(short_token, str) or not short_token:
            raise OAuthError("Facebook & Instagram did not return an access token.")
        try:
            long_response = requests.get(
                provider.token_url,
                params={
                    "grant_type": "fb_exchange_token",
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "fb_exchange_token": short_token,
                },
                headers={"Accept": "application/json"},
                timeout=15,
            )
            long_payload = long_response.json() if long_response.status_code < 400 else {}
        except (requests.RequestException, ValueError):
            long_payload = {}
        if not isinstance(long_payload, dict):
            long_payload = {}
        token = long_payload.get("access_token") or short_token
        return {
            "access_token": token,
            "refresh_token": None,
            "expires_in": long_payload.get("expires_in") or short_payload.get("expires_in"),
            "scope": long_payload.get("scope") or " ".join(provider.scopes),
        }

    if provider_key == "x":
        if not client_id:
            raise OAuthError("X is not configured on the server.")
        if not code_verifier:
            raise OAuthError("X authorization requires a PKCE verifier.")
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "code_verifier": code_verifier,
        }
        if client_secret:
            auth = (client_id, client_secret)
        else:
            data["client_id"] = client_id
        return _request_token(provider, data=data, auth=auth)

    if provider_key == "linkedin":
        if not (client_id and client_secret):
            raise OAuthError("LinkedIn is not configured on the server.")
        return _request_token(
            provider,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "client_secret": client_secret,
            },
        )

    # Google
    if not (client_id and client_secret):
        raise OAuthError("Google Business Profile is not configured on the server.")
    return _request_token(
        provider,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": client_id,
            "client_secret": client_secret,
        },
    )


def refresh_access_token(provider_key: str, refresh_token: str) -> dict[str, Any]:
    provider = _provider(provider_key)
    if not provider.supports_refresh:
        raise OAuthError(f"{provider.label} connections must be reconnected by the user.")
    client_id, client_secret = provider.credentials()
    if provider_key == "x":
        if not client_id:
            raise OAuthError("X is not configured on the server.")
        data = {"grant_type": "refresh_token", "refresh_token": refresh_token}
        auth = (client_id, client_secret) if client_secret else None
        if not client_secret:
            data["client_id"] = client_id
        return _request_token(provider, data=data, auth=auth)
    if not (client_id and client_secret):
        raise OAuthError(f"{provider.label} is not configured on the server.")
    return _request_token(
        provider,
        data={
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "client_id": client_id,
            "client_secret": client_secret,
        },
    )


def revoke_token(provider_key: str, access_token: str | None) -> None:
    """Best-effort token revocation on disconnect; failures never block removal."""
    if not access_token:
        return
    provider = OAUTH_PROVIDERS.get(provider_key)
    if provider is None:
        return
    try:
        if provider_key == "google":
            requests.post(
                "https://oauth2.googleapis.com/revoke",
                data={"token": access_token},
                timeout=8,
            )
        elif provider_key == "meta":
            requests.delete(
                f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}/me/permissions",
                params={"access_token": access_token},
                timeout=8,
            )
        elif provider_key == "x":
            client_id, _ = provider.credentials()
            if client_id:
                requests.post(
                    "https://api.x.com/2/oauth2/revoke",
                    data={"token": access_token, "client_id": client_id},
                    timeout=8,
                )
    except requests.RequestException:
        return
