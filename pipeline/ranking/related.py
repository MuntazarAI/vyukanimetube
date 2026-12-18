import argparse
import json
from pathlib import Path


def similarity(tags_a, tags_b):
    a = set(tags_a)
    b = set(tags_b)

    if not a or not b:
        return 0.0

    return len(a & b) / len(a | b)


def generate_related(records, limit=10):
    result = {}

    for anime in records:
        matches = []

        for candidate in records:
            if anime["anime_id"] == candidate["anime_id"]:
                continue

            score = similarity(
                anime["reason_tags"],
                candidate["reason_tags"],
            )

            if score > 0:
                matches.append({
                    "anime_id": candidate["anime_id"],
                    "title": candidate["title"],
                    "similarity": round(score, 4),
                    "shared_tags": sorted(
                        set(anime["reason_tags"])
                        & set(candidate["reason_tags"])
                    ),
                })

        matches.sort(
            key=lambda item: (
                -item["similarity"],
                item["anime_id"],
            )
        )

        result[anime["anime_id"]] = matches[:limit]

    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    records = json.loads(
        args.input.read_text(encoding="utf-8")
    )

    related = generate_related(records)

    args.output.parent.mkdir(parents=True, exist_ok=True)

    temporary = args.output.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(related, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    temporary.replace(args.output)

    print("Anime processed:", len(related))
    print("Relationships:", sum(map(len, related.values())))
    print("Output:", args.output)


if __name__ == "__main__":
    main()
