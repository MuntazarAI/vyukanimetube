"""Read-only access to the validated canonical anime catalog."""
import json
import os
from pathlib import Path
from typing import Any

from pipeline.catalog.schema import CatalogStore

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = Path(os.getenv(
    "VYUK_CANONICAL_CATALOG_PATH",
    PROJECT_ROOT / "data" / "catalog" / "catalog.json",
))


def load_catalog() -> CatalogStore:
    """Load and validate canonical catalog data; missing files mean an empty catalog."""
    if not CATALOG_PATH.exists():
        return CatalogStore()
    payload = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    return CatalogStore.model_validate(payload)


def list_anime() -> list[dict[str, Any]]:
    catalog = load_catalog()
    return [
        anime.model_dump(mode="json")
        for anime in sorted(catalog.anime, key=lambda item: item.title.casefold())
    ]


def get_anime_detail(anime_id: str, region_code: str = "IN") -> dict[str, Any] | None:
    catalog = load_catalog()
    anime = next((item for item in catalog.anime if item.id == anime_id), None)
    if anime is None:
        return None

    seasons = sorted(
        (item for item in catalog.seasons if item.anime_id == anime_id),
        key=lambda item: (item.order_index, item.title.casefold()),
    )
    season_order = {item.id: item.order_index for item in seasons}
    episodes = sorted(
        (item for item in catalog.episodes if item.anime_id == anime_id),
        key=lambda item: (
            season_order.get(item.season_id, 0),
            item.episode_number,
            item.title.casefold(),
        ),
    )
    episode_ids = {item.id for item in episodes}
    offers = [
        item.model_dump(mode="json")
        for item in catalog.provider_offers
        if item.anime_id == anime_id and item.is_playable_in(region_code)
    ]
    return {
        "anime": anime.model_dump(mode="json"),
        "seasons": [item.model_dump(mode="json") for item in seasons],
        "episodes": [item.model_dump(mode="json") for item in episodes],
        "provider_offers": offers,
        "playable_episode_ids": sorted({
            offer["episode_id"] for offer in offers if offer.get("episode_id") in episode_ids
        }),
        "region": region_code.strip().upper(),
        "source": "canonical_catalog",
    }
