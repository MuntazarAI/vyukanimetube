import json

import pytest

from pipeline.submissions.adapter import adapt_candidates


def write_jsonl(path, records):
    with path.open("w", encoding="utf-8") as file:
        for record in records:
            file.write(json.dumps(record) + "\n")


def valid_candidate(**overrides):
    record = {
        "submission_id": "test-001",
        "anime_id": "kitsu-123",
        "anime_title": "Test Anime",
        "recommendation": "A thoughtful recommendation for testing.",
        "moderation_status": "approved",
        "consent_recorded": True,
        "production_allowed": False,
    }
    record.update(overrides)
    return record


def test_accepts_valid_experimental_candidate(tmp_path):
    source = tmp_path / "input.jsonl"
    output = tmp_path / "output.jsonl"
    write_jsonl(source, [valid_candidate()])

    candidates = adapt_candidates(source, output)

    assert len(candidates) == 1
    assert candidates[0]["record_type"] == "experimental_candidate"
    assert candidates[0]["production_allowed"] is False
    assert candidates[0]["requires_permission_verification"] is True


@pytest.mark.parametrize(
    "overrides",
    [
        {"moderation_status": "rejected"},
        {"consent_recorded": False},
        {"production_allowed": True},
        {"consent_recorded": 1},
    ],
)
def test_rejects_unsafe_candidates(tmp_path, overrides):
    source = tmp_path / "input.jsonl"
    output = tmp_path / "output.jsonl"
    write_jsonl(source, [valid_candidate(**overrides)])

    candidates = adapt_candidates(source, output)

    assert candidates == []


def test_rejects_records_with_missing_fields(tmp_path):
    source = tmp_path / "input.jsonl"
    output = tmp_path / "output.jsonl"
    record = valid_candidate()
    del record["consent_recorded"]
    write_jsonl(source, [record])

    candidates = adapt_candidates(source, output)

    assert candidates == []


def test_rejects_non_object_json(tmp_path):
    source = tmp_path / "input.jsonl"
    output = tmp_path / "output.jsonl"
    source.write_text('"not an object"\n', encoding="utf-8")

    candidates = adapt_candidates(source, output)

    assert candidates == []


def test_handles_empty_input(tmp_path):
    source = tmp_path / "input.jsonl"
    output = tmp_path / "output.jsonl"
    source.write_text("", encoding="utf-8")

    candidates = adapt_candidates(source, output)

    assert candidates == []
    assert output.exists()
    assert output.read_text(encoding="utf-8") == ""


def test_rejects_malformed_json(tmp_path):
    source = tmp_path / "input.jsonl"
    output = tmp_path / "output.jsonl"
    source.write_text("{invalid json}\n", encoding="utf-8")

    with pytest.raises(json.JSONDecodeError):
        adapt_candidates(source, output)
