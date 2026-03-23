'use client'

import Image from 'next/image'
import { useEffect, useMemo, useRef, useState } from 'react'

type SpotifyPlayerState = {
  paused: boolean
  position: number
  duration: number
  track_window?: {
    current_track?: {
      uri?: string | null
    }
  }
}

type SpotifyPlayerReadyEvent = {
  device_id: string
}

type SpotifyPlayer = {
  addListener: (event: string, callback: (...args: unknown[]) => void) => void
  connect: () => Promise<boolean>
  disconnect: () => void
  nextTrack: () => Promise<void>
  previousTrack: () => Promise<void>
  togglePlay: () => Promise<void>
  activateElement?: () => Promise<void>
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void
    Spotify?: {
      Player: new (config: {
        name: string
        getOAuthToken: (cb: (token: string) => void) => void
        volume: number
      }) => SpotifyPlayer
    }
  }
}

type LikedTrack = {
  id: string
  uri: string
  name: string
  artist: string
  album: string
  duration_ms: number
  added_at: string
  album_image?: string
}

type MatchPhoto = {
  id: string
  name: string
  photoTime: string
  url: string
  previewUrl: string
}

type PlaybackState = {
  paused: boolean
  position: number
  duration: number
  currentTrackUri: string | null
}

export default function MusicMemoryApp() {
  const [spotifyConnected, setSpotifyConnected] = useState(false)
  const [googleConnected, setGoogleConnected] = useState(false)
  const [likedTracks, setLikedTracks] = useState<LikedTrack[]>([])
  const [loadingTracks, setLoadingTracks] = useState(false)
  const [playerReady, setPlayerReady] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [photoDeck, setPhotoDeck] = useState<MatchPhoto[]>([])
  const [matchedPhotoIndex, setMatchedPhotoIndex] = useState(0)
  const [activePhotoIndex, setActivePhotoIndex] = useState(0)
  const [loadingPhotoDeck, setLoadingPhotoDeck] = useState(false)
  const [loadedPhotoUrl, setLoadedPhotoUrl] = useState<string | null>(null)
  const [playback, setPlayback] = useState<PlaybackState>({
    paused: true,
    position: 0,
    duration: 0,
    currentTrackUri: null,
  })
  const [queueLoadedUntil, setQueueLoadedUntil] = useState<number>(0)

  const playerRef = useRef<SpotifyPlayer | null>(null)
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const currentTrack = useMemo(() => {
    if (!playback.currentTrackUri) return null
    return likedTracks.find((t) => t.uri === playback.currentTrackUri) ?? null
  }, [likedTracks, playback.currentTrackUri])

  const currentPhoto = useMemo(() => {
    return photoDeck[activePhotoIndex] ?? null
  }, [photoDeck, activePhotoIndex])

  async function refreshConnections() {
    try {
      const res = await fetch('/api/session', { cache: 'no-store' })
      if (!res.ok) throw new Error('Failed to read connected accounts')
      const data = await res.json()
      setSpotifyConnected(Boolean(data.spotify))
      setGoogleConnected(Boolean(data.google))
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to read connected accounts')
    }
  }

  async function loadLikedTracks() {
    setLoadingTracks(true)
    try {
      const res = await fetch('/api/spotify/liked', { cache: 'no-store' })
      if (!res.ok) throw new Error('Failed to load liked tracks')
      const data = await res.json()
      setLikedTracks(data.items)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load liked tracks')
    } finally {
      setLoadingTracks(false)
    }
  }

  async function loadSdkToken() {
    const res = await fetch('/api/spotify/token', { cache: 'no-store' })
    if (!res.ok) throw new Error('Failed to get Spotify token')
    const data = await res.json()
    return data.accessToken as string
  }

  useEffect(() => {
    refreshConnections()
  }, [])

  useEffect(() => {
    if (spotifyConnected) loadLikedTracks()
  }, [spotifyConnected])

  useEffect(() => {
    if (!spotifyConnected) return

    let mounted = true

    function initializePlayer(fallbackToken: string) {
      if (!mounted || !window.Spotify || playerRef.current) return

      const player = new window.Spotify.Player({
        name: 'Polaroid Memories',
        getOAuthToken: async (cb) => {
          try {
            const fresh = await loadSdkToken()
            cb(fresh)
          } catch {
            cb(fallbackToken)
          }
        },
        volume: 0.8,
      })

      player.addListener('ready', (...args) => {
        const { device_id } = args[0] as SpotifyPlayerReadyEvent
        setDeviceId(device_id)
        setPlayerReady(true)
        setErrorMessage(null)
      })

      player.addListener('not_ready', () => {
        setPlayerReady(false)
        setDeviceId(null)
      })

      player.addListener('player_state_changed', (...args) => {
        const state = args[0] as SpotifyPlayerState | null | undefined
        if (!state) return

        const uri = state.track_window?.current_track?.uri ?? null
        setPlayback({
          paused: state.paused,
          position: state.position,
          duration: state.duration,
          currentTrackUri: uri,
        })
      })

      player.connect().then((connected) => {
        if (!connected) {
          setErrorMessage('Spotify player failed to connect. Make sure your Spotify account supports playback.')
        }
      })

      playerRef.current = player
    }

    async function setupPlayer() {
      try {
        const token = await loadSdkToken()

        if (window.Spotify) {
          initializePlayer(token)
          return
        }

        window.onSpotifyWebPlaybackSDKReady = () => initializePlayer(token)

        if (!document.getElementById('spotify-sdk')) {
          const script = document.createElement('script')
          script.id = 'spotify-sdk'
          script.src = 'https://sdk.scdn.co/spotify-player.js'
          script.async = true
          document.body.appendChild(script)
        }
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'Failed to initialize Spotify playback')
      }
    }

    void setupPlayer()

    return () => {
      mounted = false
      setPlayerReady(false)
      setDeviceId(null)
      window.onSpotifyWebPlaybackSDKReady = undefined
      if (playerRef.current) {
        playerRef.current.disconnect()
        playerRef.current = null
      }
    }
  }, [spotifyConnected])

  useEffect(() => {
    if (progressTimerRef.current) clearInterval(progressTimerRef.current)
    progressTimerRef.current = setInterval(() => {
      setPlayback((prev) => {
        if (prev.paused) return prev
        return {
          ...prev,
          position: Math.min(prev.position + 1000, prev.duration),
        }
      })
    }, 1000)

    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!googleConnected || !currentTrack) {
      setPhotoDeck([])
      setMatchedPhotoIndex(0)
      setActivePhotoIndex(0)
      setLoadingPhotoDeck(false)
      setLoadedPhotoUrl(null)
      return
    }

    const controller = new AbortController()
    const track = currentTrack

    async function resolvePhoto() {
      setLoadingPhotoDeck(true)
      setLoadedPhotoUrl(null)

      try {
        const res = await fetch(`/api/google/photo-match?at=${encodeURIComponent(track.added_at)}`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!res.ok) throw new Error('Failed to match a Drive photo')
        const data = await res.json()
        const nextDeck = Array.isArray(data.photos) ? (data.photos as MatchPhoto[]) : []
        const nextIndex = clamp(nextDeck.length, Number(data.selectedIndex) || 0)

        setPhotoDeck(nextDeck)
        setMatchedPhotoIndex(nextIndex)
        setActivePhotoIndex(nextIndex)
        setErrorMessage(null)
      } catch (error) {
        if (controller.signal.aborted) return
        setErrorMessage(error instanceof Error ? error.message : 'Failed to match a Drive photo')
      } finally {
        if (!controller.signal.aborted) {
          setLoadingPhotoDeck(false)
        }
      }
    }

    void resolvePhoto()

    return () => controller.abort()
  }, [googleConnected, currentTrack])

  useEffect(() => {
    if (!currentPhoto) {
      setLoadedPhotoUrl(null)
      return
    }

    setLoadedPhotoUrl(null)
  }, [currentPhoto])

  useEffect(() => {
    if (!photoDeck.length) return

    const preloaded: HTMLImageElement[] = []

    for (const photo of photoDeck) {
      const img = new window.Image()
      img.decoding = 'async'
      img.src = photo.previewUrl
      preloaded.push(img)
    }

    if (currentPhoto) {
      const currentFull = new window.Image()
      currentFull.decoding = 'async'
      currentFull.src = currentPhoto.url
      preloaded.push(currentFull)
    }

    return () => {
      for (const img of preloaded) {
        img.src = ''
      }
    }
  }, [photoDeck, currentPhoto])

  async function playFromIndex(index: number) {
    if (!deviceId || !playerReady) {
      throw new Error('Spotify player is not ready yet')
    }

    await playerRef.current?.activateElement?.()

    const tail = likedTracks.slice(index)
    const initialChunk = tail.slice(0, 80)

    const res = await fetch('/api/spotify/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        uris: initialChunk.map((t) => t.uri),
      }),
    })

    if (!res.ok) {
      const text = await res.text()
      throw new Error(text || 'Failed to start playback')
    }

    setErrorMessage(null)
    setSelectedIndex(index)
    setQueueLoadedUntil(index + initialChunk.length)
    setPhotoDeck([])
    setMatchedPhotoIndex(0)
    setActivePhotoIndex(0)
    setLoadedPhotoUrl(null)
    setPlayback((prev) => ({ ...prev, currentTrackUri: likedTracks[index]?.uri ?? null, paused: false }))
  }

  async function handleTrackSelect(index: number) {
    try {
      await playFromIndex(index)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to start playback')
    }
  }

  useEffect(() => {
    if (selectedIndex === null) return
    if (!playback.currentTrackUri) return

    const currentIdx = likedTracks.findIndex((t) => t.uri === playback.currentTrackUri)
    if (currentIdx === -1) return

    const remainingLoaded = queueLoadedUntil - currentIdx
    if (remainingLoaded > 8) return

    const nextChunk = likedTracks.slice(queueLoadedUntil, queueLoadedUntil + 40)
    if (!nextChunk.length) return

    ;(async () => {
      try {
        const res = await fetch('/api/spotify/queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uris: nextChunk.map((t) => t.uri) }),
        })
        if (!res.ok) throw new Error('Failed to extend the Spotify queue')
        setQueueLoadedUntil((prev) => prev + nextChunk.length)
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'Failed to extend the Spotify queue')
      }
    })()
  }, [playback.currentTrackUri, selectedIndex, queueLoadedUntil, likedTracks])

  const progressPct = playback.duration ? (playback.position / playback.duration) * 100 : 0

  const currentIndex = currentTrack ? likedTracks.findIndex((t) => t.uri === currentTrack.uri) : -1
  const currentPhotoOffset = currentPhoto ? activePhotoIndex - matchedPhotoIndex : 0
  const photoReady = currentPhoto ? loadedPhotoUrl === currentPhoto.url : false

  function stepPhoto(direction: -1 | 1) {
    setActivePhotoIndex((prev) => clamp(photoDeck.length, prev + direction))
  }

  function shufflePhoto() {
    if (photoDeck.length < 2) return

    setActivePhotoIndex((prev) => {
      let next = prev
      while (next === prev) {
        next = Math.floor(Math.random() * photoDeck.length)
      }
      return next
    })
  }

  return (
    <main className="min-h-screen bg-[#0b0b0f] text-white">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-[-10%] top-[-10%] h-[40rem] w-[40rem] rounded-full bg-white/5 blur-3xl" />
        <div className="absolute bottom-[-20%] right-[-10%] h-[38rem] w-[38rem] rounded-full bg-[#d9d5cc]/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-[1600px] gap-6 p-6">
        <aside className="w-[420px] shrink-0 rounded-[32px] border border-white/10 bg-white/5 backdrop-blur-2xl">
          <div className="border-b border-white/10 p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="text-xs uppercase tracking-[0.3em] text-white/45">Memory Player</div>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight">Your liked songs</h1>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <a
                href="/api/spotify/login"
                className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black"
              >
                {spotifyConnected ? 'Spotify connected' : 'Connect Spotify'}
              </a>
              <a
                href="/api/google/login"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-white"
              >
                {googleConnected ? 'Drive connected' : 'Connect Google Drive'}
              </a>
            </div>

            <p className="mt-4 text-sm text-white/55">
              Click any liked song to start playback, then browse the closest memory plus three older and three newer photos.
            </p>
            {errorMessage ? <p className="mt-4 text-sm text-red-300">{errorMessage}</p> : null}
          </div>

          <div className="h-[calc(100vh-220px)] overflow-y-auto px-3 pb-3 pt-3">
            {loadingTracks ? (
              <div className="p-4 text-sm text-white/60">Loading your library…</div>
            ) : (
              likedTracks.map((track, index) => {
                const active = playback.currentTrackUri === track.uri
                return (
                  <button
                    key={track.id + track.added_at}
                    onClick={() => void handleTrackSelect(index)}
                    className={`mb-2 flex w-full items-center gap-3 rounded-[24px] border px-3 py-3 text-left transition ${
                      active
                        ? 'border-white/20 bg-white/12'
                        : 'border-transparent bg-transparent hover:border-white/10 hover:bg-white/6'
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-xs text-white/60">
                      {index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{track.name}</div>
                      <div className="truncate text-sm text-white/55">{track.artist}</div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col rounded-[36px] border border-white/10 bg-gradient-to-b from-white/10 to-white/5 p-8 backdrop-blur-2xl">
          <div className="mb-8 flex items-start justify-between gap-6">
            <div>
              <div className="text-xs uppercase tracking-[0.3em] text-white/45">Now playing</div>
              <h2 className="mt-2 text-4xl font-semibold tracking-tight">{currentTrack?.name ?? 'Pick a song'}</h2>
              <p className="mt-2 text-lg text-white/55">{currentTrack?.artist ?? 'Spotify playback lives here'}</p>
            </div>
            <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/60">
              {playerReady ? 'Player ready' : 'Waiting for Spotify player'}
            </div>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex min-h-[560px] items-center justify-center rounded-[36px] border border-white/10 bg-[#f4efe5] p-8 shadow-2xl shadow-black/20">
              <div className="w-full max-w-[560px] rounded-[14px] bg-[#f8f2e8] p-5 text-black shadow-[0_24px_80px_rgba(0,0,0,0.18)] ring-1 ring-black/5">
                <div className="relative aspect-square w-full overflow-hidden rounded-[6px] bg-[#e7dfd0]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between p-4">
                    <div className="rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.28em] text-white">
                      {currentPhoto ? `Photo ${activePhotoIndex + 1} of ${photoDeck.length}` : 'Memory deck'}
                    </div>
                    <div className="rounded-full bg-white/80 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-black/70">
                      {currentPhoto ? describePhotoOffset(currentPhotoOffset) : 'Waiting'}
                    </div>
                  </div>

                  {currentPhoto ? (
                    <Image
                      key={currentPhoto.id}
                      src={currentPhoto.url}
                      alt={currentPhoto.name}
                      fill
                      preload
                      unoptimized
                      sizes="(max-width: 1280px) 100vw, 560px"
                      decoding="async"
                      onLoad={() => setLoadedPhotoUrl(currentPhoto.url)}
                      className={`object-cover transition duration-300 ${photoReady ? 'opacity-100' : 'opacity-0'}`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-center text-sm text-black/45">
                      {loadingPhotoDeck
                        ? 'Finding nearby memories…'
                        : 'Select a song and your nearby memory deck will appear here'}
                    </div>
                  )}
                  {currentPhoto && !photoReady ? (
                    <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.7),_rgba(231,223,208,0.85)_55%,_rgba(216,204,184,0.95))]" />
                  ) : null}
                </div>

                <div className="px-2 pb-2 pt-5">
                  <div className="text-2xl font-semibold tracking-tight">{currentTrack?.name ?? 'No song selected'}</div>
                  <div className="mt-1 text-sm text-black/55">{currentTrack?.artist ?? 'Waiting for playback'}</div>
                  <div className="mt-4 flex items-center justify-between gap-3 text-xs uppercase tracking-[0.25em] text-black/40">
                    <span>Shot on polaroid</span>
                    <span>{currentPhoto ? new Date(currentPhoto.photoTime).toLocaleString() : 'No memory loaded'}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-5">
              <div className="rounded-[32px] border border-white/10 bg-black/10 p-6">
                <div className="text-sm uppercase tracking-[0.25em] text-white/45">Player</div>
                <div className="mt-6 text-2xl font-semibold tracking-tight">{currentTrack?.name ?? 'Nothing playing yet'}</div>
                <div className="mt-2 text-white/55">{currentTrack?.artist ?? 'Choose from your liked songs'}</div>

                <div className="mt-8">
                  <div className="mb-2 flex items-center justify-between text-xs text-white/45">
                    <span>{ms(playback.position)}</span>
                    <span>{ms(playback.duration)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-white" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>

                <div className="mt-8 grid grid-cols-3 gap-3">
                  <button
                    onClick={() => playerRef.current?.previousTrack()}
                    className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-sm font-medium hover:bg-white/10"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => playerRef.current?.togglePlay()}
                    className="rounded-2xl bg-white px-4 py-4 text-sm font-medium text-black"
                  >
                    {playback.paused ? 'Play' : 'Pause'}
                  </button>
                  <button
                    onClick={() => playerRef.current?.nextTrack()}
                    className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-sm font-medium hover:bg-white/10"
                  >
                    Next
                  </button>
                </div>
              </div>

              <div className="rounded-[32px] border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs uppercase tracking-[0.25em] text-white/45">Memory deck</div>
                    <div className="mt-3 text-sm text-white/80">
                      {currentPhoto ? currentPhoto.name : loadingPhotoDeck ? 'Finding nearby photos' : 'No photo matched yet'}
                    </div>
                    <div className="mt-1 text-sm text-white/45">
                      {currentPhoto ? new Date(currentPhoto.photoTime).toLocaleString() : 'Connect Drive and start playback'}
                    </div>
                  </div>
                  <div className="rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs uppercase tracking-[0.22em] text-white/55">
                    Song {currentIndex >= 0 ? currentIndex + 1 : '—'}
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-3">
                  <button
                    onClick={() => stepPhoto(-1)}
                    disabled={!photoDeck.length || activePhotoIndex === 0}
                    className="rounded-2xl border border-white/10 bg-black/15 px-4 py-3 text-sm font-medium text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    Older
                  </button>
                  <button
                    onClick={shufflePhoto}
                    disabled={photoDeck.length < 2}
                    className="rounded-2xl bg-white px-4 py-3 text-sm font-medium text-black transition hover:bg-[#f2ede2] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    Shuffle
                  </button>
                  <button
                    onClick={() => stepPhoto(1)}
                    disabled={!photoDeck.length || activePhotoIndex >= photoDeck.length - 1}
                    className="rounded-2xl border border-white/10 bg-black/15 px-4 py-3 text-sm font-medium text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    Newer
                  </button>
                </div>

                <div className="mt-5 grid grid-cols-4 gap-2">
                  {photoDeck.length ? (
                    photoDeck.map((photo, index) => {
                      const active = index === activePhotoIndex

                      return (
                        <button
                          key={photo.id}
                          onClick={() => setActivePhotoIndex(index)}
                          className={`group relative aspect-square overflow-hidden rounded-[18px] border transition ${
                            active
                              ? 'border-white/70 ring-2 ring-white/40'
                              : 'border-white/10 hover:border-white/30 hover:bg-white/10'
                          }`}
                        >
                          <Image
                            src={photo.previewUrl}
                            alt={photo.name}
                            fill
                            unoptimized
                            sizes="96px"
                            decoding="async"
                            className="object-cover transition duration-300 group-hover:scale-[1.03]"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2 py-2 text-left text-[10px] uppercase tracking-[0.2em] text-white/80">
                            {index === matchedPhotoIndex ? 'Closest' : describePhotoOffset(index - matchedPhotoIndex)}
                          </div>
                        </button>
                      )
                    })
                  ) : (
                    <div className="col-span-4 rounded-[22px] border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/45">
                      Nearby photos will appear here once a song is playing.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}

function ms(value: number) {
  const total = Math.floor((value || 0) / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function clamp(length: number, index: number) {
  if (length <= 0) return 0
  return Math.max(0, Math.min(length - 1, index))
}

function describePhotoOffset(offset: number) {
  if (offset === 0) return 'Closest'
  if (offset < 0) return `${Math.abs(offset)} older`
  return `${offset} newer`
}
