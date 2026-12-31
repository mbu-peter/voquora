import hashlib
import hmac
import html
import logging
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.password_reset import PasswordResetCode
from app.models.user import User
from app.services.mailer import smtp_configured

logger = logging.getLogger("voquora.auth")
CODE_MINUTES = 10
MAX_ATTEMPTS = 5  # wrong guesses per code
MAX_CODES_PER_DAY = 5


def _hash(user_id: int, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"reset:{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def issue_code(user: User, db: Session) -> str | None:
    """Return a new code, or None when this account has asked too often."""
    now = datetime.now(timezone.utc)
    row = db.get(PasswordResetCode, user.id)
    if row is None:
        row = PasswordResetCode(user_id=user.id, window_started_at=now, sent=0)
        db.add(row)
    elif now - _utc(row.sent_at) < timedelta(minutes=1):
        return None
    if now - _utc(row.window_started_at) > timedelta(days=1):
        row.window_started_at, row.sent = now, 0
    if row.sent >= MAX_CODES_PER_DAY:
        return None
    code = f"{secrets.randbelow(1_000_000):06d}"
    row.code_hash, row.attempts, row.sent, row.sent_at = _hash(user.id, code), 0, row.sent + 1, now
    row.expires_at = now + timedelta(minutes=CODE_MINUTES)
    db.commit()
    return code


def use_code(user: User, code: str, db: Session) -> bool:
    row = db.get(PasswordResetCode, user.id)
    if row is None or not row.code_hash or row.attempts >= MAX_ATTEMPTS:
        return False
    if _utc(row.expires_at) < datetime.now(timezone.utc):
        return False
    if not hmac.compare_digest(row.code_hash, _hash(user.id, code)):
        row.attempts += 1
        db.commit()
        return False
    row.code_hash = ""  # one use only
    return True


def build_email(to_email: str, name: str, code: str) -> EmailMessage:
    first = (name or "").split(" ")[0] or "there"
    message = EmailMessage()
    message["From"], message["To"] = settings.SMTP_FROM, to_email
    message["Subject"] = f"{code} is your Voquora reset code"
    message.set_content(
        f"Hi {first},\n\nYour password reset code is {code}\n\n"
        f"It expires in {CODE_MINUTES} minutes. Never share it with anyone. "
        "If you didn't ask for this, ignore this email.\n\nVoquora"
    )
    message.add_alternative(f"""\
<!doctype html>
<html><body style="margin:0;background:#f5f6f3;font-family:Helvetica,Arial,sans-serif;color:#17181c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e5e6df;border-radius:16px">
<tr><td style="padding:32px 36px 0;font-size:20px;font-weight:700">Voquora</td></tr>
<tr><td style="padding:24px 36px 8px;font-size:24px;font-weight:700">Your reset code</td></tr>
<tr><td style="padding:0 36px;font-size:15px;line-height:24px;color:#555963">Hi {html.escape(first)}, enter this code to choose a new password.</td></tr>
<tr><td style="padding:24px 36px"><div style="background:#f5f6f3;border-radius:12px;padding:20px;text-align:center;font-size:36px;font-weight:700;letter-spacing:10px">{code}</div></td></tr>
<tr><td style="padding:0 36px 32px;font-size:13px;line-height:20px;color:#777b85">It expires in {CODE_MINUTES} minutes. Never share it with anyone. If you didn’t ask for it, ignore this email and your password stays the same.</td></tr>
</table></td></tr></table>
</body></html>
""", subtype="html")
    return message


def send_code(to_email: str, name: str, code: str) -> None:
    if not smtp_configured():
        # Local development only: production must never log codes.
        if settings.COOKIE_SECURE:
            logger.error("Password reset requested but SMTP is not configured.")
        else:
            logger.warning("Reset code (email not configured): %s", code)
        return
    try:
        client = (smtplib.SMTP_SSL if settings.SMTP_SSL else smtplib.SMTP)(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15)
        with client:
            if not settings.SMTP_SSL:
                client.starttls()
            if settings.SMTP_USER:
                client.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            client.send_message(build_email(to_email, name, code))
    except (OSError, smtplib.SMTPException):
        logger.exception("Could not send a password reset email.")
