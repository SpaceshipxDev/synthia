import { driveFetch, getDriveFileMetadata, getGoogleAccessToken } from '@/lib/google'
import convertHeic from 'heic-convert'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const { searchParams } = new URL(request.url)
  const mode = searchParams.get('mode')
  const accessToken = await getGoogleAccessToken()
  const metadata = await getDriveFileMetadata(id, accessToken)

  if (mode === 'preview' && metadata.thumbnailLink) {
    const preview = await fetch(metadata.thumbnailLink, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
    })

    if (preview.ok && preview.body) {
      return new Response(preview.body, {
        headers: {
          'Content-Type': preview.headers.get('Content-Type') || 'image/jpeg',
          'Cache-Control': 'private, max-age=1800, stale-while-revalidate=86400',
        },
      })
    }
  }

  const res = await driveFetch(`/files/${id}?alt=media`, accessToken)

  if (!res.ok || !res.body) {
    const text = await res.text()
    return new Response(text || 'Failed to load image', { status: res.status || 500 })
  }

  const sourceType = res.headers.get('Content-Type') || metadata.mimeType || 'image/jpeg'
  if (isHeicAsset(sourceType, metadata.name)) {
    try {
      const converted = await convertHeic({
        buffer: Buffer.from(await res.arrayBuffer()),
        format: 'JPEG',
        quality: 0.92,
      })
      const browserBytes = Uint8Array.from(converted)

      return new Response(browserBytes.buffer, {
        headers: {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, max-age=1800, stale-while-revalidate=86400',
        },
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown HEIC conversion error'
      return new Response(`Failed to convert HEIC image: ${message}`, { status: 500 })
    }
  }

  return new Response(res.body, {
    headers: {
      'Content-Type': sourceType,
      'Cache-Control': 'private, max-age=1800, stale-while-revalidate=86400',
    },
  })
}

function isHeicAsset(contentType: string, filename: string) {
  const normalizedType = contentType.toLowerCase()
  if (
    normalizedType === 'image/heic' ||
    normalizedType === 'image/heif' ||
    normalizedType === 'image/heic-sequence' ||
    normalizedType === 'image/heif-sequence'
  ) {
    return true
  }

  return /\.(heic|heif)$/i.test(filename)
}
