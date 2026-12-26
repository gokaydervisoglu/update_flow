import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  AptPackage,
  LinuxApplicationUpdate,
  RunSummary,
  SnapPackage,
  WingetPackage,
  WindowsUpdateItem,
} from "../types";
import { Dashboard } from "./Dashboard";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

const aptPkg = (name: string): AptPackage => ({
  name,
  current: "1",
  available: "2",
  origin: "jammy",
  security: false,
});

const snapPkg: SnapPackage = { name: "firefox", publisher: "mozilla", current: "", available: "1" };

const app = (name: string): LinuxApplicationUpdate => ({
  name,
  packageName: name,
  current: "1",
  available: "2",
  origin: "jammy",
  security: false,
  source: "apt",
  desktopId: `${name}.desktop`,
  iconName: name,
  iconPath: "",
  summary: "",
  categories: [],
});

const wingetPkg = (id: string): WingetPackage => ({
  name: id,
  id,
  version: "1",
  available: "2",
  source: "winget",
  iconPath: "lucide:package",
});

const wuItem = (kb: string): WindowsUpdateItem => ({
  title: `Güncelleştirme ${kb}`,
  kb,
  sizeMb: 0,
  severity: "",
  mandatory: false,
});

/**
 * Dashboard'un okuduğu store alanları.
 * Dashboard (Windows dalı): platform, winget, wingetLoading, wingetError, wu, wuLoading,
 *   wuError, gpus, sys, upgrading, upgrade, wingetVer, lastRun, pkgRun.
 * LinuxDashboard: apt, aptLoading, aptError, aptSec, linuxApps, linuxAppsLoading,
 *   linuxAppsError, snap, snapLoading, snapError, sys, upgrading, upgradeAllLinux.
 * CancelButton (yalnız Windows dalında çizilir): upgrading, cancelling, cancel, killWinget.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "linux",
    // Windows dalı + CancelButton
    winget: [],
    wingetLoading: false,
    wingetError: null,
    wu: [],
    wuLoading: false,
    wuError: null,
    gpus: [],
    sys: null,
    upgrading: false,
    upgrade: vi.fn(),
    wingetVer: null,
    lastRun: null,
    pkgRun: {},
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    // LinuxDashboard
    apt: [],
    aptLoading: false,
    aptError: null,
    aptSec: null,
    linuxApps: [],
    linuxAppsLoading: false,
    linuxAppsError: null,
    snap: [],
    snapLoading: false,
    snapError: null,
    upgradeAllLinux: vi.fn(),
    ...patch,
  };
}

const renderDashboard = () => render(<Dashboard onNavigate={() => {}} />);

describe("Dashboard — Linux (D5.2)", () => {
  it("tüm kaynaklar boşsa Güncel rozeti ve Sistem güncel görünür mesajı", () => {
    setState();
    renderDashboard();
    expect(screen.getByText("Güncel")).toBeInTheDocument();
    expect(screen.getByText("Sistem güncel görünüyor.")).toBeInTheDocument();
  });

  it("apt taranamazsa Güncel denmez; başlık ve kart taranamadı der", () => {
    setState({ apt: null, aptError: "apt: kilitli" });
    renderDashboard();
    expect(screen.queryByText("Güncel")).toBeNull();
    expect(screen.getByText("1 kaynak taranamadı.")).toBeInTheDocument();
    const aptCard = screen.getByText("Taranamadı").closest(".uf-card");
    expect(aptCard).toHaveClass("border-t-danger");
  });

  it("Uygulamalar henüz taranmadıysa Güncel denmez", () => {
    setState({ linuxApps: null });
    renderDashboard();
    expect(screen.queryByText("Güncel")).toBeNull();
    expect(screen.getByText("1 kaynak henüz taranmadı.")).toBeInTheDocument();
  });

  it("başlıktaki toplam Uygulamalar'ı ayrı saymaz", () => {
    setState({ linuxApps: [app("chrome"), app("code")], apt: [aptPkg("curl")], snap: [snapPkg] });
    renderDashboard();
    expect(screen.getByText(/^2 bekleyen güncelleme bulundu/)).toBeInTheDocument();
    expect(screen.queryByText(/^4 bekleyen/)).toBeNull();
  });

  it("Uygulamalar kartı Sistem Paketleri'nin alt kümesi olduğunu söyler ve tek tek paket listesi çizmez", () => {
    setState({ apt: [aptPkg("openssl")], linuxApps: [app("Firefox")] });
    renderDashboard();
    expect(screen.getByText(/Sistem Paketleri'nin bir alt kümesi/)).toBeInTheDocument();
    expect(screen.queryByText("openssl")).toBeNull();
    expect(screen.queryByText("Firefox")).toBeNull();
  });
});

describe("Dashboard — Windows (D5.2, D5.3)", () => {
  it("başlıktaki toplam yalnız winget paketlerini sayar; Windows Update sayılmaz", () => {
    setState({
      platform: "windows",
      winget: [wingetPkg("Git.Git"), wingetPkg("VideoLAN.VLC")],
      wu: [wuItem("KB1"), wuItem("KB2"), wuItem("KB3")],
    });
    renderDashboard();
    expect(screen.getByText("2 bekleyen güncelleme bulundu.")).toBeInTheDocument();
    expect(screen.queryByText(/^5 bekleyen/)).toBeNull();
  });

  it("Windows Update henüz taranmadıysa Güncel denmez", () => {
    setState({ platform: "windows", wu: null });
    renderDashboard();
    expect(screen.queryByText("Güncel")).toBeNull();
    expect(screen.getByText("1 kaynak henüz taranmadı.")).toBeInTheDocument();
    expect(screen.getByText("Tara")).toBeInTheDocument();
  });

  it("Son çalıştırma kartı atlananları rozetle gösterir; işlem yapılmadı yazmaz", () => {
    const lastRun: RunSummary = { success: 0, failed: 0, cancelled: 0, skipped: 2, finishedAt: 1 };
    setState({ platform: "windows", lastRun });
    renderDashboard();
    expect(screen.getByText("2 atlandı")).toBeInTheDocument();
    expect(screen.queryByText("işlem yapılmadı")).toBeNull();
  });
});

it("devam eden sistem oturumunda ikinci güncellemeyi engeller", () => {
  setState({ linuxHealth: { sessionActive: true, rebootRequired: true }, apt: [aptPkg("curl")] });
  renderDashboard();
  expect(screen.getByText("Tümünü Güncelle")).toBeDisabled();
  expect(screen.getByText(/Sistem yeniden başlatma istiyor/)).toBeInTheDocument();
  expect(screen.getByText(/Önceki güncelleme sistem hizmetinde sürüyor/)).toBeInTheDocument();
});

it("Genel Bakış bekleyen AI güncellemesini doğrudan gösterir, sistem toplamına katmaz", () => {
  setState({
    developer: {
      items: [
        {
          id: "ai-1",
          name: "@openai/codex",
          source: "npm · Node 24.11.0",
          current: "0.177.4",
          target: "0.180.0",
          channel: "",
          change: "Minor (0.x)",
          security: false,
          advisory: null,
          note: "",
          command: "npm",
          single: false,
          category: "ai",
          active: true,
        },
      ],
      errors: [],
    },
  });
  renderDashboard();
  expect(screen.getByText("Güncel")).toBeInTheDocument();
  expect(screen.getByText("1 AI ortamı güncellemesi")).toBeInTheDocument();
  expect(screen.getByText("@openai/codex 0.177.4 → 0.180.0")).toBeInTheDocument();
});
