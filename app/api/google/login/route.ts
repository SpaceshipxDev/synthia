import { googleAuthorizeUrl } from '@/lib/google'

export async function GET(request: Request) {
  return Response.redirect(googleAuthorizeUrl(request))
}
