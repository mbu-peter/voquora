
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    SECRET_KEY: str
    DATABASE_URL: str | None = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    GOOGLE_CLIENT_ID: str | None = None
    GOOGLE_CLIENT_SECRET: str | None = None

    # Public URLs used for OAuth redirects. The provider consoles must list
    # {API_PUBLIC_URL}/api/v1/reputation/oauth/{provider}/callback.
    API_PUBLIC_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:3000"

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

    # Paddle billing. PADDLE_ENV is "sandbox" or "production".
    PADDLE_ENV: str = "sandbox"
    PADDLE_API_KEY: str = ""
    PADDLE_CLIENT_TOKEN: str = ""
    PADDLE_WEBHOOK_SECRET: str = ""
    PADDLE_PRICE_PRO: str = ""
    PADDLE_PRICE_BUSINESS: str = ""

    # Free trial with no card. 0 turns it off.
    TRIAL_DAYS: int = 3
    # Stripe stays hidden until its key, webhook secret and a price are set.
    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    STRIPE_PRICE_PRO: str = ""
    STRIPE_PRICE_BUSINESS: str = ""

    # False for local HTTP development.
    # Set to True when deployed over HTTPS.
    COOKIE_SECURE: bool = False

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
