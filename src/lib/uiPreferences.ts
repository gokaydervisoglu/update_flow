import type { Platform, ViewId } from "../types";

export type UiDensity = "standard" | "compact";
export type UiTheme = "purple" | "obsidian" | "steel" | "oled";

export const UI_THEMES: readonly UiTheme[] = ["purple", "obsidian", "steel", "oled"];

export type DashboardSectionId =
  // Linux kartlar & bölümler
  | "securityAlert"
  | "cardApps"
  | "cardApt"
  | "cardSnap"
  | "linuxSourcesBanner"
  | "developerBanner"
  | "pendingApps"
  | "pendingSystem"
  // Windows kartlar & bölümler
  | "lastRun"
  | "cardWinget"
  | "cardWindowsUpdate"
  | "cardGpu"
  | "pendingWinget";

export interface UiPreferences {
  theme: UiTheme;
  density: UiDensity;
  defaultView: ViewId;
  showSidebarBadges: boolean;
  showSystemCardInSidebar: boolean;
  hiddenSidebarViews: ViewId[];
  dashboardSections: Record<DashboardSectionId, boolean>;
}

/** Her zaman görünür kalması zorunlu kritik sekmeler. */
export const LOCKED_SIDEBAR_VIEWS: readonly ViewId[] = ["dashboard", "settings"];

export const LINUX_SIDEBAR_VIEWS: readonly ViewId[] = [
  "dashboard",
  "linux-apps",
  "apt",
  "snap",
  "linux-sources",
  "developer",
  "history",
  "log",
  "diagnostics",
  "settings",
];

export const WINDOWS_SIDEBAR_VIEWS: readonly ViewId[] = [
  "dashboard",
  "winget",
  "windows-update",
  "drivers",
  "history",
  "log",
  "diagnostics",
  "settings",
];

const ALL_VIEW_IDS: ReadonlySet<string> = new Set<ViewId>([
  "dashboard",
  "history",
  "log",
  "diagnostics",
  "settings",
  "winget",
  "windows-update",
  "drivers",
  "linux-apps",
  "apt",
  "snap",
  "linux-sources",
  "developer",
]);

const DEFAULT_DASHBOARD_SECTIONS: Record<DashboardSectionId, boolean> = {
  securityAlert: true,
  cardApps: true,
  cardApt: true,
  cardSnap: true,
  linuxSourcesBanner: true,
  developerBanner: true,
  pendingApps: true,
  pendingSystem: true,
  lastRun: true,
  cardWinget: true,
  cardWindowsUpdate: true,
  cardGpu: true,
  pendingWinget: true,
};

export const UI_PREFERENCES_KEY = "updateflow.uiPreferences.v1";
const LEGACY_DEVELOPER_KEY = "updateflow.developerEnabled";

export function defaultUiPreferences(): UiPreferences {
  return {
    theme: "purple",
    density: "standard",
    defaultView: "dashboard",
    showSidebarBadges: true,
    showSystemCardInSidebar: true,
    hiddenSidebarViews: [],
    dashboardSections: { ...DEFAULT_DASHBOARD_SECTIONS },
  };
}

export function isLockedSidebarView(id: ViewId): boolean {
  return LOCKED_SIDEBAR_VIEWS.includes(id);
}

