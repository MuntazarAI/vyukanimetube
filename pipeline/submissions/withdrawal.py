import sqlite3

from pipeline.submissions.storage import (
    DATABASE,
    initialize,
)


def withdraw_submission(submission_id, database=DATABASE):
    initialize(database)

    with sqlite3.connect(database) as connection:
        cursor = connection.execute(
            "DELETE FROM submissions WHERE id = ?",
            (submission_id,),
        )

        return cursor.rowcount == 1
