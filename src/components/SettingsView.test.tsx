import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { applyLanguage } from "../i18n";
import { defaultUiPreferences, saveUiPreferences } from "../lib/uiPreferences";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({
  useStore: () => mocks.state,
  StoreProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

function setLinuxState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "linux",
    wingetAvailable: null,
    wingetCheckError: null,
    recheckWinget: vi.fn(),
    appVersion: null,
    winget: [],
    wu: [],
    linuxApps: [
      {
        name: "Firefox",
        packageName: "firefox",
        current: "130",
        available: "131",
        origin: "noble",
        security: false,
        source: "apt",
        desktopId: "firefox.desktop",
        iconName: "firefox",
        iconPath: "",
        summary: "",
        categories: [],
      },
    ],
    apt: [
      {
        name: "openssl",
        current: "3.0.1",
        available: "3.0.2",
        origin: "noble-security",
        security: true,
      },
    ],
    snap: [],
    linuxSources: null,
    linuxSourcesLoading: false,
    linuxSourcesError: null,
    refreshLinuxSources: vi.fn(),
    developer: null,
    developerLoading: false,
    developerResult: "",
    refreshDeveloper: vi.fn(),
    runDeveloper: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    sys: {
      osName: "Ubuntu 24.04 LTS",
      osVersion: "24.04",
      build: "7.0.0-44-generic",
      computerName: "test-pc",
      lastBoot: "2026-12-22 10:00:00",
    },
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
    aptLoading: false,
    aptError: null,
    aptSec: { total: 1, security: 1 },
    linuxHealth: null,
    healthError: false,
    remainingApt: [],
    linuxResult: "",
    linuxAppsLoading: false,
    linuxAppsError: null,
    snapLoading: false,
    snapError: null,
    skipped: [],
    skipError: null,
    skipReady: true,
    refreshApt: vi.fn(),
    refreshLinuxApps: vi.fn(),
    refreshSnap: vi.fn(),
    upgradeAllLinux: vi.fn(),
    upgradeLinux: vi.fn(),
    closeRequested: false,
    dismissCloseRequest: vi.fn(),
    confirmCloseRequest: vi.fn(),
    adminOnce: true,
    setAdminOnce: vi.fn(),
    openNvidiaAfterUpdate: true,
    setOpenNvidiaAfterUpdate: vi.fn(),
    ...patch,
  };
}

