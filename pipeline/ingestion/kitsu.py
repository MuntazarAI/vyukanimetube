import json
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from pipeline.ingestion.schema import AnimeRecord

BASE_URL = "https://kitsu.io/api/edge/anime"


def fetch_search_payload(query: str, limit: int = 10) -> dict:
    if not query.strip():
        raise ValueError("Search query cannot be empty.")

    if not 1 <= limit <= 20:
        raise ValueError("Limit must be between 1 and 20.")

    params = {
        "filter[text]": query,
        "page[limit]": limit,
        "include": "categories",
    }

    url = f"{BASE_URL}?{urlencode(params)}"

    request = Request(
        url,
        headers={
            "Accept": "application/vnd.api+json",
            "User-Agent": "VyukAnimeTube/0.1 (metadata discovery)",
        },
    )

    try:
        with urlopen(request, timeout=20) as response:
            payload = response.read().decode("utf-8")
    except HTTPError as exc:
        raise RuntimeError(f"Kitsu returned HTTP {exc.code}") from exc
    except URLError as exc:
        raise RuntimeError(
            f"Could not connect to Kitsu: {exc.reason}"
        ) from exc

    try:
        return json.loads(payload)
    except json.JSONDecodeError as exc:
        raise RuntimeError("Kitsu returned invalid JSON.") from exc


def parse_search_payload(payload: dict) -> list[AnimeRecord]:
    included = {
        (item["type"], item["id"]): item
        for item in payload.get("included", [])
    }

    records = []

    for item in payload.get("data", []):
        attributes = item.get("attributes", {})
        relationships = item.get("relationships", {})

        titles = attributes.get("titles") or {}
        canonical_title = (
            attributes.get("canonicalTitle")
            or titles.get("en")
            or titles.get("en_jp")
        )

        if not canonical_title:
            continue

        category_links = (
            relationships.get("categories", {}).get("data", [])
        )

        categories = []

        for link in category_links:
            category = included.get((link["type"], link["id"]))

            if category:
                category_attributes = category.get("attributes", {})
                name = (
                    category_attributes.get("title")
                    or category_attributes.get("slug")
                )

                if name:
                    categories.append(name)

        poster = attributes.get("posterImage") or {}
        cover = poster.get("original") or poster.get("large")

        start_date = attributes.get("startDate")
        release_year = (
            int(start_date[:4])
            if start_date and start_date[:4].isdigit()
            else None
        )

        slug = attributes.get("slug") or item["id"]

        records.append(
            AnimeRecord(
                id=f"kitsu-{item['id']}",
                title=canonical_title,
                alternative_titles=[
                    title
                    for title in titles.values()
                    if title and title != canonical_title
                ],
                description=(
                    attributes.get("synopsis")
                    or attributes.get("description")
                    or ""
                ),
                genres=[],
                categories=sorted(set(categories)),
                release_year=release_year,
                format=attributes.get("subtype"),
                episodes=attributes.get("episodeCount"),
                status=attributes.get("status") or "unknown",
                cover_image=cover,
                metadata_source="Kitsu",
                source_id=item["id"],
                source_url=f"https://kitsu.io/anime/{slug}",
                last_verified=datetime.now(timezone.utc),
            )
        )

    return records


def search_anime(query: str, limit: int = 10) -> list[AnimeRecord]:
    payload = fetch_search_payload(query, limit)
    return parse_search_payload(payload)
