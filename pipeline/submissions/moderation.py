import json
import sqlite3
from datetime import datetime, timezone

from pipeline.submissions.storage import (
    DATABASE,
    initialize,
)


def moderate(
    submission_id,
    decision,
    reason,
    database=DATABASE,
):
    if decision not in {"approved", "rejected"}:
        raise ValueError("Invalid moderation decision")

    if not isinstance(reason, str) or not reason.strip():
        raise ValueError("Moderation reason required")

    initialize(database)

    with sqlite3.connect(database) as connection:
        connection.execute("BEGIN IMMEDIATE")

        row = connection.execute(
            """
            SELECT payload, moderation_status
            FROM submissions
            WHERE id = ?
            """,
            (submission_id,),
        ).fetchone()

        if row is None:
            raise ValueError("Submission not found")

        if row[1] != "pending":
            raise ValueError("Submission already reviewed")

        record = json.loads(row[0])

        if decision == "approved":
            if record.get("consent") is not True:
                raise ValueError("Valid consent required")

            if record.get("privacy_flags"):
                raise ValueError(
                    "Privacy flags must be resolved first"
                )

        record["moderation_status"] = decision
        record["moderation_reason"] = reason.strip()
        record["moderated_at"] = datetime.now(
            timezone.utc
        ).isoformat()

        # Moderation approval is NOT publication permission.
        record["production_allowed"] = False

        connection.execute(
            """
            UPDATE submissions
            SET moderation_status = ?, payload = ?
            WHERE id = ?
            """,
            (
                decision,
                json.dumps(record, ensure_ascii=False),
                submission_id,
            ),
        )

    return record
