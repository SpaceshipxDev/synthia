import { buildAuthFinalizeUrl, createAuthBridge } from '@/lib/auth'
import { exchangeSpotifyCode, getSpotifyRedirectUri } from '@/lib/spotify'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  if (!code) return new Response('Missing Spotify code', { status: 400 })

  const token = await exchangeSpotifyCode(code, getSpotifyRedirectUri(request))
  const key = createAuthBridge({
    provider: 'spotify',
    tokens: token,
  })

  return Response.redirect(buildAuthFinalizeUrl(request, 'spotify', key))
}
