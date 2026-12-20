"""Read-only anime metadata discovery through AniList's public GraphQL API.

This module never treats metadata discovery as permission to stream a video.
"""
from html import unescape
import re
import time
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import json

API_URL = "https://graphql.anilist.co"
CACHE_TTL_SECONDS = 300
_CACHE: dict[tuple[str, str, str, int, int], tuple[float, dict[str, Any]]] = {}
_QUERY = """
query ($page: Int, $perPage: Int, $search: String, $genre: String, $sort: [MediaSort!], $mediaType: MediaType!) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage hasNextPage }
    media(type: $mediaType, sort: $sort, search: $search, genre: $genre) {
      id
      title { romaji english native }
      description(asHtml: false)
      genres
      format
      episodes
      chapters
      volumes
      type
      externalLinks { url site }
      streamingEpisodes { site url title }
      status
      averageScore
      popularity
      isAdult
      seasonYear
      coverImage { large extraLarge }
      bannerImage
      siteUrl
    }
  }
}
"""


def _fetch_page(search: str, genre: str, sort: str, page: int, per_page: int, media_type: str = "ANIME") -> dict[str, Any]:
    body = json.dumps({
        "query": _QUERY,
        "variables": {
            "page": page,
            "perPage": per_page,
            "search": search or None,
            "genre": genre or None,
            "sort": sort,
            "mediaType": media_type,
        },
    }).encode("utf-8")
    request = Request(
        API_URL,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "VyukAnimeTube/0.1 (read-only anime discovery)",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=12) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, OSError, ValueError) as exc:
        raise RuntimeError("AniList metadata service is temporarily unavailable.") from exc

    if payload.get("errors"):
        raise RuntimeError("AniList could not complete the metadata query.")
    page_data = (payload.get("data") or {}).get("Page")
    if not isinstance(page_data, dict):
        raise RuntimeError("AniList returned an unexpected metadata response.")
    return page_data


def _clean_description(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]*>", " ", value))).strip()


def discover_anime(search: str = "", genre: str = "", page: int = 1, per_page: int = 24, sort: str = "POPULARITY_DESC", media_type: str = "ANIME") -> dict[str, Any]:
    """Return paginated, unreviewed anime metadata; never video playback offers."""
    normalized_search = search.strip()[:100]
    normalized_genre = genre.strip()[:40]
    normalized_media_type = media_type.strip().upper() if isinstance(media_type, str) else "ANIME"
    if normalized_media_type not in {"ANIME", "MANGA"}:
        normalized_media_type = "ANIME"
    page = max(1, min(int(page), 1000))
    per_page = max(1, min(int(per_page), 50))
    allowed_sorts = {"TRENDING_DESC", "POPULARITY_DESC", "SCORE_DESC", "START_DATE_DESC"}
    normalized_sort = sort.strip().upper() if isinstance(sort, str) else "POPULARITY_DESC"
    if normalized_sort not in allowed_sorts:
        normalized_sort = "POPULARITY_DESC"
    key = (normalized_search.casefold(), normalized_genre.casefold(), normalized_sort, page, per_page, normalized_media_type)
    now = time.monotonic()
    cached = _CACHE.get(key)
    if cached and now - cached[0] < CACHE_TTL_SECONDS:
        return cached[1]

    page_data = _fetch_page(normalized_search, normalized_genre, normalized_sort, page, per_page, normalized_media_type)
    records = []
    media_items = page_data.get("media", [])
    if not isinstance(media_items, list):
        media_items = []
    for item in media_items:
        if not isinstance(item, dict) or not isinstance(item.get("id"), int):
            continue
        titles = item.get("title") or {}
        title = titles.get("english") or titles.get("romaji") or titles.get("native")
        if not isinstance(title, str) or not title.strip():
            continue
        cover = item.get("coverImage") or {}
        source_id = str(item["id"])
        records.append({
            "id": f"anilist-{source_id}",
            "title": title.strip(),
            "alternative_titles": [
                value for value in (titles.get("romaji"), titles.get("native"))
                if isinstance(value, str) and value.strip() and value.strip() != title.strip()
            ],
            "description": _clean_description(item.get("description")),
            "genres": [value for value in item.get("genres", []) if isinstance(value, str)],
            "release_year": item.get("seasonYear"),
            "format": item.get("format"),
            "episodes": item.get("episodes"),
            "chapters": item.get("chapters") if isinstance(item.get("chapters"), int) and not isinstance(item.get("chapters"), bool) else None,
            "volumes": item.get("volumes") if isinstance(item.get("volumes"), int) and not isinstance(item.get("volumes"), bool) else None,
            "media_type": item.get("type") if isinstance(item.get("type"), str) else normalized_media_type,
            "external_links": [
                {"url": link["url"], "site": link.get("site")}
                for link in (item.get("externalLinks") or [])[:5]
                if isinstance(link, dict) and isinstance(link.get("url"), str)
            ],
            "streaming_episodes": [
                {
                    "site": link.get("site") if isinstance(link.get("site"), str) else None,
                    "url": link["url"],
                    "title": link.get("title") if isinstance(link.get("title"), str) else None,
                }
                for link in (item.get("streamingEpisodes") or [])[:8]
                if isinstance(link, dict) and isinstance(link.get("url"), str)
            ],
            "status": item.get("status"),
            "score": round(item["averageScore"] / 10, 1) if isinstance(item.get("averageScore"), int) and not isinstance(item.get("averageScore"), bool) else None,
            "popularity": item.get("popularity") if isinstance(item.get("popularity"), int) and not isinstance(item.get("popularity"), bool) else None,
            "is_adult": item.get("isAdult") is True,
            "age_rating": item.get("ageRating") if isinstance(item.get("ageRating"), str) else None,
            "cover_image": cover.get("extraLarge") or cover.get("large"),
            "banner_image": item.get("bannerImage"),
            "metadata_source": "AniList",
            "source_id": source_id,
            "source_url": item.get("siteUrl") or f"https://anilist.co/anime/{source_id}",
            "rights_status": "metadata_only",
        })

    page_info = page_data.get("pageInfo") or {}
    result = {
        "count": len(records),
        "anime": records,
        "page": page,
        "per_page": per_page,
        "sort": normalized_sort,
        "has_next_page": page_info.get("hasNextPage") is True,
        "source": "anilist_live_discovery",
        "notice": "Metadata discovery only. Video rights, regional availability, and embedding permission are reviewed separately.",
    }
    _CACHE[key] = (now, result)
    return result


