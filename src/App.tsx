import { useState } from "react";
import { StoreProvider } from "./store";
import { Sidebar } from "./components/Sidebar";
import { Dashboard } from "./components/Dashboard";
import { WingetView } from "./components/WingetView";
import { WindowsUpdateView } from "./components/WindowsUpdateView";
import { DriversView } from "./components/DriversView";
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
            {view === "winget" && <WingetView />}
            {view === "windows-update" && <WindowsUpdateView />}
            {view === "drivers" && <DriversView />}
            {view === "log" && <LogView />}
          </div>
        </main>
      </div>
    </StoreProvider>
  );
}
