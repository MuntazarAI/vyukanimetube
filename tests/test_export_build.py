import json
from pathlib import Path

from pipeline.export.build import build


FIXTURE = Path("tests/fixtures/recommendations.jsonl")


def read_jsonl(path):
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def test_build_creates_all_exports(tmp_path):
    build(FIXTURE, tmp_path)

    assert (tmp_path / "mentions.jsonl").exists()
    assert (tmp_path / "anime.jsonl").exists()
    assert (tmp_path / "related.jsonl").exists()
    assert (tmp_path / "taxonomy.json").exists()


def test_build_deduplicates_before_ranking(tmp_path):
    build(FIXTURE, tmp_path)

    mentions = read_jsonl(tmp_path / "mentions.jsonl")
    ranked = read_jsonl(tmp_path / "anime.jsonl")

    assert len(mentions) == 4

    cowboy = next(
        item for item in ranked
        if item["anime_id"] == "kitsu-1"
    )

    assert cowboy["positive"] == 3
    assert cowboy["score"] == 3


def test_build_taxonomy_contains_reason_tags(tmp_path):
    build(FIXTURE, tmp_path)

    taxonomy = json.loads(
        (tmp_path / "taxonomy.json").read_text(encoding="utf-8")
    )

    assert "tags" in taxonomy
    assert len(taxonomy["tags"]) > 0


def test_build_relationship_export_is_valid(tmp_path):
    build(FIXTURE, tmp_path)

    related = read_jsonl(tmp_path / "related.jsonl")

    assert isinstance(related, list)

    for item in related:
        assert "anime_id" in item
        assert "related" in item
        assert isinstance(item["related"], list)
