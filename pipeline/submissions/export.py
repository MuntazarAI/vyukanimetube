import argparse
import json
from pathlib import Path

from pipeline.submissions.storage import (
    DATABASE,
    initialize,
)


def export_candidates(
    output_path: Path,
    database=DATABASE,
):
    initialize(database)

    candidates = []
    excluded = 0

    import sqlite3

    with sqlite3.connect(database) as connection:
        rows = connection.execute(
            """
            SELECT id, payload
            FROM submissions
            WHERE moderation_status = ?
            ORDER BY created_at
            """,
            ("approved",),
        ).fetchall()

    for submission_id, raw_payload in rows:
        record = json.loads(raw_payload)

        if record.get("moderation_status") != "approved":
            excluded += 1
            continue

        if record.get("consent") is not True:
            excluded += 1
            continue

        if record.get("privacy_flags"):
            excluded += 1
            continue

        if record.get("production_allowed") is not False:
            excluded += 1
            continue

        candidate = {
            "submission_id": submission_id,
            "anime_id": record["anime_id"],
            "anime_title": record["anime_title"],
            "recommendation": record["recommendation"],
            "source_type": "user_submission",
            "moderation_status": "approved",
            "consent_recorded": True,
            "production_allowed": False,
        }

        candidates.append(candidate)

    output_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    temporary = output_path.with_suffix(".tmp")

    with temporary.open("w", encoding="utf-8") as file:
        for candidate in candidates:
            file.write(
                json.dumps(candidate, ensure_ascii=False) + "\n"
            )

    temporary.replace(output_path)

    print("Candidate export completed.")
    print("Exported:", len(candidates))
    print("Excluded:", excluded)
    print("Production enabled: False")
    print("Output:", output_path)

    return candidates


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    export_candidates(args.output)


if __name__ == "__main__":
    main()
