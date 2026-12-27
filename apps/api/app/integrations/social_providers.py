"""Provider adapters for OAuth-connected social accounts.

Every adapter converts provider payloads into Voquora's normalized mention shape
and never invents content. Tokens stay on the connection model; adapters only
receive a decrypted access token for the duration of a request.
"""

import hashlib
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

import requests

from app.core.config import settings

GRAPH_API = f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}"
X_API = "https://api.x.com/2"
LINKEDIN_API = "https://api.linkedin.com/v2"
GOOGLE_ACCOUNTS_API = "https://mybusinessaccountmanagement.googleapis.com/v1"
GOOGLE_LOCATIONS_API = "https://mybusinessbusinessinformation.googleapis.com/v1"
GOOGLE_REVIEWS_API = "https://mybusiness.googleapis.com/v4"

PROVIDER_NAMES = {
    "facebook": "Facebook",
    "instagram": "Instagram",
    "x": "X",
    "linkedin": "LinkedIn",
    "google": "Google Business Profile",
}


class ProviderError(Exception):
    """A provider request failed with a message safe to show to users."""


class ProviderAuthError(ProviderError):
    """The provider token is invalid/expired and the account must be reconnected."""


@dataclass
class ConnectionDraft:
    provider: str
    external_account_id: str
    name: str
    handle: str | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    token_expires_at: datetime | None = None
    scopes: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_datetime(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, (int, float)):
        seconds = value / 1000 if value > 10_000_000_000 else value
        try:
            return datetime.fromtimestamp(seconds, tz=timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    if raw.isdigit():
        return _parse_datetime(int(raw))
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = datetime.strptime(raw, "%Y-%m-%dT%H:%M:%S%z")
        except ValueError:
            try:
                parsed = datetime.strptime(raw, "%Y-%m-%dT%H:%M:%S.%f%z")
            except ValueError:
                return None

    return parsed.astimezone(timezone.utc) if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _token_expiry(payload: dict[str, Any]) -> datetime | None:
    expires_in = payload.get("expires_in")
    try:
        seconds = int(expires_in) if expires_in is not None else None
    except (TypeError, ValueError):
        seconds = None
    if not seconds or seconds <= 0:
        return None
    from datetime import timedelta

    return _now() + timedelta(seconds=seconds)


def _error_message(response: requests.Response, fallback: str) -> tuple[str, bool]:
    """Return (safe message, is_auth_failure) from a provider error response."""
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    auth_failure = response.status_code == 401
    message = None
    if isinstance(payload, dict):
        error = payload.get("error")
        if isinstance(error, dict):
            message = error.get("message") or error.get("error_user_msg")
            code = str(error.get("code") or "")
            subcode = str(error.get("error_subcode") or "")
            if code in {"190", "102", "463", "467"} or subcode in {"463", "467"}:
                auth_failure = True
        elif isinstance(error, str):
            message = payload.get("error_description") or error
            if error in {"invalid_token", "expired_token"}:
                auth_failure = True
        message = message or payload.get("message")
    text = message.strip()[:300] if isinstance(message, str) and message.strip() else fallback
    return text, auth_failure


def _get_json(
    url: str,
    *,
    provider: str,
    token: str,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 20,
) -> dict[str, Any]:
    label = PROVIDER_NAMES.get(provider, provider.title())
    request_headers = {"Accept": "application/json", "Authorization": f"Bearer {token}"}
    if headers:
        request_headers.update(headers)
    try:
        response = requests.get(url, params=params, headers=request_headers, timeout=timeout)
    except requests.RequestException as exc:
        raise ProviderError(f"{label} could not be reached. Try again.") from exc
    if response.status_code >= 400:
        detail, auth_failure = _error_message(
            response, f"{label} returned an error (HTTP {response.status_code})."
        )
        if auth_failure:
            raise ProviderAuthError(
                f"{label} authorization expired or was revoked. Reconnect this account."
            )
        if response.status_code == 429:
            raise ProviderError(
                f"{label} is rate limiting requests. Voquora will try again on the next sync."
            )
        raise ProviderError(detail)
    try:
        payload = response.json()
    except ValueError as exc:
        raise ProviderError(f"{label} returned an unreadable response.") from exc
    if not isinstance(payload, dict):
        raise ProviderError(f"{label} returned an unreadable response.")
    return payload


def _optional_get_json(*args: Any, **kwargs: Any) -> dict[str, Any] | None:
    """Fetch an optional provider endpoint; ignore permission/availability errors."""
    try:
        return _get_json(*args, **kwargs)
    except ProviderAuthError:
        raise
    except ProviderError:
        return None


def _post_json(
    url: str,
    *,
    provider: str,
    token: str,
    payload: dict[str, Any],
    headers: dict[str, str] | None = None,
    timeout: int = 20,
) -> dict[str, Any]:
    """POST JSON to a provider API, normalizing failures the same way as reads."""
    label = PROVIDER_NAMES.get(provider, provider.title())
    request_headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}",
    }
    if headers:
        request_headers.update(headers)
    try:
        response = requests.post(
            url, json=payload, headers=request_headers, timeout=timeout
        )
    except requests.RequestException as exc:
        raise ProviderError(f"{label} could not be reached. Try again.") from exc
    if response.status_code >= 400:
        detail, auth_failure = _error_message(
            response, f"{label} returned an error (HTTP {response.status_code})."
        )
        if auth_failure:
            raise ProviderAuthError(
                f"{label} authorization expired or was revoked. Reconnect this account."
            )
        if response.status_code == 429:
            raise ProviderError(
                f"{label} is rate limiting requests. Try again in a moment."
            )
        raise ProviderError(detail)
    try:
        result = response.json()
    except ValueError:
        result = {}
    if not isinstance(result, dict):
        result = {}
    if not result:
        header_id = getattr(response, "headers", {}).get("x-restli-id")
        if isinstance(header_id, str) and header_id:
            result["_restli_id"] = header_id
    return result


