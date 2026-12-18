import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "data/sources/registry.json"


class SourceNotApprovedError(Exception):
    pass


def load_registry():
    payload = json.loads(
        REGISTRY.read_text(encoding="utf-8")
    )

    sources = {}

    for source in payload["sources"]:
        source_id = source["id"]

        if source_id in sources:
            raise ValueError(
                f"Duplicate source: {source_id}"
            )

        sources[source_id] = source

    return sources


def validate_source(source_id):
    sources = load_registry()
    source = sources.get(source_id)

    if source is None:
        raise SourceNotApprovedError(
            f"Unknown source: {source_id}"
        )

    if (
        source.get("status") != "approved"
        or source.get("production_allowed") is not True
    ):
        raise SourceNotApprovedError(
            f"Source not approved: {source_id}"
        )

    return source
