import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pipeline.catalog.adapters import build_catalog_from_approved_episodes


def approved_record(**overrides):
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
        "reviewed_at": "2026-12-18T10:00:00+00:00",
    }
    record.update(overrides)
    return record


def test_converts_only_reviewed_episodes_to_canonical_entities():
    catalog, rejected = build_catalog_from_approved_episodes([approved_record()])

    assert rejected == []
    assert len(catalog.anime) == 1
    assert catalog.anime[0].title == "Example Anime"
    assert catalog.episodes[0].episode_number == 1
    assert catalog.provider_offers[0].is_playable_in("IN")
    assert not catalog.provider_offers[0].is_playable_in("US")


def test_groups_episodes_under_one_anime():
    second = approved_record(
        youtube_video_id="lmnopqrstuv",
        episode_number=2,
        episode_title="The Next Step",
    )
    catalog, rejected = build_catalog_from_approved_episodes([
        approved_record(), second,
    ])

    assert rejected == []
    assert len(catalog.anime) == 1
    assert len(catalog.episodes) == 2
    assert {episode.anime_id for episode in catalog.episodes} == {catalog.anime[0].id}


def test_rejects_records_without_all_review_gates():
    catalog, rejected = build_catalog_from_approved_episodes([
        approved_record(audience_suitable=False),
    ])

    assert catalog.anime == []
    assert catalog.episodes == []
    assert catalog.provider_offers == []
    assert "gates" in rejected[0]


def test_rejects_unreviewed_region_and_missing_rights_evidence():
    records = [
        approved_record(youtube_video_id="lmnopqrstuv", available_regions=["US"]),
        approved_record(youtube_video_id="mnopqrstuvw", rights_evidence_url=""),
    ]
    catalog, rejected = build_catalog_from_approved_episodes(records)

    assert catalog.anime == []
    assert len(rejected) == 2


def test_rejects_duplicate_video_ids():
    catalog, rejected = build_catalog_from_approved_episodes([
        approved_record(), approved_record(episode_number=2),
    ])

    assert len(catalog.episodes) == 1
    assert len(rejected) == 1
    assert "duplicate" in rejected[0]


def test_rejects_invalid_video_ids_and_episode_numbers():
    records = [
        approved_record(youtube_video_id="not-an-id"),
        approved_record(youtube_video_id="lmnopqrstuv", episode_number=True),
    ]
    catalog, rejected = build_catalog_from_approved_episodes(records)

    assert catalog.anime == []
    assert len(rejected) == 2


def test_empty_approval_file_produces_empty_catalog():
    catalog, rejected = build_catalog_from_approved_episodes([])

    assert catalog.anime == []
    assert catalog.episodes == []
    assert catalog.provider_offers == []
    assert rejected == []