_RELATIONS_QUERY = """
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    relations {
      edges {
        relationType(version: 2)
        node {
          id
          type
          title { romaji english native }
          format
          seasonYear
          averageScore
          coverImage { large extraLarge }
          siteUrl
        }
      }
    }
  }
}
"""


def get_anime_relations(anime_id: int) -> dict[str, Any]:
    """Return AniList's explicitly recorded anime-to-anime franchise relations."""
    if isinstance(anime_id, bool) or not isinstance(anime_id, int) or anime_id < 1:
        raise ValueError("AniList anime ID must be a positive integer.")
    body = json.dumps({"query": _RELATIONS_QUERY, "variables": {"id": anime_id}}).encode("utf-8")
    request = Request(
        API_URL,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "VyukAnimeTube/0.1 (read-only anime discovery)",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=12) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, OSError, ValueError) as exc:
        raise RuntimeError("AniList franchise metadata is temporarily unavailable.") from exc
    if payload.get("errors"):
        raise RuntimeError("AniList could not complete the franchise metadata query.")
    media = (payload.get("data") or {}).get("Media")
    if not isinstance(media, dict):
        raise RuntimeError("AniList returned an unexpected franchise response.")

    related = []
    seen = set()
    edges = ((media.get("relations") or {}).get("edges") or [])
    for edge in edges:
        if not isinstance(edge, dict):
            continue
        node = edge.get("node") or {}
        if not isinstance(node, dict) or node.get("type") != "ANIME":
            continue
        related_id = node.get("id")
        if not isinstance(related_id, int) or related_id in seen:
            continue
        titles = node.get("title") or {}
        title = titles.get("english") or titles.get("romaji") or titles.get("native")
        if not isinstance(title, str) or not title.strip():
            continue
        cover = node.get("coverImage") or {}
        related.append({
            "id": f"anilist-{related_id}",
            "source_id": str(related_id),
            "title": title.strip(),
            "alternative_titles": [
                value for value in (titles.get("romaji"), titles.get("native"))
                if isinstance(value, str) and value.strip() and value.strip() != title.strip()
            ],
            "relation_type": edge.get("relationType") if isinstance(edge.get("relationType"), str) else "OTHER",
            "format": node.get("format"),
            "release_year": node.get("seasonYear"),
            "score": round(node["averageScore"] / 10, 1) if isinstance(node.get("averageScore"), int) and not isinstance(node.get("averageScore"), bool) else None,
            "cover_image": cover.get("extraLarge") or cover.get("large"),
            "metadata_source": "AniList",
            "source_url": node.get("siteUrl") or f"https://anilist.co/anime/{related_id}",
            "rights_status": "metadata_only",
        })
        seen.add(related_id)
    return {
        "anime_id": str(anime_id),
        "count": len(related),
        "related": related,
        "source": "anilist_relations",
        "notice": "Franchise relationships are metadata only and do not grant video rights or playback permission.",
    }
