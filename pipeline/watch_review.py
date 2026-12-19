import json
import re
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CANDIDATES_PATH = ROOT / "data" / "watch" / "discovered_candidates.json"
CHANNELS_PATH = ROOT / "data" / "watch" / "official_channels.json"
REVIEWS_PATH = ROOT / "data" / "watch" / "manual_reviews.json"
APPROVED_PATH = ROOT / "data" / "watch" / "approved_episodes.json"


def _text(value, limit=200):
    return value.strip() if isinstance(value, str) and 0 < len(value.strip()) <= limit else ""


def _https_url(value):
    if not isinstance(value, str) or len(value) > 2048:
        return False
    parsed = urlsplit(value.strip())
    return parsed.scheme == "https" and bool(parsed.netloc)


def _technical_gate(candidate):
    review = candidate.get("technical_review") or {}
    checks = review.get("checks") or {}
    required = (
        "official_channel_match",
        "public",
        "embeddable",
        "available_in_india",
        "not_age_restricted",
    )
    return (
        review.get("technical_pass") is True
        and all(checks.get(key) is True for key in required)
    )


def compile_approvals(candidates, reviews, channels, existing=None):
    """Compile only explicitly human-reviewed records into the playable catalogue."""
    candidates_by_id = {
        item.get("video_id"): item
        for item in candidates
        if isinstance(item, dict) and isinstance(item.get("video_id"), str)
    }
    channels_by_id = {
        item.get("id"): item
        for item in channels
        if isinstance(item, dict) and isinstance(item.get("id"), str)
    }
    approved = list(existing or [])
    known_videos = {
        item.get("youtube_video_id")
        for item in approved
        if isinstance(item, dict)
    }
    seen_reviews = set()
    rejected = []

    for review in reviews:
        if not isinstance(review, dict):
            rejected.append("Review entry must be an object.")
            continue

        video_id = review.get("video_id")
        candidate = candidates_by_id.get(video_id)
        if candidate is None:
            rejected.append(f"{video_id}: candidate not found in discovery queue.")
            continue
        if video_id in seen_reviews:
            rejected.append(f"{video_id}: duplicate manual review entry.")
            continue
        seen_reviews.add(video_id)
        if not _technical_gate(candidate):
            rejected.append(f"{video_id}: technical checks have not all passed.")
            continue

        source = channels_by_id.get(candidate.get("source_id"))
        if source is None or source.get("channel_id") != candidate.get("channel_id"):
            rejected.append(f"{video_id}: source registry/channel identity mismatch.")
            continue

        required_true = (
            "rights_reviewed",
            "embedding_reviewed",
            "audience_suitable",
        )
        if any(review.get(flag) is not True for flag in required_true):
            rejected.append(f"{video_id}: rights, embedding, and audience reviews must all be explicitly true.")
            continue
        regions = review.get("available_regions")
        if not isinstance(regions, list) or "IN" not in regions:
            rejected.append(f"{video_id}: India must be explicitly included in reviewed regions.")
            continue
        if not _https_url(review.get("rights_evidence_url")):
            rejected.append(f"{video_id}: a specific HTTPS rights-evidence URL is required.")
            continue

        anime_title = _text(review.get("anime_title"))
        episode_title = _text(review.get("episode_title"))
        reviewer = _text(review.get("reviewed_by"), 100)
        number = review.get("episode_number")
        channel_name = _text(candidate.get("channel_name"))
        if (
            not anime_title or not episode_title or not reviewer or not channel_name
            or isinstance(number, bool) or not isinstance(number, int) or number < 1
            or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id or "")
        ):
            rejected.append(f"{video_id}: anime title, episode details, reviewer, channel, or video ID is invalid.")
            continue

        optional_text = {
            "season_title": 200,
            "episode_synopsis": 2000,
        }
        optional_record = {}
        invalid_optional = False
        for field, limit in optional_text.items():
            if field in review:
                value = review.get(field)
                if not isinstance(value, str) or len(value.strip()) > limit:
                    invalid_optional = True
                    break
                if value.strip():
                    optional_record[field] = value.strip()
        for field in ("season_number", "season_order", "duration_seconds"):
            if field in review:
                value = review.get(field)
                if isinstance(value, bool) or not isinstance(value, int) or value < 1:
                    invalid_optional = True
                    break
                optional_record[field] = value
        if "air_date" in review:
            try:
                optional_record["air_date"] = date.fromisoformat(review["air_date"]).isoformat()
            except (TypeError, ValueError):
                invalid_optional = True
        if "episode_type" in review:
            if review["episode_type"] not in {"regular", "special", "recap", "trailer"}:
                invalid_optional = True
            else:
                optional_record["episode_type"] = review["episode_type"]
        if "thumbnail_url" in review:
            if not _https_url(review["thumbnail_url"]):
                invalid_optional = True
            else:
                optional_record["thumbnail_url"] = review["thumbnail_url"].strip()
        for field in ("subtitle_languages", "audio_languages"):
            if field in review:
                value = review[field]
                if not isinstance(value, list) or any(
                    not isinstance(item, str)
                    or not re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*", item.strip())
                    for item in value
                ):
                    invalid_optional = True
                    break
                cleaned = list(dict.fromkeys(item.strip() for item in value if item.strip()))
                if cleaned:
                    optional_record[field] = cleaned[:20]
        if invalid_optional:
            rejected.append(f"{video_id}: optional season or episode metadata is invalid.")
            continue

        record = {
            "id": f"youtube-{video_id}",
            "anime_title": anime_title,
            "episode_number": number,
            "episode_title": episode_title,
            "provider": "youtube",
            "youtube_video_id": video_id,
            "channel_name": channel_name,
            "approved": True,
            "rights_reviewed": True,
            "official_channel": True,
            "embedding_reviewed": True,
            "audience_suitable": True,
            "reviewed_by": reviewer,
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
            "rights_evidence_url": review["rights_evidence_url"].strip(),
            "available_regions": sorted(set(regions)),
            **optional_record,
        }
        if video_id in known_videos:
            # A corrected review wins over the previously compiled record
            # (for example renumbered episodes); keep the original timestamp.
            for index, existing_record in enumerate(approved):
                if isinstance(existing_record, dict) and existing_record.get("youtube_video_id") == video_id:
                    record["reviewed_at"] = existing_record.get("reviewed_at", record["reviewed_at"])
                    approved[index] = record
                    break
        else:
            approved.append(record)
            known_videos.add(video_id)

    return approved, rejected


