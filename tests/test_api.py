import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app import catalog
from app.main import (
    get_recommendation_rankings,
    get_related_anime,
    get_recommendation_taxonomy,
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
