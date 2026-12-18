import json
import sqlite3

from pipeline.submissions.schema import create_submission
from pipeline.submissions.privacy import (
    review_submission,
    sanitize_submission,
)

ROOT = __import__("pathlib").Path(__file__).resolve().parents[2]
DATABASE = ROOT / "data/private/submissions.sqlite3"


def initialize(database=DATABASE):
    database.parent.mkdir(
        parents=True,
        exist_ok=True,
        mode=0o700,
    )

    with sqlite3.connect(database) as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS submissions (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                moderation_status TEXT NOT NULL
                    DEFAULT 'pending',
                payload TEXT NOT NULL
            )
        """)

    database.chmod(0o600)


def save_submission(payload, database=DATABASE):
    # 1. Inspect original text before changing it.
    privacy_review = review_submission(payload)

    # 2. Redact detected sensitive information.
    safe_payload = sanitize_submission(payload)

    # 3. Validate and create the submission.
    record = create_submission(safe_payload)

    # 4. Preserve the original privacy findings.
    record.update(privacy_review)

    initialize(database)

    with sqlite3.connect(database) as connection:
        connection.execute(
            """
            INSERT INTO submissions
            (id, created_at, moderation_status, payload)
            VALUES (?, ?, ?, ?)
            """,
            (
                record["id"],
                record["created_at"],
                "pending",
                json.dumps(record, ensure_ascii=False),
            ),
        )

    return record["id"]


def list_pending(database=DATABASE):
    initialize(database)

    with sqlite3.connect(database) as connection:
        rows = connection.execute(
            """
            SELECT payload FROM submissions
            WHERE moderation_status = ?
            ORDER BY created_at
            """,
            ("pending",),
        ).fetchall()

    return [json.loads(row[0]) for row in rows]
