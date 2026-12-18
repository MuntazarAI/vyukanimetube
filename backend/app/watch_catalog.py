import json
import re
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
WATCH_PATH = PROJECT_ROOT / "data" / "watch" / "approved_episodes.json"
YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def _clean_text(value, *, limit=200):
    if not isinstance(value, str):
        return ""
    value = value.strip()
    if not value or len(value) > limit:
        return ""
    return value


def _https_url(value):
    if not isinstance(value, str):
        return None
    value = value.strip()
    if len(value) > 2048 or not value.startswith("https://"):
        return None
    return value


def _language_list(value):
    if not isinstance(value, list):
        return []
    languages = []
    for language in value:
        if not isinstance(language, str):
            continue
        language = language.strip()
        if re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*", language) and language not in languages:
            languages.append(language)
    return languages[:20]


def _valid_episode(item):
    if not isinstance(item, dict):
        return None

    if any(item.get(flag) is not True for flag in (
        "approved", "rights_reviewed", "official_channel"
    )):
        return None

    if item.get("provider") != "youtube":
        return None

    video_id = item.get("youtube_video_id")
    if not isinstance(video_id, str) or not YOUTUBE_ID.fullmatch(video_id):
        return None

    # A channel being official does not prove this individual video is
    # authorised for embedding or available in the user's region.
    if item.get("embedding_reviewed") is not True:
        return None
    rights_evidence_url = item.get("rights_evidence_url")
    if not isinstance(rights_evidence_url, str) or not rights_evidence_url.startswith("https://"):
        return None
    regions = item.get("available_regions")
    if not isinstance(regions, list) or "IN" not in regions:
        return None

    episode_number = item.get("episode_number")
    if isinstance(episode_number, bool) or not isinstance(episode_number, int):
        return None
    if episode_number < 1:
        return None

    episode_id = _clean_text(item.get("id"), limit=100)
    anime_title = _clean_text(item.get("anime_title"), limit=200)
    episode_title = _clean_text(item.get("episode_title"), limit=200)
    channel_name = _clean_text(item.get("channel_name"), limit=200)
    if not all((episode_id, anime_title, episode_title, channel_name)):
        return None

    return {
        "id": episode_id,
        "anime_title": anime_title,
        "episode_number": episode_number,
        "episode_title": episode_title,
        "provider": "YouTube",
        "channel_name": channel_name,
        "source_url": f"https://www.youtube.com/watch?v={video_id}",
        "embed_url": f"https://www.youtube-nocookie.com/embed/{video_id}",
        "poster_url": _https_url(item.get("poster_url")),
        "banner_url": _https_url(item.get("banner_url")),
        "subtitle_languages": _language_list(item.get("subtitle_languages")),
        "audio_languages": _language_list(item.get("audio_languages")),
    }


def load_approved_episodes():
    try:
        records = json.loads(WATCH_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []

    if not isinstance(records, list):
        return []

    episodes = []
    seen_ids = set()
    seen_videos = set()

    for item in records:
        episode = _valid_episode(item)
        if episode is None:
            continue

        episode_id = episode["id"]
        video_id = episode["source_url"].rsplit("=", 1)[-1]
        if episode_id in seen_ids or video_id in seen_videos:
            continue

        seen_ids.add(episode_id)
        seen_videos.add(video_id)
        episodes.append(episode)

    return episodes
