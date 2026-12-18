"""Template copy. Replace write_copy with an AI provider once a key is available."""

from datetime import date


def write_copy(brief: dict, channel: str) -> str:
    name, message = brief["name"], brief["message"]
    audience = brief["audience"] or "there"
    when = f"\nWhen: {date.fromisoformat(brief['starts']):%d %B %Y}" if brief["starts"] else ""
    action = brief["cta_label"]
    templates = {
        "whatsapp": f"Hi {audience}! *{name}*\n\n{message}{when}\n\n{action}: {{link}}",
        "email": f"Subject: {name}\n\nHello {audience},\n\n{message}{when}\n\n{action}: {{link}}\n\nKind regards",
        "sms": f"{name}: {message[:90]} {{link}}",
        "facebook": f"{name} 🎉\n\n{message}{when}\n\n👉 {action}: {{link}}",
        "x": f"{name}: {message[:200]} {{link}}",
        "linkedin": f"We are pleased to share {name}.\n\n{message}{when}\n\n{action}: {{link}}",
        "instagram": f"{name} ✨\n\n{message}{when}\n\n{action}: link in bio",
        "google": f"{name}\n\n{message}{when}\n\n{action}: {{link}}",
        "poster": message[:160],
    }
    return templates[channel]
