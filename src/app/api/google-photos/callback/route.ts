import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');
  const baseUrl = process.env.NEXTAUTH_URL ?? `${req.nextUrl.protocol}//${req.nextUrl.host}`;

  if (error) {
    return NextResponse.redirect(
      new URL(`/aoi-birthday?error=${encodeURIComponent(error)}`, baseUrl)
    );
  }

  if (!code) {
    return NextResponse.redirect(new URL('/aoi-birthday?error=no_code', baseUrl));
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get('oauth_state')?.value;

  if (!state || state !== savedState) {
    return NextResponse.redirect(new URL('/aoi-birthday?error=invalid_state', baseUrl));
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: `${baseUrl}/api/google-photos/callback`,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(new URL('/aoi-birthday?error=token_exchange_failed', baseUrl));
  }

  const { access_token, refresh_token, expires_in } = await tokenRes.json();

  const response = NextResponse.redirect(new URL('/aoi-birthday?connected=true', baseUrl));

  response.cookies.set('gp_access_token', access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    maxAge: expires_in ?? 3600,
    path: '/',
    sameSite: 'lax',
  });

  if (refresh_token) {
    response.cookies.set('gp_refresh_token', refresh_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
      sameSite: 'lax',
    });
  }

  response.cookies.delete('oauth_state');
  return response;
}
