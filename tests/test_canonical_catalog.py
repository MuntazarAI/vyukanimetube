import json
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

from app import canonical_catalog
from pipeline.catalog.schema import CatalogStore


def sample_store():
    return {
        "franchises": [{"id": "franchise-1", "name": "Example Franchise"}],
        "anime": [{
            "id": "anime-1", "franchise_id": "franchise-1",
            "title": "Example Anime", "kind": "tv", "status": "completed",
        }],
        "seasons": [{
            "id": "season-1", "anime_id": "anime-1",
            "title": "Season 1", "season_number": 1,
        }],
        "episodes": [{
            "id": "episode-1", "anime_id": "anime-1",
            "season_id": "season-1", "title": "Episode 1", "episode_number": 1,
        }],
        "provider_offers": [{
            "id": "offer-1", "anime_id": "anime-1", "episode_id": "episode-1",
            "provider": "Example Provider", "region_codes": ["in"],
            "offer_type": "free", "playback_mode": "provider_page",
            "official_url": "https://example.com/watch",
            "availability_status": "available", "rights_reviewed": True,
            "audience_suitable": True, "rights_evidence_url": "https://example.com/rights",
        }],
    }


def test_catalog_store_validates_relationships():
    store = CatalogStore.model_validate(sample_store())
    assert store.anime[0].franchise_id == "franchise-1"


@pytest.mark.parametrize("mutation", [
    lambda data: data["anime"][0].update(franchise_id="missing"),
    lambda data: data["seasons"][0].update(anime_id="missing"),
    lambda data: data["episodes"][0].update(season_id="missing"),
    lambda data: data["provider_offers"][0].update(episode_id="missing"),
    lambda data: data["anime"].append(dict(data["anime"][0])),
])
def test_catalog_store_rejects_broken_relationships_and_duplicate_ids(mutation):
    data = sample_store()
    mutation(data)
    with pytest.raises(ValidationError):
        CatalogStore.model_validate(data)


def test_offer_cannot_link_episode_from_another_anime():
    data = sample_store()
    data["anime"].append({"id": "anime-2", "title": "Other Anime"})
    data["provider_offers"][0]["anime_id"] = "anime-2"
    with pytest.raises(ValidationError):
        CatalogStore.model_validate(data)


def test_missing_catalog_file_returns_empty_catalog(tmp_path, monkeypatch):
    monkeypatch.setattr(canonical_catalog, "CATALOG_PATH", tmp_path / "missing.json")
    assert canonical_catalog.list_anime() == []


def test_detail_returns_ordered_entities_and_only_playable_offers(tmp_path, monkeypatch):
    data = sample_store()
    data["seasons"].append({
        "id": "season-0", "anime_id": "anime-1", "title": "Specials",
        "order_index": 2, "kind": "specials",
    })
    data["episodes"].append({
        "id": "episode-2", "anime_id": "anime-1", "season_id": "season-0",
        "title": "Special", "episode_number": 2, "episode_type": "special",
    })
    blocked = dict(data["provider_offers"][0])
    blocked.update(id="pending-offer", availability_status="pending")
    data["provider_offers"].append(blocked)
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(canonical_catalog, "CATALOG_PATH", path)

    detail = canonical_catalog.get_anime_detail("anime-1")

    assert [item["id"] for item in detail["seasons"]] == ["season-1", "season-0"]
    assert [item["id"] for item in detail["episodes"]] == ["episode-1", "episode-2"]
    assert [item["id"] for item in detail["provider_offers"]] == ["offer-1"]
    assert detail["playable_episode_ids"] == ["episode-1"]
    assert detail["region"] == "IN"


def test_unknown_anime_has_no_detail(tmp_path, monkeypatch):
    monkeypatch.setattr(canonical_catalog, "CATALOG_PATH", tmp_path / "empty.json")
    assert canonical_catalog.get_anime_detail("unknown") is None


def test_canonical_list_endpoint_returns_empty_source_without_records(tmp_path, monkeypatch):
    monkeypatch.setattr(canonical_catalog, "CATALOG_PATH", tmp_path / "missing.json")
    from app.main import get_canonical_anime

    assert get_canonical_anime() == {
        "count": 0, "anime": [], "source": "empty_canonical_catalog",
    }


def test_canonical_detail_endpoint_returns_404_for_unknown_id(tmp_path, monkeypatch):
    from fastapi import HTTPException
    from app.main import get_canonical_anime_detail

    monkeypatch.setattr(canonical_catalog, "CATALOG_PATH", tmp_path / "missing.json")
    with pytest.raises(HTTPException) as error:
        get_canonical_anime_detail("not-found")
    assert error.value.status_code == 404


def test_canonical_detail_endpoint_respects_requested_region(tmp_path, monkeypatch):
    from app.main import get_canonical_anime_detail

    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(sample_store()), encoding="utf-8")
    monkeypatch.setattr(canonical_catalog, "CATALOG_PATH", path)

    india = get_canonical_anime_detail("anime-1", "IN")
    usa = get_canonical_anime_detail("anime-1", "US")

    assert len(india["provider_offers"]) == 1
    assert usa["provider_offers"] == []

def approved_watch_record(**overrides):
    record = {
        "approved": True,
        "rights_reviewed": True,
        "official_channel": True,
        "embedding_reviewed": True,
        "audience_suitable": True,
        "provider": "youtube",
        "youtube_video_id": "abcdefghijk",
        "anime_title": "Example Anime",
        "episode_number": 1,
        "episode_title": "The Beginning",
        "available_regions": ["IN"],
        "rights_evidence_url": "https://rights.example.org/title",
    }
    record.update(overrides)
    return record


def test_canonical_watch_endpoint_exposes_only_reviewed_playable_offers(tmp_path, monkeypatch):
    path = tmp_path / "approved_episodes.json"
    path.write_text(json.dumps([approved_watch_record()]), encoding="utf-8")
    monkeypatch.setattr(canonical_catalog, "APPROVED_WATCH_PATH", path)
    from app.main import get_canonical_watch_catalog

    india = get_canonical_watch_catalog()
    usa = get_canonical_watch_catalog("US")

    assert india["source"] == "approved_watch_records"
    assert len(india["anime"]) == 1
    assert len(india["episodes"]) == 1
    assert len(india["seasons"]) == 1
    assert india["seasons"][0]["title"] == "Episodes"
    assert len(india["provider_offers"]) == 1
    assert india["playable_episode_ids"] == ["episode-youtube-abcdefghijk"]
    assert usa["provider_offers"] == []
    assert usa["playable_episode_ids"] == []


def test_canonical_watch_endpoint_reports_rejected_unreviewed_records(tmp_path, monkeypatch):
    path = tmp_path / "approved_episodes.json"
    path.write_text(json.dumps([
        approved_watch_record(audience_suitable=False),
    ]), encoding="utf-8")
    monkeypatch.setattr(canonical_catalog, "APPROVED_WATCH_PATH", path)
    from app.main import get_canonical_watch_catalog

    result = get_canonical_watch_catalog()

    assert result["source"] == "no_approved_watch_records"
    assert result["anime"] == []
    assert result["provider_offers"] == []
    assert result["rejected_records"] == 1


def test_canonical_watch_endpoint_handles_missing_approval_file(tmp_path, monkeypatch):
    monkeypatch.setattr(
        canonical_catalog, "APPROVED_WATCH_PATH", tmp_path / "missing.json",
    )
    from app.main import get_canonical_watch_catalog

    result = get_canonical_watch_catalog()

    assert result["source"] == "no_approved_watch_records"
    assert result["episodes"] == []
    assert result["rejected_records"] == 0
