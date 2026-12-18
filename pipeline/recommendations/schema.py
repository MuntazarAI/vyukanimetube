from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


class RecommendationMention(BaseModel):
    """
    One evidence-backed recommendation for an anime.

    Never store usernames, email addresses, or private user data.
    Only ingest material with a verified permission basis.
    """

    id: str

    # VyukAnimeTube's canonical anime ID.
    anime_id: str
    anime_title: str

    # Where the recommendation originated.
    source_type: Literal[
        "user_submission",
        "licensed_dataset",
        "permitted_integration",
    ]

    source_record_id: str | None = None
    source_url: HttpUrl | None = None

    # Keep only a short evidence excerpt, not an entire post.
    evidence_excerpt: str = Field(default="", max_length=500)

    stance: Literal[
        "recommend",
        "not_recommend",
        "neutral",
    ]

    reason_tags: list[str] = Field(default_factory=list)
    language: str = "und"

    # Permission must be established before ingestion.
    permission_basis: Literal[
        "user_consent",
        "verified_license",
        "written_permission",
    ]

    attribution: str | None = None
    collected_at: datetime
