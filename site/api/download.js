import { latest, RELEASES } from './release.js';

// /download/windows, /download/deb, /download/appimage (see vercel.json)
// send the browser straight to the newest file, so the download starts
// without opening a GitHub page.
export async function GET(request) {
  const os = new URL(request.url).searchParams.get('os') || '';
  let target = RELEASES;
  try {
    const rel = await latest();
    target = rel.files[os] || RELEASES;
  } catch {}
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'Cache-Control': target === RELEASES ? 'no-store' : 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
    },
  });
}
