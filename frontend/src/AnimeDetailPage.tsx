import { ArrowLeft, Bookmark, CalendarDays, Clapperboard, ExternalLink, Play, Tv } from 'lucide-react'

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

interface Props {
  anime: Anime
  saved: boolean
  onToggleSaved: () => void
  onClose: () => void
  onFindEpisodes: () => void
}

function AnimeDetailPage({ anime, saved, onToggleSaved, onClose, onFindEpisodes }: Props) {
  const genres = anime.genres ?? anime.categories ?? []
  const facts = [
    { label: 'Release year', value: anime.release_year ? String(anime.release_year) : 'Not listed', icon: CalendarDays },
    { label: 'Format', value: anime.format ?? 'Not listed', icon: Clapperboard },
    { label: 'Episodes', value: anime.episodes == null ? 'Not listed' : String(anime.episodes), icon: Tv },
    { label: 'Status', value: anime.status?.replaceAll('_', ' ') ?? 'Not listed', icon: Play },
  ]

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
            <button className="primary-button" onClick={onFindEpisodes}><Play size={15} fill="currentColor" /> Find episodes</button>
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
          <div className="detail-section-heading"><span>EPISODE GUIDE</span><h2>Seasons & episodes</h2></div>
          <div className="episode-guide-card">
            <div className="episode-guide-icon"><Clapperboard size={22} /></div>
            <div className="episode-guide-copy">
              <strong>{anime.episodes == null ? 'Episode count unavailable' : anime.episodes + ' episodes listed'}</strong>
              <p>Season-by-season episode titles are shown only when verified episode records are available. The metadata provider does not supply a complete season guide for this title.</p>
            </div>
          </div>
          <div className="episode-availability-note">
            <strong>Watch availability</strong>
            <p>Only episodes with verified title identity, regional availability, distribution rights and embedding permission can appear in the player. A catalogue listing does not mean a stream is available.</p>
            <button className="secondary-button" onClick={onFindEpisodes}>Open verified watch library <ExternalLink size={13} /></button>
          </div>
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
