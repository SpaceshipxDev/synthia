import { cookies } from 'next/headers'

type SpotifyTokens = {
  access_token: string
  expires_in: number
  refresh_token?: string
}

type GoogleTokens = {
  access_token: string
  expires_in: number
  refresh_token?: string
}

type AuthBridgePayload =
  | {
      provider: 'spotify'
      tokens: SpotifyTokens
    }
  | {
      provider: 'google'
      tokens: GoogleTokens
    }

const authBridge = new Map<string, { payload: AuthBridgePayload; expiresAt: number }>()
const BRIDGE_TTL_MS = 5 * 60 * 1000

function cleanupExpiredBridgeEntries() {
  const now = Date.now()

  for (const [key, value] of authBridge.entries()) {
    if (value.expiresAt <= now) {
      authBridge.delete(key)
    }
  }
}

export function getAppUrl(request?: Request) {
  const raw = process.env.NEXT_PUBLIC_APP_URL || request?.url || 'http://127.0.0.1:3000'
  return new URL('/', raw)
}

export function getSpotifyRedirectUri(request?: Request) {
  return process.env.SPOTIFY_REDIRECT_URI || new URL('/api/callback', getAppUrl(request)).toString()
}

export function getGoogleRedirectUri(request?: Request) {
  return process.env.GOOGLE_REDIRECT_URI || new URL('/api/google/callback', getAppUrl(request)).toString()
}

export function createAuthBridge(payload: AuthBridgePayload) {
  cleanupExpiredBridgeEntries()

  const key = crypto.randomUUID()
  authBridge.set(key, {
    payload,
    expiresAt: Date.now() + BRIDGE_TTL_MS,
  })

  return key
}

export function consumeAuthBridge(key: string, provider: AuthBridgePayload['provider']) {
  cleanupExpiredBridgeEntries()

  const entry = authBridge.get(key)
  if (!entry || entry.expiresAt <= Date.now() || entry.payload.provider !== provider) {
    authBridge.delete(key)
    return null
  }

  authBridge.delete(key)
  return entry.payload
}

export function buildAuthFinalizeUrl(request: Request, provider: AuthBridgePayload['provider'], key: string) {
  const url = new URL('/api/auth/finalize', getAppUrl(request))
  url.searchParams.set('provider', provider)
  url.searchParams.set('key', key)
  return url
}

export async function setSpotifyCookies(tokens: SpotifyTokens) {
  const cookieStore = await cookies()

  cookieStore.set('spotify_access_token', tokens.access_token, { httpOnly: true, sameSite: 'lax', path: '/' })
  if (tokens.refresh_token) {
    cookieStore.set('spotify_refresh_token', tokens.refresh_token, { httpOnly: true, sameSite: 'lax', path: '/' })
  }
  cookieStore.set('spotify_expires_at', String(Date.now() + tokens.expires_in * 1000), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  })
}

export async function setGoogleCookies(tokens: GoogleTokens) {
  const cookieStore = await cookies()

  cookieStore.set('google_access_token', tokens.access_token, { httpOnly: true, sameSite: 'lax', path: '/' })
  if (tokens.refresh_token) {
    cookieStore.set('google_refresh_token', tokens.refresh_token, { httpOnly: true, sameSite: 'lax', path: '/' })
  }
  cookieStore.set('google_expires_at', String(Date.now() + tokens.expires_in * 1000), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  })
}
