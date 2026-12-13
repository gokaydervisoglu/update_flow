// Shared by /api/download and /api/latest. Reads the newest GitHub release
// and keeps it in memory for a few minutes, so visitors never hit GitHub's
// API limits themselves.
const API = 'https://api.github.com/repos/gokaydervisoglu/update_flow/releases/latest';
export const RELEASES = 'https://github.com/gokaydervisoglu/update_flow/releases/latest';

const PATTERNS = {
  windows: /setup\.exe$/i,
  deb: /\.deb$/i,
  appimage: /\.AppImage$/i,
};

let cached = null;
let cachedAt = 0;
const TTL = 5 * 60 * 1000;

export async function latest() {
  if (cached && Date.now() - cachedAt < TTL) return cached;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'updateflow-site' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(API, { headers });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const data = await res.json();
  const files = {};
  for (const [key, re] of Object.entries(PATTERNS)) {
    const asset = (data.assets || []).find((a) => re.test(a.name));
    if (asset) files[key] = asset.browser_download_url;
  }
  cached = { version: String(data.tag_name || '').replace(/^v?/, 'v'), files };
  cachedAt = Date.now();
  return cached;
}
