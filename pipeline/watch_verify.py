import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline.watch_discovery import _youtube_api_get
QUEUE_PATH = ROOT / "data" / "watch" / "discovered_candidates.json"
BATCH_SIZE = 50


def _india_available(content_details):
    restriction = content_details.get("regionRestriction") or {}
    allowed = restriction.get("allowed")
    blocked = restriction.get("blocked")
    if isinstance(allowed, list):
        return "IN" in allowed
    if isinstance(blocked, list):
        return "IN" not in blocked
    return True


def _technical_review(candidate, video, checked_at):
    snippet = video.get("snippet") or {}
    status = video.get("status") or {}
    details = video.get("contentDetails") or {}
    rating = details.get("contentRating") or {}
    checks = {
        "official_channel_match": bool(candidate.get("channel_id")) and snippet.get("channelId") == candidate.get("channel_id"),
        "public": status.get("privacyStatus") == "public",
        "embeddable": status.get("embeddable") is True,
        "available_in_india": _india_available(details),
        "not_age_restricted": rating.get("ytRating") != "ytAgeRestricted",
    }
    return {
        "checked_at": checked_at,
        "checks": checks,
        "technical_pass": all(checks.values()),
        "manual_review_required": True,
        "note": "Technical checks only. Confirm distribution rights, exact episode identity, and audience suitability manually; this result never grants playback approval.",
    }


def verify_candidates(candidates, *, api_get=_youtube_api_get, api_key=None, checked_at=None):
    api_key = api_key or os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Set YOUTUBE_API_KEY locally before running video verification.")
    checked_at = checked_at or datetime.now(timezone.utc).isoformat()
    by_id = {
        item.get("video_id"): item
        for item in candidates
        if isinstance(item, dict) and isinstance(item.get("video_id"), str)
    }
    ids = list(by_id)
    for start in range(0, len(ids), BATCH_SIZE):
        batch = ids[start:start + BATCH_SIZE]
        response = api_get(
            "videos",
            {"part": "snippet,status,contentDetails", "id": ",".join(batch)},
            api_key,
        )
        returned = {}
        for video in response.get("items", []):
            video_id = video.get("id")
            if isinstance(video_id, str):
                returned[video_id] = video
        for video_id in batch:
            candidate = by_id[video_id]
            video = returned.get(video_id)
            if video is None:
                candidate["technical_review"] = {
                    "checked_at": checked_at,
                    "checks": {},
                    "technical_pass": False,
                    "manual_review_required": True,
                    "note": "YouTube did not return this video; it may be unavailable, deleted, private, or inaccessible to the API.",
                }
            else:
                candidate["technical_review"] = _technical_review(candidate, video, checked_at)
    return candidates


def main():
    if not QUEUE_PATH.exists():
        raise SystemExit("Discovery queue not found. Run pipeline/watch_discovery.py first.")
    payload = json.loads(QUEUE_PATH.read_text(encoding="utf-8"))
    candidates = payload.get("candidates", []) if isinstance(payload, dict) else []
    verified = verify_candidates(candidates)
    payload["candidates"] = verified
    payload["technical_review_updated_at"] = datetime.now(timezone.utc).isoformat()
    temporary = QUEUE_PATH.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(QUEUE_PATH)
    passed = sum(bool(item.get("technical_review", {}).get("technical_pass")) for item in verified)
    print(f"Technical checks passed: {passed}/{len(verified)}. Manual rights and audience review is still required.")
    print(f"Updated review queue: {QUEUE_PATH}")


if __name__ == "__main__":
    main()
