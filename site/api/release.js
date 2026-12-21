// Shared GitHub release data for the site and its download endpoints.
const API = 'https://api.github.com/repos/gokaydervisoglu/update_flow/releases/latest';
export const RELEASES = 'https://github.com/gokaydervisoglu/update_flow/releases/latest';
export const RELEASE_CACHE_CONTROL = 'public, max-age=0, s-maxage=60';

const PATTERNS = {
  windows: /setup\.exe$/i,
  deb: /\.deb$/i,
  appimage: /\.AppImage$/i,
};

let cached = null;
let cachedAt = 0;
const TTL = 60 * 1000;

export async function latest() {
  if (cached && Date.now() - cachedAt < TTL) return cached;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'updateflow-site' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(API, { headers });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const data = await res.json();
  const version = data.tag_name;
  if (typeof version !== 'string' || !/^v?\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('GitHub release has no stable version tag');
  }

  const files = Object.create(null);
  for (const [key, re] of Object.entries(PATTERNS)) {
    const asset = (data.assets || []).find((a) => re.test(a.name));
    if (asset?.browser_download_url) files[key] = asset.browser_download_url;
  }
  cached = { version: version.startsWith('v') ? version : `v${version}`, files };
  cachedAt = Date.now();
  return cached;
}
