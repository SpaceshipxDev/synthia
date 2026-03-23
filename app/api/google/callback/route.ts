import { buildAuthFinalizeUrl, createAuthBridge } from '@/lib/auth'
import { exchangeGoogleCode } from '@/lib/google'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  if (!code) return new Response('Missing Google code', { status: 400 })

  const token = await exchangeGoogleCode(code, request)
  const key = createAuthBridge({
    provider: 'google',
    tokens: token,
  })

  return Response.redirect(buildAuthFinalizeUrl(request, 'google', key))
}
