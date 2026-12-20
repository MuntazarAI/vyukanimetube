const configuredApiBase = import.meta.env.VITE_API_BASE_URL?.trim()

const apiOrigin = (configuredApiBase || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')).replace(/\/+$/, '')

export const API_ROOT = `${apiOrigin}/api/v1`
export const API_URL = `${API_ROOT}/catalog`

/**
 * Static hosting mode (GitHub Pages): VITE_STATIC_DATA=1 serves catalogue
 * data from exported JSON files under /data and calls AniList directly
 * from the browser for live discovery. Without it, requests go to the
 * FastAPI backend exactly as before.
 */
const staticMode = import.meta.env.VITE_STATIC_DATA === '1'

export const STATIC_MODE = staticMode
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''

const STATIC_FILES: Record<string, string> = {
  '/canonical/watch': 'data/canonical-watch.json',
  '/watch/episodes': 'data/watch-episodes.json',
  '/watch/discovered': 'data/watch-discovered.json',
  '/metadata/catalog': 'data/metadata-catalog.json',
  '/recommendations/rankings': 'data/rankings.json',
  '/taxonomy': 'data/taxonomy.json',
  '/health': 'data/health.json',
}

function routeKeyOf(input: string): string {
  try {
    return new URL(input, window.location.origin).pathname.replace(/^\/api\/v1/, '')
  } catch {
    return ''
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function cleanDescription(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function shapeMedia(item: Record<string, unknown>): Record<string, unknown> | null {
  const id = asNumber(item.id)
  if (id === undefined) return null
  const titles = asRecord(item.title)
  const title = asString(titles.english) ?? asString(titles.romaji) ?? asString(titles.native)
  if (!title) return null
  const cover = asRecord(item.coverImage)
  const sourceId = String(id)
  const scoreRaw = asNumber(item.averageScore)
  return {
    id: `anilist-${sourceId}`,
    title: title.trim(),
    alternative_titles: [asString(titles.romaji), asString(titles.native)].filter(
      (value): value is string => Boolean(value) && value !== title.trim(),
    ),
    description: cleanDescription(item.description),
    genres: Array.isArray(item.genres) ? item.genres.filter((value): value is string => typeof value === 'string') : [],
    release_year: asNumber(item.seasonYear) ?? null,
    format: asString(item.format) ?? null,
    episodes: asNumber(item.episodes) ?? null,
    status: asString(item.status) ?? null,
    score: scoreRaw !== undefined ? Math.round((scoreRaw / 10) * 10) / 10 : null,
    popularity: asNumber(item.popularity) ?? null,
    is_adult: item.isAdult === true,
    media_type: typeof item.type === 'string' ? item.type : null,
    chapters: typeof item.chapters === 'number' ? item.chapters : null,
    volumes: typeof item.volumes === 'number' ? item.volumes : null,
    external_links: Array.isArray(item.externalLinks) ? item.externalLinks.filter((link: unknown): link is { url: string; site?: string } => typeof link === 'object' && link !== null && typeof (link as { url?: unknown }).url === 'string').slice(0, 5).map((link: { url: string; site?: string }) => ({ url: link.url, site: typeof link.site === 'string' ? link.site : undefined })) : [],
    streaming_episodes: Array.isArray(item.streamingEpisodes) ? item.streamingEpisodes.filter((link: unknown): link is { url: string; site?: string; title?: string } => typeof link === 'object' && link !== null && typeof (link as { url?: unknown }).url === 'string').slice(0, 8).map((link: { url: string; site?: string; title?: string }) => ({ url: link.url, site: typeof link.site === 'string' ? link.site : undefined, title: typeof link.title === 'string' ? link.title : undefined })) : [],
    age_rating: typeof item.ageRating === 'string' ? item.ageRating : null,
    cover_image: asString(cover.extraLarge) ?? asString(cover.large) ?? null,
    banner_image: asString(item.bannerImage) ?? null,
    metadata_source: 'AniList',
    source_id: sourceId,
    source_url: asString(item.siteUrl) ?? `https://anilist.co/anime/${sourceId}`,
    rights_status: 'metadata_only',
  }
}

const DISCOVERY_QUERY = `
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
}`

async function aniListDiscovery(url: URL, init?: RequestInit): Promise<Response> {
  const page = Math.max(1, Math.min(Number(url.searchParams.get('page') ?? 1) || 1, 1000))
  const perPage = Math.max(1, Math.min(Number(url.searchParams.get('per_page') ?? 24) || 24, 50))
  const sort = url.searchParams.get('sort') ?? 'POPULARITY_DESC'
  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    signal: init?.signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: DISCOVERY_QUERY,
      variables: {
        page,
        perPage,
        search: url.searchParams.get('search')?.trim() || null,
        genre: url.searchParams.get('genre')?.trim() || null,
        sort: [sort],
        mediaType: url.searchParams.get('media_type') === 'MANGA' ? 'MANGA' : 'ANIME',
      },
    }),
  })
  if (!response.ok) return jsonResponse({ detail: 'AniList metadata service is temporarily unavailable.' }, 502)
  const payload = asRecord(await response.json())
  if (Array.isArray(payload.errors) && payload.errors.length) {
    return jsonResponse({ detail: 'AniList could not complete the metadata query.' }, 502)
  }
  const pageData = asRecord(asRecord(payload.data).Page)
  const media = Array.isArray(pageData.media) ? pageData.media : []
  const anime = media.map(item => shapeMedia(asRecord(item))).filter((item): item is Record<string, unknown> => item !== null)
  const pageInfo = asRecord(pageData.pageInfo)
  return jsonResponse({
    count: anime.length,
    anime,
    page,
    per_page: perPage,
    sort,
    has_next_page: pageInfo.hasNextPage === true,
    source: 'anilist_live_discovery',
    notice: 'Metadata discovery only. Video rights, regional availability, and embedding permission are reviewed separately.',
  })
}

