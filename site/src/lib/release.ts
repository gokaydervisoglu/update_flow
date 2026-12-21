import { latest } from '../../api/release.js';

export type Release = { version: string };

export async function getRelease(): Promise<Release> {
  try {
    return await latest();
  } catch {
    return { version: '' };
  }
}
