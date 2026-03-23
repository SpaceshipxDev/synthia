import { cookies } from 'next/headers'

export async function GET() {
  const cookieStore = await cookies()

  return Response.json({
    spotify: Boolean(cookieStore.get('spotify_access_token')?.value || cookieStore.get('spotify_refresh_token')?.value),
    google: Boolean(cookieStore.get('google_access_token')?.value || cookieStore.get('google_refresh_token')?.value),
  })
}