# ---------------------------------------------------------------------------
# Discovery after OAuth callback
# ---------------------------------------------------------------------------


def discover_connections(provider: str, token_payload: dict[str, Any]) -> list[ConnectionDraft]:
    if provider == "meta":
        return _discover_meta(token_payload)
    if provider == "x":
        return _discover_x(token_payload)
    if provider == "linkedin":
        return _discover_linkedin(token_payload)
    if provider == "google":
        return _discover_google(token_payload)
    raise ProviderError("Unsupported provider.")


def _discover_meta(token_payload: dict[str, Any]) -> list[ConnectionDraft]:
    token = token_payload["access_token"]
    payload = _get_json(
        f"{GRAPH_API}/me/accounts",
        provider="facebook",
        token=token,
        params={
            "fields": "id,name,access_token,instagram_business_account{id,username,name}",
            "limit": 100,
        },
    )
    pages = payload.get("data")
    if not isinstance(pages, list) or not pages:
        raise ProviderError(
            "No Facebook Pages were found for this account. Make sure your Meta app "
            "has pages_show_list approval and that you manage at least one Page."
        )
    drafts: list[ConnectionDraft] = []
    scopes = token_payload.get("scope")
    for page in pages:
        if not isinstance(page, dict):
            continue
        page_id = str(page.get("id") or "")
        page_name = str(page.get("name") or "Facebook Page")
        if not page_id:
            continue
        page_token = str(page.get("access_token") or token)
        drafts.append(
            ConnectionDraft(
                provider="facebook",
                external_account_id=page_id,
                name=page_name[:160],
                access_token=page_token,
                scopes=scopes,
                metadata={"page_id": page_id},
            )
        )
        instagram = page.get("instagram_business_account")
        if isinstance(instagram, dict) and instagram.get("id"):
            username = instagram.get("username")
            handle = f"@{username}" if isinstance(username, str) and username else None
            ig_name = instagram.get("name") or (
                f"{page_name} on Instagram" if not username else f"@{username}"
            )
            drafts.append(
                ConnectionDraft(
                    provider="instagram",
                    external_account_id=str(instagram["id"]),
                    name=str(ig_name)[:160],
                    handle=handle,
                    access_token=page_token,
                    scopes=scopes,
                    metadata={
                        "page_id": page_id,
                        "instagram_user_id": str(instagram["id"]),
                    },
                )
            )
    if not drafts:
        raise ProviderError("No Facebook Pages were returned by Meta.")
    return drafts


def _discover_x(token_payload: dict[str, Any]) -> list[ConnectionDraft]:
    token = token_payload["access_token"]
    payload = _get_json(
        f"{X_API}/users/me",
        provider="x",
        token=token,
        params={"user.fields": "username,name,profile_image_url"},
    )
    data = payload.get("data")
    if not isinstance(data, dict) or not data.get("id"):
        raise ProviderError("X did not return the connected account.")
    user_id = str(data["id"])
    username = data.get("username") if isinstance(data.get("username"), str) else None
    display = data.get("name") if isinstance(data.get("name"), str) else None
    return [
        ConnectionDraft(
            provider="x",
            external_account_id=user_id,
            name=(display or (f"@{username}" if username else "X account"))[:160],
            handle=f"@{username}" if username else None,
            access_token=token,
            refresh_token=token_payload.get("refresh_token"),
            token_expires_at=_token_expiry(token_payload),
            scopes=token_payload.get("scope"),
            metadata={"user_id": user_id, "username": username},
        )
    ]


def _urn_id(value: Any) -> str | None:
    if isinstance(value, dict):
        raw = value.get("id") or value.get("$URN") or value.get("urn")
        return str(raw) if raw else None
    if isinstance(value, str) and value:
        return value.rsplit(":", 1)[-1]
    return None


def _discover_linkedin(token_payload: dict[str, Any]) -> list[ConnectionDraft]:
    token = token_payload["access_token"]
    payload = _get_json(
        f"{LINKEDIN_API}/organizationAcls",
        provider="linkedin",
        token=token,
        params={
            "q": "roleAssignee",
            "role": "ADMINISTRATOR",
            "projection": "(elements*(organization~(id,localizedName,vanityName)))",
        },
        headers={"X-Restli-Protocol-Version": "2.0.0"},
    )
    elements = payload.get("elements")
    if not isinstance(elements, list) or not elements:
        raise ProviderError(
            "No LinkedIn organization pages were found where you are an administrator. "
            "Your LinkedIn app needs the Community Management API and organization scopes."
        )
    drafts: list[ConnectionDraft] = []
    seen: set[str] = set()
    for element in elements:
        if not isinstance(element, dict):
            continue
        org = element.get("organization")
        org_id = _urn_id(org)
        if not org_id or org_id in seen:
            continue
        seen.add(org_id)
        org_name = org.get("localizedName") if isinstance(org, dict) else None
        vanity = org.get("vanityName") if isinstance(org, dict) else None
        draft_name = (
            org_name
            if isinstance(org_name, str) and org_name.strip()
            else f"LinkedIn organization {org_id}"
        )
        drafts.append(
            ConnectionDraft(
                provider="linkedin",
                external_account_id=org_id,
                name=draft_name[:160],
                handle=f"@{vanity}" if isinstance(vanity, str) and vanity else None,
                access_token=token,
                refresh_token=token_payload.get("refresh_token"),
                token_expires_at=_token_expiry(token_payload),
                scopes=token_payload.get("scope"),
                metadata={
                    "organization_urn": f"urn:li:organization:{org_id}",
                    "organization_id": org_id,
                },
            )
        )
    if not drafts:
        raise ProviderError("LinkedIn did not return any manageable organization pages.")
    return drafts


