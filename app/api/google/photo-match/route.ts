import { findPhotoWindow } from '@/lib/google'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const at = searchParams.get('at')
  if (!at) return new Response('Missing time', { status: 400 })

  const match = await findPhotoWindow(at, 3)
  if (!match) return Response.json({ photos: [], selectedIndex: 0 })

  return Response.json({
    photos: match.photos.map((photo) => ({
      id: photo.id,
      name: photo.name,
      photoTime: photo.photoTime,
      url: `/api/google/file/${photo.id}`,
      previewUrl: `/api/google/file/${photo.id}?mode=preview`,
    })),
    selectedIndex: match.selectedIndex,
  })
}
