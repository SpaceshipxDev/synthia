import { getSpotifyAccessToken } from '@/lib/spotify'

export async function POST(request: Request) {
  const body = await request.json()
  const { deviceId, uris } = body

  if (!deviceId || !Array.isArray(uris) || !uris.length) {
    return new Response('Missing deviceId or uris', { status: 400 })
  }

  const token = await getSpotifyAccessToken()

  const transferRes = await fetch('https://api.spotify.com/v1/me/player', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      device_ids: [deviceId],
      play: false,
    }),
  })

  if (!transferRes.ok && transferRes.status !== 204) {
    const text = await transferRes.text()
    return new Response(text || 'Failed to transfer playback', { status: transferRes.status })
  }

  await new Promise((resolve) => setTimeout(resolve, 350))

  const playRes = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ uris }),
  })

  if (!playRes.ok && playRes.status !== 204) {
    const text = await playRes.text()
    return new Response(text || 'Failed to start playback', { status: playRes.status })
  }

  return Response.json({ ok: true })
}