def _discover_google(token_payload: dict[str, Any]) -> list[ConnectionDraft]:
    token = token_payload["access_token"]
    accounts_payload = _get_json(
        f"{GOOGLE_ACCOUNTS_API}/accounts",
        provider="google",
        token=token,
        params={"pageSize": 100},
    )
    accounts = accounts_payload.get("accounts")
    if not isinstance(accounts, list) or not accounts:
        raise ProviderError(
            "No Google Business Profile accounts were found for this Google account. "
            "Make sure the Business Profile APIs are enabled and this account manages a location."
        )
    drafts: list[ConnectionDraft] = []
    for account in accounts:
        if not isinstance(account, dict):
            continue
        account_name = account.get("name")
        if not isinstance(account_name, str) or "/" not in account_name:
            continue
        account_id = account_name.rsplit("/", 1)[-1]
        account_display = account.get("accountName") or f"Google account {account_id}"
        locations_payload = _get_json(
            f"{GOOGLE_LOCATIONS_API}/{account_name}/locations",
            provider="google",
            token=token,
            params={"readMask": "name,title", "pageSize": 100},
        )
        locations = locations_payload.get("locations")
        if not isinstance(locations, list):
            continue
        for location in locations:
            if not isinstance(location, dict):
                continue
            location_name = location.get("name")
            if not isinstance(location_name, str) or "/" not in location_name:
                continue
            location_id = location_name.rsplit("/", 1)[-1]
            title = location.get("title") or f"Location {location_id}"
            drafts.append(
                ConnectionDraft(
                    provider="google",
                    external_account_id=f"{account_id}:{location_id}",
                    name=str(title)[:160],
                    access_token=token,
                    refresh_token=token_payload.get("refresh_token"),
                    token_expires_at=_token_expiry(token_payload),
                    scopes=token_payload.get("scope"),
                    metadata={
                        "account_id": account_id,
                        "location_id": location_id,
                        "account_name": account_display,
                        "location_name": str(title),
                    },
                )
            )
    if not drafts:
        raise ProviderError(
            "No Google Business Profile locations were found. Add a location or grant access to one."
        )
    return drafts


# ---------------------------------------------------------------------------
# Mention fetching
# ---------------------------------------------------------------------------


def _connection_meta(connection: Any) -> dict[str, Any]:
    meta = getattr(connection, "provider_metadata", None) or getattr(connection, "metadata", None)
    return meta if isinstance(meta, dict) else {}


def fetch_mentions(connection: Any, access_token: str) -> list[dict[str, Any]]:
    provider = connection.provider
    if provider == "facebook":
        return _fetch_facebook(connection, access_token)
    if provider == "instagram":
        return _fetch_instagram(connection, access_token)
    if provider == "x":
        return _fetch_x(connection, access_token)
    if provider == "linkedin":
        return _fetch_linkedin(connection, access_token)
    if provider == "google":
        return _fetch_google(connection, access_token)
    raise ProviderError("Unsupported connection provider.")


def _meta_comment_row(comment: dict[str, Any], **extra: Any) -> dict[str, Any] | None:
    text = comment.get("message")
    if not isinstance(text, str) or not text.strip():
        return None
    author = comment.get("from") if isinstance(comment.get("from"), dict) else {}
    return {
        "provider_data": {
            "likes": comment.get("like_count"),
            **extra,
        },
        "author_name": (str(author.get("name"))[:150] if author.get("name") else None),
        "author_handle": None,
        "content": text.strip()[:5000],
        "url": comment.get("permalink_url") if isinstance(comment.get("permalink_url"), str) else None,
        "published_at": _parse_datetime(comment.get("created_time")) or _now(),
    }


