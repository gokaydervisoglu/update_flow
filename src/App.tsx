import { useState } from "react";
import { StoreProvider, useStore } from "./store";
import { Sidebar } from "./components/Sidebar";
import { CloseRequestDialog } from "./components/CloseRequestDialog";
import { Dashboard } from "./components/Dashboard";
// Windows view'ları
import { WingetView } from "./components/WingetView";
import { WindowsUpdateView } from "./components/WindowsUpdateView";
import { DriversView } from "./components/DriversView";
// Linux view'ları
import { AptView } from "./components/AptView";
import { LinuxApplicationsView } from "./components/LinuxApplicationsView";
import { SnapView } from "./components/SnapView";
import { NpmView } from "./components/NpmView";
import { LogView } from "./components/LogView";
import { AlertTriangle, ExternalLink } from "lucide-react";
import type { ViewId } from "./types";

function WingetMissingBanner() {
  const { wingetAvailable } = useStore();
  if (wingetAvailable !== false) return null;
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-6 py-3">
      <div className="mx-auto flex max-w-5xl items-start gap-3">
        <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-400" />
        <div className="text-sm">
          <span className="font-medium text-amber-300">
            winget (App Installer) bu bilgisayarda bulunamadı.
          </span>{" "}
          <span className="text-amber-300/80">
            Windows Update ve sürücü bilgisi çalışır; paket güncellemeleri için
            App Installer gereklidir.
          </span>{" "}
          <a
            href="https://aka.ms/getwinget"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-amber-300 underline underline-offset-2 hover:text-amber-200"
          >
            Microsoft Store'dan kur <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}

/** Platform algılanana kadar ana alanı dolduran nötr yükleme iskeleti (D4.2):
 *  platforma özgü hiçbir görünüm çizilmez. */
function StartupSkeleton() {
  return (
    <div role="status" aria-label="Platform algılanıyor" className="space-y-4">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-800/60" />
      <div className="h-4 w-72 animate-pulse rounded-lg bg-slate-800/40" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" />
        <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" />
        <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" />
      </div>
    </div>
  );
}

function AppShell() {
  const [view, setView] = useState<ViewId>("dashboard");
  const { platform } = useStore();

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <WingetMissingBanner />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar view={view} onSelect={setView} />
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl">
            {platform === "unknown" ? (
              <StartupSkeleton />
            ) : (
              <>
                {view === "dashboard" && <Dashboard onNavigate={setView} />}
                {/* Windows — yalnız Windows'ta çizilir */}
                {platform === "windows" && view === "winget" && <WingetView />}
                {platform === "windows" && view === "windows-update" && <WindowsUpdateView />}
                {platform === "windows" && view === "drivers" && <DriversView />}
                {/* Linux — yalnız Linux'ta çizilir */}
                {platform === "linux" && view === "linux-apps" && <LinuxApplicationsView />}
                {platform === "linux" && view === "apt" && <AptView />}
                {platform === "linux" && view === "snap" && <SnapView />}
                {platform === "linux" && view === "npm" && <NpmView />}
                {/* Ortak */}
                {view === "log" && <LogView />}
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
