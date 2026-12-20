import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties } from 'react'
import WatchSection from './WatchSection'
import AnimeDetailPage from './AnimeDetailPage'
import { API_ROOT, GOOGLE_CLIENT_ID, STATIC_MODE, apiFetch } from './config'
import {
  Search, Play, Sparkles, Bookmark,
  Globe2, ShieldCheck,
  Clapperboard, Check, LogOut, Menu, Bell, ChevronLeft, ChevronRight, Mic, Captions, Plus
} from 'lucide-react'

interface GoogleCredentialResponse { credential: string }
interface GoogleAccountsId {
  initialize: (config: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void
}
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } }
  }
}

type RouteName = 'home' | 'anime' | 'watch' | 'browse' | 'categories' | 'calendar' | 'manga' | 'library' | 'settings'

function parseRouteName(hash: string): RouteName {
  if (hash.startsWith('#/watch/') || hash === '#/watch') return 'watch'
  if (hash.startsWith('#/anime/')) return 'anime'
  if (hash === '#/browse') return 'browse'
  if (hash === '#/categories') return 'categories'
  if (hash === '#/calendar' || hash === '#/new') return 'calendar'
  if (hash === '#/manga') return 'manga'
  if (hash === '#/library') return 'library'
  if (hash === '#/settings') return 'settings'
  return 'home'
}

function readStoredProgress(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem('vyuk-watch-progress') ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch { return {} }
}

interface Anime {
  id: string
  title: string
  genre: string
  year: number
  symbol: string
  color: string
  tag: string
  is_demo: boolean
}

interface MetadataAnime {
  id: string
  title: string
  alternative_titles?: string[]
  description?: string
  genres?: string[]
  categories?: string[]
  release_year?: number | null
  format?: string | null
  episodes?: number | null
  status?: string
  score?: number | null
  popularity?: number | null
  is_adult?: boolean
  age_rating?: string | null
  media_type?: string | null
  chapters?: number | null
  volumes?: number | null
  external_links?: Array<{ url: string; site?: string }>
  streaming_episodes?: Array<{ url: string; site?: string; title?: string }>
  cover_image?: string | null
  banner_image?: string | null
  metadata_source: string
  source_id: string
  source_url: string
}

interface Preferences {
  subtitle: string
  audio: string
  notifications: string
}

function readStoredPreferences(): Preferences {
  try {
    const parsed = JSON.parse(localStorage.getItem('vyuk-preferences') ?? '{}') as Record<string, unknown>
    return {
      subtitle: parsed.subtitle === 'en' || parsed.subtitle === 'hi' || parsed.subtitle === 'off' ? parsed.subtitle : 'auto',
      audio: parsed.audio === 'hi' ? 'hi' : 'ja',
      notifications: parsed.notifications === 'off' ? 'off' : 'on',
    }
  } catch { return { subtitle: 'auto', audio: 'ja', notifications: 'on' } }
}

interface HomeContinueItem {
  episodeId: string; animeTitle: string; episodeNumber: number
  thumbnail: string | null; percent: number; minutesLeft: number
}

interface SiteNotification {
  episodeId: string; animeTitle: string; episodeNumber: number; airDate: string; thumbnail?: string | null
}

interface NewEpisodeItem {
  episodeId: string; animeTitle: string; episodeNumber: number; count: number
  thumbnail: string | null; audio: string[]; subs: string[]
}

interface NewEpisodeDay {
  date: string; isToday: boolean; items: NewEpisodeItem[]
}

interface Ranking {
  anime_id: string; title: string; rank: number; score: number
  positive: number; negative: number; neutral: number
  total_mentions: number; reason_tags: Record<string, number>
}
interface TaxonomyTag { name: string; mentions: number }
type LibraryStatus = 'Plan to Watch' | 'Watching' | 'Completed' | 'On Hold' | 'Dropped'
const libraryStatuses: LibraryStatus[] = ['Plan to Watch', 'Watching', 'Completed', 'On Hold', 'Dropped']

const baseGenres = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Historical',
  'Horror', 'Mecha', 'Mystery', 'Music', 'Psychological', 'Romance',
  'Sci-Fi', 'School', 'Slice of Life', 'Sports', 'Supernatural',
  'Thriller', 'Isekai'
]

