import { Component, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export class PlayerErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

interface PlayerProgress { seconds: number; duration: number }
interface ProgressPlayerProps {
  embedUrl: string
  title: string
  initialTime: number
  onProgress: (progress: PlayerProgress) => void
  posterUrl?: string
  seekRequest?: { seconds: number; nonce: number } | null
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

export default function ProgressPlayer({ embedUrl, title, initialTime, onProgress, posterUrl, seekRequest }: ProgressPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onProgressRef = useRef(onProgress)
  const initialTimeRef = useRef(initialTime)
  const playerRef = useRef<YouTubePlayer | null>(null)
  const [apiFailed, setApiFailed] = useState(false)
  useEffect(() => {
    onProgressRef.current = onProgress
    initialTimeRef.current = initialTime
  })
  useEffect(() => {
    if (!seekRequest) return
    try { playerRef.current?.seekTo(seekRequest.seconds, true) } catch { /* seek unavailable for this player state */ }
  }, [seekRequest])
  useEffect(() => {
    let parsed: URL
    try { parsed = new URL(embedUrl) } catch { return }
    const videoId = getVideoId(embedUrl)
    const isYouTube = /(^|\.)youtube(?:-nocookie)?\.com$/.test(parsed.hostname) && Boolean(videoId)
    if (!isYouTube || !containerRef.current) return
    const container = containerRef.current
    let player: YouTubePlayer | undefined
    let playerTarget: HTMLDivElement | undefined
    let interval = 0
    let disposed = false
    const reportProgress = () => {
      if (!player) return
      try {
        const seconds = player.getCurrentTime()
        const duration = player.getDuration()
        if (Number.isFinite(seconds) && Number.isFinite(duration) && duration > 0) {
          onProgressRef.current({ seconds: Math.max(0, seconds), duration })
        }
      } catch { /* player is in an error state or already destroyed */ }
    }
    loadYouTubeApi().then(YT => {
      if (disposed || !container) return
      const params = parsed.searchParams
      // YouTube replaces the element handed to YT.Player with its own iframe.
      // Give it a disposable inner node so React's outer container stays intact.
      const target = document.createElement('div')
      container.appendChild(target)
      playerTarget = target
      player = new YT.Player(target, {
        videoId,
        playerVars: {
          autoplay: 0, controls: 1, enablejsapi: 1, origin: window.location.origin,
          cc_load_policy: params.get('cc_load_policy') ?? '0',
          ...(params.get('cc_lang_pref') ? { cc_lang_pref: params.get('cc_lang_pref')! } : {}),
        },
        events: {
          onReady: () => {
            if (player) playerRef.current = player
            try {
              if (initialTimeRef.current > 10) player?.seekTo(initialTimeRef.current, true)
            } catch { /* seek unavailable for this player state */ }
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
      try { player?.destroy() } catch { /* player already gone */ }
      playerRef.current = null
      if (playerTarget && playerTarget.parentNode === container) {
        container.removeChild(playerTarget)
      }
      container.replaceChildren()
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
