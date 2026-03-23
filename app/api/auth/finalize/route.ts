import { consumeAuthBridge, getAppUrl, setGoogleCookies, setSpotifyCookies } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const provider = searchParams.get('provider')
  const key = searchParams.get('key')

  if ((provider !== 'spotify' && provider !== 'google') || !key) {
    return new Response('Missing provider or key', { status: 400 })
  }

  const payload = consumeAuthBridge(key, provider)
  if (!payload) {
    return new Response('Auth session expired. Start the connection flow again.', { status: 400 })
  }

  if (payload.provider === 'spotify') {
    await setSpotifyCookies(payload.tokens)
  } else {
    await setGoogleCookies(payload.tokens)
  }

  return Response.redirect(getAppUrl(request))
}
