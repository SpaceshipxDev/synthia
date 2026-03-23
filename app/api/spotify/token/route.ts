import { getSpotifyAccessToken } from '@/lib/spotify'

export async function GET() {
  const accessToken = await getSpotifyAccessToken()
  return Response.json({ accessToken })
}