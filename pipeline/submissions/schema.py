from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)


class Submission(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    anime_id: str = Field(
        min_length=1,
        max_length=100,
        pattern=r"^[a-zA-Z0-9_-]+$",
    )

    anime_title: str = Field(
        min_length=1,
        max_length=200,
    )

    recommendation: str = Field(
        min_length=20,
        max_length=500,
    )

    stance: Literal[
        "recommend",
        "not_recommend",
        "neutral",
    ] = "recommend"

    consent: Literal[True]


def create_submission(payload):
    submission = Submission.model_validate(payload)

    return {
        **submission.model_dump(),
        "id": str(uuid4()),
        "created_at": datetime.now(
            timezone.utc
        ).isoformat(),
        "consent_version": "1.0",
        "moderation_status": "pending",
        "production_allowed": False,
    }
