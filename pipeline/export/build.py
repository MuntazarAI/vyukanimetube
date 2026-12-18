import argparse
import json
from pathlib import Path
from collections import Counter

from pipeline.recommendations.ingest import ingest
from pipeline.ranking.recommendations import rank_recommendations
from pipeline.ranking.related import generate_related


def write_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    temporary.replace(path)


def write_jsonl(path, records):
    temporary = path.with_suffix(".tmp")

    with temporary.open("w", encoding="utf-8") as file:
        for record in records:
            file.write(
                json.dumps(record, ensure_ascii=False) + "\n"
            )

    temporary.replace(path)


def build(input_path, output_dir):
    output_dir.mkdir(parents=True, exist_ok=True)

    print("===== STAGE 1: INGESTION =====")

    mentions_path = output_dir / "mentions.jsonl"
    ingest(input_path, mentions_path)

    print("\n===== STAGE 2: RANKING =====")

    ranked = rank_recommendations(mentions_path)
    write_jsonl(output_dir / "anime.jsonl", ranked)

    print("\n===== STAGE 3: RELATIONSHIPS =====")

    related = generate_related(ranked)

    write_jsonl(
        output_dir / "related.jsonl",
        [
            {"anime_id": anime_id, "related": matches}
            for anime_id, matches in related.items()
        ],
    )

    print("\n===== STAGE 4: TAXONOMY =====")

    tags = Counter()

    for anime in ranked:
        tags.update(anime["reason_tags"])

    taxonomy = {
        "tags": [
            {"name": tag, "mentions": count}
            for tag, count in sorted(
                tags.items(),
                key=lambda item: (-item[1], item[0]),
            )
        ]
    }

    write_json(output_dir / "taxonomy.json", taxonomy)

    print("\n===== BUILD COMPLETE =====")
    print("Anime:", len(ranked))
    print("Unique tags:", len(tags))
    print("Relationships:", sum(map(len, related.values())))
    print("Export directory:", output_dir)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    build(args.input, args.output)


if __name__ == "__main__":
    main()