def main():
    for path in (CANDIDATES_PATH, CHANNELS_PATH):
        if not path.exists():
            raise SystemExit(f"Required input not found: {path}")
    candidates_payload = json.loads(CANDIDATES_PATH.read_text(encoding="utf-8"))
    candidates = candidates_payload.get("candidates", []) if isinstance(candidates_payload, dict) else []
    channels = json.loads(CHANNELS_PATH.read_text(encoding="utf-8"))
    reviews = json.loads(REVIEWS_PATH.read_text(encoding="utf-8")) if REVIEWS_PATH.exists() else []
    existing = json.loads(APPROVED_PATH.read_text(encoding="utf-8")) if APPROVED_PATH.exists() else []

    if not isinstance(reviews, list) or not isinstance(existing, list):
        raise SystemExit("Manual reviews and approved episodes must both be JSON arrays.")

    approved, rejected = compile_approvals(candidates, reviews, channels, existing)
    if approved != existing:
        temporary = APPROVED_PATH.with_suffix(".json.tmp")
        temporary.write_text(json.dumps(approved, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temporary.replace(APPROVED_PATH)

    added = len(approved) - len(existing)
    print(f"Approved episodes added: {added}")
    print(f"Total playable catalogue entries: {len(approved)}")
    print(f"Manual review entries rejected: {len(rejected)}")
    for message in rejected:
        print(f"REJECTED: {message}")
    if not reviews:
        print("No manual reviews supplied. Nothing was approved.")


if __name__ == "__main__":
    main()
