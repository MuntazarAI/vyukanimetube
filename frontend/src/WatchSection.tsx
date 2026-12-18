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
}

interface DiscoveredCandidate {
  video_id: string
  title: string
  channel_name?: string
  channel_url?: string
  source_url: string
  published_at?: string
  discovery_status: string
}

export default function WatchSection() {
  const [episodes, setEpisodes] = useState<WatchEpisode[]>([])
  const [selected, setSelected] = useState<WatchEpisode | null>(null)
  const [candidates, setCandidates] = useState<DiscoveredCandidate[]>([])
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

  return (
    <section className="section watch-section" id="watch">
      <div className="section-heading">
        <div>
          <h2>Watch anime</h2>
          <p>Play episodes from reviewed, authorised video sources.</p>
        </div>
        <span className="pipeline-status">OFFICIAL SOURCES</span>
      </div>

      {status === 'loading' && <div className="empty-state">Loading available episodes…</div>}
      {status === 'error' && <div className="empty-state">The video catalogue is unavailable. Start the backend and try again.</div>}
      {status === 'empty' && (
        <div className="empty-state">
          <strong>No playable episodes have passed review yet.</strong>
          <p>We are building the catalogue from official channel uploads. New discoveries appear below while each video is checked for India playback and embedding.</p>
        </div>
      )}

      {selected && (
        <div className="watch-layout">
          <div className="watch-player-wrap">
            <iframe
              className="watch-player"
              src={selected.embed_url}
              title={selected.anime_title + ' episode ' + selected.episode_number}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
            <div className="watch-now-details">
              <div>
                <h3>{selected.anime_title}</h3>
                <p>Episode {selected.episode_number}: {selected.episode_title}</p>
              </div>
              <a href={selected.source_url} target="_blank" rel="noreferrer">Open official source ↗</a>
            </div>
          </div>
          <div className="episode-panel">
            <h3>Episodes</h3>
            {episodes.map(episode => (
              <button
                key={episode.id}
                className={selected.id === episode.id ? 'episode-item selected' : 'episode-item'}
                onClick={() => setSelected(episode)}
              >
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
            <p>Videos found from official anime distributor channels. Open the source on YouTube; these are not yet approved for the embedded player.</p>
          </div>
          <span className="pipeline-status">{candidates.length} FOUND</span>
        </div>
        {candidates.length === 0 ? (
          <div className="empty-state">No channel feed has been scanned yet. Run the discovery command to populate this list.</div>
        ) : (
          <div className="episode-panel">
            {candidates.map(candidate => (
              <a
                className="episode-item discovery-item"
                key={candidate.video_id}
                href={candidate.source_url}
                target="_blank"
                rel="noreferrer"
              >
                <span>↗</span>
                <span>{candidate.title}<small>{candidate.channel_name || 'Official channel'} · Pending review</small></span>
                <span>YT</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
