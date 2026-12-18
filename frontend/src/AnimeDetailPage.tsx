import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bookmark, CalendarDays, Clapperboard, ExternalLink, Play, Tv } from 'lucide-react'
import { API_ROOT } from './config'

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
  cover_image?: string | null
  banner_image?: string | null
  metadata_source: string
  source_id: string
  source_url: string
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
  onFindEpisodes: () => void
  onOpenRelated: (anime: Anime) => void
}

function normalizeTitle(value: string) {
    return value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function AnimeDetailPage({ anime, saved, onToggleSaved, onClose, onFindEpisodes, onOpenRelated }: Props) {
  const [guide, setGuide] = useState<EpisodeGuide | null>(null)
  const [franchise, setFranchise] = useState<FranchiseRelation[]>([])
  const [franchiseStatus, setFranchiseStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const [guideStatus, setGuideStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const genres = anime.genres ?? anime.categories ?? []
  const facts = [
    { label: 'Release year', value: anime.release_year ? String(anime.release_year) : 'Not listed', icon: CalendarDays },
    { label: 'Format', value: anime.format ?? 'Not listed', icon: Clapperboard },
    { label: 'Episodes', value: anime.episodes == null ? 'Not listed' : String(anime.episodes), icon: Tv },
    { label: 'Status', value: anime.status?.replaceAll('_', ' ') ?? 'Not listed', icon: Play },
  ]

  useEffect(() => {
    const controller = new AbortController()
    setFranchise([])
    setFranchiseStatus('loading')
    if (!/^\\d+$/.test(anime.source_id)) {
      setFranchiseStatus('empty')
      return () => controller.abort()
    }
    fetch(`${API_ROOT}/discovery/anime/${encodeURIComponent(anime.source_id)}/relations`, { signal: controller.signal })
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
    setGuideStatus('loading')
    fetch(`${API_ROOT}/canonical/watch?region=IN`, { signal: controller.signal })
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
    window.dispatchEvent(new CustomEvent('vyuk-play-episode', { detail: { episodeId } }))
    onFindEpisodes()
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
        <div className="detail-hero-content">
          <span className="detail-eyebrow">ANIME DETAILS · {anime.metadata_source.toUpperCase()}</span>
          <h1>{anime.title}</h1>
          {anime.alternative_titles?.length ? <p className="detail-alternative-titles">{anime.alternative_titles.join(' · ')}</p> : null}
          <div className="detail-hero-actions">
            <button className="primary-button" onClick={onFindEpisodes}><Play size={15} fill="currentColor" /> Browse episodes</button>
            <button className="secondary-button" onClick={onToggleSaved}><Bookmark size={15} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'In My List' : 'Add to My List'}</button>
          </div>
        </div>
        {anime.cover_image && <img className="detail-hero-poster" src={anime.cover_image} alt={anime.title + ' poster'} />}
      </div>

      <div className="detail-page-body">
        <section className="detail-overview">
          <div className="detail-section-heading"><span>OVERVIEW</span><h2>About this anime</h2></div>
          <p className="detail-synopsis">{anime.description || 'A synopsis has not been supplied by the metadata provider yet.'}</p>
          {genres.length > 0 && <div className="detail-genres">{genres.map(genre => <span key={genre}>{genre}</span>)}</div>}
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
              <div className="verified-guide-summary"><strong>{guide.episodes.length} approved episode records</strong><span>Matched canonical series: {guide.matchedTitle}</span></div>
              {guide.seasons.length ? guide.seasons.map(season => {
                const seasonEpisodes = guide.episodes.filter(episode => episode.season_id === season.id)
                if (!seasonEpisodes.length) return null
                return (
                  <section className="verified-season" key={season.id}>
                    <div className="verified-season-heading"><h3>{season.title}</h3><span>{seasonEpisodes.length} episodes</span></div>
                    <div className="verified-episode-list">
                      {seasonEpisodes.map(episode => {
                        const offer = offerByEpisode.get(episode.id)
                        return (
                          <article className="verified-episode-row" key={episode.id}>
                            {episode.thumbnail_url ? <img className="verified-episode-thumb" src={episode.thumbnail_url} alt="" loading="lazy" /> : <div className="verified-episode-number">{String(episode.episode_number).padStart(2, '0')}</div>}
                            <div className="verified-episode-copy">
                              <strong>{episode.title}</strong>
                              <span>{episode.episode_type === 'special' ? 'Special' : 'Episode'} {episode.episode_number}{episode.air_date ? ` · ${episode.air_date}` : ''}{episode.duration_seconds ? ` · ${Math.round(episode.duration_seconds / 60)} min` : ''}</span>
                              {episode.synopsis && <p>{episode.synopsis}</p>}
                            </div>
                            {offer?.embed_url
                              ? <button className="verified-play-button" onClick={() => playEpisode(episode.id)}><Play size={13} fill="currentColor" /> Play</button>
                              : offer?.official_url ? <a className="verified-provider-link" href={offer.official_url} target="_blank" rel="noreferrer">Open provider <ExternalLink size={11} /></a> : <span className="verified-unavailable">Not available in India</span>}
                          </article>
                        )
                      })}
                    </div>
                  </section>
                )
              }) : (
                <section className="verified-season">
                  <div className="verified-season-heading"><h3>Episodes</h3><span>{guide.episodes.length} episodes</span></div>
                  <div className="verified-episode-list">
                    {guide.episodes.map(episode => {
                      const offer = offerByEpisode.get(episode.id)
                      return <article className="verified-episode-row" key={episode.id}>
                        {episode.thumbnail_url ? <img className="verified-episode-thumb" src={episode.thumbnail_url} alt="" loading="lazy" /> : <div className="verified-episode-number">{String(episode.episode_number).padStart(2, '0')}</div>}
                        <div className="verified-episode-copy"><strong>{episode.title}</strong><span>Episode {episode.episode_number}</span>{episode.synopsis && <p>{episode.synopsis}</p>}</div>
                        {offer?.embed_url ? <button className="verified-play-button" onClick={() => playEpisode(episode.id)}><Play size={13} fill="currentColor" /> Play</button> : offer?.official_url ? <a className="verified-provider-link" href={offer.official_url} target="_blank" rel="noreferrer">Open provider <ExternalLink size={11} /></a> : <span className="verified-unavailable">Not available in India</span>}
                      </article>
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
          <div className="episode-availability-note">
            <strong>Playback and safety checks</strong>
            <p>Play buttons appear only for episodes with approved rights, India availability, audience suitability and embedding permission. Episode descriptions and artwork are shown only when supplied by reviewed records.</p>
            <button className="secondary-button" onClick={onFindEpisodes}>Open full watch library <ExternalLink size={13} /></button>
          </div>
        </section>

        <section className="detail-franchise">
          <div className="detail-section-heading"><span>ANILIST RELATION GRAPH</span><h2>Explore this universe</h2></div>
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
                  <span className="franchise-card-copy"><small>{item.relation_type.replaceAll('_', ' ')}</small><strong>{item.title}</strong><em>{[item.format, item.release_year].filter(Boolean).join(' · ') || 'Anime'}</em></span>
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
