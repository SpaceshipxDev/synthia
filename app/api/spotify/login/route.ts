import { getSpotifyRedirectUri, spotifyAuthorizeUrl } from '@/lib/spotify'

export async function GET(request: Request) {
  return Response.redirect(spotifyAuthorizeUrl(getSpotifyRedirectUri(request)))
}
