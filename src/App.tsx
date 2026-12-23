import { applyLanguage, readPreference, type Preference, t } from "./i18n";
import { DiagnosticsView } from "./components/DiagnosticsView";
import { useCallback, useEffect, useRef, useState } from "react";
import { StoreProvider, useStore } from "./store";
import { api } from "./lib/api";
import {
  applyUiAppearance,
  applyUiDensity,
  defaultUiPreferences,
  isSidebarViewVisible,
  readUiPreferences,
  resolveEffectiveView,
  saveUiPreferences,
  type UiPreferences,
} from "./lib/uiPreferences";
import { Sidebar } from "./components/Sidebar";
import { SettingsView } from "./components/SettingsView";
import { CloseRequestDialog } from "./components/CloseRequestDialog";
import { Dashboard } from "./components/Dashboard";
// Windows view'ları
import { WingetView } from "./components/WingetView";
import { WindowsUpdateView } from "./components/WindowsUpdateView";
import { DriversView } from "./components/DriversView";
// Linux view'ları
import { AptView } from "./components/AptView";
import { LinuxApplicationsView } from "./components/LinuxApplicationsView";
import { LinuxSourcesView } from "./components/LinuxSourcesView";
import { DeveloperToolsView } from "./components/DeveloperToolsView";
import { SnapView } from "./components/SnapView";
import { LogView } from "./components/LogView";
import { HistoryView } from "./components/HistoryView";
import { AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import type { ViewId } from "./types";

function WingetMissingBanner() {
  const { wingetAvailable, wingetCheckError, recheckWinget } = useStore();
  const [storeError, setStoreError] = useState<string | null>(null);
  const [rechecking, setRechecking] = useState(false);

  if (wingetAvailable !== false) return null;

  const openStore = async () => {
    setStoreError(null);
    try {
      await api.openAppInstallerStore();
    } catch (e) {
      setStoreError(typeof e === "string" ? e : e instanceof Error ? e.message : String(e));
    }
  };

  const handleRecheck = async () => {
    setRechecking(true);
    try {
      await recheckWinget();
    } finally {
      setRechecking(false);
    }
  };

  return (
    <div className="border-b border-warn-border bg-warn-bg px-6 py-2.5">
      <div className="mx-auto flex max-w-5xl items-start gap-3">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />
        <div className="min-w-0 flex-1 text-xs leading-5">
          <div>
            <span className="font-semibold text-warn-text">
              {t("couldNotStartWingetAppInstaller")}
            </span>{" "}
            <span className="text-warn-text/85">{t("windowsUpdateAndDriverInformationAre")}</span>{" "}
            <button
              type="button"
              onClick={() => void openStore()}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-warn-text underline underline-offset-2 hover:opacity-80"
            >
              {t("installFromMicrosoftStore")} <ExternalLink size={11} />
            </button>{" "}
            <button
              type="button"
              disabled={rechecking}
              onClick={() => void handleRecheck()}
              className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded-control border border-warn-border bg-surface px-2 py-0.5 text-[11px] font-medium text-warn-text hover:bg-surface-2 disabled:opacity-50"
            >
              <RefreshCw size={11} className={rechecking ? "animate-spin" : ""} /> {t("retry")}
            </button>
          </div>
          {wingetCheckError && (
            <p className="mt-1 whitespace-pre-line text-xs text-warn-text/85">{wingetCheckError}</p>
          )}
          {storeError && <p className="mt-1 text-xs text-danger">{storeError}</p>}
        </div>
      </div>
    </div>
  );
}

/** Platform algılanana kadar ana alanı dolduran nötr yükleme iskeleti (D4.2):
 *  platforma özgü hiçbir görünüm çizilmez. */
function StartupSkeleton() {
  return (
    <div role="status" aria-label={t("detectingPlatform")} className="space-y-4">
      <div className="h-6 w-48 animate-pulse rounded-control bg-surface-2" />
      <div className="h-4 w-72 animate-pulse rounded-control bg-surface" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div className="h-28 animate-pulse rounded-card border border-edge bg-surface" />
        <div className="h-28 animate-pulse rounded-card border border-edge bg-surface" />
        <div className="h-28 animate-pulse rounded-card border border-edge bg-surface" />
      </div>
    </div>
  );
}

function AppShell() {
  const [choice, setChoice] = useState(readPreference);
  const [locale, setLocale] = useState(() => applyLanguage(choice));
  useEffect(() => {
    void api.setLanguage?.(locale).catch(() => {});
  }, [locale]);
  useEffect(() => {
    if (choice !== "system") return;
    const sync = () => setLocale(applyLanguage("system"));
    window.addEventListener("languagechange", sync);
    return () => window.removeEventListener("languagechange", sync);
  }, [choice]);

  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(readUiPreferences);
  const [view, setView] = useState<ViewId>("dashboard");
  const startupApplied = useRef(false);
  const { platform, setAdminOnce, setOpenNvidiaAfterUpdate } = useStore();

  useEffect(() => {
    applyUiAppearance(uiPrefs.surface, uiPrefs.accent);
  }, [uiPrefs.surface, uiPrefs.accent]);

  useEffect(() => {
    applyUiDensity(uiPrefs.density);
  }, [uiPrefs.density]);

  // Platform ilk kez algılandığında kullanıcının seçtiği varsayılan açılış ekranına geç.
  useEffect(() => {
    if (platform === "unknown" || startupApplied.current) return;
    startupApplied.current = true;
    const effective = resolveEffectiveView(uiPrefs.defaultView, platform, uiPrefs, true);
    if (effective !== "dashboard") {
      setView(effective);
    }
  }, [platform, uiPrefs]);

  // Açık olan sekme gizlenirse Genel Bakış'a dön.
  useEffect(() => {
    if (platform === "unknown") return;
    if (!isSidebarViewVisible(view, uiPrefs, true)) {
      setView("dashboard");
    }
  }, [platform, view, uiPrefs]);

  const handleSelectView = useCallback((next: ViewId) => {
    startupApplied.current = true;
    setView(next);
  }, []);

  const handleUpdateUiPrefs = useCallback((updater: (prev: UiPreferences) => UiPreferences) => {
    setUiPrefs((prev) => saveUiPreferences(updater(prev)));
  }, []);

  const handleLanguageChange = useCallback((next: Preference) => {
    setChoice(next);
    setLocale(applyLanguage(next, true));
  }, []);

  const handleResetDefaults = useCallback(() => {
    const resetPrefs = saveUiPreferences(defaultUiPreferences());
    setUiPrefs(resetPrefs);
    applyUiAppearance(resetPrefs.surface, resetPrefs.accent);
    applyUiDensity(resetPrefs.density);
    setChoice("system");
    setLocale(applyLanguage("system", true));
    setAdminOnce?.(true);
    setOpenNvidiaAfterUpdate?.(true);
  }, [setAdminOnce, setOpenNvidiaAfterUpdate]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      <WingetMissingBanner />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar uiPrefs={uiPrefs} view={view} onSelect={handleSelectView} />
        <main className="uf-main flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl">
            {platform === "unknown" ? (
              <StartupSkeleton />
            ) : (
              <>
                {view === "dashboard" && (
                  <Dashboard sections={uiPrefs.dashboardSections} onNavigate={handleSelectView} />
                )}
                {/* Windows — yalnız Windows'ta çizilir */}
                {platform === "windows" && view === "winget" && <WingetView />}
                {platform === "windows" && view === "windows-update" && <WindowsUpdateView />}
                {platform === "windows" && view === "drivers" && <DriversView />}
                {/* Linux — yalnız Linux'ta çizilir */}
                {platform === "linux" && view === "linux-apps" && <LinuxApplicationsView />}
                {platform === "linux" && view === "apt" && <AptView />}
                {platform === "linux" && view === "snap" && <SnapView />}
                {platform === "linux" && view === "linux-sources" && <LinuxSourcesView />}
                {platform === "linux" && view === "developer" && <DeveloperToolsView />}
                {view === "settings" && (
                  <SettingsView
                    languageChoice={choice}
                    onLanguageChange={handleLanguageChange}
                    developerEnabled
                    uiPrefs={uiPrefs}
                    onUpdateUiPrefs={handleUpdateUiPrefs}
                    onResetDefaults={handleResetDefaults}
                  />
                )}
                {view === "history" && <HistoryView />}
                {view === "log" && <LogView />}
                {view === "diagnostics" && <DiagnosticsView />}
              </>
            )}
          </div>
        </main>
      </div>
      {/* Güncelleme sürerken kapatma isteği gelirse onay sorar (D2). */}
      <CloseRequestDialog />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}
