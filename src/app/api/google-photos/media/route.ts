import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { fetchAlbums, fetchMediaItems, refreshAccessToken } from '@/lib/google-photos';

export async function GET(req: NextRequest) {
  const cookieStore = await cookies();
  let accessToken = cookieStore.get('gp_access_token')?.value;
  const refreshToken = cookieStore.get('gp_refresh_token')?.value;

  if (!accessToken && refreshToken) {
    try {
      const refreshed = await refreshAccessToken(refreshToken);
      accessToken = refreshed.access_token;
    } catch {
      return NextResponse.json({ error: 'Session expired. Please reconnect.' }, { status: 401 });
    }
  }

  if (!accessToken) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const albumTitle = req.nextUrl.searchParams.get('album') ?? '葵ちゃんの記録';

  try {
    const albums = await fetchAlbums(accessToken);
    const album = albums.find((a) => a.title === albumTitle);

    if (!album) {
      const available = albums.map((a) => a.title);
      return NextResponse.json(
        { error: `「${albumTitle}」アルバムが見つかりません`, availableAlbums: available },
        { status: 404 }
      );
    }

    const items = await fetchMediaItems(accessToken, album.id);
    return NextResponse.json({ items, albumTitle: album.title, total: items.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    if (message.includes('401')) {
      return NextResponse.json({ error: 'Session expired. Please reconnect.' }, { status: 401 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
