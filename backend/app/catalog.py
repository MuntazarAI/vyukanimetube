import json
import os
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
EXPORT_DIR = Path(os.getenv("VYUK_DATA_DIR", PROJECT_ROOT / "data" / "exports"))


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []

    records: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as file:
        for line_number, line in enumerate(file, start=1):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"Invalid JSON in {path} at line {line_number}"
                ) from exc
            if not isinstance(record, dict):
                raise ValueError(
                    f"Expected an object in {path} at line {line_number}"
                )
            records.append(record)
    return records


def load_rankings() -> list[dict[str, Any]]:
    return _read_jsonl(EXPORT_DIR / "anime.jsonl")


def load_related(anime_id: str) -> list[dict[str, Any]]:
    for record in _read_jsonl(EXPORT_DIR / "related.jsonl"):
        if record.get("anime_id") == anime_id:
            related = record.get("related", [])
            return related if isinstance(related, list) else []
    return []


def load_taxonomy() -> dict[str, Any]:
    path = EXPORT_DIR / "taxonomy.json"
    if not path.exists():
        return {"tags": []}

    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Expected a JSON object in {path}")
    tags = payload.get("tags", [])
    if not isinstance(tags, list):
        raise ValueError(f"Expected 'tags' to be a list in {path}")
    return payload
