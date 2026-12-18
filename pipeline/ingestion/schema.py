from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


class AnimeRecord(BaseModel):
    id: str
    title: str
    alternative_titles: list[str] = Field(default_factory=list)
    description: str = ""
    genres: list[str] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)

    release_year: int | None = None
    format: str | None = None
    episodes: int | None = None
    status: str = "unknown"

    cover_image: HttpUrl | None = None

    metadata_source: str
    source_id: str
    source_url: HttpUrl
    last_verified: datetime | None = None


class StreamingOffer(BaseModel):
    anime_id: str
    provider: str
    country_code: str
    official_url: HttpUrl

    offer_type: Literal[
        "subscription",
        "free",
        "ads",
        "rent",
        "purchase",
    ]

    evidence_url: HttpUrl | None = None
    verified_at: datetime
    valid_until: datetime | None = None
    authorization_status: Literal[
        "verified",
        "pending",
        "revoked",
    ] = "pending"