export function sanitizeUiPreferences(raw: unknown): UiPreferences {
  const base = defaultUiPreferences();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;

  const theme: UiTheme =
    typeof obj.theme === "string" && (UI_THEMES as readonly string[]).includes(obj.theme)
      ? (obj.theme as UiTheme)
      : "purple";
  const density: UiDensity = obj.density === "compact" ? "compact" : "standard";
  const showSidebarBadges =
    typeof obj.showSidebarBadges === "boolean" ? obj.showSidebarBadges : base.showSidebarBadges;
  const showSystemCardInSidebar =
    typeof obj.showSystemCardInSidebar === "boolean"
      ? obj.showSystemCardInSidebar
      : base.showSystemCardInSidebar;

  const hiddenSet = new Set<ViewId>();
  if (Array.isArray(obj.hiddenSidebarViews)) {
    for (const item of obj.hiddenSidebarViews) {
      if (typeof item === "string" && ALL_VIEW_IDS.has(item)) {
        const viewId = item as ViewId;
        if (!isLockedSidebarView(viewId)) {
          hiddenSet.add(viewId);
        }
      }
    }
  }
  const hiddenSidebarViews = [...hiddenSet];

  let defaultView: ViewId = "dashboard";
  if (
    typeof obj.defaultView === "string" &&
    ALL_VIEW_IDS.has(obj.defaultView) &&
    !hiddenSet.has(obj.defaultView as ViewId)
  ) {
    defaultView = obj.defaultView as ViewId;
  }

  const dashboardSections = { ...DEFAULT_DASHBOARD_SECTIONS };
  if (obj.dashboardSections && typeof obj.dashboardSections === "object") {
    const src = obj.dashboardSections as Record<string, unknown>;
    for (const key of Object.keys(DEFAULT_DASHBOARD_SECTIONS) as DashboardSectionId[]) {
      if (typeof src[key] === "boolean") {
        dashboardSections[key] = src[key];
      }
    }
  }

  return {
    theme,
    density,
    defaultView,
    showSidebarBadges,
    showSystemCardInSidebar,
    hiddenSidebarViews,
    dashboardSections,
  };
}

export function readUiPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(UI_PREFERENCES_KEY);
    const prefs = raw ? sanitizeUiPreferences(JSON.parse(raw)) : defaultUiPreferences();
    // Eski "Genel > Geliştirici Araçları" anahtarı kapalıysa bir kez Sol Menü tercihine aktar.
    const legacyDev = localStorage.getItem(LEGACY_DEVELOPER_KEY);
    if (legacyDev !== null) {
      localStorage.removeItem(LEGACY_DEVELOPER_KEY);
      if (legacyDev === "false" && !prefs.hiddenSidebarViews.includes("developer")) {
        return saveUiPreferences({
          ...prefs,
          hiddenSidebarViews: [...prefs.hiddenSidebarViews, "developer"],
          defaultView: prefs.defaultView === "developer" ? "dashboard" : prefs.defaultView,
        });
      }
    }
    return prefs;
  } catch {
    return defaultUiPreferences();
  }
}

export function saveUiPreferences(prefs: UiPreferences): UiPreferences {
  const clean = sanitizeUiPreferences(prefs);
  try {
    localStorage.setItem(UI_PREFERENCES_KEY, JSON.stringify(clean));
  } catch {
    /* Depolama kapalıysa yalnız mevcut oturumda geçerli kalır. */
  }
  return clean;
}

export function applyUiTheme(theme: UiTheme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
}

export function applyUiDensity(density: UiDensity): void {
  if (typeof document === "undefined") return;
  if (density === "compact") {
    document.documentElement.dataset.density = "compact";
  } else {
    delete document.documentElement.dataset.density;
  }
}

export function isSidebarViewVisible(
  id: ViewId,
  prefs: UiPreferences,
  developerEnabled = true,
): boolean {
  if (id === "developer" && !developerEnabled) return false;
  if (isLockedSidebarView(id)) return true;
  return !prefs.hiddenSidebarViews.includes(id);
}

export function platformViews(platform: Platform): readonly ViewId[] {
  if (platform === "linux") return LINUX_SIDEBAR_VIEWS;
  if (platform === "windows") return WINDOWS_SIDEBAR_VIEWS;
  return ["dashboard", "log", "diagnostics", "settings"];
}

export function visibleViewsForPlatform(
  platform: Platform,
  prefs: UiPreferences,
  developerEnabled = true,
): ViewId[] {
  return platformViews(platform).filter((id) =>
    isSidebarViewVisible(id, prefs, developerEnabled),
  );
}

export function resolveEffectiveView(
  candidate: ViewId,
  platform: Platform,
  prefs: UiPreferences,
  developerEnabled = true,
): ViewId {
  const visible = visibleViewsForPlatform(platform, prefs, developerEnabled);
  return visible.includes(candidate) ? candidate : "dashboard";
}
