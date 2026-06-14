import { useState } from "react";
import { StoreProvider } from "./store";
import { Sidebar } from "./components/Sidebar";
import { Dashboard } from "./components/Dashboard";
// Windows view'ları
import { WingetView } from "./components/WingetView";
import { WindowsUpdateView } from "./components/WindowsUpdateView";
import { DriversView } from "./components/DriversView";
// Linux view'ları
import { AptView } from "./components/AptView";
import { SnapView } from "./components/SnapView";
import { NpmView } from "./components/NpmView";
import { LogView } from "./components/LogView";
import type { ViewId } from "./types";

export default function App() {
  const [view, setView] = useState<ViewId>("dashboard");

  return (
    <StoreProvider>
      <div className="flex h-screen overflow-hidden">
        <Sidebar view={view} onSelect={setView} />
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl">
            {view === "dashboard" && <Dashboard onNavigate={setView} />}
            {/* Windows */}
            {view === "winget" && <WingetView />}
            {view === "windows-update" && <WindowsUpdateView />}
            {view === "drivers" && <DriversView />}
            {/* Linux */}
            {view === "apt" && <AptView />}
            {view === "snap" && <SnapView />}
            {view === "npm" && <NpmView />}
            {/* Ortak */}
            {view === "log" && <LogView />}
          </div>
        </main>
      </div>
    </StoreProvider>
  );
}
