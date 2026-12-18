import argparse
import json
from pathlib import Path

from pipeline.ingestion.schema import AnimeRecord

ROOT = Path(__file__).resolve().parents[2]


def load_metadata():
    metadata = {}

    directory = ROOT / "data" / "processed" / "kitsu"

    for path in sorted(directory.glob("*.json")):
        payload = json.loads(
            path.read_text(encoding="utf-8")
        )

        for raw in payload.get("records", []):
            record = AnimeRecord.model_validate(raw)
            metadata[record.id] = record.model_dump(mode="json")

    return metadata


def enrich(input_path, output_path):
    metadata = load_metadata()
    enriched = []
    missing = 0

    with input_path.open(encoding="utf-8") as file:
        for line in file:
            if not line.strip():
                continue

            anime = json.loads(line)
            details = metadata.get(anime["anime_id"])

            if details is None:
                missing += 1

            enriched.append({
                **anime,
                "metadata": details,
                "metadata_matched": details is not None,
            })

    output_path.parent.mkdir(parents=True, exist_ok=True)

    temporary = output_path.with_suffix(".tmp")

    with temporary.open("w", encoding="utf-8") as file:
        for anime in enriched:
            file.write(
                json.dumps(anime, ensure_ascii=False) + "\n"
            )

    temporary.replace(output_path)

    print("Available metadata records:", len(metadata))
    print("Anime processed:", len(enriched))
    print("Metadata matched:", len(enriched) - missing)
    print("Metadata missing:", missing)
    print("Output:", output_path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    enrich(args.input, args.output)


if __name__ == "__main__":
    main()
