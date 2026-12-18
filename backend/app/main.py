from pathlib import Path
import json
import os

from fastapi import FastAPI, HTTPException
from app import anilist_catalog
from fastapi.middleware.cors import CORSMiddleware

from app.catalog import load_rankings, load_related, load_taxonomy
from app import canonical_catalog
from app.metadata_catalog import load_approved_metadata_catalog
from app.watch_catalog import load_approved_episodes
from app.watch_discovery import load_discovered_candidates

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = PROJECT_ROOT / "data" / "seed" / "anime_catalog.json"

DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def get_cors_origins() -> list[str]:
    """Return explicitly configured frontend origins, or local dev defaults."""
    configured = os.getenv("VYUK_CORS_ORIGINS", "")
    origins = list(dict.fromkeys(
        origin.strip().rstrip("/")
        for origin in configured.split(",")
        if origin.strip()
    ))
    return origins or DEFAULT_CORS_ORIGINS.copy()


app = FastAPI(
    title="VyukAnimeTube API",
    description="Anime discovery and recommendation platform",
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "name": "VyukAnimeTube",
        "message": "Welcome to the VyukAnimeTube API",
        "version": "0.3.0",
    }


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "service": "VyukAnimeTube API",
    }


@app.get("/api/v1/catalog")
def get_catalog():
    if not CATALOG_PATH.exists():
        return {"count": 0, "anime": [], "source": "empty"}

    with CATALOG_PATH.open("r", encoding="utf-8") as file:
        anime = json.load(file)

    return {
        "count": len(anime),
        "anime": anime,
        "source": "demo_seed" if any(
            item.get("is_demo") for item in anime
        ) else "catalog",
    }


@app.get("/api/v1/discovery/anime")
def get_anime_discovery(search: str = "", genre: str = "", page: int = 1, per_page: int = 24, sort: str = "POPULARITY_DESC"):
    """Search AniList metadata for discovery; results are not streaming approvals."""
    try:
        return anilist_catalog.discover_anime(search, genre, page, per_page, sort)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/v1/discovery/anime/{anime_id}/relations")
def get_anime_franchise_relations(anime_id: int):
    """Return explicit AniList relations; they do not imply playback availability."""
    try:
        return anilist_catalog.get_anime_relations(anime_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/v1/metadata/catalog")
def get_metadata_catalog():
    anime = load_approved_metadata_catalog()
    return {
        "count": len(anime),
        "anime": anime,
        "source": "approved_metadata" if anime else "no_approved_metadata",
    }


@app.get("/api/v1/watch/episodes")
def get_watch_episodes():
    episodes = load_approved_episodes()
    return {
        "count": len(episodes),
        "episodes": episodes,
        "source": "approved_video_sources" if episodes else "no_approved_video_sources",
    }


@app.get("/api/v1/watch/discovered")
def get_discovered_watch_candidates():
    return load_discovered_candidates()


@app.get("/api/v1/recommendations/rankings")
def get_recommendation_rankings():
    rankings = load_rankings()
    return {
        "count": len(rankings),
        "rankings": rankings,
        "source": "pipeline_export" if rankings else "not_built",
    }


@app.get("/api/v1/anime/{anime_id}/related")
def get_related_anime(anime_id: str):
    related = load_related(anime_id)
    return {
        "anime_id": anime_id,
        "count": len(related),
        "related": related,
        "source": "pipeline_export" if related else "not_built_or_no_matches",
    }


@app.get("/api/v1/taxonomy")
def get_recommendation_taxonomy():
    taxonomy = load_taxonomy()
    return {
        **taxonomy,
        "source": "pipeline_export" if taxonomy.get("tags") else "not_built",
    }


@app.get("/api/v1/canonical/watch")
def get_canonical_watch_catalog(region: str = "IN"):
    return canonical_catalog.get_approved_watch_catalog(region)


@app.get("/api/v1/canonical/anime")
def get_canonical_anime():
    anime = canonical_catalog.list_anime()
    return {
        "count": len(anime),
        "anime": anime,
        "source": "canonical_catalog" if anime else "empty_canonical_catalog",
    }


@app.get("/api/v1/canonical/anime/{anime_id}")
def get_canonical_anime_detail(anime_id: str, region: str = "IN"):
    detail = canonical_catalog.get_anime_detail(anime_id, region)
    if detail is None:
        raise HTTPException(status_code=404, detail="Anime not found")
    return detail
