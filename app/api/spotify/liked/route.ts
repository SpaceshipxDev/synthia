import { spotifyFetch } from '@/lib/spotify'

export const dynamic = 'force-dynamic'

type SpotifySavedTrack = {
  added_at: string
  track: {
    album?: {
      images?: Array<{ url: string }>
      name?: string
    }
    artists?: Array<{ name: string }>
    duration_ms: number
    id: string
    name: string
    uri: string
  }
}

type SpotifySavedTracksResponse = {
  items?: SpotifySavedTrack[]
  next?: string | null
}

export async function GET() {
  const items: SpotifySavedTrack[] = []
  let offset = 0
  const limit = 50

  while (true) {
    const data = (await spotifyFetch(`/me/tracks?limit=${limit}&offset=${offset}`)) as SpotifySavedTracksResponse
    items.push(...(data.items || []))
    if (!data.next) break
    offset += limit
  }

  return Response.json({
    items: items.map((item) => ({
      id: item.track.id,
      uri: item.track.uri,
      name: item.track.name,
      artist: item.track.artists?.map((artist) => artist.name).join(', '),
      album: item.track.album?.name,
      duration_ms: item.track.duration_ms,
      added_at: item.added_at,
      album_image: item.track.album?.images?.[0]?.url,
    })),
  })
}
