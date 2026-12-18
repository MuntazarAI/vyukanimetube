import json
import os
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCES_PATH = ROOT / "data" / "watch" / "official_channels.json"
OUTPUT_PATH = ROOT / "data" / "watch" / "discovered_candidates.json"
ATOM = "{http://www.w3.org/2005/Atom}"
YT = "{http://www.youtube.com/xml/schemas/2015}"


def _youtube_api_get(endpoint: str, params: dict, api_key: str, *, timeout: int = 20) -> dict:
    query = urlencode({**params, "key": api_key})
    request = Request(
        f"https://www.googleapis.com/youtube/v3/{endpoint}?{query}",
        headers={"User-Agent": "VyukAnimeTube/0.2 (official-channel-discovery)"},
    )
    with urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def fetch_channel_archive(channel_id: str, api_key: str, *, timeout: int = 20) -> list[dict]:
    channel = _youtube_api_get(
        "channels", {"part": "contentDetails", "id": channel_id}, api_key, timeout=timeout
    )
    items = channel.get("items", [])
    if not items:
        raise ValueError(f"YouTube API returned no channel for {channel_id}")
    uploads_id = items[0]["contentDetails"]["relatedPlaylists"]["uploads"]

    candidates = []
    page_token = None
    while True:
        params = {"part": "snippet,contentDetails", "playlistId": uploads_id, "maxResults": 50}
        if page_token:
            params["pageToken"] = page_token
        page = _youtube_api_get("playlistItems", params, api_key, timeout=timeout)
        for entry in page.get("items", []):
            snippet = entry.get("snippet", {})
            video_id = entry.get("contentDetails", {}).get("videoId") or snippet.get("resourceId", {}).get("videoId", "")
            title = snippet.get("title", "")
            if len(video_id) != 11 or not title.strip():
                continue
            candidates.append({
                "video_id": video_id,
                "title": title.strip(),
                "published_at": snippet.get("publishedAt", ""),
                "source_url": f"https://www.youtube.com/watch?v={video_id}",
                "discovery_status": "pending_review",
                "review_note": "Archive discovery only; verify anime identity, rights, India availability, embedding, and audience suitability.",
            })
        page_token = page.get("nextPageToken")
        if not page_token:
            break
    return candidates


def fetch_channel_feed(channel_id: str, *, timeout: int = 20) -> list[dict]:
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if api_key:
        try:
            return fetch_channel_archive(channel_id, api_key, timeout=timeout)
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            print(f"YouTube API archive scan failed for {channel_id}; using recent feed: {error}")

    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
    request = Request(url, headers={"User-Agent": "VyukAnimeTube/0.2 (public-feed-discovery)"})
    with urlopen(request, timeout=timeout) as response:
        payload = response.read()

    root = ET.fromstring(payload)
    candidates = []
    for entry in root.findall(f"{ATOM}entry"):
        video_id = entry.findtext(f"{YT}videoId", default="")
        title = entry.findtext(f"{ATOM}title", default="")
        published = entry.findtext(f"{ATOM}published", default="")
        if len(video_id) != 11 or not title.strip():
            continue
        candidates.append({
            "video_id": video_id,
            "title": title.strip(),
            "published_at": published,
            "source_url": f"https://www.youtube.com/watch?v={video_id}",
            "discovery_status": "pending_review",
            "review_note": "Feed discovery only; verify anime identity, rights, India availability, embedding, and audience suitability.",
        })
    return candidates


def discover(*, fetcher=fetch_channel_feed) -> list[dict]:
    sources = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
    existing = {}
    if OUTPUT_PATH.exists():
        try:
            previous = json.loads(OUTPUT_PATH.read_text(encoding="utf-8"))
            for item in previous.get("candidates", []):
                if isinstance(item, dict) and isinstance(item.get("video_id"), str):
                    existing[item["video_id"]] = item
        except (json.JSONDecodeError, AttributeError):
            pass

    for source in sources:
        for item in fetcher(source["channel_id"]):
            video_id = item["video_id"]
            item["channel_id"] = source["channel_id"]
            item["channel_name"] = source["name"]
            item["channel_url"] = source["channel_url"]
            item["source_id"] = source["id"]
            existing[video_id] = {**existing.get(video_id, {}), **item}

    candidates = sorted(
        existing.values(),
        key=lambda item: item.get("published_at", ""),
        reverse=True,
    )
    return candidates


def main():
    sources = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
    candidates = discover()
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT_PATH.with_suffix(".json.tmp")
    temporary.write_text(json.dumps({
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "count": len(candidates),
        "candidates": candidates,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(OUTPUT_PATH)
    mode = "full channel archives" if os.environ.get("YOUTUBE_API_KEY") else "recent public feeds"
    print(f"Discovered {len(candidates)} uploads across {len(sources)} official-channel feeds ({mode}).")
    print(f"Saved review queue: {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
