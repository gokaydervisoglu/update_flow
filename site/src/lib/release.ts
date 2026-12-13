import { RELEASES } from '../i18n';

export type Release = { version: string; exe: string; deb: string; appimage: string };

// Read the latest release once at build time. If GitHub can't be reached,
// every link falls back to the releases page, which always has the newest files.
export async function getRelease(): Promise<Release> {
  const fallback: Release = { version: '', exe: RELEASES, deb: RELEASES, appimage: RELEASES };
  try {
    const res = await fetch('https://api.github.com/repos/gokaydervisoglu/update_flow/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'updateflow-site-build' },
    });
    if (!res.ok) return fallback;
    const data: any = await res.json();
    const find = (re: RegExp) => data.assets?.find((a: any) => re.test(a.name))?.browser_download_url ?? RELEASES;
    return {
      version: String(data.tag_name ?? '').replace(/^v?/, 'v'),
      exe: find(/setup\.exe$/i),
      deb: find(/\.deb$/i),
      appimage: find(/\.AppImage$/i),
    };
  } catch {
    return fallback;
  }
}
