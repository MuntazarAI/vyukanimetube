import argparse
import json
from pathlib import Path

from pipeline.recommendations.schema import RecommendationMention

ROOT = Path(__file__).resolve().parents[2]


def ingest(input_path: Path, output_path: Path):
    records = []
    seen = set()
    duplicates = 0

    with input_path.open(encoding="utf-8") as file:
        for line in file:
            if not line.strip():
                continue

            mention = RecommendationMention.model_validate_json(line)

            identity = (
                mention.source_type,
                mention.source_record_id or mention.id,
                mention.anime_id,
            )

            if identity in seen:
                duplicates += 1
                continue

            seen.add(identity)
            records.append(mention)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = output_path.with_suffix(".tmp")

    with temporary.open("w", encoding="utf-8") as file:
        for record in records:
            file.write(record.model_dump_json() + "\n")

    temporary.replace(output_path)

    print("Ingestion completed.")
    print(f"Valid unique records: {len(records)}")
    print(f"Duplicates removed: {duplicates}")
    print(f"Output: {output_path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    ingest(args.input, args.output)


if __name__ == "__main__":
    main()
