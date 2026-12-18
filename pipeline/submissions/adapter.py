import argparse
import json
from pathlib import Path


def adapt_candidates(input_path: Path, output_path: Path):
    candidates = []
    rejected = 0

    required = {
        "submission_id",
        "anime_id",
        "anime_title",
        "recommendation",
        "moderation_status",
        "consent_recorded",
        "production_allowed",
    }

    with input_path.open(encoding="utf-8") as file:
        for line in file:
            if not line.strip():
                continue

            record = json.loads(line)

            if not isinstance(record, dict):
                rejected += 1
                continue

            if not required.issubset(record):
                rejected += 1
                continue

            if record["moderation_status"] != "approved":
                rejected += 1
                continue

            if record["consent_recorded"] is not True:
                rejected += 1
                continue

            if record["production_allowed"] is not False:
                rejected += 1
                continue

            candidates.append({
                "submission_id": record["submission_id"],
                "anime_id": record["anime_id"],
                "anime_title": record["anime_title"],
                "recommendation": record["recommendation"],
                "record_type": "experimental_candidate",
                "requires_permission_verification": True,
                "production_allowed": False,
            })

    output_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = output_path.with_suffix(".tmp")

    with temporary.open("w", encoding="utf-8") as file:
        for candidate in candidates:
            file.write(json.dumps(candidate, ensure_ascii=False) + "\n")

    temporary.replace(output_path)

    print("Experimental adaptation completed.")
    print("Candidates:", len(candidates))
    print("Rejected:", rejected)
    print("Production enabled: False")
    print("Output:", output_path)

    return candidates


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    adapt_candidates(args.input, args.output)


if __name__ == "__main__":
    main()
