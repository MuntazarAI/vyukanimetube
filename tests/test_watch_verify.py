import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import watch_verify


def candidate(video_id="abcdefghijk"):
    return {"video_id": video_id, "channel_id": "official-channel"}


def video(video_id="abcdefghijk", **overrides):
    result = {
        "id": video_id,
        "snippet": {"channelId": "official-channel"},
        "status": {"privacyStatus": "public", "embeddable": True},
        "contentDetails": {},
    }
    result.update(overrides)
    return result


def test_technical_pass_never_means_approval():
    result = watch_verify._technical_review(candidate(), video(), "now")
    assert result["technical_pass"] is True
    assert result["manual_review_required"] is True
    assert "rights" in result["note"].lower()


def test_rejects_wrong_channel_private_non_embeddable_and_age_restricted():
    cases = [
        video(snippet={"channelId": "someone-else"}),
        video(status={"privacyStatus": "private", "embeddable": True}),
        video(status={"privacyStatus": "public", "embeddable": False}),
        video(contentDetails={"contentRating": {"ytRating": "ytAgeRestricted"}}),
    ]
    for item in cases:
        assert watch_verify._technical_review(candidate(), item, "now")["technical_pass"] is False


def test_checks_india_region_restrictions():
    allowed = video(contentDetails={"regionRestriction": {"allowed": ["US", "IN"]}})
    excluded = video(contentDetails={"regionRestriction": {"allowed": ["US"]}})
    blocked = video(contentDetails={"regionRestriction": {"blocked": ["IN"]}})
    assert watch_verify._technical_review(candidate(), allowed, "now")["checks"]["available_in_india"] is True
    assert watch_verify._technical_review(candidate(), excluded, "now")["checks"]["available_in_india"] is False
    assert watch_verify._technical_review(candidate(), blocked, "now")["checks"]["available_in_india"] is False


def test_verifies_in_batches_and_marks_missing_video():
    candidates = [candidate(f"{i:011d}") for i in range(51)]
    calls = []

    def fake_api(endpoint, params, api_key):
        ids = params["id"].split(",")
        calls.append(ids)
        return {"items": [video(video_id) for video_id in ids if video_id != "00000000050"]}

    result = watch_verify.verify_candidates(
        candidates, api_get=fake_api, api_key="test-key", checked_at="now"
    )
    assert [len(batch) for batch in calls] == [50, 1]
    assert all(item["technical_review"]["technical_pass"] for item in result[:-1])
    assert result[-1]["technical_review"]["technical_pass"] is False


def test_requires_api_key():
    try:
        watch_verify.verify_candidates([], api_key="")
    except RuntimeError as error:
        assert "YOUTUBE_API_KEY" in str(error)
    else:
        raise AssertionError("Expected missing API key to fail")
