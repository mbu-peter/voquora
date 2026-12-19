import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.loop import OutboxEmail

MAX_ATTEMPTS = 5


def smtp_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_FROM)


def queue_email(db: Session, organization_id: int, to_email: str, subject: str, body: str) -> None:
    db.add(OutboxEmail(organization_id=organization_id, to_email=to_email, subject=subject[:200], body=body, next_attempt_at=datetime.now(timezone.utc)))


def deliver(item: OutboxEmail) -> None:
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.SMTP_FROM, item.to_email, item.subject
    message.set_content(item.body)
    client = (smtplib.SMTP_SSL if settings.SMTP_SSL else smtplib.SMTP)(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15)
    with client:
        if not settings.SMTP_SSL:
            client.starttls()
        if settings.SMTP_USER:
            client.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        client.send_message(message)


def send_pending(db: Session, limit: int = 20) -> dict:
    stats = {"sent": 0, "failed": 0}
    if not smtp_configured():
        return stats
    now = datetime.now(timezone.utc)
    for item in db.query(OutboxEmail).filter(OutboxEmail.status == "pending", OutboxEmail.next_attempt_at <= now).limit(limit):
        try:
            deliver(item)
            item.status, item.sent_at = "sent", now
            stats["sent"] += 1
        except Exception as error:  # a bad address or outage must not stop the rest
            item.attempts += 1
            item.last_error = str(error)[:300]
            item.next_attempt_at = now + timedelta(minutes=2 ** item.attempts)
            item.status = "failed" if item.attempts >= MAX_ATTEMPTS else "pending"
            stats["failed"] += 1
        db.commit()
    return stats
