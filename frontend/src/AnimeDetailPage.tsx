import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bookmark, CalendarDays, Clapperboard, ExternalLink, MoreVertical, Play, Plus, RotateCcw, Share2, Star, Tv } from 'lucide-react'
import { API_ROOT, apiFetch } from './config'

interface Anime {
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
  cover_image?: string | null
  banner_image?: string | null
  metadata_source: string
  source_id: string
  source_url: string
  streaming_episodes?: Array<{ url: string; site?: string; title?: string }>
}

interface CanonicalEpisode {
  id: string
  anime_id: string
  season_id?: string | null
  title: string
  episode_number: number
  synopsis?: string
  duration_seconds?: number | null
  thumbnail_url?: string | null
  air_date?: string | null
  episode_type?: string
}

interface CanonicalSeason {
  id: string
  anime_id: string
  title: string
  season_number?: number | null
  order_index: number
  kind?: string
}

interface CanonicalAnime {
  id: string
  title: string
  alternative_titles?: string[]
  external_ids?: Record<string, string>
}

interface ProviderOffer {
  episode_id?: string | null
  provider: string
  official_url: string
  embed_url?: string | null
  audio_languages?: string[]
  subtitle_languages?: string[]
}

interface EpisodeGuide {
  seasons: CanonicalSeason[]
  episodes: CanonicalEpisode[]
  offers: ProviderOffer[]
  matchedTitle: string
}

interface FranchiseRelation {
  id: string
  source_id: string
  title: string
  alternative_titles?: string[]
  relation_type: string
  format?: string | null
  release_year?: number | null
  score?: number | null
  cover_image?: string | null
  metadata_source: string
  source_url: string
  rights_status: string
}

interface Props {
  anime: Anime
  saved: boolean
  onToggleSaved: () => void
  onClose: () => void
  onFindEpisodes: (episodeId?: string) => void
  onOpenRelated: (anime: Anime) => void
  onSelectGenre?: (genre: string) => void
}

