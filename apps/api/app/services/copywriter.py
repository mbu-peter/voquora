"""Channel-specific campaign copy with AI generation and template fallback."""

import json
from datetime import date
from typing import Any

from app.services import ai as ai_service

CHANNEL_GUIDES: dict[str, str] = {
    "whatsapp": (
        "Conversational and personal, 2-4 short lines. Use *bold* sparingly for one "
        "key phrase. Easy to read on a phone."
    ),
    "email": (
        "Start with a single 'Subject: ...' line, then a blank line, then the email "
        "body. Include a greeting, 1-3 short paragraphs and a simple sign-off."
    ),
    "sms": (
        "Very short and direct, ideally under 160 characters including the link. "
        "One clear action, no filler."
    ),
    "facebook": (
        "Warm community tone, 2-4 natural sentences, at most 1-2 emojis. Tell people "
        "why this matters to them and invite a clear next step."
    ),
    "x": (
        "Sharp, concise hook under 280 characters including the link. No corporate "
        "filler, at most 1-2 relevant hashtags."
    ),
    "linkedin": (
        "Human and credible, not corporate jargon. 2-4 short paragraphs with a "
        "specific point of view or reason this is worth attention, then the action."
    ),
    "instagram": (
        "Caption with a scroll-stopping first line, short readable lines and 3-6 "
        "relevant lowercase hashtags. Avoid clickbait and invented claims."
    ),
    "google": (
        "Helpful local-update tone: what is happening, who it is for, and the next "
        "step. Concise and factual."
    ),
    "poster": (
        "Short poster copy: a punchy headline followed by one supporting line. "
        "Under 160 characters, no link placeholder."
    ),
}


def write_copy(brief: dict, channel: str) -> str:
    """Deterministic template fallback used when AI is unavailable."""
    name, message = brief["name"], brief["message"]
    audience = brief.get("audience") or "there"
    when = f"\nWhen: {date.fromisoformat(brief['starts']):%d %B %Y}" if brief.get("starts") else ""
    action = brief.get("cta_label") or "Learn more"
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
    return templates.get(channel, f"{name}\n\n{message}\n\n{{link}}")


def _profile_context(profile: dict[str, Any] | None) -> dict[str, str]:
    profile = profile or {}
    keys = ("description", "industry", "audience", "offerings", "website", "tone", "keywords", "avoid")
    return {
        key: str(profile.get(key) or "").strip()
        for key in keys
        if str(profile.get(key) or "").strip()
    }


def _campaign_context(brief: dict[str, Any]) -> dict[str, Any]:
    keys = (
        "name",
        "goal",
        "message",
        "audience",
        "starts",
        "ends",
        "cta_label",
        "cta_url",
    )
    context = {key: brief.get(key) for key in keys if brief.get(key) not in (None, "")}
    context["cta_label"] = brief.get("cta_label") or "Learn more"
    return context


def copy_messages(
    brief: dict[str, Any],
    profile: dict[str, Any] | None,
    channels: list[str],
) -> list[dict[str, str]]:
    guides = "\n".join(
        f"- {channel}: {CHANNEL_GUIDES[channel]}" for channel in channels
    )
    system = (
        "You are Voquora's senior campaign copywriter. Write specific, natural copy "
        "that sounds like the business described in the business profile. Use ONLY "
        "the facts supplied: never invent prices, dates, guarantees, awards, "
        "testimonials, addresses, results or offers. Avoid generic filler, clichés "
        "and buzzwords such as 'unlock', 'elevate', 'game-changer' or 'we are pleased "
        "to share'. Follow the brand tone, use relevant brand keywords naturally, and "
        "avoid everything listed in the brand's avoid list. Each channel must feel "
        "native to that platform rather than the same message reposted everywhere.\n"
        f"Channel requirements:\n{guides}\n"
        "Include the exact placeholder {link} once in the natural place for the "
        "action link in every channel except poster. Keep every piece under 3000 "
        "characters and respect the channel length guidance.\n"
        "Return JSON only, exactly in this shape: "
        '{"materials": {"<channel>": "<copy>"}}. Only include the requested channels.'
    )
    context = {
        "campaign": _campaign_context(brief),
        "business_profile": _profile_context(profile),
        "requested_channels": channels,
    }
    user = (
        "Write channel-specific campaign copy from this brief and business profile:\n"
        + json.dumps(context, ensure_ascii=False)
    )
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def generate_copy(
    brief: dict[str, Any],
    profile: dict[str, Any] | None,
    channels: list[str],
) -> dict[str, str]:
    """Generate channel-native copy with the configured LLM provider.

    Raises ``ai_service.LLMError`` when AI is unavailable or the reply is unusable.
    """
    if not ai_service.llm_status()["configured"]:
        raise ai_service.LLMError(
            "AI is not configured. Set LLM_PROVIDER, LLM_API_KEY and LLM_MODEL on the server."
        )
    requested = [channel for channel in dict.fromkeys(channels) if channel in CHANNEL_GUIDES]
    if not requested:
        raise ai_service.LLMError("Choose at least one valid channel to generate copy for.")

    raw = ai_service.parse_json_reply(
        ai_service.provider_request(copy_messages(brief, profile, requested))
    )
    raw_materials = raw.get("materials") if isinstance(raw.get("materials"), dict) else raw
    materials: dict[str, str] = {}
    for channel in requested:
        value = raw_materials.get(channel) if isinstance(raw_materials, dict) else None
        if not isinstance(value, str) or not value.strip():
            materials[channel] = write_copy(brief, channel)
            continue
        text = value.strip()[:3000]
        if channel == "email" and not text.lower().startswith("subject:"):
            text = f"Subject: {brief.get('name') or 'Update'}\n\n{text}"
        if channel != "poster" and "{link}" not in text:
            text = f"{text}\n\n{{link}}"
        materials[channel] = text
    return materials
