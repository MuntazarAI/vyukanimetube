import pytest
from pathlib import Path

from pipeline.ingestion.schema import AnimeRecord
from pipeline.deduplication.matcher import (
    find_duplicates,
    remove_exact_duplicates,
)
from pipeline.ranking.recommendations import rank_recommendations
from pipeline.ranking.related import similarity, generate_related
from pipeline.sources.validator import (
    validate_source,
    SourceNotApprovedError,
)


def anime(source_id, title="Test Anime", source="kitsu"):
    return AnimeRecord(
        id=f"{source}-{source_id}",
        title=title,
        metadata_source=source,
        source_id=source_id,
        source_url=f"https://example.com/{source_id}",
    )


def test_duplicate_detection():
    records = [
        anime("1"),
        anime("1", title="Duplicate"),
        anime("2"),
    ]
    duplicates = find_duplicates(records)
    assert len(duplicates) == 1
    assert len(next(iter(duplicates.values()))) == 2


def test_duplicate_removal_preserves_first_record():
    records = [anime("1"), anime("1", title="Duplicate"), anime("2")]
    result = remove_exact_duplicates(records)
    assert len(result) == 2
    assert result[0].title == "Test Anime"


def test_source_identity_is_case_insensitive():
    records = [anime("1", source="KITSU"), anime("1", source="kitsu")]
    assert len(find_duplicates(records)) == 1


def test_ranking_uses_positive_and_negative_mentions():
    path = Path("tests/fixtures/recommendations.jsonl")
    ranked = rank_recommendations(path)
    cowboy = next(item for item in ranked if item["anime_id"] == "kitsu-1")
    assert cowboy["positive"] == 4
    assert cowboy["negative"] == 0
    assert cowboy["score"] == 4


def test_ranking_is_deterministic():
    ranked = rank_recommendations(Path("tests/fixtures/recommendations.jsonl"))
    assert [item["rank"] for item in ranked] == list(range(1, len(ranked) + 1))


def test_similarity_uses_jaccard():
    assert similarity(["action", "drama"], ["action", "comedy"]) == pytest.approx(1 / 3)


def test_similarity_empty_tags():
    assert similarity([], ["action"]) == 0.0


def test_related_anime_excludes_itself():
    records = [
        {"anime_id": "a", "title": "A", "reason_tags": ["action", "drama"]},
        {"anime_id": "b", "title": "B", "reason_tags": ["action", "drama"]},
    ]
    result = generate_related(records)
    assert "a" not in [item["anime_id"] for item in result["a"]]
    assert result["a"][0]["anime_id"] == "b"


def test_related_anime_limit():
    records = [
        {"anime_id": str(i), "title": str(i), "reason_tags": ["action"]}
        for i in range(5)
    ]
    result = generate_related(records, limit=2)
    assert all(len(items) <= 2 for items in result.values())


def test_unapproved_source_is_blocked():
    with pytest.raises(SourceNotApprovedError):
        validate_source("kitsu")


def test_unknown_source_is_blocked():
    with pytest.raises(SourceNotApprovedError):
        validate_source("unknown-source")


def test_pending_community_source_is_blocked():
    with pytest.raises(SourceNotApprovedError):
        validate_source("malcod")
