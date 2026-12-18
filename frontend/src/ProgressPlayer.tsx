import { useEffect, useRef, useState } from 'react'

interface PlayerProgress { seconds: number; duration: number }
interface ProgressPlayerProps {
  embedUrl: string
  title: string
  initialTime: number
  onProgress: (progress: PlayerProgress) => void
  posterUrl?: string
}
type YouTubePlayer = {
  destroy: () => void
  getCurrentTime: () => number
  getDuration: () => number
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
}
type YouTubeApi = {
  Player: new (element: HTMLElement, options: {
    videoId: string
    playerVars: Record<string, string | number>
    events: { onReady: () => void; onStateChange: (event: { data: number }) => void; onError?: (event: { target: unknown; data?: number }) => void }
  }) => YouTubePlayer
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number }
}
declare global {
  interface Window { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void }
}
let youtubeApiPromise: Promise<YouTubeApi> | undefined

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!youtubeApiPromise) {
    youtubeApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
      const previousReady = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        previousReady?.()
        if (window.YT) resolve(window.YT)
        else reject(new Error('YouTube player API did not initialise'))
      }
      let script = document.querySelector<HTMLScriptElement>('script[data-vyuk-youtube-api]')
      if (!script) {
        script = document.createElement('script')
        script.src = 'https://www.youtube.com/iframe_api'
        script.async = true
        script.dataset.vyukYoutubeApi = 'true'
        script.onerror = () => reject(new Error('YouTube player API could not load'))
        document.head.appendChild(script)
      }
    }).catch(error => { youtubeApiPromise = undefined; throw error })
  }
  return youtubeApiPromise
}

function getVideoId(url: string) {
  try { return new URL(url).pathname.match(/\/embed\/([\w-]+)/)?.[1] ?? '' }
  catch { return '' }
}

export default function ProgressPlayer({ embedUrl, title, initialTime, onProgress, posterUrl }: ProgressPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onProgressRef = useRef(onProgress)
  const initialTimeRef = useRef(initialTime)
  const [apiFailed, setApiFailed] = useState(false)
  useEffect(() => {
    onProgressRef.current = onProgress
    initialTimeRef.current = initialTime
  })
  useEffect(() => {
    let parsed: URL
    try { parsed = new URL(embedUrl) } catch { return }
    const videoId = getVideoId(embedUrl)
    const isYouTube = /(^|\.)youtube(?:-nocookie)?\.com$/.test(parsed.hostname) && Boolean(videoId)
    if (!isYouTube || !containerRef.current) return
    let player: YouTubePlayer | undefined
    let interval = 0
    let disposed = false
    const reportProgress = () => {
      if (!player) return
      const seconds = player.getCurrentTime()
      const duration = player.getDuration()
      if (Number.isFinite(seconds) && Number.isFinite(duration) && duration > 0) {
        onProgressRef.current({ seconds: Math.max(0, seconds), duration })
      }
    }
    loadYouTubeApi().then(YT => {
      if (disposed || !containerRef.current) return
      const params = parsed.searchParams
      player = new YT.Player(containerRef.current, {
        videoId,
        playerVars: {
          autoplay: 0, controls: 1, enablejsapi: 1, origin: window.location.origin,
          cc_load_policy: params.get('cc_load_policy') ?? '0',
          ...(params.get('cc_lang_pref') ? { cc_lang_pref: params.get('cc_lang_pref')! } : {}),
        },
        events: {
          onReady: () => {
            if (initialTimeRef.current > 10) player?.seekTo(initialTimeRef.current, true)
            interval = window.setInterval(reportProgress, 5000)
          },
          onStateChange: event => {
            if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) reportProgress()
          },
          onError: () => setApiFailed(true),
        },
      })
    }).catch(() => { setApiFailed(true) })
    return () => {
      disposed = true
      if (interval) window.clearInterval(interval)
      reportProgress()
      player?.destroy()
    }
  }, [embedUrl])

  const videoId = getVideoId(embedUrl)
  let isYouTube = false
  try { isYouTube = /(^|\.)youtube(?:-nocookie)?\.com$/.test(new URL(embedUrl).hostname) && Boolean(videoId) } catch { /* invalid URL */ }
  if (apiFailed) {
    const watchUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : embedUrl
    return (
      <div className="watch-player unavailable-player">
        {posterUrl && <img src={posterUrl} alt="" />}
        <div className="unavailable-copy">
          <strong>This episode video is unavailable from the official source right now.</strong>
          <a href={watchUrl} target="_blank" rel="noreferrer">Open official source</a>
        </div>
      </div>
    )
  }
  if (!isYouTube) {
    return <iframe className="watch-player" src={embedUrl} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
  }
  return <div className="watch-player youtube-player" ref={containerRef} title={title} />
}
