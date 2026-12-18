import json
import re
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
REGISTRY_PATH = PROJECT_ROOT / "data" / "sources" / "registry.json"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"


def _approved_metadata_sources() -> list[str]:
    if not REGISTRY_PATH.exists():
        return []

    payload = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or not isinstance(payload.get("sources"), list):
        raise ValueError(f"Invalid source registry: {REGISTRY_PATH}")

    approved: list[str] = []
    seen: set[str] = set()

    for source in payload["sources"]:
        if not isinstance(source, dict):
            raise ValueError("Every source registry entry must be an object.")

        source_id = source.get("id")
        if not isinstance(source_id, str) or not source_id.strip():
            raise ValueError("Every source registry entry needs a non-empty id.")

        normalized_id = source_id.casefold()
        if not re.fullmatch(r"[a-z0-9_-]+", normalized_id):
            raise ValueError(f"Invalid source id: {source_id}")
        if normalized_id in seen:
            raise ValueError(f"Duplicate source: {source_id}")
        seen.add(normalized_id)

        if (
            source.get("type") == "metadata"
            and source.get("status") == "approved"
            and source.get("production_allowed") is True
        ):
            approved.append(normalized_id)

    return sorted(approved)


def load_approved_metadata_catalog() -> list[dict[str, Any]]:
    """Load processed metadata only from explicitly approved registry sources."""
    records: list[dict[str, Any]] = []
    seen_records: set[tuple[str, str]] = set()

    for source_id in _approved_metadata_sources():
        source_dir = PROCESSED_DIR / source_id
        if not source_dir.is_dir():
            continue

        for path in sorted(source_dir.glob("*.json")):
            payload = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(payload, dict):
                raise ValueError(f"Expected an object in {path}")

            source_records = payload.get("records", [])
            if not isinstance(source_records, list):
                raise ValueError(f"Expected 'records' to be a list in {path}")

            for record in source_records:
                if not isinstance(record, dict):
                    continue
                if str(record.get("metadata_source", "")).casefold() != source_id:
                    continue

                source_record_id = record.get("source_id")
                anime_id = record.get("id")
                title = record.get("title")
                if not all(isinstance(value, str) and value.strip() for value in (
                    source_record_id, anime_id, title
                )):
                    continue

                identity = (source_id, source_record_id)
                if identity in seen_records:
                    continue
                seen_records.add(identity)
                records.append(record)

    return records
