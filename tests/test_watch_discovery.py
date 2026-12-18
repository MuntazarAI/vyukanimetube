import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app import watch_discovery


def test_discovery_catalog_returns_empty_when_missing(tmp_path, monkeypatch):
    monkeypatch.setattr(watch_discovery, "CANDIDATES_PATH", tmp_path / "missing.json")
    assert watch_discovery.load_discovered_candidates() == {
        "updated_at": None, "count": 0, "candidates": []
    }


def test_discovery_catalog_filters_bad_and_duplicate_candidates(tmp_path, monkeypatch):
    path = tmp_path / "candidates.json"
    path.write_text(json.dumps({
        "updated_at": "2026-12-18T00:00:00+00:00",
        "candidates": [
            {"video_id": "abcdefghijk", "title": "Episode 1"},
            {"video_id": "abcdefghijk", "title": "Duplicate"},
            {"video_id": "bad", "title": "Bad ID"},
            {"video_id": "bcdefghijkl", "title": ""},
            None,
        ],
    }), encoding="utf-8")
    monkeypatch.setattr(watch_discovery, "CANDIDATES_PATH", path)

    result = watch_discovery.load_discovered_candidates()
    assert result["count"] == 1
    assert result["candidates"][0]["title"] == "Episode 1"
