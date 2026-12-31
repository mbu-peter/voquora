
from pathlib import Path

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    SECRET_KEY: str
    ENVIRONMENT: str = "development"
    DATABASE_URL: str | None = None
    REDIS_URL: str | None = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    GOOGLE_CLIENT_ID: str | None = None
    GOOGLE_CLIENT_SECRET: str | None = None

    # Public URLs used for OAuth redirects. The provider consoles must list
    # {API_PUBLIC_URL}/api/v1/reputation/oauth/{provider}/callback.
    API_PUBLIC_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:3000"
    CORS_ALLOWED_ORIGINS: str = "http://localhost:3000"

    # Social connection OAuth apps. A provider is enabled when its id and
    # secret are both set (X also accepts a public PKCE client with no secret).
    META_APP_ID: str | None = None
    META_APP_SECRET: str | None = None
    X_CLIENT_ID: str | None = None
    X_CLIENT_SECRET: str | None = None
    LINKEDIN_CLIENT_ID: str | None = None
    LINKEDIN_CLIENT_SECRET: str | None = None

    # Tokens are encrypted at rest with Fernet. Set TOKEN_ENCRYPTION_KEY to a
    # Fernet key in production; otherwise a key is derived from SECRET_KEY.
    TOKEN_ENCRYPTION_KEY: str | None = None

    # Background social sync cadence in minutes. 0 disables the scheduler.
    SOCIAL_SYNC_INTERVAL_MINUTES: int = 15

    # Optional LLM provider. Groq, Grok (xAI) and OpenAI all use this
    # OpenAI-compatible chat-completions shape.
    LLM_PROVIDER: str = ""
    LLM_API_KEY: str | None = None
    LLM_MODEL: str | None = None
    LLM_BASE_URL: str | None = None
    # Paddle billing. Use sandbox values until the account is verified.
    PADDLE_ENVIRONMENT: str = "sandbox"
    PADDLE_CLIENT_TOKEN: str = ""
    PADDLE_WEBHOOK_SECRET: str = ""
    PADDLE_API_KEY: str = ""  # server only, needed to change or cancel plans
    PADDLE_PRICE_STARTER: str = ""
    PADDLE_PRICE_GROWTH: str = ""
    MEDIA_DIR: str = "media"
    MEDIA_MAX_MB: int = 8
    META_GRAPH_VERSION: str = "v25.0"
    META_WEBHOOK_VERIFY_TOKEN: str = ""
    META_FEATURES: str = ""
    AI_BATCH_SIZE: int = 12
    AI_MAX_BATCHES_PER_RUN: int = 3
    PIPELINE_INTERVAL_SECONDS: int = 60
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_SSL: bool = False

    # False for local HTTP development.
    # Set to True when deployed over HTTPS.
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    @field_validator("COOKIE_SAMESITE")
    @classmethod
    def valid_cookie_samesite(cls, value: str) -> str:
        normalized = value.lower()
        if normalized not in {"lax", "strict", "none"}:
            raise ValueError("COOKIE_SAMESITE must be lax, strict, or none.")
        return normalized

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip().rstrip("/") for origin in self.CORS_ALLOWED_ORIGINS.split(",") if origin.strip()]

    @model_validator(mode="after")
    def validate_deployment_security(self):
        if self.ENVIRONMENT.lower() == "production":
            if len(self.SECRET_KEY) < 32 or self.SECRET_KEY == "change-me":
                raise ValueError("Production requires a strong SECRET_KEY.")
            if not self.COOKIE_SECURE:
                raise ValueError("Production requires COOKIE_SECURE=true.")
            if not self.REDIS_URL:
                raise ValueError("Production requires REDIS_URL for shared public endpoint rate limits.")
            if not self.cors_origins:
                raise ValueError("Production requires at least one CORS_ALLOWED_ORIGINS entry.")
            if any(origin == "*" for origin in self.cors_origins):
                raise ValueError("Wildcard CORS origins are not allowed in production.")
            for url in (self.API_PUBLIC_URL, self.FRONTEND_URL, *self.cors_origins):
                if not url.startswith("https://"):
                    raise ValueError("Production public URLs and allowed origins must use HTTPS.")
            if self.COOKIE_SAMESITE == "none" and not self.COOKIE_SECURE:
                raise ValueError("SameSite=None cookies require secure cookies.")
        return self

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
