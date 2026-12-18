import re

PATTERNS = {
    "email_address": re.compile(
        r"\b[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}\b"
    ),
    "possible_phone_number": re.compile(
        r"(?<!\w)\+?\d[\d\s().-]{7,}\d(?!\w)"
    ),
    "external_link": re.compile(
        r"https?://\S+|www\.\S+",
        re.IGNORECASE,
    ),
}


def scan_privacy(text):
    return sorted(
        name
        for name, pattern in PATTERNS.items()
        if pattern.search(text)
    )


def review_submission(record):
    flags = set()

    for field in ("anime_title", "recommendation"):
        flags.update(
            scan_privacy(record.get(field, ""))
        )

    return {
        "privacy_flags": sorted(flags),
        "requires_manual_review": True,
        "production_allowed": False,
    }


def redact_sensitive_text(text):
    for pattern in PATTERNS.values():
        text = pattern.sub("[REDACTED]", text)

    return text


def sanitize_submission(payload):
    sanitized = dict(payload)

    for field in ("anime_title", "recommendation"):
        if field in sanitized:
            sanitized[field] = redact_sensitive_text(
                sanitized[field]
            )

    return sanitized
