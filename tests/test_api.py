import json

from fastapi.testclient import TestClient

from app import catalog
from app.main import app

client = TestClient(app)


def test_rankings_endpoint_reads_pipeline_export(tmp_path, monkeypatch):
    (tmp_path / "anime.jsonl").write_text(
        json.dumps({"anime_id": "anime-1", "title": "Example", "score": 3}) + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    response = client.get("/api/v1/recommendations/rankings")

    assert response.status_code == 200
    assert response.json()["count"] == 1
    assert response.json()["rankings"][0]["anime_id"] == "anime-1"
    assert response.json()["source"] == "pipeline_export"


def test_related_endpoint_returns_matching_anime(tmp_path, monkeypatch):
    (tmp_path / "related.jsonl").write_text(
        json.dumps({
            "anime_id": "anime-1",
            "related": [{"anime_id": "anime-2", "similarity": 0.5}],
        }) + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    response = client.get("/api/v1/anime/anime-1/related")

    assert response.status_code == 200
    assert response.json()["related"][0]["anime_id"] == "anime-2"


def test_taxonomy_endpoint_returns_export(tmp_path, monkeypatch):
    (tmp_path / "taxonomy.json").write_text(
        json.dumps({"tags": [{"name": "space", "mentions": 2}]}),
        encoding="utf-8",
    )
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    response = client.get("/api/v1/taxonomy")

    assert response.status_code == 200
    assert response.json()["tags"][0]["name"] == "space"


def test_missing_exports_return_empty_payloads(tmp_path, monkeypatch):
    monkeypatch.setattr(catalog, "EXPORT_DIR", tmp_path)

    assert client.get("/api/v1/recommendations/rankings").json()["count"] == 0
    assert client.get("/api/v1/anime/unknown/related").json()["related"] == []
    assert client.get("/api/v1/taxonomy").json()["tags"] == []