def _fetch_facebook(connection: Any, access_token: str) -> list[dict[str, Any]]:
    meta = _connection_meta(connection)
    page_id = str(meta.get("page_id") or connection.external_account_id)
    mentions: list[dict[str, Any]] = []

    feed = _get_json(
        f"{GRAPH_API}/{page_id}/feed",
        provider="facebook",
        token=access_token,
        params={
            "fields": (
                "id,message,created_time,permalink_url,from,"
                "comments.limit(50){id,message,created_time,from,permalink_url,like_count}"
            ),
            "limit": 25,
        },
    )
    for post in feed.get("data", []) if isinstance(feed.get("data"), list) else []:
        if not isinstance(post, dict):
            continue
        comments = (post.get("comments") or {}).get("data") if isinstance(post.get("comments"), dict) else None
        for comment in comments if isinstance(comments, list) else []:
            if not isinstance(comment, dict) or not comment.get("id"):
                continue
            author = comment.get("from") if isinstance(comment.get("from"), dict) else {}
            if str(author.get("id") or "") == page_id:
                continue
            row = _meta_comment_row(
                comment,
                post_id=post.get("id"),
                post_message=(post.get("message") or "")[:300],
            )
            if row is None:
                continue
            if not row["url"] and isinstance(post.get("permalink_url"), str):
                row["url"] = post["permalink_url"]
            mentions.append(
                {
                    "external_id": f"fb-comment:{comment['id']}",
                    "kind": "comment",
                    "author_handle": None,
                    "rating": None,
                    **row,
                }
            )

    tagged = _optional_get_json(
        f"{GRAPH_API}/{page_id}/tagged",
        provider="facebook",
        token=access_token,
        params={"fields": "id,message,created_time,permalink_url,from", "limit": 25},
    )
    for post in tagged.get("data", []) if isinstance(tagged, dict) and isinstance(tagged.get("data"), list) else []:
        if not isinstance(post, dict) or not post.get("id"):
            continue
        text = post.get("message")
        if not isinstance(text, str) or not text.strip():
            continue
        author = post.get("from") if isinstance(post.get("from"), dict) else {}
        mentions.append(
            {
                "external_id": f"fb-tag:{post['id']}",
                "kind": "mention",
                "author_name": str(author.get("name"))[:150] if author.get("name") else None,
                "author_handle": None,
                "content": text.strip()[:5000],
                "url": post.get("permalink_url") if isinstance(post.get("permalink_url"), str) else None,
                "rating": None,
                "published_at": _parse_datetime(post.get("created_time")) or _now(),
                "provider_data": {"likes": None},
            }
        )

    ratings = _optional_get_json(
        f"{GRAPH_API}/{page_id}/ratings",
        provider="facebook",
        token=access_token,
        params={
            "fields": "reviewer,rating,review_text,created_time,recommendation_type",
            "limit": 25,
        },
    )
    for review in ratings.get("data", []) if isinstance(ratings, dict) and isinstance(ratings.get("data"), list) else []:
        if not isinstance(review, dict):
            continue
        raw_rating = review.get("rating")
        try:
            rating = max(1, min(5, int(raw_rating))) if raw_rating is not None else None
        except (TypeError, ValueError):
            rating = None
        text = review.get("review_text")
        reviewer = review.get("reviewer") if isinstance(review.get("reviewer"), dict) else {}
        reviewer_id = str(reviewer.get("id") or reviewer.get("name") or "")
        created = review.get("created_time")
        if isinstance(text, str) and text.strip():
            content = text.strip()[:5000]
        elif rating is not None:
            content = f"{rating}-star Facebook rating with no comment"
        else:
            continue
        fingerprint = hashlib.sha1(
            f"{page_id}|{reviewer_id}|{created}|{rating}|{content}".encode()
        ).hexdigest()[:24]
        mentions.append(
            {
                "external_id": f"fb-review:{fingerprint}",
                "kind": "review",
                "author_name": str(reviewer.get("name"))[:150] if reviewer.get("name") else None,
                "author_handle": None,
                "content": content,
                "url": f"https://www.facebook.com/{page_id}/reviews",
                "rating": rating,
                "published_at": _parse_datetime(created) or _now(),
                "provider_data": {
                    "recommendation_type": review.get("recommendation_type"),
                    "reviewer_id": reviewer.get("id"),
                },
            }
        )
    return mentions


def _fetch_instagram(connection: Any, access_token: str) -> list[dict[str, Any]]:
    meta = _connection_meta(connection)
    ig_user_id = str(meta.get("instagram_user_id") or connection.external_account_id)
    own_handle = (connection.handle or "").lstrip("@").lower()
    mentions: list[dict[str, Any]] = []

    media = _get_json(
        f"{GRAPH_API}/{ig_user_id}/media",
        provider="instagram",
        token=access_token,
        params={
            "fields": (
                "id,caption,permalink,timestamp,media_type,"
                "comments.limit(50){id,text,timestamp,username,like_count}"
            ),
            "limit": 25,
        },
    )
    for item in media.get("data", []) if isinstance(media.get("data"), list) else []:
        if not isinstance(item, dict):
            continue
        comments = (item.get("comments") or {}).get("data") if isinstance(item.get("comments"), dict) else None
        for comment in comments if isinstance(comments, list) else []:
            if not isinstance(comment, dict) or not comment.get("id"):
                continue
            username = str(comment.get("username") or "").strip()
            if own_handle and username.lower() == own_handle:
                continue
            text = comment.get("text")
            if not isinstance(text, str) or not text.strip():
                continue
            mentions.append(
                {
                    "external_id": f"ig-comment:{comment['id']}",
                    "kind": "comment",
                    "author_name": username or None,
                    "author_handle": f"@{username}" if username else None,
                    "content": text.strip()[:5000],
                    "url": item.get("permalink") if isinstance(item.get("permalink"), str) else None,
                    "rating": None,
                    "published_at": _parse_datetime(comment.get("timestamp")) or _now(),
                    "provider_data": {
                        "media_id": item.get("id"),
                        "media_caption": (item.get("caption") or "")[:300],
                        "likes": comment.get("like_count"),
                    },
                }
            )

    tags = _optional_get_json(
        f"{GRAPH_API}/{ig_user_id}/tags",
        provider="instagram",
        token=access_token,
        params={"fields": "id,caption,permalink,timestamp,username", "limit": 25},
    )
    for item in tags.get("data", []) if isinstance(tags, dict) and isinstance(tags.get("data"), list) else []:
        if not isinstance(item, dict) or not item.get("id"):
            continue
        caption = item.get("caption")
        content = caption.strip()[:5000] if isinstance(caption, str) and caption.strip() else (
            "Tagged your business in an Instagram post with no caption."
        )
        username = str(item.get("username") or "").strip()
        mentions.append(
            {
                "external_id": f"ig-tag:{item['id']}",
                "kind": "mention",
                "author_name": username or None,
                "author_handle": f"@{username}" if username else None,
                "content": content,
                "url": item.get("permalink") if isinstance(item.get("permalink"), str) else None,
                "rating": None,
                "published_at": _parse_datetime(item.get("timestamp")) or _now(),
                "provider_data": {"media_id": item.get("id")},
            }
        )
    return mentions


