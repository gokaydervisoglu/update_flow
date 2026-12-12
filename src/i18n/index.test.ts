import { expect, it, vi } from "vitest";
import { CHANGELOG } from "../lib/changelog";
import { displayLine, milestone } from "../lib/activity";
import { applyLanguage, readPreference, resolveLanguage, t } from "./index";
import en from "./en.json";
import tr from "./tr.json";
import releases from "./releases.en.json";

it("sistem dilini çözer ve desteklenmeyen dillerde İngilizce kullanır", () => {
  expect(resolveLanguage("system", "tr-TR")).toBe("tr");
  expect(resolveLanguage("system", "TR")).toBe("tr");
  expect(resolveLanguage("system", "de-DE")).toBe("en");
  expect(resolveLanguage("en", "tr")).toBe("en");
  expect(resolveLanguage("tr", "en-US")).toBe("tr");
});

it("iki sözlüğün alanları, yer tutucuları ve sürüm notları eşleşir", () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
  const slots = (text: string) => text.match(/\{\d+\}/g)?.sort() ?? [];
  for (const key of Object.keys(tr) as (keyof typeof tr)[]) {
    expect(en[key].trim()).not.toBe("");
    expect(slots(en[key]), key).toEqual(slots(tr[key]));
  }
  for (const release of CHANGELOG) {
    expect(releases[release.version as keyof typeof releases]).toHaveLength(
      release.highlights.length,
    );
  }
});

it("depolama engellendiğinde seçim oturum içinde çalışır", () => {
  const fail = () => {
    throw new Error("Storage disabled");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(fail);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(fail);
  try {
    expect(readPreference()).toBe("system");
    expect(applyLanguage("en", true)).toBe("en");
    expect(t("pendingUpdates0", 3)).toBe("Pending updates: 3.");
    expect(displayLine("✔ APT komutu tamamlandı.")).toBe("✔ APT command completed.");
    expect(displayLine("example.app 1.0 2.0 winget")).toBe("example.app 1.0 2.0 winget");
    expect(
      milestone(
        { source: "APT", state: "running", stage: "" },
        "▶ APT · Paket dizini yenileniyor.",
      )?.stage,
    ).toBe(en.refreshingPackageLists);
  } finally {
    vi.restoreAllMocks();
    applyLanguage("tr");
  }
});
