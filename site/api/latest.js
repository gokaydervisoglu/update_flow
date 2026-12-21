import { latest, RELEASE_CACHE_CONTROL } from './release.js';

// A single response keeps the version badges and download buttons in sync.
export async function GET() {
  try {
    const rel = await latest();
    return Response.json(rel, {
      headers: { 'Cache-Control': RELEASE_CACHE_CONTROL },
    });
  } catch {
    return Response.json({ version: null }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
