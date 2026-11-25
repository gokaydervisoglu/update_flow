import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("./store", () => ({
  useStore: () => mocks.state,
  StoreProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

/**
 * App içinde render olan bileşenlerin okuduğu store alanları:
 * AppShell: platform. WingetMissingBanner: wingetAvailable.
 * Sidebar: platform, appVersion, winget, wu, linuxApps, apt, snap, npm, upgrading, sys.
 * Dashboard (Windows dalı): winget, wingetLoading, wingetError, wu, wuLoading, wuError,
 *   gpus, sys, upgrading, upgrade, wingetVer, lastRun, pkgRun.
 * Dashboard (Linux dalı): apt, aptLoading, aptError, aptSec, linuxApps, linuxAppsLoading,
 *   linuxAppsError, snap, snapLoading, snapError, npm, npmLoading, npmError, sys,
 *   upgrading, upgradeAllLinux.
 * CancelButton (yalnız Windows Dashboard'unda): upgrading, cancelling, cancel, killWinget.
 * CloseRequestDialog: closeRequested, dismissCloseRequest, confirmCloseRequest.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "unknown",
    wingetAvailable: null,
    // Sidebar
    appVersion: null,
    winget: [],
    wu: [],
    linuxApps: [],
    apt: [],
    snap: [],
    npm: [],
    upgrading: false,
    sys: null,
    // Dashboard — Windows dalı + CancelButton
    wingetLoading: false,
    wingetError: null,
    wuLoading: false,
    wuError: null,
    gpus: [],
    upgrade: vi.fn(),
    wingetVer: null,
    lastRun: null,
    pkgRun: {},
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    // Dashboard — Linux dalı
    aptLoading: false,
    aptError: null,
    aptSec: null,
    linuxAppsLoading: false,
    linuxAppsError: null,
    snapLoading: false,
    snapError: null,
    npmLoading: false,
    npmError: null,
    upgradeAllLinux: vi.fn(),
    // CloseRequestDialog
    closeRequested: false,
    dismissCloseRequest: vi.fn(),
    confirmCloseRequest: vi.fn(),
    ...patch,
  };
}

const renderApp = () => render(<App />);

describe("App — açılış (D4.2)", () => {
  it("platform bilinmiyorken nötr iskelet görünür; platforma özgü menü çizilmez", () => {
    setState({ platform: "unknown" });
    renderApp();
    expect(screen.getByRole("status", { name: "Platform algılanıyor" })).toBeInTheDocument();
    expect(screen.getByText("Genel Bakış")).toBeInTheDocument();
    expect(screen.queryByText("Windows Update")).toBeNull();
    expect(screen.queryByText("Sistem Paketleri")).toBeNull();
  });

  it("Linux'ta Sistem Paketleri menüsü vardır; Windows menüsü yoktur", () => {
    setState({ platform: "linux" });
    renderApp();
    expect(screen.getByText("Sistem Paketleri")).toBeInTheDocument();
    expect(screen.queryByText("Windows Update")).toBeNull();
    expect(screen.queryByRole("status", { name: "Platform algılanıyor" })).toBeNull();
  });

  it("Windows'ta Windows Update menüsü vardır; Linux menüsü yoktur", () => {
    setState({ platform: "windows" });
    renderApp();
    expect(screen.getByText("Windows Update")).toBeInTheDocument();
    expect(screen.queryByText("Sistem Paketleri")).toBeNull();
  });
});
