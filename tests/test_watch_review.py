import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.watch_review import compile_approvals


VIDEO_ID = "abcdefghijk"


def candidate(**overrides):
    item = {
        "video_id": VIDEO_ID,
        "channel_id": "channel-1",
        "source_id": "source-1",
        "channel_name": "Official Channel",
        "technical_review": {
            "technical_pass": True,
            "checks": {
                "official_channel_match": True,
                "public": True,
                "embeddable": True,
                "available_in_india": True,
                "not_age_restricted": True,
            },
        },
    }
    item.update(overrides)
    return item


def review(**overrides):
    item = {
        "video_id": VIDEO_ID,
        "anime_title": "Example Anime",
        "episode_number": 1,
        "episode_title": "The Beginning",
        "rights_reviewed": True,
        "embedding_reviewed": True,
        "audience_suitable": True,
        "rights_evidence_url": "https://rights.example.org/title",
        "available_regions": ["IN"],
        "reviewed_by": "Human reviewer",
    }
    item.update(overrides)
    return item


CHANNELS = [{"id": "source-1", "channel_id": "channel-1", "name": "Official Channel"}]


def test_compiles_only_explicitly_reviewed_candidate():
    approved, rejected = compile_approvals([candidate()], [review()], CHANNELS)
    assert rejected == []
    assert len(approved) == 1
    assert approved[0]["youtube_video_id"] == VIDEO_ID
    assert approved[0]["approved"] is True
    assert approved[0]["rights_reviewed"] is True
    assert approved[0]["available_regions"] == ["IN"]


def test_no_review_means_no_approval():
    approved, rejected = compile_approvals([candidate()], [], CHANNELS)
    assert approved == []
    assert rejected == []


def test_rejects_technical_failure():
    item = candidate()
    item["technical_review"]["checks"]["available_in_india"] = False
    approved, rejected = compile_approvals([item], [review()], CHANNELS)
    assert approved == []
    assert "technical" in rejected[0]


def test_requires_each_human_review_gate():
    for field in ("rights_reviewed", "embedding_reviewed", "audience_suitable"):
        approved, rejected = compile_approvals([candidate()], [review(**{field: False})], CHANNELS)
        assert approved == []
        assert rejected


def test_requires_specific_https_rights_evidence_and_india_region():
    for changes in (
        {"rights_evidence_url": "http://rights.example.org"},
        {"rights_evidence_url": ""},
        {"available_regions": ["US"]},
    ):
        approved, rejected = compile_approvals([candidate()], [review(**changes)], CHANNELS)
        assert approved == []
        assert rejected


def test_rejects_unregistered_or_mismatched_channel():
    item = candidate(channel_id="different-channel")
    approved, rejected = compile_approvals([item], [review()], CHANNELS)
    assert approved == []
    assert "registry" in rejected[0]


def test_corrected_review_replaces_existing_record():
    existing = [{"id": "old", "youtube_video_id": VIDEO_ID, "reviewed_at": "2026-01-01T00:00:00+00:00"}]
    approved, rejected = compile_approvals([candidate()], [review(episode_number=7)], CHANNELS, existing)
    assert rejected == []
    assert len(approved) == 1
    assert approved[0]["episode_number"] == 7
    assert approved[0]["id"] == f"youtube-{VIDEO_ID}"
    assert approved[0]["reviewed_at"] == "2026-01-01T00:00:00+00:00"


def test_rejects_invalid_episode_metadata():
    approved, rejected = compile_approvals([candidate()], [review(episode_number=True)], CHANNELS)
    assert approved == []
    assert rejected


def test_preserves_optional_season_and_episode_metadata():
    approved, rejected = compile_approvals(
        [candidate()],
        [review(
            season_title="Season 1",
            season_number=1,
            season_order=1,
            episode_synopsis="A reviewed summary.",
            duration_seconds=1440,
            air_date="2024-01-05",
            episode_type="regular",
            thumbnail_url="https://images.example.org/episode.jpg",
        )],
        CHANNELS,
    )

    assert rejected == []
    assert approved[0]["season_title"] == "Season 1"
    assert approved[0]["season_number"] == 1
    assert approved[0]["episode_synopsis"] == "A reviewed summary."
    assert approved[0]["duration_seconds"] == 1440
    assert approved[0]["air_date"] == "2024-01-05"
    assert approved[0]["thumbnail_url"] == "https://images.example.org/episode.jpg"


def test_rejects_invalid_optional_episode_metadata():
    for changes in (
        {"season_number": True},
        {"duration_seconds": 0},
        {"air_date": "not-a-date"},
        {"episode_type": "unverified-kind"},
        {"thumbnail_url": "http://images.example.org/episode.jpg"},
        {"episode_synopsis": "x" * 2001},
    ):
        approved, rejected = compile_approvals(
            [candidate()], [review(**changes)], CHANNELS,
        )
        assert approved == []
        assert "optional season or episode metadata is invalid" in rejected[0]


def test_preserves_verified_audio_and_subtitle_languages():
    approved, rejected = compile_approvals(
        [candidate()],
        [review(audio_languages=["ja"], subtitle_languages=["en", "hi"])],
        CHANNELS,
    )
    assert rejected == []
    assert approved[0]["audio_languages"] == ["ja"]
    assert approved[0]["subtitle_languages"] == ["en", "hi"]


def test_rejects_invalid_language_metadata():
    for changes in (
        {"audio_languages": "hi"},
        {"subtitle_languages": ["english language"]},
        {"audio_languages": [42]},
    ):
        approved, rejected = compile_approvals(
            [candidate()], [review(**changes)], CHANNELS,
        )
        assert approved == []
        assert "optional season or episode metadata is invalid" in rejected[0]
