import { describe, expect, it } from "vitest";
import { CHANGELOG } from "./changelog";

function parts(version: string): [number, number, number] {
  return version.split(".").map(Number) as [number, number, number];
}

function isNewer(a: string, b: string): boolean {
  const [aMajor, aMinor, aPatch] = parts(a);
  const [bMajor, bMinor, bPatch] = parts(b);
  if (aMajor !== bMajor) return aMajor > bMajor;
  if (aMinor !== bMinor) return aMinor > bMinor;
  return aPatch > bPatch;
}

describe("CHANGELOG", () => {
  it("azalan sırada; sürümler benzersiz; her girişte en az bir madde", () => {
    expect(CHANGELOG.length).toBeGreaterThan(1);
    for (let i = 1; i < CHANGELOG.length; i++) {
      expect(isNewer(CHANGELOG[i - 1].version, CHANGELOG[i].version)).toBe(true);
    }
    expect(new Set(CHANGELOG.map((release) => release.version)).size).toBe(CHANGELOG.length);
    for (const release of CHANGELOG) {
      expect(release.highlights.length).toBeGreaterThan(0);
    }
  });

  it("sürüm ve tarih alanları beklenen biçimdedir", () => {
    for (const release of CHANGELOG) {
      expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