function normalizeTitle(value: string) {
    return value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function AnimeDetailPage({ anime, saved, onToggleSaved, onClose, onFindEpisodes, onOpenRelated, onSelectGenre }: Props) {
  const [guide, setGuide] = useState<EpisodeGuide | null>(null)
  const [franchise, setFranchise] = useState<FranchiseRelation[]>([])
  const [franchiseStatus, setFranchiseStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>(
    () => (/^\d+$/.test(anime.source_id) ? 'loading' : 'empty')
  )
  const [guideStatus, setGuideStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const [showDetails, setShowDetails] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [epMenuId, setEpMenuId] = useState<string | null>(null)
  const [seasonMenuId, setSeasonMenuId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [sortNewestFirst, setSortNewestFirst] = useState(false)
  const [episodeFilter, setEpisodeFilter] = useState<'all' | 'unwatched' | 'inprogress'>('all')
  const [filterOpenId, setFilterOpenId] = useState<string | null>(null)
  const [epAudioFilter, setEpAudioFilter] = useState('all')
  const [epSubFilter, setEpSubFilter] = useState('all')
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({})
  const [collapsedSeasons, setCollapsedSeasons] = useState<Record<string, boolean>>({})
  const [userRating, setUserRating] = useState<number>(() => {
    try {
      const value = Number(localStorage.getItem(`vyuk-rating-${anime.source_id}`) ?? 0)
      return Number.isInteger(value) && value >= 0 && value <= 5 ? value : 0
    } catch { return 0 }
  })
  const [progress, setProgress] = useState<Record<string, { seconds: number; duration: number; updatedAt?: number }>>(() => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('vyuk-watch-progress') ?? '{}')
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, { seconds: number; duration: number; updatedAt?: number }> : {}
    } catch { return {} }
  })
  const genres = anime.genres ?? anime.categories ?? []
  const facts = [
    { label: 'Release year', value: anime.release_year ? String(anime.release_year) : 'Not listed', icon: CalendarDays },
    { label: 'Format', value: anime.format ?? 'Not listed', icon: Clapperboard },
    { label: 'Episodes', value: anime.episodes == null ? 'Not listed' : String(anime.episodes), icon: Tv },
    { label: 'Status', value: anime.status?.replaceAll('_', ' ') ?? 'Not listed', icon: Play },
  ]

  useEffect(() => {
    const controller = new AbortController()
    if (!/^\d+$/.test(anime.source_id)) {
      return () => controller.abort()
    }
    apiFetch(`${API_ROOT}/discovery/anime/${encodeURIComponent(anime.source_id)}/relations`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Franchise metadata unavailable')
        return response.json()
      })
      .then(data => {
        if (controller.signal.aborted) return
        const items = Array.isArray(data.related) ? data.related.filter((item: FranchiseRelation) =>
          item && typeof item.id === 'string' && typeof item.source_id === 'string' &&
          typeof item.title === 'string' && typeof item.relation_type === 'string'
        ) : []
        setFranchise(items)
        setFranchiseStatus(items.length ? 'ready' : 'empty')
      })
      .catch(() => {
        if (!controller.signal.aborted) setFranchiseStatus('error')
      })
    return () => controller.abort()
  }, [anime.source_id])

  useEffect(() => {
    const controller = new AbortController()
    apiFetch(`${API_ROOT}/canonical/watch?region=IN`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Verified episode catalogue unavailable')
        return response.json()
      })
      .then(data => {
        if (controller.signal.aborted) return
        const requestedTitles = new Set([anime.title, ...(anime.alternative_titles ?? [])].map(normalizeTitle).filter(Boolean))
        const matches = (Array.isArray(data.anime) ? data.anime : []).filter((item: CanonicalAnime) =>
          [item.title, ...(item.alternative_titles ?? [])].some(title => requestedTitles.has(normalizeTitle(title))) ||
          item.external_ids?.anilist === anime.source_id
        )
        // Fail closed: ambiguous title matches must never mix two different series.
        if (matches.length !== 1) {
          setGuide(null)
          setGuideStatus('empty')
          return
        }
        const canonicalId = matches[0].id
        const seasons = (Array.isArray(data.seasons) ? data.seasons : [])
          .filter((season: CanonicalSeason) => season.anime_id === canonicalId)
          .sort((a: CanonicalSeason, b: CanonicalSeason) => a.order_index - b.order_index)
        const episodes = (Array.isArray(data.episodes) ? data.episodes : [])
          .filter((episode: CanonicalEpisode) => episode.anime_id === canonicalId)
          .sort((a: CanonicalEpisode, b: CanonicalEpisode) => {
            const seasonA = seasons.findIndex((season: CanonicalSeason) => season.id === a.season_id)
            const seasonB = seasons.findIndex((season: CanonicalSeason) => season.id === b.season_id)
            return seasonA - seasonB || a.episode_number - b.episode_number
          })
        const offers = (Array.isArray(data.provider_offers) ? data.provider_offers : [])
          .filter((offer: ProviderOffer) => episodes.some((episode: CanonicalEpisode) => episode.id === offer.episode_id))
        setGuide({ seasons, episodes, offers, matchedTitle: matches[0].title })
        setGuideStatus(episodes.length ? 'ready' : 'empty')
      })
      .catch(() => {
        if (!controller.signal.aborted) setGuideStatus('error')
      })
    return () => controller.abort()
  }, [anime.id, anime.title, anime.source_id, anime.alternative_titles])

  const offerByEpisode = useMemo(() => {
    const map = new Map<string, ProviderOffer>()
    for (const offer of guide?.offers ?? []) {
      if (offer.episode_id) map.set(offer.episode_id, offer)
    }
    return map
  }, [guide])

  function playEpisode(episodeId: string) {
    onFindEpisodes(episodeId)
  }

  const LANGUAGE_LABELS: Record<string, string> = {
    en: 'English', hi: 'Hindi', ja: 'Japanese', ko: 'Korean', zh: 'Chinese',
    es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', ar: 'Arabic',
    it: 'Italian', ru: 'Russian', ta: 'Tamil', te: 'Telugu', id: 'Indonesian', th: 'Thai', vi: 'Vietnamese',
  }
  const languageLabel = (code: string) => LANGUAGE_LABELS[code] ?? code.toUpperCase()
  const guideAudio = [...new Set((guide?.offers ?? []).flatMap(offer => offer.audio_languages ?? []))]
  const guideSubtitles = [...new Set((guide?.offers ?? []).flatMap(offer => offer.subtitle_languages ?? []))]

  function progressState(episode: CanonicalEpisode): { state: 'watched' | 'progress' | 'none'; percent: number } {
    const saved = progress[episode.id]
    if (!saved || saved.duration <= 0) return { state: 'none', percent: 0 }
    const percent = Math.min(100, Math.max(0, (saved.seconds / saved.duration) * 100))
    if (percent >= 95) return { state: 'watched', percent }
    if (percent > 0 && saved.seconds > 10) return { state: 'progress', percent }
    return { state: 'none', percent }
  }

  const nextTarget = (() => {
    if (!guide?.episodes.length) return null
    const inProgress = guide.episodes
      .filter(episode => progressState(episode).state === 'progress')
      .sort((a, b) => (progress[b.id]?.updatedAt ?? 0) - (progress[a.id]?.updatedAt ?? 0))[0]
    if (inProgress) return { episode: inProgress, label: `Continue Watching E${inProgress.episode_number}` }
    const firstUnwatched = guide.episodes.find(episode => progressState(episode).state !== 'watched')
    if (!firstUnwatched) return { episode: guide.episodes[0], label: `Watch E${guide.episodes[0].episode_number}` }
    const anyWatched = guide.episodes.some(episode => progressState(episode).state === 'watched')
    return { episode: firstUnwatched, label: anyWatched ? `Up Next E${firstUnwatched.episode_number}` : `Play E${firstUnwatched.episode_number}` }
  })()

  function markEpisodeList(list: CanonicalEpisode[], watched: boolean, updatedAt: number) {
    const next = { ...progress }
    for (const episode of list) {
      if (watched) {
        const duration = episode.duration_seconds && episode.duration_seconds > 0 ? episode.duration_seconds : 60
        next[episode.id] = { seconds: duration, duration, updatedAt }
      } else {
        delete next[episode.id]
      }
    }
    setProgress(next)
    try { localStorage.setItem('vyuk-watch-progress', JSON.stringify(next)) } catch { /* storage unavailable */ }
    window.dispatchEvent(new CustomEvent('vyuk-library-imported'))
    setMoreOpen(false)
    setEpMenuId(null)
    setSeasonMenuId(null)
  }

  function markSeriesWatched(watched: boolean, updatedAt: number) {
    if (!guide) return
    markEpisodeList(guide.episodes, watched, updatedAt)
  }

  function markSingleEpisode(episode: CanonicalEpisode, watched: boolean, updatedAt: number) {
    markEpisodeList([episode], watched, updatedAt)
  }

  function copyEpisodeLink(episodeId: string) {
    const text = `${window.location.href.split('#')[0]}#/watch/${episodeId}`
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
    setEpMenuId(null)
  }

  function copyShareLink() {
    const text = `${window.location.href.split('#')[0]}#/anime/${anime.source_id} — Watching ${anime.title} on VyukAnimeTube`
    try { void navigator.clipboard?.writeText(text) } catch { /* clipboard unavailable */ }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  function cleanEpisodeTitle(title: string) {
    return title
      .replace(/^(\[[^\]]*\]\s*)+/, '')
      .replace(/\s*\|\s*[^|]*$/, '')
      .replace(/\s*【[^】]*】\s*$/, '')
      .trim() || title
  }

  function formatCount(value: number) {
    if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}K`
    return String(value)
  }

  function renderEpisodeCard(episode: CanonicalEpisode) {
    const offer = offerByEpisode.get(episode.id)
    const { state, percent } = progressState(episode)
    const savedProgress = progress[episode.id]
    const minutesLeft = savedProgress && savedProgress.duration > 0
      ? Math.max(0, Math.ceil((savedProgress.duration - savedProgress.seconds) / 60))
      : null
    const inner = (
      <>
        <span className="episode-card-art">
          {episode.thumbnail_url
            ? <img src={episode.thumbnail_url} alt="" loading="lazy" />
            : <span className="episode-card-number">{episode.episode_number}</span>}
          <span className="episode-play-circle">{state === 'watched' ? <RotateCcw size={20} /> : <Play size={20} fill="currentColor" />}</span>
          {episode.duration_seconds ? <span className="episode-duration-badge">{Math.round(episode.duration_seconds / 60)}m</span> : null}
          {state === 'watched' && <span className="episode-watched-badge">Watched</span>}
          {state === 'progress' && minutesLeft !== null && <span className="episode-left-badge">{minutesLeft}m left</span>}
          {state === 'progress' && <span className="episode-progress-bar"><span style={{ width: `${percent}%` }} /></span>}
        </span>
        <span className="episode-card-copy">
          <small>{anime.title.toUpperCase()}</small>
          <strong>E{episode.episode_number} – {cleanEpisodeTitle(episode.title)}</strong>
          <span className="episode-card-badges">
            {(offer?.audio_languages ?? []).map(language => <span className="lang-badge" key={`a-${language}`}>{language.toUpperCase()} audio</span>)}
            {(offer?.subtitle_languages ?? []).map(language => <span className="lang-badge" key={`s-${language}`}>{language.toUpperCase()} CC</span>)}
          </span>
          {episode.synopsis && <p>{episode.synopsis}</p>}
        </span>
      </>
    )
    if (offer?.embed_url) {
      return <button className="episode-card" key={episode.id} onClick={() => playEpisode(episode.id)}>{inner}</button>
    }
    if (offer?.official_url) {
      return <a className="episode-card" key={episode.id} href={offer.official_url} target="_blank" rel="noreferrer">{inner}</a>
    }
    return <article className="episode-card unavailable" key={episode.id}>{inner}</article>
  }

  return (
    <div className="anime-detail-page" role="dialog" aria-modal="true" aria-label={anime.title + ' anime details'}>
      <div className="detail-page-topbar">
        <button className="detail-back-button" onClick={onClose}><ArrowLeft size={17} /> Back to browse</button>
        <span className="detail-brand">VYUK<span>ANIME</span>TUBE</span>
      </div>

      <div className="detail-hero">
        {anime.banner_image && <img className="detail-hero-art" src={anime.banner_image} alt="" />}
        <div className="detail-hero-shade" />
        <button className="detail-more-button" onClick={() => setMoreOpen(value => !value)} aria-haspopup="menu" aria-expanded={moreOpen}>⋮ MORE</button>
        {moreOpen && (
          <div className="detail-more-menu" role="menu">
            <button role="menuitem" onClick={() => markSeriesWatched(true, Date.now())}>Mark Series as Watched</button>
            <button role="menuitem" onClick={() => markSeriesWatched(false, Date.now())}>Mark Series as Unwatched</button>
          </div>
        )}
        <div className="detail-hero-content">
          <h1>{anime.title}</h1>
          <p className="detail-hero-meta">
            <span>{[anime.is_adult ? '18+' : anime.age_rating, anime.release_year, anime.format, anime.episodes ? `${anime.episodes} episodes` : null].filter(Boolean).join('  ·  ')}</span>
            {genres.map(genre => onSelectGenre ? <span key={genre}> · <button type="button" className="genre-meta-link" onClick={() => onSelectGenre(genre)}>{genre}</button></span> : <span key={genre}> · {genre}</span>)}
          </p>
          <div className="detail-score" role="radiogroup" aria-label="Rate this anime">
            {[0, 1, 2, 3, 4].map(index => (
              <button
                key={index}
                type="button"
                role="radio"
                aria-checked={userRating === index + 1}
                aria-label={`Rate this ${index + 1} stars`}
                className={`detail-star-button${userRating ? '' : ' average'}`}
                onClick={() => {
                  const next = userRating === index + 1 ? 0 : index + 1
                  setUserRating(next)
                  try { localStorage.setItem(`vyuk-rating-${anime.source_id}`, String(next)) } catch { /* storage unavailable */ }
                }}
              >
                <Star size={16} fill={index < (userRating || Math.round((anime.score ?? 0) / 2)) ? 'currentColor' : 'none'} />
              </button>
            ))}
            <span>
              {anime.score != null ? `Average Rating: ${(anime.score / 2).toFixed(1)}` : ''}
              {anime.popularity ? ` (${formatCount(anime.popularity)} on AniList lists)` : ''}
              {userRating ? ` · Your rating ${userRating}/5` : ''}
            </span>
          </div>
          <div className="detail-hero-actions">
            {nextTarget ? (
              <button className="primary-button" onClick={() => playEpisode(nextTarget.episode.id)}><Play size={15} fill="currentColor" /> {nextTarget.label}</button>
            ) : (
              <button className="primary-button" onClick={() => onFindEpisodes()}><Play size={15} fill="currentColor" /> Browse episodes</button>
            )}
            <button className="detail-bookmark-button" onClick={onToggleSaved} aria-label={saved ? 'Remove from My List' : 'Add to My List'} aria-pressed={saved}>
              <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
            </button>
            <button className="secondary-button" onClick={copyShareLink}><Share2 size={14} /> {copied ? 'Link Copied' : 'Share'}</button>
          </div>
          <div className="detail-hero-bottom">
            <p className={showDetails ? 'detail-hero-synopsis expanded' : 'detail-hero-synopsis'}>{anime.description || 'A synopsis has not been supplied by the metadata provider yet.'}</p>
              <div className="detail-hero-side">
                <p><strong>Audio:</strong> {guideAudio.length ? guideAudio.map(languageLabel).join(', ') : 'No verified audio tracks yet'}</p>
                <p><strong>Subtitles:</strong> {guideSubtitles.length ? guideSubtitles.map(languageLabel).join(', ') : 'No verified subtitle tracks yet'}</p>
                {anime.is_adult && <p><strong>Content Advisory:</strong> Adult-rated title — episode suitability is checked per episode.</p>}
                {genres.length > 0 && <p><strong>Genres:</strong> {genres.join(', ')}</p>}
                <p><strong>Metadata:</strong> {anime.metadata_source}</p>
              </div>
          </div>
          <button className="detail-toggle" onClick={() => setShowDetails(value => !value)}>{showDetails ? 'FEWER DETAILS' : 'MORE DETAILS'}</button>
        </div>
      </div>

      <div className="detail-page-body">
        <section className="detail-overview">
          <div className="detail-section-heading"><span>OVERVIEW</span><h2>About this anime</h2></div>
          {genres.length > 0 && <div className="detail-genres">{genres.map(genre => onSelectGenre ? <button key={genre} type="button" className="genre-link" onClick={() => onSelectGenre(genre)}>{genre}</button> : <span key={genre}>{genre}</span>)}</div>}
          <div className="detail-facts">
            {facts.map(({ label, value, icon: Icon }) => (
              <div className="detail-fact" key={label}><Icon size={16} /><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
        </section>

        <section className="detail-episodes">
          <div className="detail-section-heading"><span>VERIFIED EPISODE GUIDE · INDIA</span><h2>Seasons & episodes</h2></div>
          {guideStatus === 'loading' && <div className="episode-guide-card"><div className="episode-guide-copy"><strong>Loading verified episode records…</strong><p>Checking the approved catalogue for this exact anime.</p></div></div>}
          {guideStatus === 'error' && <div className="episode-guide-card"><div className="episode-guide-copy"><strong>Episode guide temporarily unavailable</strong><p>The approved watch catalogue could not be reached. Please try again later.</p></div></div>}
          {guideStatus === 'empty' && <div className="episode-guide-card"><div className="episode-guide-icon"><Clapperboard size={22} /></div><div className="episode-guide-copy"><strong>No verified episode records matched this title yet</strong><p>We will not guess season or episode titles from the metadata episode count. This anime remains discoverable, but no matching approved episode guide is available.</p></div></div>}
          {guideStatus === 'ready' && guide && (
            <div className="verified-episode-guide">
              {(() => {
                const groups = guide.seasons.length
                  ? guide.seasons.map(season => ({ season, episodes: guide.episodes.filter(episode => episode.season_id === season.id) })).filter(group => group.episodes.length)
                  : [{ season: { id: 'all-episodes', anime_id: '', title: 'Episodes', season_number: null, order_index: 1 }, episodes: guide.episodes }]
                return groups.map((group, groupIndex) => {
                  const offerRank = (episode: CanonicalEpisode) => {
                    const languages = offerByEpisode.get(episode.id)?.audio_languages ?? []
                    if (languages.includes('ja')) return 0
                    if (languages.includes('en')) return 1
                    if (languages.includes('hi')) return 2
                    return 3
                  }
                  const collapsedByNumber = new Map<number, CanonicalEpisode>()
                  for (const episode of [...group.episodes].sort((a, b) => offerRank(a) - offerRank(b))) {
                    if (!collapsedByNumber.has(episode.episode_number)) collapsedByNumber.set(episode.episode_number, episode)
                  }
                  const collapsedEpisodes = [...collapsedByNumber.values()].sort((a, b) => a.episode_number - b.episode_number)
                  const filtered = collapsedEpisodes.filter(episode => {
                    const offer = offerByEpisode.get(episode.id)
                    const watchedOk = episodeFilter === 'all' ? true : episodeFilter === 'unwatched' ? progressState(episode).state !== 'watched' : progressState(episode).state === 'progress'
                    const audioOk = epAudioFilter === 'all' || (offer?.audio_languages ?? []).includes(epAudioFilter)
                    const subOk = epSubFilter === 'all' || (offer?.subtitle_languages ?? []).includes(epSubFilter)
                    return watchedOk && audioOk && subOk
                  })
                  const sorted = sortNewestFirst ? [...filtered].reverse() : filtered
                  const visibleCount = visibleCounts[group.season.id] ?? 12
                  const visible = sorted.slice(0, visibleCount)
                  const collapsed = !!collapsedSeasons[group.season.id]
                  return (
                    <section className="verified-season" id={`detail-season-${groupIndex}`} key={group.season.id}>
                      <div className="verified-season-heading">
                        <button className="season-toggle-button" onClick={() => setCollapsedSeasons(prev => ({ ...prev, [group.season.id]: !prev[group.season.id] }))} aria-expanded={!collapsed}>
                          <span className="season-toggle-arrow">{collapsed ? '›' : '⌄'}</span> {group.season.title}
                        </button>
                        <span>{collapsedEpisodes.length} episodes</span>
                        <div className="season-controls">
                          <button className="season-control-button" onClick={() => setSortNewestFirst(value => !value)}>{sortNewestFirst ? 'NEWEST' : 'OLDEST'}</button>
                          <div className="season-options-wrap">
                            <button className="season-control-button" aria-haspopup="menu" aria-expanded={filterOpenId === group.season.id} onClick={() => setFilterOpenId(current => current === group.season.id ? null : group.season.id)}>FILTER</button>
                            {filterOpenId === group.season.id && (
                              <div className="episode-menu season-options-menu filter-panel" role="menu" aria-label="Filter episodes">
                                <label>Audio
                                  <select value={epAudioFilter} onChange={event => setEpAudioFilter(event.target.value)}>
                                    <option value="all">All audio</option>
                                    {guideAudio.map(lang => <option key={lang} value={lang}>{languageLabel(lang)}</option>)}
                                  </select>
                                </label>
                                <label>Subtitles
                                  <select value={epSubFilter} onChange={event => setEpSubFilter(event.target.value)}>
                                    <option value="all">All subtitles</option>
                                    {guideSubtitles.map(lang => <option key={lang} value={lang}>{languageLabel(lang)}</option>)}
                                  </select>
                                </label>
                                <label>Watch state
                                  <select value={episodeFilter} onChange={event => setEpisodeFilter(event.target.value as 'all' | 'unwatched' | 'inprogress')}>
                                    <option value="all">All</option>
                                    <option value="unwatched">Unwatched</option>
                                    <option value="inprogress">In progress</option>
                                  </select>
                                </label>
                              </div>
                            )}
                          </div>
                          <div className="season-options-wrap">
                            <button className="season-control-button" aria-haspopup="menu" aria-expanded={seasonMenuId === group.season.id} onClick={() => setSeasonMenuId(current => current === group.season.id ? null : group.season.id)}>⋮ OPTIONS</button>
                            {seasonMenuId === group.season.id && (
                              <div className="episode-menu season-options-menu" role="menu">
                                <button role="menuitem" onClick={() => markEpisodeList(collapsedEpisodes, true, Date.now())}>Mark season watched</button>
                                <button role="menuitem" onClick={() => markEpisodeList(collapsedEpisodes, false, Date.now())}>Mark season unwatched</button>
                                <button role="menuitem" onClick={() => markSeriesWatched(true, Date.now())}>Mark series watched</button>
                                <button role="menuitem" onClick={() => markSeriesWatched(false, Date.now())}>Mark series unwatched</button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      {!collapsed && (
                        <>
                          <div className="episode-card-grid">{visible.map(episode => (
                            <div className="episode-card-wrap" key={episode.id}>
                              {renderEpisodeCard(episode)}
                              <button className="episode-kebab" aria-label={`Episode ${episode.episode_number} options`} aria-expanded={epMenuId === episode.id} onClick={() => setEpMenuId(current => current === episode.id ? null : episode.id)}><MoreVertical size={16} /></button>
                              {epMenuId === episode.id && (
                                <div className="episode-menu" role="menu">
                                  <button role="menuitem" onClick={() => markSingleEpisode(episode, true, Date.now())}>Mark watched</button>
                                  <button role="menuitem" onClick={() => markSingleEpisode(episode, false, Date.now())}>Mark unwatched</button>
                                  <button role="menuitem" onClick={() => copyEpisodeLink(episode.id)}>Copy link</button>
                                </div>
                              )}
                            </div>
                          ))}</div>
                          {visible.length < sorted.length && (
                            <button className="show-more-button" onClick={() => setVisibleCounts(prev => ({ ...prev, [group.season.id]: visibleCount + 12 }))}>Show More</button>
                          )}
                          <div className="season-nav-row">
                            <button disabled={groupIndex === 0} onClick={() => document.getElementById(`detail-season-${groupIndex - 1}`)?.scrollIntoView({ behavior: 'smooth' })}>‹ PREVIOUS SEASON</button>
                            <button disabled={groupIndex === groups.length - 1} onClick={() => document.getElementById(`detail-season-${groupIndex + 1}`)?.scrollIntoView({ behavior: 'smooth' })}>NEXT SEASON ›</button>
                          </div>
                        </>
                      )}
                    </section>
                  )
                })
              })()}
            </div>
          )}
          <div className="episode-availability-note">
            <strong>Playback and safety checks</strong>
            <p>Play buttons appear only for episodes with approved rights, India availability, audience suitability and embedding permission. Episode descriptions and artwork are shown only when supplied by reviewed records.</p>
            <button className="secondary-button" onClick={() => onFindEpisodes()}>Open full watch library <ExternalLink size={13} /></button>
          </div>
        </section>

        {anime.streaming_episodes && anime.streaming_episodes.length > 0 && (
          <section className="detail-streaming">
            <div className="detail-section-heading"><span>WATCH OFFICIALLY</span><h2>Official sources</h2></div>
            <div className="streaming-links">
              {anime.streaming_episodes.slice(0, 6).map((episode, index) => (
                <a key={`${episode.url}-${index}`} href={episode.url} target="_blank" rel="noreferrer" className="streaming-link">
                  <strong>{episode.title || 'Watch episode'}</strong>
                  <small>{episode.site || 'Official source'} ↗</small>
                </a>
              ))}
            </div>
            <p className="franchise-disclaimer">These official links come from AniList metadata. Availability depends on the provider and your region.</p>
          </section>
        )}

        <section className="detail-franchise">
          <div className="detail-section-heading"><span>RELATED SERIES</span><h2>More Like This</h2></div>
          {franchiseStatus === 'loading' && <p className="franchise-note">Finding officially recorded prequels, sequels and spin-offs…</p>}
          {franchiseStatus === 'error' && <p className="franchise-note">Franchise connections are temporarily unavailable.</p>}
          {franchiseStatus === 'empty' && <p className="franchise-note">No related anime connections are recorded for this title yet.</p>}
          {franchiseStatus === 'ready' && (
            <div className="franchise-grid">
              {franchise.map(item => (
                <button className="franchise-card" key={item.id} onClick={() => onOpenRelated({
                  id: item.id, title: item.title, alternative_titles: item.alternative_titles,
                  format: item.format, release_year: item.release_year, cover_image: item.cover_image,
                  metadata_source: item.metadata_source, source_id: item.source_id, source_url: item.source_url,
                })}>
                  {item.cover_image ? <img src={item.cover_image} alt="" loading="lazy" /> : <span className="franchise-card-placeholder"><Clapperboard size={22} /></span>}
                  <span className="franchise-card-copy"><small>{item.relation_type.replaceAll('_', ' ')}</small><strong>{item.title}</strong><em>{[item.format, item.release_year, item.score != null ? `${item.score}/10` : null].filter(Boolean).join(' · ') || 'Anime'}</em></span>
                  <span className="franchise-overlay"><strong>{item.title}</strong><small>{[item.format, item.release_year, item.score != null ? `${item.score}/10 AniList` : null].filter(Boolean).join(' · ')}</small><span className="franchise-overlay-icons"><Play size={17} fill="currentColor" /><Bookmark size={16} /><Plus size={17} /></span></span>
                  <span className="franchise-card-arrow">›</span>
                </button>
              ))}
            </div>
          )}
          <p className="franchise-disclaimer">Connections come from AniList relationship records. They describe metadata relationships, not streaming availability or viewing order.</p>
        </section>

        <div className="detail-source-row">
          <span>Metadata provided by {anime.metadata_source}</span>
          <a href={anime.source_url} target="_blank" rel="noreferrer">View original record <ExternalLink size={13} /></a>
        </div>
      </div>
    </div>
  )
}

export default AnimeDetailPage
