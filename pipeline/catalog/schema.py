"""Canonical catalog entities and provider availability contracts.

These models are additive: the existing ingestion schema remains the source
adapter contract until a deliberate migration is introduced.
"""
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator, model_validator


AnimeKind = Literal["tv", "movie", "ova", "ona", "special", "music", "unknown"]
AnimeStatus = Literal["upcoming", "airing", "completed", "hiatus", "cancelled", "unknown"]


class FranchiseRecord(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=200)
    alternative_names: list[str] = Field(default_factory=list)
    description: str = ""
    metadata_sources: list[str] = Field(default_factory=list)


class CatalogAnime(BaseModel):
    """Canonical anime identity, independent of any metadata provider."""

    id: str = Field(min_length=1, max_length=120)
    franchise_id: str | None = Field(default=None, min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    alternative_titles: list[str] = Field(default_factory=list)
    synopsis: str = ""
    kind: AnimeKind = "unknown"
    status: AnimeStatus = "unknown"
    release_year: int | None = Field(default=None, ge=1900, le=2200)
    genres: list[str] = Field(default_factory=list)
    metadata_sources: list[str] = Field(default_factory=list)
    external_ids: dict[str, str] = Field(default_factory=dict)


class SeasonRecord(BaseModel):
    """An ordered season/cour belonging to one canonical anime."""

    id: str = Field(min_length=1, max_length=120)
    anime_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    season_number: int | None = Field(default=None, ge=1)
    order_index: int = Field(default=1, ge=1)
    kind: Literal["season", "cour", "specials", "collection"] = "season"
    release_year: int | None = Field(default=None, ge=1900, le=2200)


class EpisodeRecord(BaseModel):
    """An episode identity; it does not imply that a playable source exists."""

    id: str = Field(min_length=1, max_length=120)
    anime_id: str = Field(min_length=1, max_length=120)
    season_id: str | None = Field(default=None, min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    episode_number: int = Field(ge=1)
    episode_type: Literal["regular", "special", "recap", "trailer"] = "regular"
    synopsis: str = ""
    duration_seconds: int | None = Field(default=None, ge=1)
    thumbnail_url: HttpUrl | None = None
    air_date: date | None = None


class ProviderOffer(BaseModel):
    """A provider-specific viewing offer with explicit rights/review gates."""

    id: str = Field(min_length=1, max_length=120)
    anime_id: str = Field(min_length=1, max_length=120)
    episode_id: str | None = Field(default=None, min_length=1, max_length=120)
    provider: str = Field(min_length=1, max_length=100)
    region_codes: list[str] = Field(default_factory=list)
    offer_type: Literal["subscription", "free", "ads", "rent", "purchase"]
    playback_mode: Literal["embed", "provider_page"] = "provider_page"
    official_url: HttpUrl
    embed_url: HttpUrl | None = None
    audio_languages: list[str] = Field(default_factory=list)
    subtitle_languages: list[str] = Field(default_factory=list)
    availability_status: Literal["pending", "available", "unavailable"] = "pending"
    verified_at: datetime | None = None
    rights_reviewed: bool = False
    embedding_reviewed: bool = False
    audience_suitable: bool = False
    rights_evidence_url: HttpUrl | None = None

    @field_validator("region_codes")
    @classmethod
    def normalize_region_codes(cls, values: list[str]) -> list[str]:
        normalized = []
        for value in values:
            code = value.strip().upper()
            if len(code) != 2 or not code.isalpha() or not code.isascii():
                raise ValueError("region codes must be two-letter ISO-style codes")
            if code not in normalized:
                normalized.append(code)
        return normalized

    @model_validator(mode="after")
    def validate_playback_descriptor(self):
        if self.playback_mode == "embed" and self.embed_url is None:
            raise ValueError("embed playback requires an embed_url")
        return self

    def is_playable_in(self, region_code: str) -> bool:
        """Return true only after availability, rights, suitability and mode checks."""
        region = region_code.strip().upper()
        if (
            self.availability_status != "available"
            or region not in self.region_codes
            or not self.rights_reviewed
            or not self.audience_suitable
            or self.rights_evidence_url is None
        ):
            return False
        if self.playback_mode == "embed":
            return self.embedding_reviewed and self.embed_url is not None
        return True


class CatalogStore(BaseModel):
    """Validated aggregate used by the canonical catalog read API."""

    franchises: list[FranchiseRecord] = Field(default_factory=list)
    anime: list[CatalogAnime] = Field(default_factory=list)
    seasons: list[SeasonRecord] = Field(default_factory=list)
    episodes: list[EpisodeRecord] = Field(default_factory=list)
    provider_offers: list[ProviderOffer] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_relationships(self):
        collections = {
            "franchise": self.franchises,
            "anime": self.anime,
            "season": self.seasons,
            "episode": self.episodes,
            "provider offer": self.provider_offers,
        }
        for label, records in collections.items():
            ids = [record.id for record in records]
            if len(ids) != len(set(ids)):
                raise ValueError(f"{label} IDs must be unique")

        franchise_ids = {record.id for record in self.franchises}
        anime_by_id = {record.id: record for record in self.anime}
        season_by_id = {record.id: record for record in self.seasons}
        episode_by_id = {record.id: record for record in self.episodes}

        for anime in self.anime:
            if anime.franchise_id and anime.franchise_id not in franchise_ids:
                raise ValueError(f"anime {anime.id} references an unknown franchise")

        for season in self.seasons:
            if season.anime_id not in anime_by_id:
                raise ValueError(f"season {season.id} references an unknown anime")

        for episode in self.episodes:
            if episode.anime_id not in anime_by_id:
                raise ValueError(f"episode {episode.id} references an unknown anime")
            if episode.season_id:
                season = season_by_id.get(episode.season_id)
                if season is None or season.anime_id != episode.anime_id:
                    raise ValueError(f"episode {episode.id} references an invalid season")

        for offer in self.provider_offers:
            if offer.anime_id not in anime_by_id:
                raise ValueError(f"provider offer {offer.id} references an unknown anime")
            if offer.episode_id:
                episode = episode_by_id.get(offer.episode_id)
                if episode is None or episode.anime_id != offer.anime_id:
                    raise ValueError(f"provider offer {offer.id} references an invalid episode")

        return self
