"""Export the current catalogue as static JSON files for static hosting.

Used by the GitHub Pages deployment (see docs/DEPLOYMENT.md): the built
frontend fetches these files instead of the FastAPI backend. Local
development continues to use the live backend unchanged.

Outputs (frontend/public/data/):
  canonical-watch.json   approved canonical catalogue (region IN)
  watch-episodes.json    approved playable episodes
  watch-discovered.json  discovery queue (latest 300 candidates)
  metadata-catalog.json  approved metadata records
  rankings.json          pipeline recommendation rankings
  taxonomy.json          recommendation taxonomy
  related.json           anime_id -> related anime map (pipeline export)
  health.json            static health payload
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

from app import canonical_catalog  # noqa: E402
from app.catalog import load_rankings, load_taxonomy  # noqa: E402
from app.metadata_catalog import load_approved_metadata_catalog  # noqa: E402
from app.watch_catalog import load_approved_episodes  # noqa: E402
from app.watch_discovery import load_discovered_candidates  # noqa: E402

OUTPUT_DIR = ROOT / "frontend" / "public" / "data"
DISCOVERED_LIMIT = 300


def _write(name: str, payload) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUTPUT_DIR / name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)}")


def main() -> None:
    canonical = canonical_catalog.get_approved_watch_catalog("IN")
    _write("canonical-watch.json", canonical)

    episodes = load_approved_episodes()
    _write("watch-episodes.json", {
        "count": len(episodes),
        "episodes": episodes,
        "source": "approved_video_sources" if episodes else "no_approved_video_sources",
    })

    discovered = load_discovered_candidates()
    discovered["candidates"] = discovered["candidates"][:DISCOVERED_LIMIT]
    discovered["count"] = len(discovered["candidates"])
    _write("watch-discovered.json", discovered)

    metadata = load_approved_metadata_catalog()
    _write("metadata-catalog.json", {
        "count": len(metadata),
        "anime": metadata,
        "source": "approved_metadata" if metadata else "no_approved_metadata",
    })

    rankings = load_rankings()
    _write("rankings.json", {
        "count": len(rankings),
        "rankings": rankings,
        "source": "pipeline_export" if rankings else "not_built",
    })

    taxonomy = load_taxonomy()
    taxonomy["source"] = "pipeline_export" if taxonomy.get("tags") else "not_built"
    _write("taxonomy.json", taxonomy)

    related: dict[str, list] = {}
    related_path = ROOT / "data" / "exports" / "related.jsonl"
    if related_path.exists():
        for line in related_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(record, dict) and isinstance(record.get("anime_id"), str):
                related[record["anime_id"]] = record.get("related", []) if isinstance(record.get("related"), list) else []
    _write("related.json", related)

    _write("health.json", {"status": "healthy", "service": "VyukAnimeTube API"})

    print(f"canonical anime={len(canonical['anime'])} episodes={len(canonical['episodes'])} playable={len(canonical['playable_episode_ids'])}")


if __name__ == "__main__":
    main()
