"""Adapters from legacy, manually approved watch records to canonical entities.

Only records that already passed the explicit human review gates are imported.
This adapter never discovers, approves, or grants rights to a video.
"""
from datetime import date, datetime
from hashlib import sha256
import re
from typing import Any
from urllib.parse import urlsplit

from pipeline.catalog.schema import (
    CatalogAnime,
    CatalogStore,
    EpisodeRecord,
    ProviderOffer,
    SeasonRecord,
)

YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def _valid_https_url(value: Any) -> bool:
    if not isinstance(value, str) or len(value) > 2048:
        return False
    parsed = urlsplit(value.strip())
    return parsed.scheme == "https" and bool(parsed.netloc)


def _anime_id(title: str) -> str:
    digest = sha256(title.casefold().encode("utf-8")).hexdigest()[:12]
    return f"anime-{digest}"


def build_catalog_from_approved_episodes(
    records: list[dict[str, Any]],
) -> tuple[CatalogStore, list[str]]:
    """Convert already-approved YouTube episode records into a validated catalog."""
    anime_by_id: dict[str, CatalogAnime] = {}
    episodes: list[EpisodeRecord] = []
    seasons_by_id: dict[str, SeasonRecord] = {}
    offers: list[ProviderOffer] = []
    rejected: list[str] = []
    seen_video_ids: set[str] = set()

    for index, record in enumerate(records):
        if not isinstance(record, dict):
            rejected.append(f"record {index}: expected an object")
            continue

        video_id = record.get("youtube_video_id")
        required_flags = (
            "approved",
            "rights_reviewed",
            "official_channel",
            "embedding_reviewed",
            "audience_suitable",
        )
        if any(record.get(flag) is not True for flag in required_flags):
            rejected.append(f"record {index}: required approval/review gates are incomplete")
            continue
        provider = record.get("provider")
        if not isinstance(provider, str) or provider.casefold() != "youtube":
            rejected.append(f"record {index}: unsupported provider")
            continue
        if not isinstance(video_id, str) or not YOUTUBE_ID.fullmatch(video_id):
            rejected.append(f"record {index}: invalid YouTube video ID")
            continue
        if video_id in seen_video_ids:
            rejected.append(f"record {index}: duplicate YouTube video ID")
            continue
        if not _valid_https_url(record.get("rights_evidence_url")):
            rejected.append(f"record {index}: missing HTTPS rights evidence")
            continue

        regions = record.get("available_regions")
        if not isinstance(regions, list) or "IN" not in [
            value.upper() for value in regions if isinstance(value, str)
        ]:
            rejected.append(f"record {index}: India availability is not reviewed")
            continue

        title = record.get("anime_title")
        episode_title = record.get("episode_title")
        number = record.get("episode_number")
        anime_title = title.strip() if isinstance(title, str) else ""
        clean_episode_title = episode_title.strip() if isinstance(episode_title, str) else ""
        if (
            not anime_title or len(anime_title) > 200
            or not clean_episode_title or len(clean_episode_title) > 200
            or isinstance(number, bool) or not isinstance(number, int) or number < 1
        ):
            rejected.append(f"record {index}: invalid anime or episode metadata")
            continue

        anime_id = _anime_id(anime_title)
        anime_by_id.setdefault(
            anime_id,
            CatalogAnime(id=anime_id, title=anime_title),
        )
        season_title_value = record.get("season_title")
        season_title = season_title_value.strip() if isinstance(season_title_value, str) and season_title_value.strip() else "Episodes"
        season_digest = sha256(f"{anime_id}:{season_title.casefold()}".encode("utf-8")).hexdigest()[:10]
        season_id = f"season-{season_digest}"
        season_number_value = record.get("season_number")
        season_number = season_number_value if isinstance(season_number_value, int) and not isinstance(season_number_value, bool) and season_number_value > 0 else None
        season_order_value = record.get("season_order")
        season_order = season_order_value if isinstance(season_order_value, int) and not isinstance(season_order_value, bool) and season_order_value > 0 else (season_number or 1)
        seasons_by_id.setdefault(season_id, SeasonRecord(
            id=season_id,
            anime_id=anime_id,
            title=season_title[:200],
            season_number=season_number,
            order_index=season_order,
            kind="season" if season_number else "collection",
        ))
        episode_id = f"episode-youtube-{video_id}"
        synopsis = record.get("episode_synopsis")
        synopsis = synopsis.strip()[:2000] if isinstance(synopsis, str) else ""
        duration = record.get("duration_seconds")
        if isinstance(duration, bool) or not isinstance(duration, int) or duration <= 0:
            duration = None
        air_date_value = record.get("air_date")
        try:
            air_date = date.fromisoformat(air_date_value) if isinstance(air_date_value, str) else None
        except ValueError:
            air_date = None
        episode_type = record.get("episode_type")
        if episode_type not in {"regular", "special", "recap", "trailer"}:
            episode_type = "regular"
        episodes.append(EpisodeRecord(
            id=episode_id,
            anime_id=anime_id,
            season_id=season_id,
            title=clean_episode_title,
            episode_number=number,
            episode_type=episode_type,
            synopsis=synopsis,
            duration_seconds=duration,
            thumbnail_url=record.get('thumbnail_url') if _valid_https_url(record.get('thumbnail_url')) else None,
            air_date=air_date,
        ))

        reviewed_at = record.get("reviewed_at")
        verified_at = None
        if isinstance(reviewed_at, str):
            try:
                verified_at = datetime.fromisoformat(reviewed_at.replace("Z", "+00:00"))
            except ValueError:
                verified_at = None

        def _languages(source: Any) -> list[str]:
            if not isinstance(source, list):
                return []
            cleaned = []
            for item in source:
                if isinstance(item, str) and item.strip() and item.strip() not in cleaned:
                    cleaned.append(item.strip())
            return cleaned[:20]

        offers.append(ProviderOffer(
            id=f"offer-youtube-{video_id}",
            anime_id=anime_id,
            episode_id=episode_id,
            provider="YouTube",
            region_codes=["IN"],
            offer_type="free",
            playback_mode="embed",
            official_url=f"https://www.youtube.com/watch?v={video_id}",
            embed_url=f"https://www.youtube-nocookie.com/embed/{video_id}",
            audio_languages=_languages(record.get("audio_languages")),
            subtitle_languages=_languages(record.get("subtitle_languages")),
            availability_status="available",
            verified_at=verified_at,
            rights_reviewed=True,
            embedding_reviewed=True,
            audience_suitable=True,
            rights_evidence_url=record["rights_evidence_url"].strip(),
        ))
        seen_video_ids.add(video_id)

    catalog = CatalogStore(
        anime=list(anime_by_id.values()),
        seasons=list(seasons_by_id.values()),
        episodes=episodes,
        provider_offers=offers,
    )
    return catalog, rejected
