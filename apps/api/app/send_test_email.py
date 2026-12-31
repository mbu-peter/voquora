"""Check the email settings: python -m app.send_test_email you@example.com"""

import sys
from types import SimpleNamespace

from app.core.config import settings
from app.services.mailer import deliver


def main() -> int:
    if len(sys.argv) != 2 or "@" not in sys.argv[1]:
        print("Usage: python -m app.send_test_email you@example.com")
        return 2
    missing = [name for name in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM") if not getattr(settings, name, None)]
    if missing:
        print("Email is not set up. Missing in .env: " + ", ".join(missing))
        return 1
    try:
        deliver(SimpleNamespace(to_email=sys.argv[1], subject="Voquora test", body="Email is working."))
    except Exception as error:  # show the provider's own reason, whatever it is
        print(f"Sending failed: {error}")
        return 1
    print(f"Sent to {sys.argv[1]}. Check the inbox and spam folder.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
