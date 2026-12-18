import json
import re
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
WATCH_PATH = PROJECT_ROOT / "data" / "watch" / "approved_episodes.json"
YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def load_approved_episodes():
    if not WATCH_PATH.exists():
        return []

    try:
        records = json.loads(WATCH_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []

    if not isinstance(records, list):
        return []

    episodes = []
    for item in records:
        if not isinstance(item, dict):
            continue
        video_id = item.get("youtube_video_id")
        if (
            item.get("approved") is not True
            or item.get("rights_reviewed") is not True
            or item.get("official_channel") is not True
            or item.get("provider") != "youtube"
            or not isinstance(video_id, str)
            or not YOUTUBE_ID.fullmatch(video_id)
        ):
            continue

        episodes.append({
            "id": str(item.get("id", "")),
            "anime_title": str(item.get("anime_title", "")),
            "episode_number": int(item.get("episode_number", 0)),
            "episode_title": str(item.get("episode_title", "")),
            "provider": "YouTube",
            "channel_name": str(item.get("channel_name", "")),
            "source_url": f"https://www.youtube.com/watch?v={video_id}",
            "embed_url": f"https://www.youtube-nocookie.com/embed/{video_id}",
        })

    return episodes
