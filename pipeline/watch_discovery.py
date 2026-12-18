import json
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCES_PATH = ROOT / "data" / "watch" / "official_channels.json"
OUTPUT_PATH = ROOT / "data" / "watch" / "discovered_candidates.json"
ATOM = "{http://www.w3.org/2005/Atom}"
YT = "{http://www.youtube.com/xml/schemas/2015}"


def fetch_channel_feed(channel_id: str, *, timeout: int = 20) -> list[dict]:
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
    request = Request(url, headers={"User-Agent": "VyukAnimeTube/0.1 (public-feed-discovery)"})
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
    return candidates[:3000]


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
    print(f"Discovered {len(candidates)} uploads across {len(sources)} official-channel feeds.")
    print(f"Saved review queue: {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
