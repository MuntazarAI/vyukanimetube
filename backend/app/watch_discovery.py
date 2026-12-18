import json
from pathlib import Path

from pipeline.watch_categories import add_category_suggestions

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CANDIDATES_PATH = PROJECT_ROOT / "data" / "watch" / "discovered_candidates.json"


def load_discovered_candidates():
    try:
        payload = json.loads(CANDIDATES_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"updated_at": None, "count": 0, "candidates": []}

    if not isinstance(payload, dict):
        return {"updated_at": None, "count": 0, "candidates": []}
    candidates = payload.get("candidates", [])
    if not isinstance(candidates, list):
        candidates = []

    valid = []
    seen = set()
    for item in candidates:
        if not isinstance(item, dict):
            continue
        video_id = item.get("video_id")
        title = item.get("title")
        if not isinstance(video_id, str) or len(video_id) != 11:
            continue
        if not isinstance(title, str) or not title.strip():
            continue
        if video_id in seen:
            continue
        seen.add(video_id)
        valid.append(add_category_suggestions(item))

    return {
        "updated_at": payload.get("updated_at"),
        "count": len(valid),
        "candidates": valid,
    }
