import { latest, RELEASE_CACHE_CONTROL, RELEASES } from './release.js';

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
      'Cache-Control': target === RELEASES ? 'no-store' : RELEASE_CACHE_CONTROL,
    },
  });
}
