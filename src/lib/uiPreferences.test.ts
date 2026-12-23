import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyUiAppearance,
  applyUiDensity,
  defaultUiPreferences,
  isSidebarViewVisible,
  readUiPreferences,
  resolveEffectiveView,
  sanitizeUiPreferences,
  saveUiPreferences,
  UI_PREFERENCES_KEY,
  visibleViewsForPlatform,
} from "./uiPreferences";

describe("uiPreferences", () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.surface;
    delete document.documentElement.dataset.accent;
    vi.restoreAllMocks();
  });

  it("varsayılan tercihleri güvenli biçimde döndürür (varsayılan Gece + İndigo) ve bozuk JSON'da sıfırlar", () => {
    const defaults = defaultUiPreferences();
    expect(defaults.surface).toBe("midnight");
    expect(defaults.accent).toBe("indigo");
    expect(readUiPreferences()).toEqual(defaults);
    localStorage.setItem(UI_PREFERENCES_KEY, "{bozuk-json");
    expect(readUiPreferences()).toEqual(defaults);
  });

  it("zemin, vurgu, yoğunluk, kilitli sekmeler ve varsayılan açılış ekranını doğrular", () => {
    const clean = sanitizeUiPreferences({
      surface: "light",
      accent: "mono",
      density: "compact",
      defaultView: "snap",
      hiddenSidebarViews: ["dashboard", "settings", "snap", "unknown-id"],
      showSidebarBadges: false,
      dashboardSections: { cardApt: false, linuxSourcesBanner: false },
    });

    expect(clean.surface).toBe("light");
    expect(clean.accent).toBe("mono");
    expect(clean.density).toBe("compact");
    expect(clean.hiddenSidebarViews).toEqual(["snap"]);
    // snap gizli olduğu için varsayılan açılış ekranı güvenli şekilde Genel Bakış'a döner.
    expect(clean.defaultView).toBe("dashboard");
    expect(clean.showSidebarBadges).toBe(false);
    expect(clean.dashboardSections.cardApt).toBe(false);
    expect(clean.dashboardSections.linuxSourcesBanner).toBe(false);
    expect(clean.dashboardSections.cardApps).toBe(true);

    // Bilinmeyen zemin/vurgu değerleri varsayılana düşer.
    const fallback = sanitizeUiPreferences({ surface: "rainbow", accent: "neon-pink" });
    expect(fallback.surface).toBe("midnight");
    expect(fallback.accent).toBe("indigo");

    // Eski tekli `theme` kaydı yeni zemin+vurgu çiftine göç eder.
    expect(sanitizeUiPreferences({ theme: "obsidian" })).toMatchObject({
      surface: "carbon",
      accent: "mono",
    });
    expect(sanitizeUiPreferences({ theme: "oled" })).toMatchObject({
      surface: "oled",
      accent: "mono",
    });
  });

  it("kalıcı kayıt yapar ve gizli/devre dışı sekmelerde Genel Bakış'a yönlendirir", () => {
    const saved = saveUiPreferences({
      ...defaultUiPreferences(),
      surface: "oled",
      accent: "steel",
      density: "compact",
      defaultView: "apt",
      hiddenSidebarViews: ["snap"],
    });
    expect(readUiPreferences()).toEqual(saved);

    expect(isSidebarViewVisible("dashboard", saved)).toBe(true);
    expect(isSidebarViewVisible("settings", saved)).toBe(true);
    expect(isSidebarViewVisible("snap", saved)).toBe(false);
    expect(isSidebarViewVisible("developer", saved, false)).toBe(false);

    expect(visibleViewsForPlatform("linux", saved, true)).not.toContain("snap");
    expect(resolveEffectiveView("snap", "linux", saved, true)).toBe("dashboard");
    expect(resolveEffectiveView("apt", "linux", saved, true)).toBe("apt");
  });

  it("zemin/vurgu ve kompakt yoğunluk özniteliklerini belge köküne uygular", () => {
    applyUiAppearance("light", "mono");
    expect(document.documentElement.dataset.surface).toBe("light");
    expect(document.documentElement.dataset.accent).toBe("mono");

    applyUiDensity("compact");
    expect(document.documentElement.dataset.density).toBe("compact");
    applyUiDensity("standard");
    expect(document.documentElement.dataset.density).toBeUndefined();

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => saveUiPreferences(defaultUiPreferences())).not.toThrow();
  });

  it("eski updateflow.developerEnabled=false tercihini Sol Menü gizli listesine aktarır", () => {
    localStorage.setItem("updateflow.developerEnabled", "false");
    const migrated = readUiPreferences();
    expect(migrated.hiddenSidebarViews).toContain("developer");
    expect(localStorage.getItem("updateflow.developerEnabled")).toBeNull();
  });
});
