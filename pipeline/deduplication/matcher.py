from collections import defaultdict

from pipeline.ingestion.schema import AnimeRecord


def source_identity(record: AnimeRecord) -> tuple[str, str]:
    return record.metadata_source.casefold(), record.source_id


def find_duplicates(
    records: list[AnimeRecord],
) -> dict[tuple[str, str], list[AnimeRecord]]:
    groups = defaultdict(list)

    for record in records:
        groups[source_identity(record)].append(record)

    return {
        identity: group
        for identity, group in groups.items()
        if len(group) > 1
    }


def remove_exact_duplicates(
    records: list[AnimeRecord],
) -> list[AnimeRecord]:
    unique = []
    seen = set()

    for record in records:
        identity = source_identity(record)

        if identity in seen:
            continue

        seen.add(identity)
        unique.append(record)

    return unique