def _fetch_x(connection: Any, access_token: str) -> list[dict[str, Any]]:
    meta = _connection_meta(connection)
    user_id = str(meta.get("user_id") or connection.external_account_id)
    payload = _get_json(
        f"{X_API}/users/{user_id}/mentions",
        provider="x",
        token=access_token,
        params={
            "max_results": 100,
            "tweet.fields": "created_at,author_id,public_metrics,conversation_id,lang",
            "expansions": "author_id",
            "user.fields": "username,name",
        },
    )
    users: dict[str, dict[str, Any]] = {}
    includes = payload.get("includes")
    if isinstance(includes, dict) and isinstance(includes.get("users"), list):
        for user in includes["users"]:
            if isinstance(user, dict) and user.get("id"):
                users[str(user["id"])] = user
    mentions: list[dict[str, Any]] = []
    for tweet in payload.get("data", []) if isinstance(payload.get("data"), list) else []:
        if not isinstance(tweet, dict) or not tweet.get("id"):
            continue
        author_id = str(tweet.get("author_id") or "")
        if author_id == user_id:
            continue
        text = tweet.get("text")
        if not isinstance(text, str) or not text.strip():
            continue
        author = users.get(author_id, {})
        username = author.get("username")
        author_name = author.get("name")
        mentions.append(
            {
                "external_id": f"x:{tweet['id']}",
                "kind": "mention",
                "author_name": str(author_name)[:150] if author_name else None,
                "author_handle": f"@{username}" if isinstance(username, str) and username else None,
                "content": text.strip()[:5000],
                "url": (
                    f"https://x.com/{username}/status/{tweet['id']}"
                    if isinstance(username, str) and username
                    else f"https://x.com/i/web/status/{tweet['id']}"
                ),
                "rating": None,
                "published_at": _parse_datetime(tweet.get("created_at")) or _now(),
                "provider_data": {
                    "likes": (tweet.get("public_metrics") or {}).get("like_count"),
                    "replies": (tweet.get("public_metrics") or {}).get("reply_count"),
                    "reposts": (tweet.get("public_metrics") or {}).get("retweet_count"),
                    "quotes": (tweet.get("public_metrics") or {}).get("quote_count"),
                    "conversation_id": tweet.get("conversation_id"),
                    "lang": tweet.get("lang"),
                },
            }
        )
    return mentions


def _fetch_linkedin(connection: Any, access_token: str) -> list[dict[str, Any]]:
    meta = _connection_meta(connection)
    org_urn = str(
        meta.get("organization_urn")
        or f"urn:li:organization:{connection.external_account_id}"
    )
    headers = {"X-Restli-Protocol-Version": "2.0.0"}
    payload = _get_json(
        f"{LINKEDIN_API}/ugcPosts",
        provider="linkedin",
        token=access_token,
        params={
            "q": "authors",
            "authors": f"List({org_urn})",
            "count": 20,
            "sortBy": "LAST_MODIFIED",
        },
        headers=headers,
    )
    mentions: list[dict[str, Any]] = []
    elements = payload.get("elements")
    for post in elements if isinstance(elements, list) else []:
        if not isinstance(post, dict):
            continue
        post_urn = post.get("id") or post.get("$URN")
        if not isinstance(post_urn, str) or not post_urn:
            continue
        post_url = f"https://www.linkedin.com/feed/update/{post_urn}/"
        comments_payload = _optional_get_json(
            f"{LINKEDIN_API}/socialActions/{quote(post_urn, safe='')}/comments",
            provider="linkedin",
            token=access_token,
            params={"count": 50},
            headers=headers,
        )
        comments = comments_payload.get("elements") if isinstance(comments_payload, dict) else None
        for comment in comments if isinstance(comments, list) else []:
            if not isinstance(comment, dict):
                continue
            message = comment.get("message")
            text = message.get("text") if isinstance(message, dict) else None
            if not isinstance(text, str) or not text.strip():
                continue
            created = comment.get("created")
            created_ms = created.get("time") if isinstance(created, dict) else None
            actor = comment.get("actor") if isinstance(comment.get("actor"), str) else None
            comment_urn = comment.get("$URN") or comment.get("id")
            if not isinstance(comment_urn, str) or not comment_urn:
                comment_urn = hashlib.sha1(
                    f"{post_urn}|{actor}|{created_ms}|{text}".encode()
                ).hexdigest()[:24]
            mentions.append(
                {
                    "external_id": f"li-comment:{comment_urn}"[:300],
                    "kind": "comment",
                    "author_name": "LinkedIn member",
                    "author_handle": None,
                    "content": text.strip()[:5000],
                    "url": post_url,
                    "rating": None,
                    "published_at": _parse_datetime(created_ms) or _now(),
                    "provider_data": {
                        "post_urn": post_urn,
                        "actor": actor,
                        "likes": comment.get("likesSummary"),
                    },
                }
            )
    return mentions


