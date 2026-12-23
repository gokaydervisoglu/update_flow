import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyUiDensity,
  applyUiTheme,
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
    delete document.documentElement.dataset.theme;
    vi.restoreAllMocks();
  });

  it("varsayılan tercihleri güvenli biçimde döndürür (varsayılan tema mor) ve bozuk JSON'da sıfırlar", () => {
    const defaults = defaultUiPreferences();
    expect(defaults.theme).toBe("purple");
    expect(readUiPreferences()).toEqual(defaults);
    localStorage.setItem(UI_PREFERENCES_KEY, "{bozuk-json");
    expect(readUiPreferences()).toEqual(defaults);
  });

  it("tema, yoğunluk, kilitli sekmeler ve varsayılan açılış ekranını doğrular", () => {
    const clean = sanitizeUiPreferences({
      theme: "steel",
      density: "compact",
      defaultView: "snap",
      hiddenSidebarViews: ["dashboard", "settings", "snap", "unknown-id"],
      showSidebarBadges: false,
      dashboardSections: { cardApt: false, linuxSourcesBanner: false },
    });

    expect(clean.theme).toBe("steel");
    expect(clean.density).toBe("compact");
    expect(clean.hiddenSidebarViews).toEqual(["snap"]);
    // snap gizli olduğu için varsayılan açılış ekranı güvenli şekilde Genel Bakış'a döner.
    expect(clean.defaultView).toBe("dashboard");
    expect(clean.showSidebarBadges).toBe(false);
    expect(clean.dashboardSections.cardApt).toBe(false);
    expect(clean.dashboardSections.linuxSourcesBanner).toBe(false);
    expect(clean.dashboardSections.cardApps).toBe(true);

    // Bilinmeyen tema değeri varsayılan "purple" olur.
    expect(sanitizeUiPreferences({ theme: "neon-pink" }).theme).toBe("purple");
  });

  it("kalıcı kayıt yapar ve gizli/devre dışı sekmelerde Genel Bakış'a yönlendirir", () => {
    const saved = saveUiPreferences({
      ...defaultUiPreferences(),
      theme: "oled",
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

  it("tema ve kompakt yoğunluk özniteliklerini belge köküne uygular ve depolama hatalarına dayanıklıdır", () => {
    applyUiTheme("obsidian");
    expect(document.documentElement.dataset.theme).toBe("obsidian");
    applyUiTheme("purple");
    expect(document.documentElement.dataset.theme).toBe("purple");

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
