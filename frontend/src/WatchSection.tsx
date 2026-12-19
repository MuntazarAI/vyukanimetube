import { useEffect, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import ProgressPlayer, { PlayerErrorBoundary } from './ProgressPlayer'
import { API_ROOT, apiFetch } from './config'

interface WatchEpisode {
  id: string
  anime_id: string
  season_id: string
  season_title: string
  season_order: number
  anime_title: string
  episode_number: number
  episode_title: string
  air_date?: string
  provider: string
  channel_name: string
  source_url: string
  embed_url: string
  poster_url?: string
  banner_url?: string
  subtitle_languages?: string[]
  audio_languages?: string[]
}

interface EpisodeProgress {
  seconds: number
  duration: number
  updatedAt: number
}

function readProgress(): Record<string, EpisodeProgress> {
  try {
    const parsed = JSON.parse(localStorage.getItem('vyuk-watch-progress') ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed as Record<string, EpisodeProgress> : {}
  } catch { return {} }
}

function formatPlaybackTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

interface DiscoveredCandidate {
  video_id: string
  title: string
  channel_name?: string
  channel_url?: string
  source_url: string
  published_at?: string
  discovery_status: string
  categories?: string[]
  category_source?: string
  technical_review?: {
    checked_at?: string
    technical_pass?: boolean
    manual_review_required?: boolean
    checks?: Record<string, boolean>
    note?: string
  }
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', hi: 'Hindi', ja: 'Japanese', ko: 'Korean',
  zh: 'Chinese', es: 'Spanish', fr: 'French', de: 'German',
  pt: 'Portuguese', ar: 'Arabic', it: 'Italian', ru: 'Russian',
  ta: 'Tamil', te: 'Telugu'
}

function languageName(code: string) {
  return LANGUAGE_NAMES[code] ?? code.toUpperCase()
}

function readPreferences(): { subtitle: string; audio: string } {
  try {
    const parsed = JSON.parse(localStorage.getItem('vyuk-preferences') ?? '{}') as Record<string, unknown>
    return {
      subtitle: parsed.subtitle === 'en' || parsed.subtitle === 'hi' || parsed.subtitle === 'off' ? parsed.subtitle : 'auto',
      audio: parsed.audio === 'hi' ? 'hi' : 'ja',
    }
  } catch { return { subtitle: 'auto', audio: 'ja' } }
}

function audioPreferenceRank(episode: WatchEpisode) {
  const languages = episode.audio_languages ?? []
  if (readPreferences().audio === 'hi') {
    if (languages.includes('hi')) return 0
    if (languages.includes('ja')) return 1
    if (languages.includes('en')) return 2
    return 3
  }
  if (languages.includes('ja')) return 0
  if (languages.includes('en')) return 1
  if (languages.includes('hi')) return 2
  return 3
}

function cleanVideoTitle(title: string) {
  return title
    .replace(/^(\[[^\]]*\]\s*)+/, '')
    .replace(/\s*\|\s*[^|]*$/, '')
    .replace(/\s*【[^】]*】\s*$/, '')
    .trim() || title
}

export default function WatchSection({ focused = false }: { focused?: boolean }) {
  const [episodes, setEpisodes] = useState<WatchEpisode[]>([])
  const [pendingEpisodeId, setPendingEpisodeId] = useState('')
  const [lastEpisode, setLastEpisode] = useState(() => { try { return localStorage.getItem('vyuk-last-episode') ?? '' } catch { return '' } })
  const [progress, setProgress] = useState<Record<string, EpisodeProgress>>(readProgress)
  const [selected, setSelected] = useState<WatchEpisode | null>(null)
  const [candidates, setCandidates] = useState<DiscoveredCandidate[]>([])
  const [subtitleLanguage, setSubtitleLanguage] = useState('off')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [submitUrl, setSubmitUrl] = useState('')
  const [submitMsg, setSubmitMsg] = useState('')
  const [libraryQuery, setLibraryQuery] = useState('')
  const [seriesFilter, setSeriesFilter] = useState('')
  const [seasonFilter, setSeasonFilter] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'title' | 'channel'>('newest')
  const [releaseDay, setReleaseDay] = useState<number | null>(null)
  const [skipRequest, setSkipRequest] = useState<{ seconds: number; nonce: number } | null>(null)
  const [technicalFilter, setTechnicalFilter] = useState<'all' | 'passed' | 'pending' | 'failed'>('all')
  const [discoveryLimit, setDiscoveryLimit] = useState(60)
  const [discoveryOpened, setDiscoveryOpened] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')

  useEffect(() => {
    const handleRequestedEpisode = (event: Event) => {
      const episodeId = (event as CustomEvent<{ episodeId?: string }>).detail?.episodeId
      if (episodeId) setPendingEpisodeId(episodeId)
    }
    window.addEventListener('vyuk-play-episode', handleRequestedEpisode)
    return () => window.removeEventListener('vyuk-play-episode', handleRequestedEpisode)
  }, [])

  useEffect(() => {
    if (!pendingEpisodeId) return
    const pendingKey = pendingEpisodeId.replace(/^episode-/, '')
    const episode = episodes.find(item => item.id === pendingEpisodeId)
      ?? episodes.find(item => item.id.replace(/^episode-/, '') === pendingKey)
    if (!episode) return
    const timer = window.setTimeout(() => {
      chooseEpisode(episode)
      setPendingEpisodeId('')
      document.getElementById('watch')?.scrollIntoView({ behavior: 'smooth' })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [episodes, pendingEpisodeId])

  useEffect(() => {
    const refreshProgress = () => setProgress(readProgress())
    window.addEventListener('vyuk-library-imported', refreshProgress)
    return () => window.removeEventListener('vyuk-library-imported', refreshProgress)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    apiFetch(`${API_ROOT}/canonical/watch?region=IN`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Canonical watch catalogue unavailable')
        return response.json()
      })
      .then(data => {
        if (controller.signal.aborted) return
        const animeById = new Map<string, string>(
          (Array.isArray(data.anime) ? data.anime : []).map((item: { id: string; title: string }) => [item.id, item.title])
        )
        const episodesById = new Map<string, { id: string; anime_id: string; season_id?: string; title: string; episode_number: number; thumbnail_url?: string | null; air_date?: string | null }>(
          (Array.isArray(data.episodes) ? data.episodes : []).map((item: { id: string; anime_id: string; season_id?: string; title: string; episode_number: number; thumbnail_url?: string | null; air_date?: string | null }) => [item.id, item])
        )
        const seasons = new Map<string, { id: string; title: string; order_index: number }>((Array.isArray(data.seasons) ? data.seasons : []).map((season: { id: string; title: string; order_index: number }) => [season.id, season]))
        const offers = Array.isArray(data.provider_offers) ? data.provider_offers : []
        const playableIds = new Set<string>(Array.isArray(data.playable_episode_ids) ? data.playable_episode_ids : [])
        const approved: WatchEpisode[] = offers
          .filter((offer: { episode_id?: string; embed_url?: string }) => Boolean(offer.episode_id && offer.embed_url && playableIds.has(offer.episode_id)))
          .flatMap((offer: { id: string; episode_id: string; provider: string; official_url: string; embed_url: string; subtitle_languages?: string[]; audio_languages?: string[] }) => {
            const episode = episodesById.get(offer.episode_id)
            if (!episode) return []
            return [{
              id: episode.id,
              anime_id: episode.anime_id,
              season_id: episode.season_id ?? '',
              season_title: seasons.get(episode.season_id ?? '')?.title ?? 'Episodes',
              season_order: seasons.get(episode.season_id ?? '')?.order_index ?? 0,
              anime_title: animeById.get(episode.anime_id) ?? 'Unknown anime',
              episode_number: episode.episode_number,
              episode_title: episode.title,
              air_date: episode.air_date ?? undefined,
              poster_url: episode.thumbnail_url ?? undefined,
              banner_url: episode.thumbnail_url ?? undefined,
              provider: offer.provider,
              channel_name: offer.provider,
              source_url: offer.official_url,
              embed_url: offer.embed_url,
              subtitle_languages: offer.subtitle_languages ?? [],
              audio_languages: offer.audio_languages ?? [],
            }]
          })
        setEpisodes(Array.from(new Map(approved.map(episode => [episode.id, episode])).values()))
        let lastId = ''
        try { lastId = localStorage.getItem('vyuk-last-episode') ?? '' } catch { lastId = '' }
        const resumed = approved.find(episode => episode.id === lastId)
        const newest = [...approved].sort((a, b) => (b.air_date ?? '').localeCompare(a.air_date ?? '') || audioPreferenceRank(a) - audioPreferenceRank(b))[0]
        const initialSelection = resumed ?? newest ?? null
        setSelected(initialSelection)
        if (initialSelection) {
          const audio = initialSelection.audio_languages ?? []
          const subs = initialSelection.subtitle_languages ?? []
          const pref = readPreferences()
          setSubtitleLanguage(
            pref.subtitle === 'off' ? 'off'
              : (pref.subtitle === 'en' || pref.subtitle === 'hi') && subs.includes(pref.subtitle) ? pref.subtitle
                : audio.includes('ja') && subs.includes('en') ? 'en' : subs.includes('hi') ? 'hi' : 'off',
          )
        }
        setStatus(approved.length ? 'ready' : 'empty')
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.name !== 'AbortError') setStatus('error')
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!discoveryOpened) return
    const controller = new AbortController()
    apiFetch(`${API_ROOT}/watch/discovered`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Discovery queue unavailable')
        return response.json()
      })
      .then(data => {
        if (controller.signal.aborted) return
        setCandidates(Array.isArray(data.candidates) ? data.candidates : [])
      })
      .catch(() => {
        // The approved player remains usable if the discovery queue is unavailable.
      })
    return () => controller.abort()
  }, [discoveryOpened])

  const availableCategories = Array.from(new Set(candidates.flatMap(candidate => candidate.categories ?? []))).sort()
  const technicalPassed = candidates.filter(candidate => candidate.technical_review?.technical_pass === true).length
  const technicalPending = candidates.filter(candidate => !candidate.technical_review?.checked_at).length
  const technicalFailed = candidates.filter(candidate => Boolean(candidate.technical_review?.checked_at) && candidate.technical_review?.technical_pass !== true).length
  const visibleCandidates = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase()
    return candidates
      .filter(candidate => selectedCategory === 'All' || (selectedCategory === 'Unclassified' ? !candidate.categories?.length : (candidate.categories ?? []).includes(selectedCategory)))
      .filter(candidate => technicalFilter === 'all' || (technicalFilter === 'passed' ? candidate.technical_review?.technical_pass === true : technicalFilter === 'pending' ? !candidate.technical_review?.checked_at : Boolean(candidate.technical_review?.checked_at) && candidate.technical_review?.technical_pass !== true))
      .filter(candidate => !normalizedQuery || [candidate.title, candidate.channel_name ?? '', ...(candidate.categories ?? [])].join(' ').toLocaleLowerCase().includes(normalizedQuery))
      .sort((a, b) => {
        if (sortOrder === 'title') return a.title.localeCompare(b.title)
        if (sortOrder === 'channel') return (a.channel_name ?? '').localeCompare(b.channel_name ?? '') || a.title.localeCompare(b.title)
        return (b.published_at ?? '').localeCompare(a.published_at ?? '')
      })
  }, [candidates, selectedCategory, searchQuery, sortOrder, technicalFilter])

  useEffect(() => {
    const timer = window.setTimeout(() => setDiscoveryLimit(60), 0)
    return () => window.clearTimeout(timer)
  }, [selectedCategory, searchQuery, sortOrder, technicalFilter])

  const groupedEpisodes = useMemo(() => {
    const groups = new Map<string, WatchEpisode[]>()
    for (const episode of episodes) {
      const current = groups.get(episode.anime_id) ?? []
      current.push(episode)
      groups.set(episode.anime_id, current)
    }
    return Array.from(groups.entries()).map(([id, items]) => {
      const byEpisode = new Map<string, WatchEpisode>()
      for (const episode of [...items].sort((a, b) => audioPreferenceRank(a) - audioPreferenceRank(b))) {
        const key = `${episode.season_id}:${episode.episode_number}`
        if (!byEpisode.has(key)) byEpisode.set(key, episode)
      }
      return {
        id,
        title: items[0].anime_title,
        episodes: [...byEpisode.values()].sort((a, b) => a.season_order - b.season_order || a.episode_number - b.episode_number),
      }
    })
  }, [episodes])

  const visibleEpisodes = useMemo(() => {
    const normalizedQuery = libraryQuery.trim().toLocaleLowerCase()
    if (!normalizedQuery) return episodes
    return episodes.filter(episode =>
      [episode.anime_title, episode.episode_title, episode.channel_name].join(' ').toLocaleLowerCase().includes(normalizedQuery)
    )
  }, [episodes, libraryQuery])

  const activeSeries = selected ? groupedEpisodes.find(group => group.id === selected.anime_id)?.episodes ?? [] : []
  const activeIndex = activeSeries.findIndex(episode => episode.id === selected?.id)
  const selectedVersions = selected
    ? episodes
        .filter(item => item.anime_id === selected.anime_id && item.season_id === selected.season_id && item.episode_number === selected.episode_number)
        .sort((a, b) => audioPreferenceRank(a) - audioPreferenceRank(b))
    : []
  const jpCandidate = (() => {
    if (!selected || (selected.audio_languages ?? []).includes('ja')) return undefined
    const selectedVideoId = selected.id.replace('episode-youtube-', '')
    const animeLower = selected.anime_title.toLowerCase()
    const keyword = animeLower.includes('iruma') ? 'iruma' : animeLower.includes('hunter') ? 'hunter' : animeLower.includes('mushoku') ? 'mushoku' : null
    if (!keyword) return undefined
    return candidates.find(candidate => {
      if (candidate.video_id === selectedVideoId || !/english sub|en sub/i.test(candidate.title)) return false
      if (!candidate.title.toLowerCase().includes(keyword)) return false
      const match = candidate.title.match(/episode[-\s]?0*(\d+)/i)
      return match !== null && Number(match[1]) === selected.episode_number
    })
  })()
  const effectiveSeriesId = seriesFilter || selected?.anime_id || ''
  const activeSeasonFilter = seriesFilter ? seasonFilter : ''
  const nextEpisode = activeIndex >= 0 ? activeSeries[activeIndex + 1] : undefined
  const prevEpisode = activeIndex > 0 ? activeSeries[activeIndex - 1] : undefined
  const selectedSavedProgress = selected ? progress[selected.id] : undefined
  const selectedPercent = selectedSavedProgress && selectedSavedProgress.duration > 0
    ? Math.min(100, (selectedSavedProgress.seconds / selectedSavedProgress.duration) * 100)
    : 0
  const showUpNext = selectedPercent >= 95 && !!nextEpisode

  function renderNextPrevCard(episode: WatchEpisode, label: string) {
    const saved = progress[episode.id]
    const percent = saved && saved.duration > 0 ? Math.min(100, (saved.seconds / saved.duration) * 100) : 0
    return (
      <button className="next-prev-card" onClick={() => chooseEpisode(episode)}>
        <span className="next-prev-label">{label}</span>
        <span className="next-prev-body">
          <span className="next-prev-thumb">
            {episode.poster_url ? <img src={episode.poster_url} alt="" loading="lazy" /> : <span className="library-thumb-number">{episode.episode_number}</span>}
            <span className="next-prev-play">▶</span>
            {percent >= 95 && <span className="episode-watched-badge">Watched</span>}
            {percent > 0 && percent < 95 && <span className="episode-progress-bar"><span style={{ width: `${percent}%` }} /></span>}
          </span>
          <span className="next-prev-copy">
            <strong>E{episode.episode_number} – {cleanVideoTitle(episode.episode_title)}</strong>
            <span className="episode-card-badges">
              {(episode.audio_languages ?? []).map(language => <span className="lang-badge" key={`a-${language}`}>{language.toUpperCase()} audio</span>)}
              {(episode.subtitle_languages ?? []).map(language => <span className="lang-badge" key={`s-${language}`}>{language.toUpperCase()} CC</span>)}
            </span>
          </span>
        </span>
      </button>
    )
  }
  function chooseEpisode(episode: WatchEpisode) {
    setSelected(episode)
    setLastEpisode(episode.id)
    try { localStorage.setItem('vyuk-last-episode', episode.id) } catch { /* Storage unavailable */ }
    const audio = episode.audio_languages ?? []
    const subs = episode.subtitle_languages ?? []
    const pref = readPreferences()
    setSubtitleLanguage(
      pref.subtitle === 'off' ? 'off'
        : (pref.subtitle === 'en' || pref.subtitle === 'hi') && subs.includes(pref.subtitle) ? pref.subtitle
          : audio.includes('ja') && subs.includes('en') ? 'en' : subs.includes('hi') ? 'hi' : 'off',
    )
    setSkipRequest(null)
    const hash = `#/watch/${episode.id}`
    if (window.location.hash !== hash) window.history.pushState(null, '', hash)
  }
  const saveProgress = (episode: WatchEpisode, next: { seconds: number; duration: number }) => {
    if (next.duration <= 0) return
    const entry: EpisodeProgress = { ...next, updatedAt: Date.now() }
    setProgress(current => {
      const updated = { ...current, [episode.id]: entry }
      try { localStorage.setItem('vyuk-watch-progress', JSON.stringify(updated)) } catch { /* Storage unavailable */ }
      return updated
    })
  }
  const resumeEpisode = episodes.find(episode => episode.id === lastEpisode)
  const continueWatching = episodes
    .filter(episode => {
      const saved = progress[episode.id]
      return saved && saved.seconds > 10 && saved.duration > 0 && saved.seconds / saved.duration < 0.95
    })
    .sort((a, b) => (progress[b.id]?.updatedAt ?? 0) - (progress[a.id]?.updatedAt ?? 0))
    .slice(0, 8)
  const newEpisodesByAnime = (() => {
    const byAnime = new Map<string, WatchEpisode[]>()
    const sorted = episodes
      .filter(episode => episode.air_date && (releaseDay === null || new Date(`${episode.air_date}T12:00:00`).getDay() === releaseDay))
      .sort((a, b) => (b.air_date ?? '').localeCompare(a.air_date ?? '') || audioPreferenceRank(a) - audioPreferenceRank(b))
    for (const episode of sorted) {
      const current = byAnime.get(episode.anime_id) ?? []
      current.push(episode)
      byAnime.set(episode.anime_id, current)
    }
    return [...byAnime.entries()]
      .map(([id, items]) => {
        const byEpisode = new Map<number, WatchEpisode>()
        for (const episode of [...items].sort((a, b) => audioPreferenceRank(a) - audioPreferenceRank(b))) {
          if (!byEpisode.has(episode.episode_number)) byEpisode.set(episode.episode_number, episode)
        }
        const ordered = [...byEpisode.values()].sort((a, b) => a.episode_number - b.episode_number)
        return { id, title: items[0].anime_title, latest: items[0].air_date ?? '', items: ordered.slice(-6) }
      })
      .sort((a, b) => b.latest.localeCompare(a.latest))
  })()
  const embedUrl = selected
    ? `${selected.embed_url}${selected.embed_url.includes('?') ? '&' : '?'}cc_load_policy=${subtitleLanguage === 'off' ? '0' : '1'}${subtitleLanguage === 'off' ? '' : `&cc_lang_pref=${encodeURIComponent(subtitleLanguage)}`}`
    : ''

  return (
    <section className="section watch-section" id="watch">
      <div className="section-heading">
        <div>
          <h2>Watch anime</h2>
          <p>Official episodes, language preferences and episode artwork.</p>
        </div>
        <span className="pipeline-status">OFFICIAL SOURCES</span>
      </div>

      {status === 'loading' && <div className="empty-state">Loading available episodes…</div>}
      {status === 'error' && <div className="empty-state">The video catalogue is unavailable. Start the backend and try again.</div>}
      {status === 'empty' && (
        <div className="empty-state">
          <strong>No playable episodes have passed review yet.</strong>
          <p>Discovered uploads appear below while each video is checked for India playback, embedding, and episode details.</p>
        </div>
      )}

      {!focused && resumeEpisode && !selected && <button className="genre-chip resume-last-episode" onClick={() => chooseEpisode(resumeEpisode)}>Continue {resumeEpisode.anime_title} · {resumeEpisode.season_title} · EP {resumeEpisode.episode_number}{progress[resumeEpisode.id] ? ` · ${formatPlaybackTime(progress[resumeEpisode.id].seconds)} / ${formatPlaybackTime(progress[resumeEpisode.id].duration)}` : ''}</button>}
      {!focused && continueWatching.length > 0 && (
        <div className="continue-watching-shelf" aria-label="Continue watching">
          <h3>Continue watching</h3>
          <div className="continue-watching-items">
            {continueWatching.map(episode => {
              const saved = progress[episode.id]
              const percent = Math.min(100, Math.round((saved.seconds / saved.duration) * 100))
              return (
                <button className="continue-watching-card" key={episode.id} onClick={() => chooseEpisode(episode)}>
                  {episode.poster_url && <img src={episode.poster_url} alt="" loading="lazy" decoding="async" />}
                  <span className="continue-watching-copy">
                    <strong>{episode.anime_title}</strong>
                    <small>{episode.season_title} · EP {episode.episode_number}</small>
                    <span className="progress-track"><span style={{ width: `${percent}%` }} /></span>
                    <small>{formatPlaybackTime(saved.seconds)} / {formatPlaybackTime(saved.duration)} · {percent}% · {Math.max(0, Math.ceil((saved.duration - saved.seconds) / 60))}m left</small>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      {!focused && episodes.some(episode => episode.air_date) && (
        <div className="continue-watching-shelf" aria-label="New episodes">
          <h3>New episodes</h3>
          <div className="release-calendar" role="group" aria-label="Filter new episodes by release day">
            <span>Release calendar</span>
            {[null, 1, 2, 3, 4, 5, 6, 0].map(day => (
              <button key={String(day)} className={`genre-chip ${releaseDay === day ? 'selected' : ''}`} onClick={() => setReleaseDay(day)}>
                {day === null ? 'All days' : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]}
              </button>
            ))}
          </div>
          {newEpisodesByAnime.length === 0 && <p className="player-note">No new episodes released on this day yet.</p>}
          {newEpisodesByAnime.map(group => (
            <div key={group.id}>
              <h4 className="new-episodes-day">{group.title}<small className="new-episodes-date"> · Latest {group.latest}</small></h4>
              <div className="continue-watching-items">
                {group.items.map(episode => (
                  <button className="continue-watching-card" key={episode.id} onClick={() => chooseEpisode(episode)}>
                    {episode.poster_url && <img src={episode.poster_url} alt="" loading="lazy" decoding="async" />}
                    <span className="continue-watching-copy">
                      <strong>{episode.season_title} · EP {episode.episode_number}</strong>
                      <small>{cleanVideoTitle(episode.episode_title)} · {episode.air_date}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {status === 'ready' && (
        <div className="watch-layout">
          {!selected && <div className="empty-state">Choose an episode from the series library to start watching.</div>}
          {selected && (
          <div className="watch-player-wrap">
            <div className="player-frame">
              <PlayerErrorBoundary
                key={selected.id}
                fallback={(
                  <div className="watch-player unavailable-player">
                    {selected.poster_url && <img src={selected.poster_url} alt="" />}
                    <div className="unavailable-copy">
                      <strong>This episode video is unavailable from the official source right now.</strong>
                      <a href={selected.source_url} target="_blank" rel="noreferrer">Open official source</a>
                    </div>
                  </div>
                )}
              >
                <ProgressPlayer
                  key={selected.id}
                  embedUrl={embedUrl}
                  title={selected.anime_title + ' episode ' + selected.episode_number}
                  initialTime={progress[selected.id]?.seconds ?? 0}
                  onProgress={next => saveProgress(selected, next)}
                  posterUrl={selected.poster_url}
                  seekRequest={skipRequest}
                />
              </PlayerErrorBoundary>
              {selected && (progress[selected.id]?.seconds ?? 0) < 240 && (
                <button className="skip-recap-button" onClick={() => setSkipRequest({ seconds: (progress[selected.id]?.seconds ?? 0) + 90, nonce: Date.now() })}>Skip Recap ›</button>
              )}
              {showUpNext && nextEpisode && (
                <button className="up-next-card" onClick={() => chooseEpisode(nextEpisode)}>
                  <span>UP NEXT</span>
                  <strong>E{nextEpisode.episode_number} – {cleanVideoTitle(nextEpisode.episode_title)}</strong>
                  <span className="up-next-play">Play next episode ›</span>
                </button>
              )}
            </div>
            <div className="watch-info-block">
              <div className="watch-series-row">
                <span className="watch-series-name">{selected.anime_title}</span>
                {selected.air_date && <span className="watch-release-date">Originally released {new Date(selected.air_date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}
              </div>
              <h3>E{selected.episode_number} – {cleanVideoTitle(selected.episode_title)}</h3>
              <p className="watch-meta-line2">
                <span>{selected.season_title}</span>
                {(selected.audio_languages ?? []).map(language => <span className="lang-badge" key={`a-${language}`}>{language.toUpperCase()} audio</span>)}
                {(selected.subtitle_languages ?? []).map(language => <span className="lang-badge" key={`s-${language}`}>{language.toUpperCase()} CC</span>)}
              </p>
              <div className="watch-action-row">
                <button className="genre-chip" disabled={activeIndex <= 0} onClick={() => chooseEpisode(activeSeries[activeIndex - 1])}>Previous episode</button>
                <button className="genre-chip" disabled={activeIndex < 0 || activeIndex >= activeSeries.length - 1} onClick={() => chooseEpisode(activeSeries[activeIndex + 1])}>Next episode</button>
                <a href={selected.source_url} target="_blank" rel="noreferrer">Open official source ↗</a>
              </div>
            </div>
            <div className="player-preferences">
              {selectedVersions.length > 1 && (
                <div className="audio-version-row" role="group" aria-label="Audio language">
                  <span>Audio</span>
                  {selectedVersions.map(version => (
                    <button
                      key={version.id}
                      type="button"
                      className={version.id === selected.id ? 'lang-version-button selected' : 'lang-version-button'}
                      aria-pressed={version.id === selected.id}
                      onClick={() => chooseEpisode(version)}
                    >
                      {version.audio_languages?.length ? version.audio_languages.map(languageName).join(' / ') : 'Default audio'}
                    </button>
                  ))}
                </div>
              )}
              {jpCandidate && (
                <a className="jp-watch-link" href={jpCandidate.source_url} target="_blank" rel="noreferrer">
                  Japanese voice + English subs — watch on official YouTube ↗
                </a>
              )}
              <label>
                <span>Subtitles</span>
                <select
                  value={subtitleLanguage}
                  onChange={event => setSubtitleLanguage(event.target.value)}
                  aria-label="Subtitle language"
                >
                  <option value="off">Off</option>
                  {(selected.subtitle_languages ?? []).map(language => (
                    <option value={language} key={language}>{languageName(language)}</option>
                  ))}
                </select>
              </label>
              <div className="audio-track-note">
                <strong>Audio</strong>
                <span>
                  {selected.audio_languages?.length
                    ? `Available tracks: ${selected.audio_languages.map(languageName).join(', ')}. Select a track in YouTube Settings → Audio track.`
                    : 'Use YouTube Settings → Audio track if this video offers alternate voices.'}
                </span>
              </div>
              <p className="player-note">Subtitle choices appear only when a track has been verified for this episode. YouTube controls the available audio-track switching inside its player.</p>
            </div>
          </div>
          )}
          <div className="episode-panel">
            {nextEpisode && renderNextPrevCard(nextEpisode, 'NEXT EPISODE')}
            {prevEpisode && renderNextPrevCard(prevEpisode, 'PREVIOUS EPISODE')}
            <button className="see-more-episodes-button" onClick={() => document.getElementById('watch-library-list')?.scrollIntoView({ behavior: 'smooth' })}>SEE MORE EPISODES</button>
            <h3>Series library · {groupedEpisodes.length}</h3>
            {!focused && <div className="watch-library-toolbar" id="watch-library-list">
              <label className="watch-search"><Search size={17} /><input aria-label="Search playable episodes" placeholder="Search playable anime" value={libraryQuery} onChange={event => setLibraryQuery(event.target.value)} /></label>
              <label className="watch-sort"><span>Series</span><select value={effectiveSeriesId} onChange={event => { setSeriesFilter(event.target.value); setSeasonFilter('') }}><option value="">All series</option>{groupedEpisodes.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
              {seriesFilter && <label className="watch-sort"><span>Season</span><select value={seasonFilter} onChange={event => setSeasonFilter(event.target.value)}><option value="">All seasons</option>{Array.from(new Map(episodes.filter(ep => ep.anime_id === seriesFilter).map(ep => [ep.season_id || '__none', ep.season_title])).entries()).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>}
            </div>}
            {groupedEpisodes.map(group => {
              if (effectiveSeriesId && group.id !== effectiveSeriesId) return null
              const matching = group.episodes.filter(episode => (!activeSeasonFilter || (episode.season_id || '__none') === activeSeasonFilter) && visibleEpisodes.some(visible => visible.id === episode.id))
              if (!matching.length) return null
              return (
                <div className="episode-series" key={group.id}>
                  <h4>{group.title}<small>{matching.length} episode{matching.length === 1 ? '' : 's'}</small></h4>
                  {matching.map(episode => (
                    <button
                      key={episode.id}
                      className={selected?.id === episode.id ? 'episode-item selected' : 'episode-item'}
                      onClick={() => chooseEpisode(episode)}
                    >
                      <span className="library-thumb">
                        {episode.poster_url ? <img src={episode.poster_url} alt="" loading="lazy" /> : <span className="library-thumb-number">{episode.episode_number}</span>}
                        <span className="library-play">▶</span>
                        {progress[episode.id] && progress[episode.id].duration > 0 && (
                          <span className="episode-progress" aria-label={`${Math.round(progress[episode.id].seconds / progress[episode.id].duration * 100)} percent watched`}>
                            <span style={{ width: `${Math.min(100, progress[episode.id].seconds / progress[episode.id].duration * 100)}%` }} />
                          </span>
                        )}
                      </span>
                      <span className="library-copy">
                        <small>{episode.season_title} · EP {episode.episode_number}</small>
                        <strong>{cleanVideoTitle(episode.episode_title)}</strong>
                        <span className="episode-card-badges">
                          {(episode.audio_languages ?? []).map(language => <span className="lang-badge" key={`a-${language}`}>{language.toUpperCase()} audio</span>)}
                          {(episode.subtitle_languages ?? []).map(language => <span className="lang-badge" key={`s-${language}`}>{language.toUpperCase()} CC</span>)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )
            })}
            {visibleEpisodes.length === 0 && <p className="muted-note">No approved episodes match your search.</p>}
          </div>
        </div>
      )}

      {!focused && (<details className="discovery-queue developer-tools" onToggle={event => { if (event.currentTarget.open) setDiscoveryOpened(true) }}>
        <summary>Catalogue discovery and review</summary>
        <form
          className="watch-link-form"
          onSubmit={event => {
            event.preventDefault()
            void (async () => {
              try {
                const response = await apiFetch(`${API_ROOT}/submissions/watch-links`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ url: submitUrl }),
                })
                if (!response.ok) throw new Error('submit failed')
                setSubmitMsg('Thanks — link sent for review. It appears here only after checking.')
                setSubmitUrl('')
              } catch {
                setSubmitMsg('Could not submit here. Paste a YouTube watch link and try again.')
              }
            })()
          }}
        >
          <input
            value={submitUrl}
            onChange={event => setSubmitUrl(event.target.value)}
            placeholder="Paste an official YouTube episode link..."
            aria-label="YouTube episode link to submit"
          />
          <button className="primary-button" type="submit">Submit for review</button>
        </form>
        {submitMsg && <p className="player-note" role="status">{submitMsg}</p>}
        <div className="section-heading">
          <div>
            <h3>Recently discovered uploads</h3>
            <p>Official-channel uploads with episode thumbnails. These remain external links until individually reviewed.</p>
          </div>
          <span className="pipeline-status">{candidates.length} FOUND</span>
        </div>
        {candidates.length > 0 && (
          <div className="review-overview" aria-label="Discovery review progress">
            <div><strong>{candidates.length}</strong><span>Total discovered</span></div>
            <div><strong>{technicalPassed}</strong><span>Technical checks passed</span></div>
            <div><strong>{technicalPending}</strong><span>Awaiting technical check</span></div>
            <div><strong>{technicalFailed}</strong><span>Technical check failed</span></div>
            <p>Technical checks do not grant playback. Every candidate still needs individual rights, episode-identity, India distribution, embedding-permission and audience-suitability review.</p>
          </div>
        )}
        {candidates.length === 0 ? (
          <div className="empty-state">No channel feed has been scanned yet. Run the discovery command to populate this list.</div>
        ) : (
          <>
            <div className="watch-library-toolbar">
              <label className="watch-search">
                <Search size={17} aria-hidden="true" />
                <input
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  placeholder="Search anime, episodes, genres or channels..."
                  aria-label="Search anime, episodes, genres or channels"
                />
                {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search"><X size={15} /></button>}
              </label>
              <label className="watch-sort">
                <span>Sort by</span>
                <select value={sortOrder} onChange={event => setSortOrder(event.target.value as 'newest' | 'title' | 'channel')}>
                  <option value="newest">Recently added</option>
                  <option value="title">Anime title</option>
                  <option value="channel">Channel</option>
                </select>
              </label>
            </div>
            <div className="genre-list discovery-category-filter" aria-label="Filter discovery by technical-check status">
              <button className={technicalFilter === 'all' ? 'genre-chip selected' : 'genre-chip'} onClick={() => setTechnicalFilter('all')}>All statuses ({candidates.length})</button>
              <button className={technicalFilter === 'passed' ? 'genre-chip selected' : 'genre-chip'} onClick={() => setTechnicalFilter('passed')}>Technical pass ({technicalPassed})</button>
              <button className={technicalFilter === 'pending' ? 'genre-chip selected' : 'genre-chip'} onClick={() => setTechnicalFilter('pending')}>Pending ({technicalPending})</button>
              <button className={technicalFilter === 'failed' ? 'genre-chip selected' : 'genre-chip'} onClick={() => setTechnicalFilter('failed')}>Failed ({technicalFailed})</button>
            </div>
            <p className="watch-result-count">Showing {Math.min(discoveryLimit, visibleCandidates.length)} of {visibleCandidates.length} matching uploads ({candidates.length} total)</p>
            <div className="genre-list discovery-category-filter" aria-label="Filter discovered uploads by suggested category">
              <button className={selectedCategory === 'All' ? 'genre-chip selected' : 'genre-chip'} onClick={() => setSelectedCategory('All')}>All ({candidates.length})</button>
              {availableCategories.map(category => (
                <button className={selectedCategory === category ? 'genre-chip selected' : 'genre-chip'} key={category} onClick={() => setSelectedCategory(category)}>
                  {category} ({candidates.filter(candidate => (candidate.categories ?? []).includes(category)).length})
                </button>
              ))}
              <button className={selectedCategory === 'Unclassified' ? 'genre-chip selected' : 'genre-chip'} onClick={() => setSelectedCategory('Unclassified')}>
                Unclassified ({candidates.filter(candidate => !candidate.categories?.length).length})
              </button>
            </div>
            <p className="muted-note">Categories are suggested from upload titles and may be incomplete. Confirm genres against trusted anime metadata before treating them as official.</p>
            <div className="discovery-grid">
            {visibleCandidates.slice(0, discoveryLimit).map(candidate => (
              <a
                className="discovery-card"
                key={candidate.video_id}
                href={candidate.source_url}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src={`https://i.ytimg.com/vi/${candidate.video_id}/hqdefault.jpg`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <span className="discovery-card-title">{candidate.title}</span>
                {candidate.categories?.length ? <div className="reason-tags">{candidate.categories.map(category => <span key={category}>{category}</span>)}</div> : <div className="reason-tags"><span>Unclassified</span></div>}
                <small>{candidate.channel_name || 'Channel not identified'} · {candidate.published_at ? `Published ${new Date(candidate.published_at).toLocaleDateString()}` : 'Publication date unavailable'} · {candidate.technical_review?.technical_pass ? 'Technical checks passed · manual review required' : candidate.technical_review?.checked_at ? 'Technical checks failed · not playable' : 'Technical checks pending'}</small>
                {candidate.technical_review?.checked_at && <small>Last technical check: {new Date(candidate.technical_review.checked_at).toLocaleString()}</small>}
                {candidate.category_source && <small>Suggested categories: {candidate.category_source} · not independently verified</small>}
                {candidate.technical_review?.technical_pass && (
                  <div className="candidate-review-note">
                    <strong>Still requires human review</strong>
                    <span>Confirm the exact episode and title, India rights, embedding permission, and audience suitability with reliable evidence.</span>
                  </div>
                )}
                {candidate.technical_review?.checked_at && candidate.technical_review?.technical_pass !== true && (
                  <div className="candidate-review-note failed">
                    <strong>Checks to investigate</strong>
                    <span>{Object.entries(candidate.technical_review.checks ?? {}).filter(([, passed]) => passed !== true).map(([name]) => name.replaceAll('_', ' ')).join(' · ') || 'YouTube did not return a complete technical result.'}</span>
                  </div>
                )}
              </a>
            ))}
            {visibleCandidates.length === 0 && <div className="empty-state">No uploads match your search and category filters. Try another title or clear the search.</div>}
            </div>
            {visibleCandidates.length > discoveryLimit && (
              <button className="secondary-button" onClick={() => setDiscoveryLimit(limit => limit + 120)}>
                Show more uploads ({visibleCandidates.length - discoveryLimit} more)
              </button>
            )}
          </>
        )}
      </details>)}
    </section>
  )
}
