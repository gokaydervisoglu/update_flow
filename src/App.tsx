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

function AppShell() {
  const [view, setView] = useState<ViewId>("dashboard");

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <WingetMissingBanner />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar view={view} onSelect={setView} />
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl">
            {view === "dashboard" && <Dashboard onNavigate={setView} />}
            {/* Windows */}
            {view === "winget" && <WingetView />}
            {view === "windows-update" && <WindowsUpdateView />}
            {view === "drivers" && <DriversView />}
            {/* Linux */}
            {view === "linux-apps" && <LinuxApplicationsView />}
            {view === "apt" && <AptView />}
            {view === "snap" && <SnapView />}
            {view === "npm" && <NpmView />}
            {/* Ortak */}
            {view === "log" && <LogView />}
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
