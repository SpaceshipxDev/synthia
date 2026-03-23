import { getSpotifyRedirectUri as resolveSpotifyRedirectUri, setSpotifyCookies } from '@/lib/auth'
import { cookies } from 'next/headers'

const SPOTIFY_SCOPES = [
  'streaming',
  'user-library-read',
  'user-modify-playback-state',
  'user-read-playback-state',
  'user-read-currently-playing',
].join(' ')

export function getSpotifyRedirectUri(request: Request) {
  return resolveSpotifyRedirectUri(request)
}

export function spotifyAuthorizeUrl(redirectUri: string) {
  const url = new URL('https://accounts.spotify.com/authorize')
  url.searchParams.set('client_id', process.env.SPOTIFY_CLIENT_ID!)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', SPOTIFY_SCOPES)
  url.searchParams.set('show_dialog', 'true')
  return url.toString()
}

export async function exchangeSpotifyCode(code: string, redirectUri: string) {
  const body = new URLSearchParams()
  body.set('grant_type', 'authorization_code')
  body.set('code', code)
  body.set('redirect_uri', redirectUri)

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization:
        'Basic ' +
        Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Spotify token exchange failed: ${text || res.status}`)
  }
  return res.json()
}

export async function refreshSpotifyToken(refreshToken: string) {
  const body = new URLSearchParams()
  body.set('grant_type', 'refresh_token')
  body.set('refresh_token', refreshToken)

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization:
        'Basic ' +
        Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Spotify refresh failed: ${text || res.status}`)
  }
  return res.json()
}

export async function getSpotifyAccessToken() {
  const cookieStore = await cookies()
  const access = cookieStore.get('spotify_access_token')?.value
  const refresh = cookieStore.get('spotify_refresh_token')?.value
  const expiresAt = Number(cookieStore.get('spotify_expires_at')?.value || '0')

  if (access && Date.now() < expiresAt - 30_000) return access
  if (!refresh) throw new Error('No Spotify refresh token')

  const refreshed = await refreshSpotifyToken(refresh)
  await setSpotifyCookies(refreshed)
  return refreshed.access_token as string
}

export async function spotifyFetch(path: string, init?: RequestInit) {
  const accessToken = await getSpotifyAccessToken()
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    cache: 'no-store',
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || 'Spotify request failed')
  }

  if (res.status === 204) return null
  return res.json()
}
