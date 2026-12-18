import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import watch_discovery
from pipeline import watch_discovery as pipeline_watch_discovery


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


def test_full_archive_fetch_paginates_all_uploads(monkeypatch):
    calls = []

    def fake_api(endpoint, params, api_key, *, timeout=20):
        calls.append((endpoint, dict(params)))
        if endpoint == "channels":
            return {"items": [{"contentDetails": {"relatedPlaylists": {"uploads": "uploads123"}}}]}
        if params.get("pageToken") == "page2":
            return {"items": [{
                "snippet": {"title": "Episode 2", "publishedAt": "2026-12-18T00:00:00Z"},
                "contentDetails": {"videoId": "bcdefghijkl"},
            }]}
        return {
            "items": [{
                "snippet": {"title": "Episode 1", "publishedAt": "2026-12-17T00:00:00Z"},
                "contentDetails": {"videoId": "abcdefghijk"},
            }],
            "nextPageToken": "page2",
        }

    monkeypatch.setattr(pipeline_watch_discovery, "_youtube_api_get", fake_api)
    result = pipeline_watch_discovery.fetch_channel_archive("channel123", "test-key")

    assert [item["video_id"] for item in result] == ["abcdefghijk", "bcdefghijkl"]
    assert calls[1][1]["maxResults"] == 50
    assert calls[2][1]["pageToken"] == "page2"


def test_feed_discovery_uses_archive_when_api_key_is_set(monkeypatch):
    monkeypatch.setenv("YOUTUBE_API_KEY", "test-key")
    monkeypatch.setattr(
        pipeline_watch_discovery, "fetch_channel_archive",
        lambda channel_id, api_key, timeout=20: [{"video_id": "abcdefghijk", "title": "Archive video"}],
    )
    result = pipeline_watch_discovery.fetch_channel_feed("channel123")
    assert result[0]["title"] == "Archive video"



def test_discovery_catalog_adds_suggested_categories(tmp_path, monkeypatch):
    path = tmp_path / "candidates.json"
    path.write_text(json.dumps({
        "candidates": [
            {"video_id": "abcdefghijk", "title": "Mobile Suit Gundam"},
            {"video_id": "bcdefghijkl", "title": "Untitled upload"},
        ],
    }), encoding="utf-8")
    monkeypatch.setattr(watch_discovery, "CANDIDATES_PATH", path)

    result = watch_discovery.load_discovered_candidates()
    assert "Mecha" in result["candidates"][0]["categories"]
    assert result["candidates"][0]["category_source"] == "title_keyword_suggestion"
    assert result["candidates"][1]["categories"] == []
    assert result["candidates"][1]["category_source"] == "unclassified"
