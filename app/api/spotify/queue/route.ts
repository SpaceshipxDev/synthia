import { getSpotifyAccessToken } from '@/lib/spotify'

export async function POST(request: Request) {
  const { uris } = await request.json()
  if (!Array.isArray(uris) || !uris.length) {
    return new Response('Missing uris', { status: 400 })
  }

  const token = await getSpotifyAccessToken()

  for (const uri of uris) {
    const res = await fetch(`https://api.spotify.com/v1/me/player/queue?uri=${encodeURIComponent(uri)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })

    if (!res.ok) {
      const text = await res.text()
      return new Response(text || 'Failed to queue', { status: res.status })
    }
  }

  return Response.json({ ok: true })
}