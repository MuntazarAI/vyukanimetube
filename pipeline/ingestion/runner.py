import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from pipeline.ingestion.kitsu import (
    fetch_search_payload,
    parse_search_payload,
)
from pipeline.deduplication.matcher import (
    remove_exact_duplicates,
    source_identity,
)

PROJECT_ROOT = Path(__file__).resolve().parents[2]
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed" / "kitsu"


def safe_filename(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "anime-search"


def save_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)

    temporary_path = path.with_suffix(path.suffix + ".tmp")
    temporary_path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    temporary_path.replace(path)


def load_existing_identities() -> set[tuple[str, str]]:
    identities = set()

    if not PROCESSED_DIR.exists():
        return identities

    for path in PROCESSED_DIR.glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))

        for record in data.get("records", []):
            identities.add((
                record["metadata_source"].casefold(),
                record["source_id"],
            ))

    return identities


def run_ingestion(query: str, limit: int) -> None:
    fetched_at = datetime.now(timezone.utc)
    timestamp = fetched_at.strftime("%Y%m%dT%H%M%S%fZ")
    slug = safe_filename(query)

    print(f"Searching Kitsu for: {query}")

    payload = fetch_search_payload(query, limit)

    raw_path = (
        PROJECT_ROOT / "data" / "raw" / "kitsu"
        / f"{slug}-{timestamp}.json"
    )

    processed_path = (
        PROCESSED_DIR / f"{slug}-{timestamp}.json"
    )

    # Preserve the original response before processing.
    save_json(raw_path, payload)

    records = parse_search_payload(payload)
    unique_records = remove_exact_duplicates(records)

    existing = load_existing_identities()

    new_records = [
        record
        for record in unique_records
        if source_identity(record) not in existing
    ]

    duplicate_count = len(records) - len(unique_records)
    previously_seen = len(unique_records) - len(new_records)

    processed_data = {
        "source": "Kitsu",
        "query": query,
        "fetched_at": fetched_at.isoformat(),
        "count": len(new_records),
        "records": [
            record.model_dump(mode="json")
            for record in new_records
        ],
    }

    save_json(processed_path, processed_data)

    print("\nIngestion completed successfully.")
    print(f"Records fetched: {len(records)}")
    print(f"Duplicates in current search: {duplicate_count}")
    print(f"Previously collected: {previously_seen}")
    print(f"New records saved: {len(new_records)}")
    print(f"Raw archive: {raw_path.relative_to(PROJECT_ROOT)}")
    print(
        "Processed data: "
        f"{processed_path.relative_to(PROJECT_ROOT)}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="VyukAnimeTube metadata ingestion runner"
    )
    parser.add_argument("query", help="Anime title to search for")
    parser.add_argument("--limit", type=int, default=10)

    args = parser.parse_args()
    run_ingestion(args.query, args.limit)


if __name__ == "__main__":
    main()
