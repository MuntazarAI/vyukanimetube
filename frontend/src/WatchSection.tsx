import { useEffect, useState } from 'react'

interface WatchEpisode {
  id: string
  anime_title: string
  episode_number: number
  episode_title: string
  provider: string
  channel_name: string
  source_url: string
  embed_url: string
  poster_url?: string
  banner_url?: string
  subtitle_languages?: string[]
  audio_languages?: string[]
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
  technical_review?: { checked_at?: string; technical_pass?: boolean; manual_review_required?: boolean }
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

export default function WatchSection() {
  const [episodes, setEpisodes] = useState<WatchEpisode[]>([])
  const [selected, setSelected] = useState<WatchEpisode | null>(null)
  const [candidates, setCandidates] = useState<DiscoveredCandidate[]>([])
  const [subtitleLanguage, setSubtitleLanguage] = useState('off')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')

  useEffect(() => {
    const controller = new AbortController()

    fetch('http://127.0.0.1:8000/api/v1/watch/episodes', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Watch catalogue unavailable')
        return response.json()
      })
      .then(data => {
        if (controller.signal.aborted) return
        const approved: WatchEpisode[] = Array.isArray(data.episodes) ? data.episodes : []
        setEpisodes(approved)
        setSelected(approved[0] ?? null)
        setStatus(approved.length ? 'ready' : 'empty')
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.name !== 'AbortError') setStatus('error')
      })

    fetch('http://127.0.0.1:8000/api/v1/watch/discovered', { signal: controller.signal })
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
  }, [])

  const availableCategories = Array.from(new Set(candidates.flatMap(candidate => candidate.categories ?? []))).sort()
  const visibleCandidates = candidates.filter(candidate => selectedCategory === 'All' || (candidate.categories ?? []).includes(selectedCategory) || (selectedCategory === 'Unclassified' && !candidate.categories?.length))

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

      {selected && (
        <div className="watch-layout">
          <div className="watch-player-wrap">
            {selected.banner_url && (
              <img className="watch-banner" src={selected.banner_url} alt={selected.anime_title + ' official banner'} />
            )}
            <iframe
              className="watch-player"
              src={embedUrl}
              title={selected.anime_title + ' episode ' + selected.episode_number}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
            <div className="watch-now-details">
              <div className="watch-title-row">
                {selected.poster_url && <img className="watch-poster" src={selected.poster_url} alt={selected.anime_title + ' official poster'} />}
                <div>
                  <h3>{selected.anime_title}</h3>
                  <p>Episode {selected.episode_number}: {selected.episode_title}</p>
                </div>
              </div>
              <a href={selected.source_url} target="_blank" rel="noreferrer">Open official source ↗</a>
            </div>
            <div className="player-preferences">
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
          <div className="episode-panel">
            <h3>Episodes</h3>
            {episodes.map(episode => (
              <button
                key={episode.id}
                className={selected.id === episode.id ? 'episode-item selected' : 'episode-item'}
                onClick={() => { setSelected(episode); setSubtitleLanguage('off') }}
              >
                {episode.poster_url && <img className="episode-thumb" src={episode.poster_url} alt="" />}
                <span>EP {episode.episode_number}</span>
                <span>{episode.anime_title}<small>{episode.episode_title}</small></span>
                <span>▶</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="discovery-queue">
        <div className="section-heading">
          <div>
            <h3>Recently discovered uploads</h3>
            <p>Official-channel uploads with episode thumbnails. These remain external links until individually reviewed.</p>
          </div>
          <span className="pipeline-status">{candidates.length} FOUND</span>
        </div>
        {candidates.length === 0 ? (
          <div className="empty-state">No channel feed has been scanned yet. Run the discovery command to populate this list.</div>
        ) : (
          <>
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
            {visibleCandidates.map(candidate => (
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
                />
                <span className="discovery-card-title">{candidate.title}</span>
                {candidate.categories?.length ? <div className="reason-tags">{candidate.categories.map(category => <span key={category}>{category}</span>)}</div> : <div className="reason-tags"><span>Unclassified</span></div>}
                <small>{candidate.channel_name || 'Official channel'} · {candidate.technical_review?.technical_pass ? 'Technical checks passed · manual review required' : candidate.technical_review?.checked_at ? 'Not cleared for embedding' : 'Technical checks pending'}</small>
              </a>
            ))}
            {visibleCandidates.length === 0 && <div className="empty-state">No discovered uploads match this category yet.</div>}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