GOOGLE_RATINGS = {"ONE": 1, "TWO": 2, "THREE": 3, "FOUR": 4, "FIVE": 5}


def _google_rating(value: Any) -> int | None:
    if isinstance(value, int):
        return max(1, min(5, value))
    if isinstance(value, str):
        if value.upper() in GOOGLE_RATINGS:
            return GOOGLE_RATINGS[value.upper()]
        if value.isdigit():
            return max(1, min(5, int(value)))
    return None


def _fetch_google(connection: Any, access_token: str) -> list[dict[str, Any]]:
    meta = _connection_meta(connection)
    account_id = str(meta.get("account_id") or "")
    location_id = str(meta.get("location_id") or "")
    if not account_id or not location_id:
        # Accept external_account_id formatted as "{account_id}:{location_id}".
        parts = connection.external_account_id.split(":", 1)
        if len(parts) == 2:
            account_id, location_id = parts
    if not account_id or not location_id:
        raise ProviderError("Google Business Profile connection is missing its location id.")
    payload = _get_json(
        f"{GOOGLE_REVIEWS_API}/accounts/{account_id}/locations/{location_id}/reviews",
        provider="google",
        token=access_token,
        params={"pageSize": 50},
    )
    mentions: list[dict[str, Any]] = []
    reviews = payload.get("reviews")
    for review in reviews if isinstance(reviews, list) else []:
        if not isinstance(review, dict):
            continue
        review_id = review.get("reviewId") or review.get("name")
        if not review_id:
            continue
        rating = _google_rating(review.get("starRating"))
        comment = review.get("comment")
        if isinstance(comment, str) and comment.strip():
            content = comment.strip()[:5000]
        elif rating is not None:
            content = f"{rating}-star Google review with no comment"
        else:
            continue
        reviewer = review.get("reviewer") if isinstance(review.get("reviewer"), dict) else {}
        reply = review.get("reviewReply") if isinstance(review.get("reviewReply"), dict) else None
        mentions.append(
            {
                "external_id": f"google:{location_id}:{review_id}"[:300],
                "kind": "review",
                "author_name": (
                    str(reviewer.get("displayName"))[:150]
                    if reviewer.get("displayName")
                    else "Google user"
                ),
                "author_handle": None,
                "content": content,
                "url": None,
                "rating": rating,
                "published_at": _parse_datetime(review.get("createTime") or review.get("updateTime")) or _now(),
                "provider_data": {
                    "review_name": review.get("name"),
                    "location_id": location_id,
                    "account_id": account_id,
                    "has_reply": bool(reply and reply.get("comment")),
                    "reply_updated_at": review.get("updateTime"),
                },
            }
        )
    return mentions


# ---------------------------------------------------------------------------
# Publishing campaign posts and fetching post performance
# ---------------------------------------------------------------------------


def _fit_x_text(text: str, link: str | None) -> str:
    if len(text) <= 280:
        return text
    if link and len(link) < 250 and link in text:
        prefix = text.replace(link, "", 1).strip()
        budget = max(20, 280 - len(link) - 2)
        return f"{prefix[:budget].rstrip()} {link}"
    return text[:277].rstrip() + "..."