const RELATIONS_QUERY = `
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
}`

async function aniListRelations(animeId: string, init?: RequestInit): Promise<Response> {
  const numericId = Number(animeId)
  if (!Number.isInteger(numericId) || numericId < 1) {
    return jsonResponse({ detail: 'AniList anime ID must be a positive integer.' }, 502)
  }
  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    signal: init?.signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: RELATIONS_QUERY, variables: { id: numericId } }),
  })
  if (!response.ok) return jsonResponse({ detail: 'AniList franchise metadata is temporarily unavailable.' }, 502)
  const payload = asRecord(await response.json())
  if (Array.isArray(payload.errors) && payload.errors.length) {
    return jsonResponse({ detail: 'AniList could not complete the franchise metadata query.' }, 502)
  }
  const media = asRecord(asRecord(payload.data).Media)
  const edges = Array.isArray(asRecord(media.relations).edges) ? (asRecord(media.relations).edges as unknown[]) : []
  const related: Record<string, unknown>[] = []
  const seen = new Set<number>()
  for (const edge of edges) {
    const node = asRecord(asRecord(edge).node)
    if (node.type !== 'ANIME') continue
    const relatedId = asNumber(node.id)
    if (relatedId === undefined || seen.has(relatedId)) continue
    const shaped = shapeMedia(node)
    if (!shaped) continue
    seen.add(relatedId)
    related.push({
      ...shaped,
      source_id: String(relatedId),
      relation_type: asString(asRecord(edge).relationType) ?? 'OTHER',
      format: shaped.format,
      release_year: shaped.release_year,
      score: shaped.score,
      cover_image: shaped.cover_image,
    })
  }
  return jsonResponse({
    anime_id: String(numericId),
    count: related.length,
    related,
    source: 'anilist_relations',
    notice: 'Franchise relationships are metadata only and do not grant video rights or playback permission.',
  })
}

export function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (!staticMode) return fetch(input, init)
  const key = routeKeyOf(input)
  const segments = key.split('/').filter(Boolean)
  if (segments[0] === 'discovery' && segments[1] === 'anime' && segments.length === 2) {
    return aniListDiscovery(new URL(input, window.location.origin), init)
  }
  if (segments[0] === 'discovery' && segments[1] === 'anime' && segments[3] === 'relations') {
    return aniListRelations(segments[2], init)
  }
  if (segments[0] === 'anime' && segments[2] === 'related') {
    const animeId = decodeURIComponent(segments[1])
    return fetch('data/related.json', init).then(async response => {
      const map = asRecord(await response.json())
      const related = Array.isArray(map[animeId]) ? map[animeId] : []
      return jsonResponse({
        anime_id: animeId,
        count: related.length,
        related,
        source: related.length ? 'pipeline_export' : 'not_built_or_no_matches',
      })
    })
  }
  const file = STATIC_FILES[key]
  if (file) return fetch(file, init)
  return Promise.reject(new Error(`No static data for ${key}`))
}
