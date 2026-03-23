import { getGoogleRedirectUri, setGoogleCookies } from '@/lib/auth'
import { cookies } from 'next/headers'

const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly'

export type DrivePhoto = {
  id: string
  name: string
  mimeType: string
  photoTime: string
  photoTimestamp: number
  thumbnailLink?: string | null
}

let photoCache:
  | {
      expiresAt: number
      items: DrivePhoto[]
    }
  | null = null

function normalizePhotoTime(raw: string | null | undefined) {
  if (!raw) return null

  const directTimestamp = Date.parse(raw)
  if (Number.isFinite(directTimestamp)) {
    return {
      photoTime: new Date(directTimestamp).toISOString(),
      photoTimestamp: directTimestamp,
    }
  }

  const exifMatch = raw.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(Z|[+-]\d{2}:\d{2})?$/)
  if (!exifMatch) return null

  const [, year, month, day, hour, minute, second, timezone] = exifMatch

  if (timezone) {
    const timestamp = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}${timezone}`)
    if (!Number.isFinite(timestamp)) return null

    return {
      photoTime: new Date(timestamp).toISOString(),
      photoTimestamp: timestamp,
    }
  }

  const localDate = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  )
  const timestamp = localDate.getTime()
  if (!Number.isFinite(timestamp)) return null

  return {
    photoTime: localDate.toISOString(),
    photoTimestamp: timestamp,
  }
}

export function googleAuthorizeUrl(request?: Request) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!)
  url.searchParams.set('redirect_uri', getGoogleRedirectUri(request))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', GOOGLE_SCOPE)
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  return url.toString()
}

export async function exchangeGoogleCode(code: string, request?: Request) {
  const body = new URLSearchParams()
  body.set('code', code)
  body.set('client_id', process.env.GOOGLE_CLIENT_ID!)
  body.set('client_secret', process.env.GOOGLE_CLIENT_SECRET!)
  body.set('redirect_uri', getGoogleRedirectUri(request))
  body.set('grant_type', 'authorization_code')

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!res.ok) throw new Error('Google token exchange failed')
  return res.json()
}

export async function refreshGoogleToken(refreshToken: string) {
  const body = new URLSearchParams()
  body.set('client_id', process.env.GOOGLE_CLIENT_ID!)
  body.set('client_secret', process.env.GOOGLE_CLIENT_SECRET!)
  body.set('refresh_token', refreshToken)
  body.set('grant_type', 'refresh_token')

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!res.ok) throw new Error('Google refresh failed')
  return res.json()
}

export async function getGoogleAccessToken() {
  const cookieStore = await cookies()
  const access = cookieStore.get('google_access_token')?.value
  const refresh = cookieStore.get('google_refresh_token')?.value
  const expiresAt = Number(cookieStore.get('google_expires_at')?.value || '0')

  if (access && Date.now() < expiresAt - 30_000) return access
  if (!refresh) throw new Error('No Google refresh token')

  const refreshed = await refreshGoogleToken(refresh)
  await setGoogleCookies(refreshed)

  return refreshed.access_token as string
}

export async function driveFetch(path: string, accessToken?: string) {
  const token = accessToken || (await getGoogleAccessToken())
  const res = await fetch(`https://www.googleapis.com/drive/v3${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || 'Drive request failed')
  }

  return res
}

export type DrivePhotoWindow = {
  photos: DrivePhoto[]
  selectedIndex: number
}

async function listFolder(folderId: string, acc: DrivePhoto[], accessToken: string) {
  let pageToken = ''

  do {
    const query = encodeURIComponent(`'${folderId}' in parents and trashed=false`)
    const fields = encodeURIComponent(
      'nextPageToken, files(id, name, mimeType, createdTime, thumbnailLink, imageMediaMetadata/time)'
    )
    const extra = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
    const res = await driveFetch(`/files?q=${query}&fields=${fields}&pageSize=1000${extra}`, accessToken)
    const data = await res.json()

    for (const file of data.files || []) {
      if (file.mimeType === 'application/vnd.google-apps.folder') {
        await listFolder(file.id, acc, accessToken)
        continue
      }

      if (!String(file.mimeType || '').startsWith('image/')) continue

      const normalizedTime =
        normalizePhotoTime(file.imageMediaMetadata?.time) ?? normalizePhotoTime(file.createdTime)
      if (!normalizedTime) continue

      acc.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        photoTime: normalizedTime.photoTime,
        photoTimestamp: normalizedTime.photoTimestamp,
        thumbnailLink: file.thumbnailLink,
      })
    }

    pageToken = data.nextPageToken || ''
  } while (pageToken)
}

export async function getAllDrivePhotos() {
  if (photoCache && Date.now() < photoCache.expiresAt) return photoCache.items

  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID!
  const accessToken = await getGoogleAccessToken()
  const items: DrivePhoto[] = []
  await listFolder(folderId, items, accessToken)
  items.sort((a, b) => a.photoTimestamp - b.photoTimestamp)

  photoCache = {
    expiresAt: Date.now() + 5 * 60 * 1000,
    items,
  }

  return items
}

export async function findNearestPhoto(at: string) {
  const items = await getAllDrivePhotos()
  if (!items.length) return null

  const target = Date.parse(at)
  if (!Number.isFinite(target)) return null

  let bestIndex = 0
  let bestDiff = Math.abs(items[0].photoTimestamp - target)

  for (let i = 1; i < items.length; i++) {
    const diff = Math.abs(items[i].photoTimestamp - target)
    if (diff < bestDiff) {
      bestIndex = i
      bestDiff = diff
    }
  }

  return items[bestIndex]
}

export async function findPhotoWindow(at: string, radius = 3): Promise<DrivePhotoWindow | null> {
  const items = await getAllDrivePhotos()
  if (!items.length) return null

  const target = Date.parse(at)
  if (!Number.isFinite(target)) return null

  let bestIndex = 0
  let bestDiff = Math.abs(items[0].photoTimestamp - target)

  for (let i = 1; i < items.length; i++) {
    const diff = Math.abs(items[i].photoTimestamp - target)
    if (diff < bestDiff) {
      bestIndex = i
      bestDiff = diff
    }
  }

  const start = Math.max(0, bestIndex - radius)
  const end = Math.min(items.length, bestIndex + radius + 1)

  return {
    photos: items.slice(start, end),
    selectedIndex: bestIndex - start,
  }
}

export async function getDriveFileMetadata(id: string, accessToken?: string) {
  const cached = photoCache?.items.find((item) => item.id === id)
  if (cached && photoCache && Date.now() < photoCache.expiresAt) {
    return {
      id: cached.id,
      name: cached.name,
      mimeType: cached.mimeType,
      thumbnailLink: cached.thumbnailLink,
    }
  }

  const res = await driveFetch(`/files/${id}?fields=id,name,mimeType,thumbnailLink`, accessToken)
  return (await res.json()) as {
    id: string
    name: string
    mimeType: string
    thumbnailLink?: string | null
  }
}