describe("Ayarlar ve Arayüz Özelleştirme", () => {
  beforeEach(() => {
    localStorage.clear();
    applyLanguage("tr", true);
  });

  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.surface;
    delete document.documentElement.dataset.accent;
    applyLanguage("tr");
  });

  it("Genel Bakış kart ve bölümlerini tek tek gizleyip gösterebilir ve Varsayılanlara Sıfırla ile geri alır", () => {
    setLinuxState();
    render(<App />);

    // Başlangıçta Genel Bakış'ta Sistem paketi kartı ve Paket ve Sistem Kaynakları görünür;
    // tek tek bekleyen paket listeleri gösterilmez.
    expect(screen.getByText("Sistem paketi (apt)")).toBeInTheDocument();
    expect(screen.getByText(/Paket ve Sistem Kaynakları/)).toBeInTheDocument();
    expect(screen.queryByText("Bekleyen sistem paketleri")).toBeNull();

    // Ayarlar > Genel Bakış sekmesine geç ve iki bölümü kapat.
    fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
    fireEvent.click(screen.getByRole("tab", { name: "Genel Bakış" }));
    fireEvent.click(screen.getByRole("switch", { name: "Sistem paketi (APT) kartı" }));
    fireEvent.click(screen.getByRole("switch", { name: "Paket ve Sistem Kaynakları" }));

    // Genel Bakış'a dön: gizlenenler görünmez.
    fireEvent.click(screen.getByRole("button", { name: "Genel Bakış" }));
    expect(screen.queryByText("Sistem paketi (apt)")).toBeNull();
    expect(screen.queryByText(/Paket ve Sistem Kaynakları/)).toBeNull();
    // Diğer özet kartları görünmeye devam eder.
    expect(screen.getByText("Uygulama güncellemesi")).toBeInTheDocument();

    // Varsayılanlara Sıfırla her şeyi geri getirir.
    fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
    fireEvent.click(screen.getByRole("button", { name: "Varsayılanlara Sıfırla" }));
    // Sıfırlama sonrası dil sistem diline (jsdom'da en) dönebilir; TR'ye alıp kontrol edelim.
    fireEvent.change(screen.getByRole("combobox", { name: /dil|language/i }), {
      target: { value: "tr" },
    });
    expect(screen.getByText("Tüm ayarlar varsayılan değerlere sıfırlandı.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Genel Bakış" }));
    expect(screen.getByText("Sistem paketi (apt)")).toBeInTheDocument();
    expect(screen.getByText(/Paket ve Sistem Kaynakları/)).toBeInTheDocument();
  });

  it("Sol Menüde kritik sekmeler kilitlidir; gizlenen sekme menüden ve varsayılan açılış listesinden düşer", () => {
    setLinuxState();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
    fireEvent.click(screen.getByRole("tab", { name: "Sol Menü" }));

    // Genel Bakış ve Ayarlar kilitli.
    expect(screen.getByRole("switch", { name: "Genel Bakış" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Ayarlar" })).toBeDisabled();

    // Snap sekmesini gizle.
    fireEvent.click(screen.getByRole("switch", { name: "Snap" }));
    expect(screen.queryByRole("button", { name: "Snap" })).toBeNull();

    // Genel sekmesindeki varsayılan açılış ekranı seçeneklerinde Snap yer almaz.
    fireEvent.click(screen.getByRole("tab", { name: "Genel" }));
    const select = screen.getByLabelText("Varsayılan açılış ekranı");
    expect(select.textContent).not.toContain("Snap");
    expect(select.textContent).toContain("Sistem Paketleri");
  });

  it("Kompakt mod, kenar çubuğu sistem kartı, İngilizce arayüz ve varsayılan açılış ekranı çalışır", () => {
    saveUiPreferences({
      ...defaultUiPreferences(),
      defaultView: "apt",
    });
    setLinuxState();
    render(<App />);

    // Açılışta doğrudan Sistem Paketleri ekranına gider.
    expect(screen.getByRole("heading", { name: "Sistem Paketleri" })).toBeInTheDocument();

    // Ayarlar > Görünüm ve Arayüz: Kompakt mod ve sistem kartı kapatma.
    fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
    fireEvent.click(screen.getByRole("tab", { name: "Görünüm ve Arayüz" }));
    fireEvent.click(screen.getByRole("button", { name: /Kompakt/ }));
    expect(document.documentElement.dataset.density).toBe("compact");

    expect(screen.getByText("test-pc")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Kenar çubuğu sistem bilgi kartı" }));
    expect(screen.queryByText("test-pc")).toBeNull();

    // İngilizce dil geçişi.
    fireEvent.click(screen.getByRole("tab", { name: "Genel" }));
    fireEvent.change(screen.getByLabelText("Arayüz dili"), { target: { value: "en" } });
    expect(screen.getByRole("button", { name: "Reset to Defaults" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Appearance & UI" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Auto Tracking" })).toBeInTheDocument();
  });

  it("Otomatik Takip sekmesi varsayılan kapalı arka plan ve aralık ayarlarını gösterir", () => {
    setLinuxState();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
    fireEvent.click(screen.getByRole("tab", { name: "Otomatik Takip" }));

    const trayToggle = screen.getByRole("switch", {
      name: "Pencere kapatılınca arka planda aktif et",
    });
    expect(trayToggle).not.toBeChecked();

    const autostartToggle = screen.getByRole("switch", {
      name: "Sistem başlangıcında başlat",
    });
    expect(autostartToggle).not.toBeChecked();

    const scheduleSelect = screen.getByLabelText("Otomatik kontrol aralığı") as HTMLSelectElement;
    expect(scheduleSelect.value).toBe("0");
    expect(scheduleSelect.textContent).toContain("Her 6 saatte bir");
    expect(scheduleSelect.textContent).toContain("Her 12 saatte bir");
    expect(scheduleSelect.textContent).toContain("Her 24 saatte bir");

    expect(
      screen.getByRole("switch", { name: "AI ve geliştirici araçlarını takip et" }),
    ).toBeChecked();
  });

  it("Görünüm sekmesinde zemin ve vurgu rengini bağımsız değiştirir, varsayılan Gece+İndigo olur", () => {
    setLinuxState();
    render(<App />);
    expect(document.documentElement.dataset.surface).toBe("midnight");
    expect(document.documentElement.dataset.accent).toBe("indigo");

    fireEvent.click(screen.getByRole("button", { name: "Ayarlar" }));
    fireEvent.click(screen.getByRole("tab", { name: "Görünüm ve Arayüz" }));

    expect(screen.getByRole("button", { name: /^Gece/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^İndigo/ })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /^Beyaz/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Monokrom/ }));
    expect(document.documentElement.dataset.surface).toBe("light");
    expect(document.documentElement.dataset.accent).toBe("mono");

    fireEvent.click(screen.getByRole("button", { name: /^Saf OLED/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Çelik Mavi/ }));
    expect(document.documentElement.dataset.surface).toBe("oled");
    expect(document.documentElement.dataset.accent).toBe("steel");

    fireEvent.click(screen.getByRole("button", { name: "Varsayılanlara Sıfırla" }));
    expect(document.documentElement.dataset.surface).toBe("midnight");
    expect(document.documentElement.dataset.accent).toBe("indigo");
  });
});
