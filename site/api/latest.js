import { latest } from './release.js';

// Version number for the page badges, cached at the edge.
export async function GET() {
  try {
    const rel = await latest();
    return Response.json({ version: rel.version }, {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600' },
    });
  } catch {
    return Response.json({ version: null }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
