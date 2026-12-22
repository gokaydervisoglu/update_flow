import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

const mocks = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  openAppInstallerStore: vi.fn(() => Promise.resolve()),
}));
vi.mock("./store", () => ({
  useStore: () => mocks.state,
  StoreProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("./lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      openAppInstallerStore: mocks.openAppInstallerStore,
    },
  };
});

/**
 * App içinde render olan bileşenlerin okuduğu store alanları:
 * AppShell: platform. WingetMissingBanner: wingetAvailable.
 * Sidebar: platform, appVersion, winget, wu, linuxApps, apt, snap, upgrading, sys.
 * Dashboard (Windows dalı): winget, wingetLoading, wingetError, wu, wuLoading, wuError,
 *   gpus, sys, upgrading, upgrade, wingetVer, lastRun, pkgRun.
 * Dashboard (Linux dalı): apt, aptLoading, aptError, aptSec, linuxApps, linuxAppsLoading,
 *   linuxAppsError, snap, snapLoading, snapError, sys, upgrading, upgradeAllLinux.
 * CancelButton (yalnız Windows Dashboard'unda): upgrading, cancelling, cancel, killWinget.
 * CloseRequestDialog: closeRequested, dismissCloseRequest, confirmCloseRequest.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "unknown",
    wingetAvailable: null,
    wingetCheckError: null,
    recheckWinget: vi.fn(() => Promise.resolve()),
    // Sidebar
    appVersion: null,
    winget: [],
    wu: [],
    linuxApps: [],
    apt: [],
    snap: [],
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

  it("wingetAvailable false iken hata ayrıntısı, Microsoft Store ve Tekrar Dene düğmeleri görünür ve çalışır", () => {
    const recheckWinget = vi.fn(() => Promise.resolve());
    mocks.openAppInstallerStore.mockClear();
    setState({
      platform: "windows",
      wingetAvailable: false,
      wingetCheckError: "winget bulundu ancak çalıştırılamadı: os error 1920",
      recheckWinget,
    });
    renderApp();

    expect(
      screen.getByText("winget bulundu ancak çalıştırılamadı: os error 1920"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Microsoft Store'dan kur/i }));
    expect(mocks.openAppInstallerStore).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Tekrar Dene/i }));
    expect(recheckWinget).toHaveBeenCalledTimes(1);
  });
});

it.each(["linux", "windows"])("%s dil değişimi ve yeniden açılış", (platform) => {
  setState({ platform, appVersion: "0.12.0" });
  const first = renderApp();
  fireEvent.click(screen.getByText("Ayarlar"));
  fireEvent.change(screen.getByLabelText("Arayüz dili"), { target: { value: "en" } });
  expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(document.documentElement.lang).toBe("en");
  expect(document.title).toBe("UpdateFlow — Update Center");
  first.unmount();
  renderApp();
  expect(screen.getByText("Overview")).toBeVisible();
  expect(
    screen.getByText(platform === "linux" ? "System Packages" : "Drivers / GPU"),
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Release notes" }));
  expect(screen.getByText(/UpdateFlow follows your system language/)).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(screen.getByText("Settings"));
  fireEvent.change(screen.getByLabelText("Interface language"), { target: { value: "tr" } });
  expect(document.documentElement.lang).toBe("tr");
});

it("geliştirici araçlarını sol menüden gizler ve tercihi saklar", () => {
  setState({ platform: "linux" });
  const app = renderApp();
  fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
  fireEvent.click(screen.getByRole("tab", { name: "Sol Menü" }));
  const toggle = screen.getByRole("switch", { name: "Geliştirici Araçları" });
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  app.unmount();
  renderApp();
  expect(screen.queryByRole("button", { name: /Geliştirici Araçları.*Beta/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
  fireEvent.click(screen.getByRole("tab", { name: "Sol Menü" }));
  fireEvent.click(screen.getByRole("switch", { name: "Geliştirici Araçları" }));
  fireEvent.click(screen.getByRole("button", { name: "Genel Bakış" }));
  expect(screen.getAllByRole("button", { name: /Geliştirici Araçları/ })).toHaveLength(2);
  localStorage.removeItem("updateflow.uiPreferences.v1");
});