def _wait_for_instagram_container(creation_id: str, access_token: str) -> None:
    """Instagram processes the image asynchronously. Publishing too early fails with 'media not ready'."""
    for attempt in range(12):
        info = _get_json(
            f"{GRAPH_API}/{creation_id}",
            provider="instagram",
            token=access_token,
            params={"fields": "status_code,status"},
        )
        state = str(info.get("status_code") or "").upper()
        if state == "FINISHED":
            return
        if state in {"ERROR", "EXPIRED"}:
            detail = str(info.get("status") or state).strip()
            raise ProviderError(f"Instagram could not process the image: {detail}")
        time.sleep(min(2 + attempt // 3, 5))
    raise ProviderError("Instagram is still processing the image. Try again in a minute.")


def publish_post(
    connection: Any,
    access_token: str,
    *,
    text: str,
    link: str | None = None,
    media_url: str | None = None,
) -> dict[str, Any]:
    """Publish a campaign post for one connected account.

    Returns ``{"external_id", "url", "provider_data"}`` so the campaign can
    track the published post and later ingest the comments it produces.
    """
    provider = connection.provider
    meta = _connection_meta(connection)
    text = text.strip()[:5000]
    if not text:
        raise ProviderError("Campaign content is empty.")

    if provider == "facebook":
        page_id = str(meta.get("page_id") or connection.external_account_id)
        if media_url and media_url.lower().startswith(("http://", "https://")):
            # A photo post. The link goes in the caption because photo posts have no link field.
            caption = f"{text}\n\n{link}" if link and link not in text else text
            result = _post_json(
                f"{GRAPH_API}/{page_id}/photos",
                provider="facebook",
                token=access_token,
                payload={"url": media_url, "caption": caption},
            )
            post_id = str(result.get("post_id") or result.get("id") or "")
        else:
            payload: dict[str, Any] = {"message": text}
            if link:
                payload["link"] = link
            result = _post_json(
                f"{GRAPH_API}/{page_id}/feed",
                provider="facebook",
                token=access_token,
                payload=payload,
            )
            post_id = str(result.get("id") or "")
        if not post_id:
            raise ProviderError("Facebook did not return the published post id.")
        return {
            "external_id": post_id[:300],
            "url": f"https://www.facebook.com/{post_id}",
            "provider_data": {"page_id": page_id},
        }

    if provider == "instagram":
        ig_user_id = str(meta.get("instagram_user_id") or connection.external_account_id)
        if not media_url or not media_url.lower().startswith(("http://", "https://")):
            raise ProviderError(
                "Instagram posts need a public image URL. Add a public image URL or share it from the Instagram app."
            )
        container = _post_json(
            f"{GRAPH_API}/{ig_user_id}/media",
            provider="instagram",
            token=access_token,
            payload={"image_url": media_url, "caption": text},
        )
        creation_id = str(container.get("id") or "")
        if not creation_id:
            raise ProviderError("Instagram did not create the media container.")
        _wait_for_instagram_container(creation_id, access_token)
        result = _post_json(
            f"{GRAPH_API}/{ig_user_id}/media_publish",
            provider="instagram",
            token=access_token,
            payload={"creation_id": creation_id},
        )
        media_id = str(result.get("id") or "")
        if not media_id:
            raise ProviderError("Instagram did not return the published media id.")
        permalink_payload = _optional_get_json(
            f"{GRAPH_API}/{media_id}",
            provider="instagram",
            token=access_token,
            params={"fields": "permalink"},
        )
        permalink = (
            permalink_payload.get("permalink")
            if isinstance(permalink_payload, dict)
            else None
        )
        return {
            "external_id": media_id[:300],
            "url": (
                permalink
                if isinstance(permalink, str) and permalink
                else "https://www.instagram.com/"
            ),
            "provider_data": {"ig_user_id": ig_user_id},
        }

    if provider == "x":
        user_id = str(meta.get("user_id") or connection.external_account_id)
        username = meta.get("username")
        payload_text = _fit_x_text(text, link)
        result = _post_json(
            f"{X_API}/tweets",
            provider="x",
            token=access_token,
            payload={"text": payload_text},
        )
        tweet = result.get("data") if isinstance(result.get("data"), dict) else {}
        tweet_id = str(tweet.get("id") or "")
        if not tweet_id:
            raise ProviderError("X did not return the published post id.")
        url = (
            f"https://x.com/{username}/status/{tweet_id}"
            if isinstance(username, str) and username
            else f"https://x.com/i/web/status/{tweet_id}"
        )
        return {
            "external_id": tweet_id[:300],
            "url": url,
            "provider_data": {"user_id": user_id},
        }

    if provider == "linkedin":
        org_urn = str(
            meta.get("organization_urn")
            or f"urn:li:organization:{connection.external_account_id}"
        )
        share_content: dict[str, Any] = {
            "shareCommentary": {"text": text},
            "shareMediaCategory": "ARTICLE" if link else "NONE",
        }
        if link:
            share_content["media"] = [{"status": "READY", "originalUrl": link}]
        result = _post_json(
            f"{LINKEDIN_API}/ugcPosts",
            provider="linkedin",
            token=access_token,
            payload={
                "author": org_urn,
                "lifecycleState": "PUBLISHED",
                "specificContent": {"com.linkedin.ugc.ShareContent": share_content},
                "visibility": {
                    "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC"
                },
            },
            headers={"X-Restli-Protocol-Version": "2.0.0"},
        )
        post_urn = str(result.get("id") or result.get("_restli_id") or "")
        if not post_urn:
            raise ProviderError("LinkedIn did not return the published post id.")
        return {
            "external_id": post_urn[:300],
            "url": f"https://www.linkedin.com/feed/update/{post_urn}/",
            "provider_data": {"organization_urn": org_urn},
        }

    if provider == "google":
        account_id = str(meta.get("account_id") or "")
        location_id = str(meta.get("location_id") or "")
        if (not account_id or not location_id) and ":" in connection.external_account_id:
            account_id, location_id = connection.external_account_id.split(":", 1)
        if not account_id or not location_id:
            raise ProviderError(
                "Google Business Profile connection is missing its location id."
            )
        payload: dict[str, Any] = {
            "summary": text,
            "languageCode": "en",
            "topicType": "STANDARD",
        }
        if link:
            payload["callToAction"] = {"actionType": "LEARN_MORE", "url": link}
        result = _post_json(
            f"{GOOGLE_REVIEWS_API}/accounts/{account_id}/locations/{location_id}/localPosts",
            provider="google",
            token=access_token,
            payload=payload,
        )
        post_name = str(result.get("name") or "")
        if not post_name:
            raise ProviderError(
                "Google Business Profile did not return the published update id."
            )
        return {
            "external_id": post_name[:300],
            "url": None,
            "provider_data": {"account_id": account_id, "location_id": location_id},
        }

    raise ProviderError("Unsupported connection provider.")


def fetch_account_stats(connection: Any, access_token: str) -> dict[str, Any]:
    """Followers plus likes, comments and shares on posts from the last 30 days.

    Uses stable object fields rather than Insights metrics, which Meta keeps
    retiring. Only the 50 most recent posts are read.
    """
    meta = _connection_meta(connection)
    cutoff = _now() - timedelta(days=30)
    totals = {"posts": 0, "likes": 0, "comments": 0, "shares": 0}

    def count(node: Any) -> int:
        summary = node.get("summary") if isinstance(node, dict) else None
        return int((summary or {}).get("total_count") or 0)

    if connection.provider == "facebook":
        page_id = str(meta.get("page_id") or connection.external_account_id)
        page = _get_json(f"{GRAPH_API}/{page_id}", provider="facebook", token=access_token, params={"fields": "followers_count,fan_count"})
        followers = page.get("followers_count") if page.get("followers_count") is not None else page.get("fan_count")
        posts = _get_json(
            f"{GRAPH_API}/{page_id}/posts",
            provider="facebook",
            token=access_token,
            params={"fields": "created_time,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares", "limit": 50},
        )
        for post in posts.get("data", []) if isinstance(posts.get("data"), list) else []:
            created = _parse_datetime(post.get("created_time")) if isinstance(post, dict) else None
            if created is None or created < cutoff:
                continue
            totals["posts"] += 1
            totals["likes"] += count(post.get("reactions"))
            totals["comments"] += count(post.get("comments"))
            totals["shares"] += int((post.get("shares") or {}).get("count") or 0) if isinstance(post.get("shares"), dict) else 0
    elif connection.provider == "instagram":
        ig_id = str(meta.get("instagram_user_id") or connection.external_account_id)
        profile = _get_json(f"{GRAPH_API}/{ig_id}", provider="instagram", token=access_token, params={"fields": "followers_count,media_count"})
        followers = profile.get("followers_count")
        media = _get_json(f"{GRAPH_API}/{ig_id}/media", provider="instagram", token=access_token, params={"fields": "timestamp,like_count,comments_count", "limit": 50})
        for item in media.get("data", []) if isinstance(media.get("data"), list) else []:
            created = _parse_datetime(item.get("timestamp")) if isinstance(item, dict) else None
            if created is None or created < cutoff:
                continue
            totals["posts"] += 1
            totals["likes"] += int(item.get("like_count") or 0)
            totals["comments"] += int(item.get("comments_count") or 0)
    else:
        raise ProviderError("Statistics are only available for Facebook and Instagram.")
    return {"followers": int(followers) if isinstance(followers, (int, float)) else None, **totals}


def fetch_post_metrics(
    connection: Any, access_token: str, external_post_id: str
) -> dict[str, Any]:
    """Fetch only metrics actually returned by the provider for this post."""
    provider = connection.provider

    def count(value: Any) -> int | None:
        if value is None:
            return None
        try:
            return max(0, int(value))
        except (TypeError, ValueError):
            return None

    if provider == "facebook":
        payload = _get_json(
            f"{GRAPH_API}/{external_post_id}",
            provider="facebook",
            token=access_token,
            params={"fields": "reactions.summary(true).limit(0),comments.summary(true).limit(0),shares"},
        )
        result: dict[str, Any] = {}
        likes = (payload.get("reactions") or {}).get("summary") if isinstance(payload.get("reactions"), dict) else None
        comments = (payload.get("comments") or {}).get("summary") if isinstance(payload.get("comments"), dict) else None
        shares = payload.get("shares") if isinstance(payload.get("shares"), dict) else None
        for key, value in (
            ("likes", likes.get("total_count") if isinstance(likes, dict) else None),
            ("comments", comments.get("total_count") if isinstance(comments, dict) else None),
            ("shares", shares.get("count") if isinstance(shares, dict) else None),
        ):
            parsed = count(value)
            if parsed is not None:
                result[key] = parsed
        return result

    if provider == "instagram":
        payload = _get_json(
            f"{GRAPH_API}/{external_post_id}",
            provider="instagram",
            token=access_token,
            params={"fields": "like_count,comments_count"},
        )
        result = {}
        for key, field in (("likes", "like_count"), ("comments", "comments_count")):
            parsed = count(payload.get(field))
            if parsed is not None:
                result[key] = parsed
        return result

    if provider == "x":
        payload = _get_json(
            f"{X_API}/tweets/{external_post_id}",
            provider="x",
            token=access_token,
            params={"tweet.fields": "public_metrics"},
        )
        data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
        metrics = data.get("public_metrics") if isinstance(data.get("public_metrics"), dict) else {}
        result = {}
        for key, field in (("likes", "like_count"), ("comments", "reply_count"), ("impressions", "impression_count")):
            parsed = count(metrics.get(field))
            if parsed is not None:
                result[key] = parsed
        retweets = count(metrics.get("retweet_count"))
        quotes = count(metrics.get("quote_count"))
        if retweets is not None or quotes is not None:
            result["shares"] = (retweets or 0) + (quotes or 0)
        return result

    if provider == "linkedin":
        payload = _get_json(
            f"{LINKEDIN_API}/socialActions/{quote(external_post_id, safe='')}",
            provider="linkedin",
            token=access_token,
            headers={"X-Restli-Protocol-Version": "2.0.0"},
        )
        likes = payload.get("likesSummary") if isinstance(payload.get("likesSummary"), dict) else {}
        comments = payload.get("commentsSummary") if isinstance(payload.get("commentsSummary"), dict) else {}
        result = {}
        for key, value in (
            ("likes", likes.get("totalLikes")),
            ("comments", comments.get("totalFirstLevelComments")),
        ):
            parsed = count(value)
            if parsed is not None:
                result[key] = parsed
        return result

    return {}
