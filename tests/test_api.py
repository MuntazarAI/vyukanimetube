import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app import anilist_catalog, catalog, metadata_catalog, watch_catalog, watch_discovery
from app.main import (
    get_metadata_catalog,
    get_anime_discovery,
    get_watch_episodes,
    get_discovered_watch_candidates,
    get_recommendation_rankings,
    get_related_anime,
    get_recommendation_taxonomy,
    get_cors_origins,
)


def test_rankings_endpoint_reads_pipeline_export(tmp_path, monkeypatch):
    (tmp_path / "anime.jsonl").write_text(
        json.dumps({"anime_id": "anime-1", "title": "Example", "score": 3}) + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    response = get_recommendation_rankings()

    assert response["count"] == 1
    assert response["rankings"][0]["anime_id"] == "anime-1"
    assert response["source"] == "pipeline_export"


def test_related_endpoint_returns_matching_anime(tmp_path, monkeypatch):
    (tmp_path / "related.jsonl").write_text(
        json.dumps({
            "anime_id": "anime-1",
            "related": [{"anime_id": "anime-2", "similarity": 0.5}],
        }) + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    response = get_related_anime("anime-1")

    assert response["related"][0]["anime_id"] == "anime-2"
    assert response["count"] == 1


def test_taxonomy_endpoint_returns_export(tmp_path, monkeypatch):
    (tmp_path / "taxonomy.json").write_text(
        json.dumps({"tags": [{"name": "space", "mentions": 2}]}),
        encoding="utf-8",
    )
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    response = get_recommendation_taxonomy()

    assert response["tags"][0]["name"] == "space"
    assert response["source"] == "pipeline_export"


def test_missing_exports_return_empty_payloads(tmp_path, monkeypatch):
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    assert get_recommendation_rankings()["count"] == 0
    assert get_related_anime("unknown")["related"] == []
    assert get_recommendation_taxonomy()["tags"] == []


def test_metadata_catalog_excludes_pending_sources(tmp_path, monkeypatch):
    registry = tmp_path / "registry.json"
    processed = tmp_path / "processed"
    source_dir = processed / "kitsu"
    source_dir.mkdir(parents=True)
    registry.write_text(json.dumps({
        "sources": [{
            "id": "kitsu",
            "type": "metadata",
            "status": "pending_review",
            "production_allowed": False,
        }]
    }), encoding="utf-8")
    (source_dir / "batch.json").write_text(json.dumps({
        "records": [{
            "id": "kitsu-1",
            "title": "Example",
            "metadata_source": "Kitsu",
            "source_id": "1",
        }]
    }), encoding="utf-8")
    monkeypatch.setattr(metadata_catalog, "REGISTRY_PATH", registry)
    monkeypatch.setattr(metadata_catalog, "PROCESSED_DIR", processed)

    response = get_metadata_catalog()

    assert response["count"] == 0
    assert response["anime"] == []
    assert response["source"] == "no_approved_metadata"


def test_metadata_catalog_loads_only_approved_matching_source_records(tmp_path, monkeypatch):
    registry = tmp_path / "registry.json"
    processed = tmp_path / "processed"
    kitsu_dir = processed / "kitsu"
    other_dir = processed / "other"
    kitsu_dir.mkdir(parents=True)
    other_dir.mkdir(parents=True)
    registry.write_text(json.dumps({
        "sources": [
            {
                "id": "kitsu",
                "type": "metadata",
                "status": "approved",
                "production_allowed": True,
            },
            {
                "id": "other",
                "type": "metadata",
                "status": "pending_review",
                "production_allowed": False,
            },
            {
                "id": "community",
                "type": "community_reviews",
                "status": "approved",
                "production_allowed": True,
            },
        ]
    }), encoding="utf-8")
    (kitsu_dir / "batch.json").write_text(json.dumps({
        "records": [
            {
                "id": "kitsu-1",
                "title": "Approved Example",
                "metadata_source": "Kitsu",
                "source_id": "1",
            },
            {
                "id": "wrong-source-2",
                "title": "Wrong Source",
                "metadata_source": "other",
                "source_id": "2",
            },
        ]
    }), encoding="utf-8")
    (other_dir / "batch.json").write_text(json.dumps({
        "records": [{
            "id": "other-1",
            "title": "Pending Example",
            "metadata_source": "other",
            "source_id": "1",
        }]
    }), encoding="utf-8")
    monkeypatch.setattr(metadata_catalog, "REGISTRY_PATH", registry)
    monkeypatch.setattr(metadata_catalog, "PROCESSED_DIR", processed)

    response = get_metadata_catalog()

    assert response["count"] == 1
    assert response["anime"][0]["id"] == "kitsu-1"
    assert response["source"] == "approved_metadata"


def test_metadata_catalog_returns_empty_when_registry_is_missing(tmp_path, monkeypatch):
    monkeypatch.setattr(metadata_catalog, "REGISTRY_PATH", tmp_path / "missing.json")
    monkeypatch.setattr(metadata_catalog, "PROCESSED_DIR", tmp_path / "processed")

    assert get_metadata_catalog()["anime"] == []


def test_watch_endpoint_returns_empty_until_episodes_are_approved(tmp_path, monkeypatch):
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", tmp_path / "episodes.json")

    response = get_watch_episodes()

    assert response == {
        "count": 0,
        "episodes": [],
        "source": "no_approved_video_sources",
    }


def test_watch_endpoint_exposes_only_valid_approved_episodes(tmp_path, monkeypatch):
    source = tmp_path / "episodes.json"
    source.write_text(json.dumps([{
        "id": "episode-1",
        "anime_title": "Example Anime",
        "episode_number": 1,
        "episode_title": "The Beginning",
        "provider": "youtube",
        "youtube_video_id": "abcdefghijk",
        "channel_name": "Official Channel",
        "approved": True,
        "rights_reviewed": True,
        "official_channel": True,
        "embedding_reviewed": True,
        "rights_evidence_url": "https://example.org/rights",
        "available_regions": ["IN"],
    }]), encoding="utf-8")
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)

    response = get_watch_episodes()

    assert response["count"] == 1
    assert response["source"] == "approved_video_sources"
    assert response["episodes"][0]["id"] == "episode-1"


def test_discovered_watch_endpoint_returns_review_queue(tmp_path, monkeypatch):
    source = tmp_path / "candidates.json"
    source.write_text(json.dumps({
        "updated_at": "2026-12-18T00:00:00+00:00",
        "candidates": [{
            "video_id": "abcdefghijk",
            "title": "Official channel upload",
            "source_url": "https://www.youtube.com/watch?v=abcdefghijk",
            "discovery_status": "pending_review",
        }],
    }), encoding="utf-8")
    monkeypatch.setattr(watch_discovery, "CANDIDATES_PATH", source)

    response = get_discovered_watch_candidates()

    assert response["count"] == 1
    assert response["candidates"][0]["discovery_status"] == "pending_review"


def test_cors_origins_default_to_local_frontend(monkeypatch):
    monkeypatch.delenv("VYUK_CORS_ORIGINS", raising=False)

    assert get_cors_origins() == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


def test_cors_origins_use_configured_values_and_remove_duplicates(monkeypatch):
    monkeypatch.setenv(
        "VYUK_CORS_ORIGINS",
        "https://app.example.com/, https://preview.example.com,https://app.example.com/",
    )

    assert get_cors_origins() == [
        "https://app.example.com",
        "https://preview.example.com",
    ]



def test_anilist_discovery_maps_metadata_without_granting_playback_rights(monkeypatch):
    monkeypatch.setattr(anilist_catalog, "_CACHE", {})
    monkeypatch.setattr(anilist_catalog, "_fetch_page", lambda *args: {
        "pageInfo": {"hasNextPage": True},
        "media": [{
            "id": 21,
            "title": {"english": "Example Series", "romaji": "Rei Example", "native": "例"},
            "description": "A <b>sample</b> story &amp; adventure.",
            "genres": ["Adventure", "Fantasy"],
            "format": "TV",
            "episodes": 12,
            "status": "FINISHED",
            "seasonYear": 2024,
            "coverImage": {"large": "https://img.example/cover.jpg"},
            "bannerImage": "https://img.example/banner.jpg",
            "siteUrl": "https://anilist.co/anime/21",
        }],
    })

    response = get_anime_discovery(search="Example", genre="", page=1, per_page=24, sort="TRENDING_DESC")

    assert response["count"] == 1
    assert response["anime"][0]["id"] == "anilist-21"
    assert response["anime"][0]["title"] == "Example Series"
    assert response["anime"][0]["description"] == "A sample story & adventure."
    assert response["anime"][0]["metadata_source"] == "AniList"
    assert response["anime"][0]["rights_status"] == "metadata_only"
    assert response["has_next_page"] is True
    assert response["sort"] == "TRENDING_DESC"
    assert "rights" in response["notice"].lower()


def test_anilist_discovery_clamps_pagination_and_caches(monkeypatch):
    monkeypatch.setattr(anilist_catalog, "_CACHE", {})
    calls = []
    def fake_fetch(search, genre, sort, page, per_page, media_type="ANIME"):
        calls.append((search, genre, sort, page, per_page))
        return {"pageInfo": {"hasNextPage": False}, "media": []}
    monkeypatch.setattr(anilist_catalog, "_fetch_page", fake_fetch)

    first = anilist_catalog.discover_anime("  ", "", page=-5, per_page=500, sort="not-a-sort")
    second = anilist_catalog.discover_anime("", "", page=1, per_page=50, sort="POPULARITY_DESC")

    assert calls == [("", "", "POPULARITY_DESC", 1, 50)]
    assert first == second
    assert first["per_page"] == 50


def test_anilist_discovery_returns_gateway_error_on_provider_failure(monkeypatch):
    from fastapi import HTTPException
    monkeypatch.setattr(anilist_catalog, "_CACHE", {})
    monkeypatch.setattr(anilist_catalog, "_fetch_page", lambda *args: (_ for _ in ()).throw(RuntimeError("provider unavailable")))

    try:
        get_anime_discovery()
    except HTTPException as exc:
        assert exc.status_code == 502
    else:
        raise AssertionError("Expected AniList failure to become HTTP 502")



def test_anilist_discovery_uses_sort_in_cache_key(monkeypatch):
    monkeypatch.setattr(anilist_catalog, "_CACHE", {})
    calls = []

    def fake_fetch(search, genre, sort, page, per_page, media_type="ANIME"):
        calls.append(sort)
        return {"pageInfo": {"hasNextPage": False}, "media": []}

    monkeypatch.setattr(anilist_catalog, "_fetch_page", fake_fetch)
    trending = anilist_catalog.discover_anime(sort="TRENDING_DESC")
    top_rated = anilist_catalog.discover_anime(sort="SCORE_DESC")
    trending_again = anilist_catalog.discover_anime(sort="TRENDING_DESC")

    assert calls == ["TRENDING_DESC", "SCORE_DESC"]
    assert trending["sort"] == "TRENDING_DESC"
    assert top_rated["sort"] == "SCORE_DESC"
    assert trending_again == trending



def test_anilist_franchise_relations_keep_only_unique_anime_nodes(monkeypatch):
    from app import anilist_catalog
    from app.main import get_anime_franchise_relations

    class FakeResponse:
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def read(self):
            return json.dumps({"data": {"Media": {"relations": {"edges": [
                {"relationType": "PREQUEL", "node": {
                    "id": 100, "type": "ANIME",
                    "title": {"english": "First Arc", "romaji": "First Arc"},
                    "format": "TV", "seasonYear": 2020,
                    "coverImage": {"large": "https://img.example/first.jpg"},
                    "siteUrl": "https://anilist.co/anime/100",
                }},
                {"relationType": "SEQUEL", "node": {
                    "id": 101, "type": "ANIME",
                    "title": {"english": "Next Arc"},
                }},
                {"relationType": "ADAPTATION", "node": {
                    "id": 102, "type": "MANGA",
                    "title": {"english": "Manga"},
                }},
                {"relationType": "SEQUEL", "node": {
                    "id": 100, "type": "ANIME",
                    "title": {"english": "First Arc"},
                }},
            ]}}}}).encode()

    monkeypatch.setattr(anilist_catalog, "urlopen", lambda *args, **kwargs: FakeResponse())
    result = get_anime_franchise_relations(42)

    assert result["count"] == 2
    assert result["related"][0]["id"] == "anilist-100"
    assert result["related"][0]["relation_type"] == "PREQUEL"
    assert result["related"][0]["rights_status"] == "metadata_only"
    assert result["related"][1]["title"] == "Next Arc"


def test_anilist_franchise_relations_reject_invalid_id():
    from fastapi import HTTPException
    from app.main import get_anime_franchise_relations

    try:
        get_anime_franchise_relations(-1)
    except HTTPException as exc:
        assert exc.status_code == 400
    else:
        raise AssertionError("Expected invalid AniList ID to return HTTP 400")


def test_anilist_franchise_relations_empty_media_is_gateway_error(monkeypatch):
    from fastapi import HTTPException
    from app import anilist_catalog
    from app.main import get_anime_franchise_relations

    class FakeResponse:
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def read(self):
            return json.dumps({"data": {"Media": None}}).encode()

    monkeypatch.setattr(anilist_catalog, "urlopen", lambda *args, **kwargs: FakeResponse())
    try:
        get_anime_franchise_relations(42)
    except HTTPException as exc:
        assert exc.status_code == 502
    else:
        raise AssertionError("Expected missing AniList media to return HTTP 502")
