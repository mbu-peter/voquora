
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    SECRET_KEY: str
    DATABASE_URL: str | None = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    GOOGLE_CLIENT_ID: str | None = None

    # Optional LLM provider. Grok (xAI) and OpenAI both use this
    # OpenAI-compatible chat-completions shape.
    LLM_PROVIDER: str = ""
    LLM_API_KEY: str | None = None
    LLM_MODEL: str | None = None
    LLM_BASE_URL: str | None = None

    # False for local HTTP development.
    # Set to True when deployed over HTTPS.
    COOKIE_SECURE: bool = False

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