function App() {
  const [anime] = useState<Anime[]>([])
  const [metadataAnime, setMetadataAnime] = useState<MetadataAnime[]>([])
  const [discoveryAnime, setDiscoveryAnime] = useState<MetadataAnime[]>([])
  const [discoveryArchive, setDiscoveryArchive] = useState<MetadataAnime[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('vyuk-discovered-anime') ?? '[]')
      return Array.isArray(stored) ? stored.filter((item): item is MetadataAnime =>
        !!item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string'
      ).slice(-500) : []
    } catch { return [] }
  })
  const [discoveryStatus, setDiscoveryStatus] = useState('loading')
  const [discoveryError, setDiscoveryError] = useState('')
  const [discoveryPage, setDiscoveryPage] = useState(1)
  const [discoverySort, setDiscoverySort] = useState<'TRENDING_DESC' | 'POPULARITY_DESC' | 'SCORE_DESC' | 'START_DATE_DESC'>('TRENDING_DESC')
  const [shelves, setShelves] = useState<Record<string, MetadataAnime[]>>({})
  const [heroIndex, setHeroIndex] = useState(0)
  const [continueByTitle, setContinueByTitle] = useState<Record<string, { episodeId: string; episodeNumber: number }>>({})
  const [homeContinue, setHomeContinue] = useState<HomeContinueItem[]>([])
  const [notifications, setNotifications] = useState<SiteNotification[]>([])
  const [notifOpen, setNotifOpen] = useState(false)
  const [playableInfo, setPlayableInfo] = useState<Record<string, { audio: string[]; subs: string[] }>>({})
  const [newEpisodeDays, setNewEpisodeDays] = useState<NewEpisodeDay[]>([])
  const [showAllNewDays, setShowAllNewDays] = useState(false)
  const [mangaItems, setMangaItems] = useState<MetadataAnime[]>([])
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [calendarByWeekday, setCalendarByWeekday] = useState<Record<number, SiteNotification[]>>({})
  const canonicalRef = useRef<unknown>(null)
  const [discoveryHasNextPage, setDiscoveryHasNextPage] = useState(false)
  const [detailAnime, setDetailAnime] = useState<MetadataAnime | null>(null)
  const [routeName, setRouteName] = useState<RouteName>(() => parseRouteName(window.location.hash))

  function openDetail(item: MetadataAnime) {
    setDetailAnime(item)
    const hash = `#/anime/${item.source_id || item.id}`
    if (window.location.hash !== hash) window.history.pushState(null, '', hash)
  }

  function closeDetail() {
    setDetailAnime(null)
    if (window.location.hash !== '#/') window.history.pushState(null, '', '#/')
    setRouteName('home')
  }

  function goRoute(hash: string) {
    if (window.location.hash !== hash) window.history.pushState(null, '', hash)
    setRouteName(parseRouteName(hash))
    window.scrollTo({ top: 0 })
  }

  function playEpisodeAndGo(episodeId: string) {
    goRoute(`#/watch/${episodeId}`)
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('vyuk-play-episode', { detail: { episodeId } })), 300)
  }
  const [rankings, setRankings] = useState<Ranking[]>([])
  const [taxonomy, setTaxonomy] = useState<TaxonomyTag[]>([])
  const [related, setRelated] = useState<{ anime_id: string; title: string; similarity: number; shared_tags: string[] }[]>([])
  const [relatedTitle, setRelatedTitle] = useState('')
  const [pipelineStatus, setPipelineStatus] = useState('loading')
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('All')
  const [saved, setSaved] = useState<string[]>(() => { try { const value: unknown = JSON.parse(localStorage.getItem('vyuk-watchlist') ?? '[]'); return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [] } catch { return [] } })
  const [statusByAnime, setStatusByAnime] = useState<Record<string, LibraryStatus>>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('vyuk-library-status') ?? '{}')
      const statuses: Record<string, LibraryStatus> = {}
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [id, value] of Object.entries(raw)) if (libraryStatuses.includes(value as LibraryStatus)) statuses[id] = value as LibraryStatus
      }
      const savedIds: unknown = JSON.parse(localStorage.getItem('vyuk-watchlist') ?? '[]')
      if (Array.isArray(savedIds)) for (const id of savedIds) if (typeof id === 'string' && !statuses[id]) statuses[id] = 'Plan to Watch'
      return statuses
    } catch { return {} }
  })
  const [libraryFilter, setLibraryFilter] = useState<'All' | LibraryStatus>('All')
  const libraryFileInput = useRef<HTMLInputElement>(null)
  const [libraryMessage, setLibraryMessage] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [authToken, setAuthToken] = useState(() => { try { return localStorage.getItem('vyuk-auth-token') ?? '' } catch { return '' } })
  const [authUser, setAuthUser] = useState<{ name: string; email: string; picture?: string | null } | null>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('vyuk-auth-user') ?? 'null')
      return raw && typeof raw === 'object' ? (raw as { name: string; email: string; picture?: string | null }) : null
    } catch { return null }
  })
  const googleButtonRef = useRef<HTMLDivElement>(null)
  const librarySyncedRef = useRef(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [preferences, setPreferences] = useState<Preferences>(() => readStoredPreferences())
  const [settingsOpen, setSettingsOpen] = useState(false)

  const mergeServerLibrary = useCallback((server: { watchlist?: unknown; statuses?: unknown; progress?: unknown; preferences?: unknown }) => {
    if (Array.isArray(server.watchlist)) {
      const serverIds = server.watchlist.filter((id): id is string => typeof id === 'string')
      setSaved(current => [...new Set([...serverIds, ...current])])
    }
    if (server.statuses && typeof server.statuses === 'object') {
      const serverStatuses = server.statuses as Record<string, LibraryStatus>
      setStatusByAnime(current => ({ ...current, ...serverStatuses }))
    }
    if (server.preferences && typeof server.preferences === 'object') {
      const raw = server.preferences as Record<string, unknown>
      const next: Preferences = {
        subtitle: raw.subtitle === 'en' || raw.subtitle === 'hi' || raw.subtitle === 'off' ? raw.subtitle : 'auto',
        audio: raw.audio === 'hi' ? 'hi' : 'ja',
        notifications: raw.notifications === 'off' ? 'off' : 'on',
      }
      setPreferences(next)
      try { localStorage.setItem('vyuk-preferences', JSON.stringify(next)) } catch { /* storage unavailable */ }
    }
    if (server.progress && typeof server.progress === 'object') {
      const local = readStoredProgress()
      const merged: Record<string, unknown> = { ...local }
      for (const [key, value] of Object.entries(server.progress as Record<string, unknown>)) {
        const localEntry = local[key] as { updatedAt?: number } | undefined
        const serverEntry = value as { updatedAt?: number } | undefined
        if (!localEntry || (serverEntry?.updatedAt ?? 0) >= (localEntry.updatedAt ?? 0)) merged[key] = value
      }
      try { localStorage.setItem('vyuk-watch-progress', JSON.stringify(merged)) } catch { /* storage unavailable */ }
      window.dispatchEvent(new CustomEvent('vyuk-library-imported'))
    }
  }, [])

  const pullServerLibrary = useCallback(async (token: string) => {
    try {
      const response = await apiFetch(`${API_ROOT}/me/library`, { headers: { Authorization: `Bearer ${token}` } })
      if (response.status === 401) { signOut(); return }
      if (!response.ok) return
      const data = await response.json() as { library?: { watchlist?: unknown; statuses?: unknown; progress?: unknown; preferences?: unknown } }
      if (data.library) mergeServerLibrary(data.library)
    } catch { /* offline or static mode */ }
    librarySyncedRef.current = true
  }, [mergeServerLibrary])

  useEffect(() => {
    if (!authToken) return
    const timer = window.setTimeout(() => { void pullServerLibrary(authToken) }, 0)
    return () => window.clearTimeout(timer)
  }, [authToken, pullServerLibrary])

  useEffect(() => {
    if (!authToken || !librarySyncedRef.current) return
    const timer = window.setTimeout(() => {
      void apiFetch(`${API_ROOT}/me/library`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ watchlist: saved, statuses: statusByAnime, progress: readStoredProgress(), preferences }),
      }).catch(() => { /* sync retry on next change */ })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [saved, statusByAnime, authToken, preferences])

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || STATIC_MODE || authUser || !googleButtonRef.current) return
    const renderGoogleButton = () => {
      const googleId = window.google?.accounts?.id
      if (!googleId || !googleButtonRef.current) return
      googleButtonRef.current.replaceChildren()
      googleId.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response: GoogleCredentialResponse) => {
          try {
            const loginResponse = await apiFetch(`${API_ROOT}/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: response.credential }),
            })
            if (!loginResponse.ok) return
            const data = await loginResponse.json() as { token: string; user: { name: string; email: string; picture?: string | null } }
            try {
              localStorage.setItem('vyuk-auth-token', data.token)
              localStorage.setItem('vyuk-auth-user', JSON.stringify(data.user))
            } catch { /* storage unavailable */ }
            setAuthToken(data.token)
            setAuthUser(data.user)
            await pullServerLibrary(data.token)
          } catch { /* sign-in unavailable */ }
        },
      })
      googleId.renderButton(googleButtonRef.current, { theme: 'outline', size: 'medium', text: 'signin_with' })
    }
    if (window.google?.accounts?.id) {
      renderGoogleButton()
      return
    }
    const script = document.createElement('script')
    script.id = 'google-gsi-script'
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = renderGoogleButton
    document.head.appendChild(script)
  }, [authUser, pullServerLibrary])

  function updatePreferences(next: Preferences) {
    setPreferences(next)
    try { localStorage.setItem('vyuk-preferences', JSON.stringify(next)) } catch { /* storage unavailable */ }
  }

  function signOut() {
    setAuthUser(null)
    setAuthToken('')
    librarySyncedRef.current = false
    try {
      localStorage.removeItem('vyuk-auth-token')
      localStorage.removeItem('vyuk-auth-user')
    } catch { /* storage unavailable */ }
  }

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash
      setRouteName(parseRouteName(hash))
      const watchMatch = hash.match(/^#\/watch\/([^/]+)$/)
      if (watchMatch) {
        setDetailAnime(null)
        const episodeId = decodeURIComponent(watchMatch[1])
        window.setTimeout(() => window.dispatchEvent(new CustomEvent('vyuk-play-episode', { detail: { episodeId } })), 300)
        return
      }
      const animeMatch = hash.match(/^#\/anime\/([^/]+)$/)
      if (animeMatch) {
        const key = decodeURIComponent(animeMatch[1])
        const found = [...discoveryAnime, ...metadataAnime].find(item => String(item.source_id) === key || String(item.id) === key)
        if (found) setDetailAnime(found)
        return
      }
      setDetailAnime(null)
    }
    applyHash()
    window.addEventListener('hashchange', applyHash)
    window.addEventListener('popstate', applyHash)
    return () => {
      window.removeEventListener('hashchange', applyHash)
      window.removeEventListener('popstate', applyHash)
    }
  }, [discoveryAnime, metadataAnime])

  useEffect(() => {
    const controller = new AbortController()
    async function loadMetadataCatalog() {
      try {
        const response = await apiFetch(`${API_ROOT}/metadata/catalog`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Metadata API returned HTTP ${response.status}`)
        const data: { count: number; anime: MetadataAnime[]; source: string } = await response.json()
        if (!controller.signal.aborted) {
          setMetadataAnime(data.anime ?? [])
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
        // Live discovery remains usable when the curated metadata feed is unavailable.
      }
    }
    void loadMetadataCatalog()
    return () => controller.abort()
  }, [])


  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setDiscoveryStatus('loading')
      setDiscoveryError('')
      const params = new URLSearchParams({ page: String(discoveryPage), per_page: '24', sort: discoverySort })
      if (query.trim()) params.set('search', query.trim())
      if (genre !== 'All') params.set('genre', genre)
      try {
        const response = await apiFetch(`${API_ROOT}/discovery/anime?${params.toString()}`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Anime discovery returned HTTP ${response.status}`)
        const data: { anime: MetadataAnime[]; has_next_page: boolean } = await response.json()
        if (!controller.signal.aborted) {
          setDiscoveryAnime(data.anime ?? [])
          setDiscoveryArchive(current => {
            const byId = new Map(current.map(item => [item.id, item]))
            for (const item of data.anime ?? []) byId.set(item.id, item)
            return Array.from(byId.values()).slice(-500)
          })
          setDiscoveryHasNextPage(data.has_next_page === true)
          setDiscoveryStatus('available')
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
        if (!controller.signal.aborted) {
          setDiscoveryError(err instanceof Error ? err.message : 'Anime discovery is unavailable.')
          setDiscoveryStatus('unavailable')
        }
      }
    }, 300)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, genre, discoveryPage, discoverySort])

  useEffect(() => {
    const controller = new AbortController()
    async function loadDiscoveryData() {
      try {
        const [rankingResponse, taxonomyResponse] = await Promise.all([
          apiFetch(`${API_ROOT}/recommendations/rankings`, { signal: controller.signal }),
          apiFetch(`${API_ROOT}/taxonomy`, { signal: controller.signal }),
        ])
        if (!rankingResponse.ok || !taxonomyResponse.ok) throw new Error('Discovery API error')
        const rankingData = await rankingResponse.json()
        const taxonomyData = await taxonomyResponse.json()
        if (!controller.signal.aborted) {
          setRankings(rankingData.rankings ?? [])
          setTaxonomy(taxonomyData.tags ?? [])
          setPipelineStatus(rankingData.source === 'pipeline_export' ? 'available' : 'not_built')
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
        if (!controller.signal.aborted) setPipelineStatus('unavailable')
      }
    }
    void loadDiscoveryData()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const shelfSorts = [
      ['trending', 'TRENDING_DESC'],
      ['popular', 'POPULARITY_DESC'],
      ['top', 'SCORE_DESC'],
    ] as const
    void Promise.allSettled(shelfSorts.map(async ([key, sort]) => {
      const params = new URLSearchParams({ page: '1', per_page: '14', sort })
      const response = await apiFetch(`${API_ROOT}/discovery/anime?${params.toString()}`, { signal: controller.signal })
      if (!response.ok) throw new Error('Shelf unavailable')
      const data: { anime?: MetadataAnime[] } = await response.json()
      return [key, data.anime ?? []] as const
    })).then(results => {
      if (controller.signal.aborted) return
      const next: Record<string, MetadataAnime[]> = {}
      for (const result of results) if (result.status === 'fulfilled') next[result.value[0]] = result.value[1]
      setShelves(next)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const params = new URLSearchParams({ page: '1', per_page: '14', sort: 'TRENDING_DESC', media_type: 'MANGA' })
        const response = await apiFetch(`${API_ROOT}/discovery/anime?${params.toString()}`, { signal: controller.signal })
        if (!response.ok || controller.signal.aborted) return
        const data = await response.json() as { anime?: MetadataAnime[] }
        if (!controller.signal.aborted) setMangaItems(data.anime ?? [])
      } catch { /* manga shelf is optional */ }
    })()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (routeName !== 'manga') return
    const controller = new AbortController()
    void (async () => {
      try {
        const params = new URLSearchParams({ page: '1', per_page: '50', sort: 'TRENDING_DESC', media_type: 'MANGA' })
        const response = await apiFetch(`${API_ROOT}/discovery/anime?${params.toString()}`, { signal: controller.signal })
        if (!response.ok || controller.signal.aborted) return
        const data = await response.json() as { anime?: MetadataAnime[] }
        if (!controller.signal.aborted) setMangaItems(data.anime ?? [])
      } catch { /* manga page is optional */ }
    })()
    return () => controller.abort()
  }, [routeName])

  const rebuildContinueExtras = useCallback(() => {
    const data = canonicalRef.current as {
      episodes?: Array<Record<string, unknown>>
      anime?: Array<Record<string, unknown>>
      playable_episode_ids?: string[]
      provider_offers?: Array<Record<string, unknown>>
    } | null
    if (!data) return
    let progress: Record<string, { seconds: number; duration: number; updatedAt?: number }> = {}
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('vyuk-watch-progress') ?? '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) progress = parsed as typeof progress
    } catch { progress = {} }
    const playable = new Set<string>(Array.isArray(data.playable_episode_ids) ? data.playable_episode_ids : [])
    const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    const animeById = new Map<string, string>((Array.isArray(data.anime) ? data.anime : []).map(item => [String(item.id), String(item.title ?? '')]))
    const byTitle: Record<string, { episodeId: string; episodeNumber: number }> = {}
    const home: (HomeContinueItem & { updatedAt: number })[] = []
    const episodes = Array.isArray(data.episodes) ? data.episodes : []
    for (const episode of episodes) {
      const epId = String(episode.id ?? '')
      if (!playable.has(epId)) continue
      const savedProgress = progress[epId]
      if (!savedProgress || !(savedProgress.seconds > 10) || !(savedProgress.duration > 0) || savedProgress.seconds / savedProgress.duration >= 0.95) continue
      const animeTitle = animeById.get(String(episode.anime_id ?? ''))
      if (!animeTitle) continue
      byTitle[normalize(animeTitle)] = { episodeId: epId, episodeNumber: Number(episode.episode_number ?? 0) }
      home.push({
        episodeId: epId,
        animeTitle,
        episodeNumber: Number(episode.episode_number ?? 0),
        thumbnail: typeof episode.thumbnail_url === 'string' ? episode.thumbnail_url : null,
        percent: Math.round((savedProgress.seconds / savedProgress.duration) * 100),
        minutesLeft: Math.max(1, Math.ceil((savedProgress.duration - savedProgress.seconds) / 60)),
        updatedAt: savedProgress.updatedAt ?? 0,
      })
    }
    home.sort((a, b) => b.updatedAt - a.updatedAt)
    const offerByEpisode = new Map<string, Record<string, unknown>>()
    for (const offer of (Array.isArray(data.provider_offers) ? data.provider_offers : [])) offerByEpisode.set(String(offer.episode_id ?? ''), offer)
    const langInfo = new Map<string, { audio: Set<string>; subs: Set<string> }>()
    for (const episode of episodes) {
      if (!playable.has(String(episode.id ?? ''))) continue
      const title = animeById.get(String(episode.anime_id ?? ''))
      if (!title) continue
      const key = normalize(title)
      const entry = langInfo.get(key) ?? { audio: new Set<string>(), subs: new Set<string>() }
      const offer = offerByEpisode.get(String(episode.id ?? ''))
      for (const lang of (offer?.audio_languages as string[] | undefined) ?? []) entry.audio.add(lang)
      for (const lang of (offer?.subtitle_languages as string[] | undefined) ?? []) entry.subs.add(lang)
      langInfo.set(key, entry)
    }
    setPlayableInfo(Object.fromEntries([...langInfo.entries()].map(([k, v]) => [k, { audio: [...v.audio], subs: [...v.subs] }])))
    const datedAll = episodes.filter(ep => playable.has(String(ep.id ?? '')) && typeof ep.air_date === 'string' && ep.air_date)
    const byDate = new Map<string, Array<Record<string, unknown>>>()
    for (const ep of datedAll) {
      const date = String(ep.air_date)
      const arr = byDate.get(date) ?? []
      arr.push(ep)
      byDate.set(date, arr)
    }
    const todayStr = new Date().toISOString().slice(0, 10)
    setNewEpisodeDays([...byDate.keys()].sort((a, b) => b.localeCompare(a)).slice(0, 4).map(date => {
      const perAnime = new Map<string, Array<Record<string, unknown>>>()
      for (const ep of byDate.get(date) ?? []) {
        const aid = String(ep.anime_id ?? '')
        const arr = perAnime.get(aid) ?? []
        arr.push(ep)
        perAnime.set(aid, arr)
      }
      const items = [...perAnime.values()].map(list => {
        const latest = [...list].sort((a, b) => Number(b.episode_number ?? 0) - Number(a.episode_number ?? 0))[0]
        const offer = offerByEpisode.get(String(latest.id ?? ''))
        return {
          episodeId: String(latest.id ?? ''),
          animeTitle: animeById.get(String(latest.anime_id ?? '')) ?? 'Anime',
          episodeNumber: Number(latest.episode_number ?? 0),
          count: list.length,
          thumbnail: typeof latest.thumbnail_url === 'string' ? latest.thumbnail_url : null,
          audio: Array.isArray(offer?.audio_languages) ? (offer.audio_languages as string[]) : [],
          subs: Array.isArray(offer?.subtitle_languages) ? (offer.subtitle_languages as string[]) : [],
        }
      }).sort((a, b) => b.count - a.count || a.animeTitle.localeCompare(b.animeTitle))
      return { date, isToday: date === todayStr, items }
    }))
    const weekdayItems: Record<number, SiteNotification[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }
    const seenCalendar = new Set<string>()
    for (const ep of [...datedAll].sort((a, b) => String(b.air_date).localeCompare(String(a.air_date)))) {
      const key = `${String(ep.anime_id ?? '')}:${String(ep.episode_number ?? '')}`
      if (seenCalendar.has(key)) continue
      seenCalendar.add(key)
      const wd = new Date(`${String(ep.air_date)}T12:00:00`).getDay()
      if (weekdayItems[wd].length < 20) {
        weekdayItems[wd].push({
          episodeId: String(ep.id ?? ''),
          animeTitle: animeById.get(String(ep.anime_id ?? '')) ?? 'Anime',
          episodeNumber: Number(ep.episode_number ?? 0),
          airDate: String(ep.air_date),
          thumbnail: typeof ep.thumbnail_url === 'string' ? ep.thumbnail_url : null,
        })
      }
    }
    setCalendarByWeekday(weekdayItems)
    setContinueByTitle(byTitle)
    setHomeContinue(home.slice(0, 12).map(item => ({
      episodeId: item.episodeId, animeTitle: item.animeTitle, episodeNumber: item.episodeNumber,
      thumbnail: item.thumbnail, percent: item.percent, minutesLeft: item.minutesLeft,
    })))
    const dated = episodes.filter(ep => playable.has(String(ep.id ?? '')) && typeof ep.air_date === 'string' && ep.air_date)
    if (dated.length) {
      const maxTime = Math.max(...dated.map(ep => new Date(`${String(ep.air_date)}T12:00:00`).getTime()))
      setNotifications(dated
        .filter(ep => maxTime - new Date(`${String(ep.air_date)}T12:00:00`).getTime() <= 7 * 86400000)
        .sort((a, b) => String(b.air_date).localeCompare(String(a.air_date)))
        .slice(0, 8)
        .map(ep => ({
          episodeId: String(ep.id ?? ''),
          animeTitle: animeById.get(String(ep.anime_id ?? '')) ?? 'Anime',
          episodeNumber: Number(ep.episode_number ?? 0),
          airDate: String(ep.air_date),
        })))
    }
  }, [])

  useEffect(() => {
    const onImported = () => rebuildContinueExtras()
    window.addEventListener('vyuk-library-imported', onImported)
    return () => window.removeEventListener('vyuk-library-imported', onImported)
  }, [rebuildContinueExtras])

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await apiFetch(`${API_ROOT}/canonical/watch?region=IN`, { signal: controller.signal })
        if (!response.ok || controller.signal.aborted) return
        const data = await response.json()
        if (!controller.signal.aborted) {
          canonicalRef.current = data
          rebuildContinueExtras()
        }
      } catch { /* hero falls back to View Details */ }
    })()
    return () => controller.abort()
  }, [rebuildContinueExtras])

  async function showRelated(item: Ranking) {
    setRelatedTitle(item.title)
    setRelated([])
    try {
      const response = await apiFetch(`${API_ROOT}/anime/${encodeURIComponent(item.anime_id)}/related`)
      if (!response.ok) throw new Error('Related anime request failed')
      const data = await response.json()
      setRelated(data.related ?? [])
    } catch {
      setRelated([])
    }
  }

  const availableGenres = useMemo(() => {
    const discovered = [...metadataAnime, ...discoveryAnime].flatMap(item => item.genres ?? [])
    const seeded = anime.map(item => item.genre)
    const unique = new Map<string, string>()
    for (const value of [...baseGenres, ...seeded, ...discovered]) {
      const label = value.trim()
      if (label) unique.set(label.toLocaleLowerCase(), label)
    }
    return ['All', ...Array.from(unique.values()).sort((a, b) => a.localeCompare(b))]
  }, [anime, metadataAnime, discoveryAnime])


  useEffect(() => { try { localStorage.setItem('vyuk-watchlist', JSON.stringify(saved)) } catch { /* storage unavailable */ } }, [saved])
  useEffect(() => { try { localStorage.setItem('vyuk-library-status', JSON.stringify(statusByAnime)) } catch { /* storage unavailable */ } }, [statusByAnime])
  useEffect(() => { try { localStorage.setItem('vyuk-discovered-anime', JSON.stringify(discoveryArchive)) } catch { /* storage unavailable */ } }, [discoveryArchive])
  const featured = metadataAnime.find(item => item.banner_image) ?? metadataAnime[0] ?? discoveryArchive[0] ?? discoveryAnime[0]
  const heroSlides = (shelves.trending ?? []).filter(item => item.banner_image).slice(0, 6)
  const heroItem = heroSlides.length ? heroSlides[heroIndex % heroSlides.length] : featured
  const promoItem = (shelves.trending ?? []).find(item => item.banner_image)
  const normalizeHeroTitle = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const heroContinue = heroItem
    ? Object.entries(continueByTitle).find(([title]) => [heroItem.title, ...(heroItem.alternative_titles ?? [])].some(value => normalizeHeroTitle(value) === title))?.[1]
    : undefined
  const heroPlayableInfo = heroItem ? (() => {
    for (const t of [heroItem.title, ...(heroItem.alternative_titles ?? [])]) {
      const found = playableInfo[normalizeHeroTitle(t)]
      if (found) return found
    }
    return null
  })() : null
  function mangaOfficialBadge(item: MetadataAnime) {
    for (const link of item.external_links ?? []) {
      const url = link.url.toLowerCase()
      if (url.includes('mangaplus.shueisha.co.jp') || url.includes('viz.com') || url.includes('shonenjump.com')) return 'Shueisha / VIZ'
      if (url.includes('webtoons.com') || url.includes('webtoon')) return 'WEBTOON'
    }
    return (item.external_links ?? []).length ? 'Official source' : null
  }

  function playableLangsFor(item: MetadataAnime) {
    for (const t of [item.title, ...(item.alternative_titles ?? [])]) {
      const found = playableInfo[normalizeHeroTitle(t)]
      if (found) return found
    }
    return null
  }
  useEffect(() => {
    if (heroSlides.length < 2) return
    const timer = window.setInterval(() => { if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setHeroIndex(index => index + 1) }, 6000)
    return () => window.clearInterval(timer)
  }, [heroSlides.length])
  const savedItems = Array.from(new Map([...metadataAnime, ...discoveryArchive, ...anime].filter(item => saved.includes(item.id)).map(item => [item.id, item])).values())
  const filteredSavedItems = libraryFilter === 'All' ? savedItems : savedItems.filter(item => (statusByAnime[item.id] ?? 'Plan to Watch') === libraryFilter)
  const libraryStatusCounts = Object.fromEntries(libraryStatuses.map(status => [status, savedItems.filter(item => (statusByAnime[item.id] ?? 'Plan to Watch') === status).length])) as Record<LibraryStatus, number>

  function setAnimeStatus(id: string, status: LibraryStatus) {
    setStatusByAnime(current => ({ ...current, [id]: status }))
  }

  function toggleSaved(id: string) {
    if (saved.includes(id)) {
      setSaved(current => current.filter(item => item !== id))
      setStatusByAnime(current => { const next = { ...current }; delete next[id]; return next })
    } else {
      setSaved(current => [...current, id])
      setAnimeStatus(id, 'Plan to Watch')
    }
  }

  function exportLibrary() {
    let watchProgress: Record<string, unknown> = {}
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('vyuk-watch-progress') ?? '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) watchProgress = parsed as Record<string, unknown>
    } catch { /* Export the watchlist even if progress storage is unavailable. */ }
    const backup = {
      app: 'VyukAnimeTube',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      watchlist: saved,
      libraryStatuses: statusByAnime,
      watchProgress,
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `vyukanimetube-library-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setLibraryMessage('Your library backup has been created.')
  }

  async function importLibrary(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Backup file is larger than 5 MB.')
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('This is not a valid library backup.')
      const backup = parsed as { app?: unknown; schemaVersion?: unknown; watchlist?: unknown; libraryStatuses?: unknown; watchProgress?: unknown }
      if (backup.app !== 'VyukAnimeTube' || (backup.schemaVersion !== 1 && backup.schemaVersion !== 2)) throw new Error('This backup version is not supported.')
      const importedTitles = Array.isArray(backup.watchlist)
        ? backup.watchlist.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : []
      const importedStatuses: Record<string, LibraryStatus> = {}
      if (backup.libraryStatuses && typeof backup.libraryStatuses === 'object' && !Array.isArray(backup.libraryStatuses)) {
        for (const [id, value] of Object.entries(backup.libraryStatuses)) if (libraryStatuses.includes(value as LibraryStatus)) importedStatuses[id] = value as LibraryStatus
      }
      const importedProgress = backup.watchProgress && typeof backup.watchProgress === 'object' && !Array.isArray(backup.watchProgress)
        ? backup.watchProgress as Record<string, unknown>
        : {}
      let existingProgress: Record<string, { seconds?: number; duration?: number; updatedAt?: number }> = {}
      try {
        const current: unknown = JSON.parse(localStorage.getItem('vyuk-watch-progress') ?? '{}')
        if (current && typeof current === 'object' && !Array.isArray(current)) existingProgress = current as typeof existingProgress
      } catch { /* Start with an empty progress map. */ }
      let restoredProgress = 0
      for (const [episodeId, value] of Object.entries(importedProgress)) {
        if (!value || typeof value !== 'object') continue
        const item = value as { seconds?: unknown; duration?: unknown; updatedAt?: unknown }
        if (typeof item.seconds !== 'number' || !Number.isFinite(item.seconds) || item.seconds < 0 ||
            typeof item.duration !== 'number' || !Number.isFinite(item.duration) || item.duration <= 0 ||
            typeof item.updatedAt !== 'number' || !Number.isFinite(item.updatedAt)) continue
        const previous = existingProgress[episodeId]
        if ((previous?.updatedAt ?? 0) <= item.updatedAt) {
          existingProgress[episodeId] = { seconds: Math.min(item.seconds, item.duration), duration: item.duration, updatedAt: item.updatedAt }
          restoredProgress += 1
        }
      }
      const mergedTitles = Array.from(new Set([...saved, ...importedTitles]))
      const mergedStatuses: Record<string, LibraryStatus> = { ...statusByAnime, ...importedStatuses }
      for (const id of mergedTitles) if (!mergedStatuses[id]) mergedStatuses[id] = 'Plan to Watch'
      localStorage.setItem('vyuk-watchlist', JSON.stringify(mergedTitles))
      localStorage.setItem('vyuk-library-status', JSON.stringify(mergedStatuses))
      localStorage.setItem('vyuk-watch-progress', JSON.stringify(existingProgress))
      setSaved(mergedTitles)
      setStatusByAnime(mergedStatuses)
      window.dispatchEvent(new Event('vyuk-library-imported'))
      setLibraryMessage(`Restored ${importedTitles.length} saved-title entries, ${Object.keys(importedStatuses).length} title statuses and ${restoredProgress} episode-progress entries. Existing library items were kept.`)
    } catch (error) {
      setLibraryMessage(error instanceof Error ? error.message : 'Could not restore this backup.')
    } finally {
      input.value = ''
    }
  }

  return (
    <div className={`app-shell route-${routeName}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <button className="brand brand-button" onClick={() => { closeDetail(); window.scrollTo({ top: 0, behavior: 'smooth' }) }} aria-label="VyukAnimeTube home">
          <div className="brand-mark">
            <img className="brand-logo-img" src="/favicon.svg" alt="" width={36} height={36} />
          </div>
          <div>VYUK<span>ANIME</span>TUBE</div>
        </button>

        <nav className="nav-links" aria-label="Primary">
          <button className="active" onClick={() => goRoute('#/calendar')}>New</button>
          <button onClick={() => { setDiscoverySort('POPULARITY_DESC'); setDiscoveryPage(1); goRoute('#/browse') }}>
            Popular
          </button>
          <button onClick={() => goRoute('#/calendar')}>
            Simulcast
          </button>
          <div className="categories-wrap">
            <button aria-haspopup="menu" aria-expanded={categoriesOpen} onClick={() => setCategoriesOpen(value => !value)}>
              Categories ▾
            </button>
            {categoriesOpen && (
              <div className="categories-panel" role="menu" aria-label="Categories">
                {availableGenres.slice(1, 19).map(genre => (
                  <button key={genre} role="menuitem" onClick={() => { setCategoriesOpen(false); setGenre(genre); setDiscoveryPage(1); goRoute('#/browse') }}>{genre}</button>
                ))}
                <button className="categories-all-link" onClick={() => { setCategoriesOpen(false); goRoute('#/categories') }}>View all categories ›</button>
              </div>
            )}
          </div>
          <button onClick={() => document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' })}>
            My Library
          </button>
        </nav>

        <div className="header-actions">
          <form
            className="topbar-search"
            role="search"
            onSubmit={event => { event.preventDefault(); setSearchFocused(false); document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' }) }}
          >
            <Search size={16} />
            <input
              value={query}
              onChange={event => { setQuery(event.target.value); setDiscoveryPage(1) }}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              placeholder="Search anime..."
              aria-label="Search anime"
            />
            {query.trim() && searchFocused && (
              <div className="search-suggestions" aria-label="Search suggestions">
                {discoveryAnime.slice(0, 6).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className="search-suggestion"
                    onMouseDown={event => { event.preventDefault(); setSearchFocused(false); openDetail(item) }}
                  >
                    {item.cover_image && <img src={item.cover_image} alt="" loading="lazy" />}
                    <span>
                      <strong>{item.title}</strong>
                      <small>{[item.release_year, item.format, item.episodes ? `${item.episodes} episodes` : null].filter(Boolean).join(' · ')}</small>
                    </span>
                  </button>
                ))}
                {discoveryAnime.length === 0 && <p className="search-suggestion-empty">No matches — press Enter to browse catalogue</p>}
              </div>
            )}
          </form>
          <button className="icon-button topbar-search-toggle" aria-label="Search" aria-expanded={mobileSearchOpen} onClick={() => setMobileSearchOpen(value => !value)}>
            <Search size={17} />
          </button>
          <button className="icon-button" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>
            <Menu size={17} />
          </button>
          <div className="header-notif-wrap">
            <button className="icon-button notif-button" aria-label="Notifications" aria-expanded={notifOpen} onClick={() => setNotifOpen(value => !value)}>
              <Bell size={17} />
              {notifications.length > 0 && preferences.notifications !== 'off' && <span className="notif-badge">{notifications.length}</span>}
            </button>
            {notifOpen && (
              <div className="notif-panel" role="menu" aria-label="New episodes notifications">
                {notifications.length === 0 ? <p className="player-note">No new episodes in the last week.</p> : notifications.map(item => (
                  <button key={item.episodeId} role="menuitem" className="notif-item" onClick={() => { setNotifOpen(false); playEpisodeAndGo(item.episodeId) }}>
                    <strong>{item.animeTitle}</strong>
                    <small>EP {item.episodeNumber} · {item.airDate}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          {authUser ? (
            <div className="user-chip-wrap">
              <div className="user-chip">
                {authUser.picture ? <img src={authUser.picture} alt="" /> : <span className="user-initial">{authUser.name.slice(0, 1).toUpperCase()}</span>}
                <button className="user-name-button" onClick={() => setUserMenuOpen(value => !value)} aria-expanded={userMenuOpen} aria-haspopup="menu" aria-label="Account menu">
                  <span className="user-name">{authUser.name.split(' ')[0]}</span>
                </button>
                <button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={16} /></button>
              </div>
              {userMenuOpen && (
                <div className="user-menu-panel" role="menu" aria-label="Account menu">
                  <div className="user-menu-head"><strong>{authUser.name}</strong><small>{authUser.email}</small></div>
                  <button role="menuitem" onClick={() => { setUserMenuOpen(false); goRoute('#/library') }}>My Library</button>
                  <button role="menuitem" onClick={() => { setUserMenuOpen(false); goRoute('#/settings') }}>Settings</button>
                  <button role="menuitem" onClick={() => { setUserMenuOpen(false); goRoute('#/'); window.setTimeout(() => document.getElementById('watch')?.scrollIntoView({ behavior: 'smooth' }), 80) }}>Continue Watching</button>
                  <button role="menuitem" onClick={() => { setUserMenuOpen(false); signOut() }}>Sign out</button>
                </div>
              )}
            </div>
          ) : GOOGLE_CLIENT_ID && !STATIC_MODE ? (
            <div ref={googleButtonRef} className="google-login-button" />
          ) : null}
          <button className="primary-button" onClick={() => document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' })}>
            Browse anime
          </button>
        </div>
        {menuOpen && (
          <div className="header-menu-panel" role="menu" aria-label="Site menu">
            <button role="menuitem" onClick={() => { setMenuOpen(false); goRoute('#/') }}>Home</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); goRoute('#/calendar') }}>New Episodes</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); setDiscoverySort('TRENDING_DESC'); setDiscoveryPage(1); goRoute('#/browse') }}>Trending Now</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); setDiscoverySort('POPULARITY_DESC'); setDiscoveryPage(1); goRoute('#/browse') }}>Popular</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); goRoute('#/categories') }}>Categories</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); goRoute('#/library') }}>My Library ({saved.length})</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); setMobileSearchOpen(true) }}>Search anime</button>
          </div>
        )}
        {mobileSearchOpen && (
          <form
            className="topbar-search mobile"
            role="search"
            onSubmit={event => { event.preventDefault(); setMobileSearchOpen(false); document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' }) }}
          >
            <Search size={16} />
            <input
              value={query}
              onChange={event => { setQuery(event.target.value); setDiscoveryPage(1) }}
              placeholder="Search anime titles..."
              aria-label="Search anime"
            />
          </form>
        )}
      </header>

        <section className="hero" aria-label="Featured anime">
          {heroItem?.banner_image && <img className="featured-art" key={heroItem.id} src={heroItem.banner_image} alt="" /> }
          <div className="hero-content">
            <div className="eyebrow">
              <Sparkles size={13} /> {heroSlides.length > 1 ? 'TRENDING ON VYUKANIMETUBE' : 'YOUR ANIME UNIVERSE'}
            </div>
            <h1>
              {heroItem?.title ?? "Your next anime adventure."}
            </h1>
            {heroItem && (
              <p className="hero-meta-line">
                {heroItem.is_adult ? <span className="age-badge">18+</span> : heroItem.age_rating ? <span className="age-badge">{heroItem.age_rating}</span> : null}
                <span>{[heroItem.release_year, heroItem.format, heroItem.episodes ? `${heroItem.episodes} episodes` : null].filter(Boolean).join(' · ')}</span>
                {heroPlayableInfo?.audio.map(lang => <span className="lang-badge" key={`ha-${lang}`}>{lang.toUpperCase()} audio</span>)}
                {heroPlayableInfo?.subs.map(lang => <span className="lang-badge" key={`hs-${lang}`}>{lang.toUpperCase()} CC</span>)}
                {(heroItem.genres ?? []).slice(0, 4).map(genre => (
                  <button key={genre} type="button" className="genre-meta-link" onClick={() => { setGenre(genre); setDiscoveryPage(1); document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' }) }}>{genre}</button>
                ))}
              </p>
            )}
            <p className="hero-synopsis">
              {heroItem?.description?.slice(0, 260) ?? "Explore anime and discover officially authorised places to watch."}
            </p>
            <div className="hero-buttons">
              {heroContinue ? (
                <button className="primary-button" onClick={() => playEpisodeAndGo(heroContinue.episodeId)}>
                  <Play size={15} style={{ verticalAlign: 'middle', marginRight: 7 }} />
                  Continue Watching E{heroContinue.episodeNumber}
                </button>
              ) : (
                <button className="primary-button" disabled={!heroItem} onClick={() => heroItem && openDetail(heroItem)}>
                  <Play size={15} style={{ verticalAlign: 'middle', marginRight: 7 }} />
                  View Details
                </button>
              )}
              <button className={`hero-bookmark-button${heroItem && saved.includes(heroItem.id) ? ' saved' : ''}`} disabled={!heroItem} onClick={() => heroItem && toggleSaved(heroItem.id)} aria-pressed={heroItem ? saved.includes(heroItem.id) : undefined} aria-label={heroItem && saved.includes(heroItem.id) ? 'Remove from My List' : 'Add to My List'}>
                <Bookmark size={18} fill={heroItem && saved.includes(heroItem.id) ? 'currentColor' : 'none'} />
              </button>
            </div>
            {heroSlides.length > 1 && (
              <div className="hero-dots" role="group" aria-label="Featured slides">
                {heroSlides.map((slide, index) => (
                  <button key={slide.id} className={index === heroIndex % heroSlides.length ? 'hero-dot active' : 'hero-dot'} onClick={() => setHeroIndex(index)} aria-label={`Show ${slide.title}`} />
                ))}
              </div>
            )}
          </div>
          {heroSlides.length > 1 && (
            <>
              <button className="hero-arrow hero-arrow-prev" aria-label="Previous featured" onClick={() => setHeroIndex(index => (index - 1 + heroSlides.length) % heroSlides.length)}><ChevronLeft size={22} /></button>
              <button className="hero-arrow hero-arrow-next" aria-label="Next featured" onClick={() => setHeroIndex(index => (index + 1) % heroSlides.length)}><ChevronRight size={22} /></button>
            </>
          )}
        </section>
      <main id="main-content">

        {[
          { key: 'trending', label: 'Trending Anime in India', sub: 'What fans are watching right now.' },
          { key: 'popular', label: 'Most Popular', sub: 'All-time favourites.' },
          { key: 'top', label: 'Top Rated', sub: 'Highest rated by fans.' },
        ].filter(shelf => (shelves[shelf.key]?.length ?? 0) > 0).map((shelf, shelfIndex) => (
          <section className="section" key={shelf.key} aria-label={shelf.label}>
            <div className="section-heading"><div><h2>{shelf.label}</h2><p>{shelf.sub}</p></div></div>
            <div className="poster-shelf-row">
              {(shelves[shelf.key] ?? []).map(item => (
                <button className="poster-shelf-card" key={item.id} onClick={() => openDetail(item)}>
                  {saved.includes(item.id) && <span className="poster-ribbon" aria-hidden="true"><Bookmark size={12} fill="currentColor" /></span>}
                  {item.cover_image && <img src={item.cover_image} alt={item.title + ' poster'} loading="lazy" />}
                  <span className="poster-hover"><strong>{item.title}</strong><small>{item.description ? `${item.description.slice(0, 140)}…` : ''}</small><span className="franchise-overlay-icons"><Play size={16} fill="currentColor" /><Bookmark size={15} /><Plus size={16} /></span></span>
                  <strong>{item.title}</strong>
                  <small>{[item.release_year, item.format, item.episodes ? `${item.episodes} episodes` : null].filter(Boolean).join(' · ')}</small>
                  {(() => { const info = playableLangsFor(item); return info ? (
                    <span className="poster-lang-line">
                      {info.audio.map(lang => <span key={`a-${lang}`}>{lang.toUpperCase()} <Mic size={11} /></span>)}
                      {info.subs.map(lang => <span key={`s-${lang}`}>{lang.toUpperCase()} <Captions size={11} /></span>)}
                    </span>
                  ) : null })()}
                </button>
              ))}
            </div>
            {shelfIndex === 0 && promoItem && (
              <div className="promo-banner">
                <img src={promoItem.banner_image ?? undefined} alt="" loading="lazy" />
                <div className="promo-banner-content">
                  <h3>{promoItem.title}</h3>
                  <button className="primary-button" onClick={() => openDetail(promoItem)}>Watch Now</button>
                </div>
              </div>
            )}
          </section>
        ))}


        {newEpisodeDays.length > 0 && (
          <section className="section" aria-label="New Episodes">
            <div className="section-heading new-episodes-head">
              <div><h2>New Episodes</h2><p>Latest episodes added from official sources, grouped by release day.</p></div>
              <button className="release-calendar-link" onClick={() => document.getElementById('watch')?.scrollIntoView({ behavior: 'smooth' })}>VIEW RELEASE CALENDAR ›</button>
            </div>
            {(showAllNewDays ? newEpisodeDays : newEpisodeDays.slice(0, 1)).map(group => (
              <div key={group.date}>
                <h3 className="new-episodes-day-title">{group.isToday ? 'Today' : new Date(`${group.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</h3>
                <div className="new-episodes-grid">
                  {group.items.map(item => (
                    <button className="new-episode-row" key={item.episodeId} onClick={() => playEpisodeAndGo(item.episodeId)}>
                      <span className={`new-episode-thumb${item.count > 1 ? ' stacked' : ''}`}>{item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy" decoding="async" />}</span>
                      <span className="new-episode-copy">
                        <strong>{item.animeTitle}</strong>
                        <small>{item.count > 1 ? `${item.count} Episodes` : `Episode ${item.episodeNumber}`}</small>
                        <span className="episode-card-badges">
                          {item.audio.map(lang => <span className="lang-badge" key={`a-${lang}`}>{lang.toUpperCase()} audio</span>)}
                          {item.subs.map(lang => <span className="lang-badge" key={`s-${lang}`}>{lang.toUpperCase()} CC</span>)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {newEpisodeDays.length > 1 && (
              <button className="show-more-pill" onClick={() => setShowAllNewDays(value => !value)}>{showAllNewDays ? 'Show Less' : 'Show More'}</button>
            )}
          </section>
        )}

        {mangaItems.length > 0 && (
          <section className="section" aria-label="Manga">
            <div className="section-heading"><div><h2>Manga</h2><p>Trending manga from AniList. Read chapters on official sources.</p></div></div>
            <div className="poster-shelf-row">
              {mangaItems.map(item => (
                <a className="poster-shelf-card" key={item.id} href={item.source_url} target="_blank" rel="noreferrer">
                  {item.cover_image && <img src={item.cover_image} alt={item.title + ' cover'} loading="lazy" decoding="async" />}
                  {mangaOfficialBadge(item) && <span className="official-badge">{mangaOfficialBadge(item)}</span>}
                  <strong>{item.title}</strong>
                  <small>{[item.chapters ? `${item.chapters} chapters` : null, item.volumes ? `${item.volumes} volumes` : null, item.format].filter(Boolean).join(' · ')}</small>
                </a>
              ))}
            </div>
          </section>
        )}

        {(shelves.trending?.length ?? 0) > 0 && (
          <section className="section" id="top10" aria-label="Top 10">
            <div className="section-heading"><div><h2>Top 10 in India</h2><p>What fans are watching right now.</p></div></div>
            <div className="top10-row">
              {(shelves.trending ?? []).slice(0, 10).map((item, index) => (
                <button className="top10-card" key={item.id} onClick={() => openDetail(item)}>
                  <span className="top10-rank" aria-hidden="true">{index + 1}</span>
                  {saved.includes(item.id) && <span className="poster-ribbon" aria-hidden="true"><Bookmark size={12} fill="currentColor" /></span>}
                  {item.cover_image && <img src={item.cover_image} alt={item.title + ' poster'} loading="lazy" />}
                  <strong>{item.title}</strong>
                  <small>{[item.release_year, item.format].filter(Boolean).join(' · ')}</small>
                  {(() => { const info = playableLangsFor(item); return info ? (
                    <span className="poster-lang-line">
                      {info.audio.map(lang => <span key={`a-${lang}`}>{lang.toUpperCase()} <Mic size={11} /></span>)}
                      {info.subs.map(lang => <span key={`s-${lang}`}>{lang.toUpperCase()} <Captions size={11} /></span>)}
                    </span>
                  ) : null })()}
                </button>
              ))}
            </div>
          </section>
        )}

        {homeContinue.length > 0 && (
          <section className="section" id="continue-watching" aria-label="Continue Watching">
            <div className="section-heading"><div><h2>Continue Watching</h2><p>Pick up right where you left off.</p></div></div>
            <div className="continue-home-row">
              {homeContinue.map(item => (
                <button className="continue-home-card" key={item.episodeId} onClick={() => playEpisodeAndGo(item.episodeId)}>
                  {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy" />}
                  <span className="continue-home-bar"><span style={{ width: `${item.percent}%` }} /></span>
                  <strong>{item.animeTitle}</strong>
                  <small>EP {item.episodeNumber} · {item.minutesLeft} min left</small>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="section" id="genres">
          <div className="section-heading">
            <div>
              <h2>Explore by genre</h2>
              <p>Browse action, fantasy, comedy, mystery, sci-fi and more. Genres are also collected from approved anime metadata.</p>
            </div>
          </div>

          <div className="genre-list">
            {availableGenres.map(item => (
              <button
                key={item}
                className={`genre-chip ${genre === item ? 'selected' : ''}`}
                onClick={() => { setGenre(item); setDiscoveryPage(1) }}
              >
                {item}
              </button>
            ))}
          </div>
        </section>

        <details className="developer-tools"><summary>Discovery and recommendation diagnostics</summary>
        <section className="section" id="recommendations">
          <div className="section-heading">
            <div>
              <h2><Sparkles size={18} style={{ color: '#67e8f9', verticalAlign: 'middle', marginRight: 8 }} /> Recommendation engine</h2>
              <p>Rankings generated from validated recommendation evidence.</p>
            </div>
            <span className="pipeline-status">{pipelineStatus === 'available' ? 'PIPELINE CONNECTED' : pipelineStatus === 'loading' ? 'CONNECTING' : 'AWAITING DATA'}</span>
          </div>
          {pipelineStatus === 'available' && rankings.length > 0 ? (
            <>
              <p className="pipeline-notice">Experimental pipeline output. Source evidence must be independently approved before these rankings are treated as real community recommendations.</p>
              <div className="ranking-list">
                {rankings.slice(0, 8).map(item => (
                  <article className="ranking-card" key={item.anime_id}>
                    <div className="rank-number">#{item.rank}</div>
                    <div className="ranking-details">
                      <h3>{item.title}</h3>
                      <p>{item.positive} positive · {item.negative} negative · {item.neutral} neutral · {item.total_mentions} total mentions</p>
                      <div className="reason-tags">
                        {Object.entries(item.reason_tags).slice(0, 4).map(([tag, count]) => <span key={tag}>{tag} · {count}</span>)}
                      </div>
                    </div>
                    <div className="ranking-actions">
                      <strong>Score {item.score}</strong>
                      <button className="secondary-button" onClick={() => void showRelated(item)}>Related anime</button>
                    </div>
                  </article>
                ))}
              </div>
              {relatedTitle && (
                <div className="related-panel">
                  <h3>Related to {relatedTitle}</h3>
                  {related.length ? related.map(item => <span className="genre-chip" key={item.anime_id}>{item.title} · {Math.round(item.similarity * 100)}% match</span>) : <p>No related matches in the current export.</p>}
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              {pipelineStatus === 'loading' ? 'Loading recommendation data...' :
                pipelineStatus === 'unavailable' ? 'Recommendation API is unavailable. Start the backend to connect.' :
                'The recommendation pipeline is connected, but no export has been built yet. Approved data is required before rankings appear.'}
            </div>
          )}
        </section>

        <section className="section" id="taxonomy">
          <div className="section-heading">
            <div><h2>Recommendation topics</h2><p>Reason tags extracted by the data pipeline.</p></div>
          </div>
          {taxonomy.length ? (
            <div className="genre-list">{taxonomy.map(tag => <span className="genre-chip" key={tag.name}>{tag.name} · {tag.mentions}</span>)}</div>
          ) : <p className="muted-note">Topics will appear when a reviewed recommendation dataset is processed.</p>}
        </section>

        </details>
        <section className="section" id="metadata-catalog">
          <div className="section-heading">
            <div>
              <h2><Globe2 size={18} style={{ color: '#f47521', verticalAlign: 'middle', marginRight: 8 }} /> Anime catalogue</h2>
              <p>Live anime metadata discovery. Select a title to view details or save it to your collection.</p>
            </div>
            <span className="pipeline-status">{discoveryStatus === 'available' ? 'ANILIST LIVE' : discoveryStatus === 'loading' ? 'LOADING' : 'SOURCE OFFLINE'}</span>
          </div>
          <p className="muted-note">Catalogue information is supplied by AniList. It does not imply that an episode is licensed, available in India, or approved for playback.</p>
          <div className="catalog-toolbar"><label htmlFor="catalog-sort">Sort anime</label><select id="catalog-sort" value={discoverySort} onChange={event => { setDiscoverySort(event.target.value as typeof discoverySort); setDiscoveryPage(1) }}><option value="TRENDING_DESC">Trending</option><option value="POPULARITY_DESC">Most popular</option><option value="SCORE_DESC">Top rated</option><option value="START_DATE_DESC">Recently released</option></select></div>
          {discoveryStatus === 'loading' && <div className="empty-state">Discovering anime titles...</div>}
          {discoveryStatus === 'unavailable' && <div className="empty-state">Live anime discovery is unavailable. {discoveryError} Approved metadata records: {metadataAnime.length}.</div>}
          {discoveryStatus === 'available' && (
            <>
              <div className="metadata-list">
                {discoveryAnime.map(item => (
                  <article className="metadata-card" key={item.id}>
                    {item.cover_image && <img className="metadata-poster" src={item.cover_image} alt={item.title + ' cover artwork'} loading="lazy" />}
                    <div className="metadata-copy">
                      <h3>{item.title}</h3>
                      <p className="metadata-meta">{[item.release_year, item.format, item.episodes ? String(item.episodes) + ' episodes' : null, item.status?.replaceAll('_', ' ')].filter(Boolean).join(' · ') || 'Details not supplied'}</p>
                      {(item.genres?.length ?? 0) > 0 && <p className="metadata-genres-text">{(item.genres ?? []).join(' · ')}</p>}
                      {item.description && <p className="metadata-description">{item.description}</p>}
                      <div className="metadata-card-actions">
                        <button className="primary-button" onClick={() => openDetail(item)}>View details</button>
                        <button className="secondary-button" onClick={() => toggleSaved(item.id)} aria-pressed={saved.includes(item.id)}>{saved.includes(item.id) ? 'Remove from My List' : 'Add to My List'}</button>
                      </div>
                      <a className="metadata-source-link" href={item.source_url} target="_blank" rel="noreferrer">AniList record ↗</a>
                    </div>
                  </article>
                ))}
                {discoveryAnime.length === 0 && <div className="empty-state">No anime titles match these filters. Try another search or genre.</div>}
              </div>
              <div className="catalog-pagination">
                <button className="secondary-button" disabled={discoveryPage <= 1} onClick={() => setDiscoveryPage(page => Math.max(1, page - 1))}>Previous</button>
                <span>Page {discoveryPage}</span>
                <button className="secondary-button" disabled={!discoveryHasNextPage} onClick={() => setDiscoveryPage(page => page + 1)}>Next</button>
              </div>
            </>
          )}
        </section>

        {routeName === 'watch' && <WatchSection focused />}
        {detailAnime && (
          <AnimeDetailPage
            key={detailAnime.id}
            anime={detailAnime}
            saved={saved.includes(detailAnime.id)}
            onToggleSaved={() => toggleSaved(detailAnime.id)}
            onClose={closeDetail}
            onOpenRelated={relatedAnime => openDetail(relatedAnime as MetadataAnime)}
            onSelectGenre={genre => { closeDetail(); setGenre(genre); setDiscoveryPage(1); window.setTimeout(() => document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' }), 80) }}
            onFindEpisodes={episodeId => {
              if (episodeId) {
                closeDetail()
                playEpisodeAndGo(episodeId)
              } else {
                closeDetail()
                goRoute('#/watch')
              }
            }}
          />
        )}


        {settingsOpen && (
          <div className="settings-overlay" onClick={() => setSettingsOpen(false)}>
            <div className="settings-panel" role="dialog" aria-label="Settings" onClick={event => event.stopPropagation()}>
              <h2>Settings</h2>
              <label>Default subtitles
                <select value={preferences.subtitle} onChange={event => updatePreferences({ ...preferences, subtitle: event.target.value })}>
                  <option value="auto">Auto (English for Japanese audio)</option>
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="off">Off</option>
                </select>
              </label>
              <label>Preferred audio
                <select value={preferences.audio} onChange={event => updatePreferences({ ...preferences, audio: event.target.value })}>
                  <option value="ja">Japanese first</option>
                  <option value="hi">Hindi first</option>
                </select>
              </label>
              <label>Notifications
                <select value={preferences.notifications} onChange={event => updatePreferences({ ...preferences, notifications: event.target.value })}>
                  <option value="on">On (new episode badge)</option>
                  <option value="off">Off</option>
                </select>
              </label>
              <p className="player-note">Saved on this device and synced to your account when signed in. Applies to episodes you open next.</p>
              <button className="primary-button" onClick={() => setSettingsOpen(false)}>Done</button>
            </div>
          </div>
        )}

        <section className="section" id="calendar-page" aria-label="Release calendar">
          <div className="section-heading"><div><h2>Release Calendar</h2><p>New episodes by release day, from official sources.</p></div></div>
          {[1, 2, 3, 4, 5, 6, 0].map(day => (calendarByWeekday[day]?.length ?? 0) > 0 && (
            <div key={day}>
              <h3 className="new-episodes-day-title">{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day]}</h3>
              <div className="new-episodes-grid">
                {(calendarByWeekday[day] ?? []).map(item => (
                  <button className="new-episode-row" key={item.episodeId} onClick={() => playEpisodeAndGo(item.episodeId)}>
                    <span className="new-episode-thumb">{item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy" decoding="async" />}</span>
                    <span className="new-episode-copy">
                      <strong>{item.animeTitle}</strong>
                      <small>EP {item.episodeNumber} · {item.airDate}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {Object.values(calendarByWeekday).every(items => items.length === 0) && <div className="empty-state">No dated episodes yet. New official uploads appear here by weekday.</div>}
        </section>

        <section className="section" id="categories-page" aria-label="Categories">
          <div className="section-heading"><div><h2>Categories</h2><p>Browse anime by genre.</p></div></div>
          <div className="genre-list">
            {availableGenres.slice(1).map(genre => (
              <button key={genre} className="genre-chip" onClick={() => { setGenre(genre); setDiscoveryPage(1); goRoute('#/browse') }}>{genre}</button>
            ))}
          </div>
        </section>

        <section className="section" id="manga-page" aria-label="Manga">
          <div className="section-heading"><div><h2>Manga</h2><p>Trending manga from AniList. Read chapters on official sources.</p></div></div>
          <div className="poster-shelf-row">
            {mangaItems.map(item => (
              <a className="poster-shelf-card" key={item.id} href={item.source_url} target="_blank" rel="noreferrer">
                {item.cover_image && <img src={item.cover_image} alt={item.title + ' cover'} loading="lazy" decoding="async" />}
                {mangaOfficialBadge(item) && <span className="official-badge">{mangaOfficialBadge(item)}</span>}
                <strong>{item.title}</strong>
                <small>{[item.chapters ? `${item.chapters} chapters` : null, item.volumes ? `${item.volumes} volumes` : null, item.format].filter(Boolean).join(' · ')}</small>
              </a>
            ))}
          </div>
          {mangaItems.length === 0 && <div className="empty-state">Loading trending manga…</div>}
        </section>

        <section className="section" id="settings-page" aria-label="Settings">
          <div className="section-heading"><div><h2>Settings</h2><p>Preferences for this account.</p></div></div>
          <div className="settings-page-grid">
            <div className="settings-card">
              <h3>Preferences</h3>
              <label>Default subtitles
                <select value={preferences.subtitle} onChange={event => updatePreferences({ ...preferences, subtitle: event.target.value })}>
                  <option value="auto">Auto (English for Japanese audio)</option>
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="off">Off</option>
                </select>
              </label>
              <label>Preferred audio
                <select value={preferences.audio} onChange={event => updatePreferences({ ...preferences, audio: event.target.value })}>
                  <option value="ja">Japanese first</option>
                  <option value="hi">Hindi first</option>
                </select>
              </label>
              <label>Notifications
                <select value={preferences.notifications} onChange={event => updatePreferences({ ...preferences, notifications: event.target.value })}>
                  <option value="on">On (new episode badge)</option>
                  <option value="off">Off</option>
                </select>
              </label>
              <p className="player-note">Saved on this device and synced to your account when signed in. Applies to episodes you open next.</p>
            </div>
            <div className="settings-card">
              <h3>Account</h3>
              {authUser ? (
                <>
                  <p><strong>{authUser.name}</strong><br />{authUser.email}</p>
                  <button className="secondary-button" onClick={signOut}>Sign out</button>
                </>
              ) : (
                <p>Not signed in. Use “Sign in with Google” in the header to sync your library and preferences.</p>
              )}
            </div>
          </div>
        </section>

        <section className="section" id="library">
          <div className="section-heading">
            <div>
              <h2>
                <Bookmark size={18} style={{ color: '#67e8f9', verticalAlign: 'middle', marginRight: 8 }} />
                My collection
              </h2>
              <p>Your saved anime, ready to revisit.</p>
            </div>
            <span className="pipeline-status">{savedItems.length} SAVED</span>
          </div>
          <div className="library-status-filters" role="group" aria-label="Filter collection by watch status">
            <button className={`library-filter-chip ${libraryFilter === 'All' ? 'selected' : ''}`} onClick={() => setLibraryFilter('All')}>All <span>{savedItems.length}</span></button>
            {libraryStatuses.map(status => <button key={status} className={`library-filter-chip ${libraryFilter === status ? 'selected' : ''}`} onClick={() => setLibraryFilter(status)}>{status} <span>{libraryStatusCounts[status]}</span></button>)}
          </div>
          <div className="library-backup-actions">
            <button className="secondary-button" onClick={exportLibrary}>Export library backup</button>
            <button className="secondary-button" onClick={() => libraryFileInput.current?.click()}>Import backup</button>
            <input ref={libraryFileInput} className="library-import-input" type="file" accept="application/json,.json" onChange={event => void importLibrary(event)} aria-label="Choose VyukAnimeTube library backup" />
          </div>
          {libraryMessage && <p className="library-backup-message" role="status">{libraryMessage}</p>}

          {savedItems.length > 0 ? (
            filteredSavedItems.length > 0 ? <div className="anime-grid library-anime-grid">
              {filteredSavedItems.map(item => {
                const metadata = 'metadata_source' in item ? item : undefined
                const demo = 'metadata_source' in item ? undefined : item
                const cover = metadata?.cover_image
                const year = metadata?.release_year ?? demo?.year
                const background = metadata ? '#23252b' : (demo?.color ?? '#23252b')
                const symbol = metadata ? 'アニメ' : (demo?.symbol ?? 'アニメ')
                const summary = metadata
                  ? [metadata.release_year, metadata.format, (metadata.genres ?? []).slice(0, 2).join(' · ')].filter(Boolean).join(' · ')
                  : `${demo?.genre ?? 'Anime'} · ${year ?? ''} · DEMO`
                return (
                  <article className="anime-card library-anime-card" key={item.id}>
                    <div className="poster library-poster" style={{ '--poster': background } as CSSProperties}>
                      {cover
                        ? <img className="library-cover" src={cover} alt={item.title + ' poster'} loading="lazy" />
                        : <div className="poster-symbol">{symbol}</div>}
                      <div className="poster-label">{item.title.toUpperCase()}</div>
                    </div>
                    <h3>{item.title}</h3>
                    <p>{summary}</p>
                    <label className="library-status-control">Watch status
                      <select value={statusByAnime[item.id] ?? 'Plan to Watch'} onChange={event => setAnimeStatus(item.id, event.target.value as LibraryStatus)} aria-label={`Watch status for ${item.title}`}>
                        {libraryStatuses.map(status => <option key={status} value={status}>{status}</option>)}
                      </select>
                    </label>
                    <div className="library-card-actions">
                      {metadata && <button className="secondary-button" onClick={() => { openDetail(metadata); document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' }) }}>Details</button>}
                      <button className="secondary-button" onClick={() => toggleSaved(item.id)}><Check size={12} /> Remove</button>
                    </div>
                  </article>
                )
              })}
            </div> : <div className="empty-state">No saved anime in “{libraryFilter}”. Choose another status to see more titles.</div>
          ) : (
            <div className="empty-state">
              <Bookmark size={22} />
              <strong>Your collection is empty.</strong>
              <p>Save anime from Browse anime to build your personal shelf.</p>
            </div>
          )}
          <p className="library-device-note">{savedItems.length} titles saved on this device. Your collection stays in this browser unless you export a backup.</p>
        </section>

        <div className="status-strip">
          <span><Globe2 size={15} /> Worldwide discovery vision</span>
          <span><ShieldCheck size={15} /> Authorised sources only</span>
          <span><Clapperboard size={15} /> Independent anime project</span>
        </div>
      </main>

      <footer className="site-footer">
        <div className="footer-brand-row">
          <div className="brand">VYUK<span>ANIME</span>TUBE</div>
          <div>Discover responsibly. Watch officially.</div>
        </div>
        <div className="footer-columns">
          <div>
            <h3>Browse</h3>
            <button onClick={() => goRoute('#/calendar')}>New Episodes</button>
            <button onClick={() => { goRoute('#/'); window.setTimeout(() => document.getElementById('top10')?.scrollIntoView({ behavior: 'smooth' }), 80) }}>Top 10 in India</button>
            <button onClick={() => { goRoute('#/'); window.setTimeout(() => document.getElementById('continue-watching')?.scrollIntoView({ behavior: 'smooth' }), 80) }}>Continue Watching</button>
            <button onClick={() => goRoute('#/library')}>My Library</button>
            <button onClick={() => goRoute('#/categories')}>Categories</button>
          </div>
          <div>
            <h3>Genres</h3>
            {availableGenres.slice(1, 9).map(genre => (
              <button key={genre} onClick={() => { setGenre(genre); setDiscoveryPage(1); document.getElementById('metadata-catalog')?.scrollIntoView({ behavior: 'smooth' }) }}>{genre}</button>
            ))}
          </div>
          <div>
            <h3>Project</h3>
            <a href="privacy.html">Privacy Policy</a>
            <a href="terms.html">Terms of Service</a>
            <a href="https://github.com/MuntazarAI/vyukanimetube" target="_blank" rel="noreferrer">GitHub repository</a>
            <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Back to top</button>
          </div>
        </div>
        <div className="footer-bottom">Independent project · 2026 · Videos play from official YouTube sources only.</div>
      </footer>
    </div>
  )
}

export default App
