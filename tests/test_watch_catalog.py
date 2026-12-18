import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app import watch_catalog


def approved_episode(**overrides):
    record = {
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
    }
    record.update(overrides)
    return record


def test_loads_only_reviewed_official_youtube_episodes(tmp_path, monkeypatch):
    source = tmp_path / "episodes.json"
    source.write_text(json.dumps([
        approved_episode(),
        approved_episode(id="pending", approved=False, youtube_video_id="bcdefghijkl"),
        approved_episode(id="unreviewed", rights_reviewed=False, youtube_video_id="cdefghijkl"),
        approved_episode(id="unofficial", official_channel=False, youtube_video_id="defghijklmn"),
        approved_episode(id="other-provider", provider="other", youtube_video_id="efghijklmno"),
        approved_episode(id="not-embed-reviewed", embedding_reviewed=False, youtube_video_id="fghijklmno1"),
        approved_episode(id="no-rights-evidence", rights_evidence_url="", youtube_video_id="ghijklmno12"),
        approved_episode(id="not-in-india", available_regions=["US"], youtube_video_id="hijklmno123"),
    ]), encoding="utf-8")
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)

    episodes = watch_catalog.load_approved_episodes()

    assert len(episodes) == 1
    assert episodes[0]["id"] == "episode-1"
    assert episodes[0]["embed_url"] == "https://www.youtube-nocookie.com/embed/abcdefghijk"
    assert episodes[0]["source_url"] == "https://www.youtube.com/watch?v=abcdefghijk"


def test_rejects_malformed_records(tmp_path, monkeypatch):
    source = tmp_path / "episodes.json"
    source.write_text(json.dumps([
        None,
        approved_episode(episode_number=True, youtube_video_id="fghijklmnop"),
        approved_episode(episode_number=0, youtube_video_id="ghijklmnopq"),
        approved_episode(youtube_video_id="not-a-valid-id"),
        approved_episode(anime_title=" ", youtube_video_id="hijklmnopqr"),
        approved_episode(channel_name="", youtube_video_id="ijklmnopqrs"),
    ]), encoding="utf-8")
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)

    assert watch_catalog.load_approved_episodes() == []


def test_deduplicates_episode_ids_and_video_ids(tmp_path, monkeypatch):
    source = tmp_path / "episodes.json"
    source.write_text(json.dumps([
        approved_episode(),
        approved_episode(id="different-id-same-video"),
        approved_episode(id="episode-1", youtube_video_id="jklmnopqrst"),
    ]), encoding="utf-8")
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)

    episodes = watch_catalog.load_approved_episodes()

    assert len(episodes) == 1
    assert episodes[0]["id"] == "episode-1"


def test_missing_or_invalid_catalogue_returns_empty(tmp_path, monkeypatch):
    source = tmp_path / "missing.json"
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)
    assert watch_catalog.load_approved_episodes() == []

    source.write_text("{invalid", encoding="utf-8")
    assert watch_catalog.load_approved_episodes() == []

    source.write_text(json.dumps({"not": "a list"}), encoding="utf-8")
    assert watch_catalog.load_approved_episodes() == []


def test_exposes_reviewed_artwork_and_language_options(tmp_path, monkeypatch):
    source = tmp_path / "episodes.json"
    source.write_text(json.dumps([
        approved_episode(
            poster_url="https://images.example.org/poster.jpg",
            banner_url="https://images.example.org/banner.jpg",
            subtitle_languages=["en", "hi", "bad language", "en", 7],
            audio_languages=["ja", "en", "not_valid!"],
        )
    ]), encoding="utf-8")
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)

    episode = watch_catalog.load_approved_episodes()[0]
    assert episode["poster_url"] == "https://images.example.org/poster.jpg"
    assert episode["banner_url"] == "https://images.example.org/banner.jpg"
    assert episode["subtitle_languages"] == ["en", "hi"]
    assert episode["audio_languages"] == ["ja", "en"]


def test_ignores_non_https_artwork(tmp_path, monkeypatch):
    source = tmp_path / "episodes.json"
    source.write_text(json.dumps([
        approved_episode(
            poster_url="http://images.example.org/poster.jpg",
            banner_url="//images.example.org/banner.jpg",
        )
    ]), encoding="utf-8")
    monkeypatch.setattr(watch_catalog, "WATCH_PATH", source)

    episode = watch_catalog.load_approved_episodes()[0]
    assert episode["poster_url"] is None
    assert episode["banner_url"] is None
