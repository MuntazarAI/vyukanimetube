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

export default function WatchSection() {
  const [episodes, setEpisodes] = useState<WatchEpisode[]>([])
  const [selected, setSelected] = useState<WatchEpisode | null>(null)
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
          <strong>No authorised episodes are connected yet.</strong>
          <p>Our player is ready. Episodes will appear here after an official video source has been reviewed and added.</p>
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
    </section>
  )
}
