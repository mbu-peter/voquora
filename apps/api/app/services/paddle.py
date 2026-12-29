import requests

from app.core.config import settings


class PaddleError(Exception):
    pass


def call(method: str, path: str, payload: dict | None = None) -> dict:
    host = "api" if settings.PADDLE_ENVIRONMENT == "production" else "sandbox-api"
    try:
        response = requests.request(
            method,
            f"https://{host}.paddle.com{path}",
            json=payload,
            headers={"Authorization": f"Bearer {settings.PADDLE_API_KEY}"},
            timeout=20,
        )
        body = response.json()
    except (requests.RequestException, ValueError) as error:
        raise PaddleError("Could not reach the payment provider.") from error
    if not response.ok:
        raise PaddleError(body.get("error", {}).get("detail", "The payment provider refused the request."))
    return body["data"]
