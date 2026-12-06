import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useLogs, useStore } from "./store";
import type { AptPackage, SnapPackage, UpgradeOutcome } from "./types";

// GERÇEK StoreProvider koşar; yalnız Tauri köprüsü (src/lib/api.ts) sahtelenir.
const mocks = vi.hoisted(() => {
  const resolved = <T,>(value: T) => vi.fn(() => Promise.resolve(value));
  const listening = () => vi.fn((_handler: () => void) => Promise.resolve(() => {}));
  const sys = {
    osName: "Ubuntu",
    osVersion: "24.04",
    build: "6.8",
    computerName: "ev",
    lastBoot: "",
  };
  return {
    // "unknown" → açılışta hiçbir tarama başlamaz.
    detectPlatform: resolved("unknown"),
    // null → sürüm düğmesi çizilmez; mağaza testleri sürüme bakmaz.
    appVersion: resolved(null),
    onUpdateLog: listening(),
    onUpdateStatus: listening(),
    onUpdateProgress: listening(),
    onCloseRequested: listening(),
    api: {
      systemInfo: resolved(sys),
      gpuInfo: resolved([]),
      wingetVersion: resolved("1.8"),
      systemInfoLinux: resolved(sys),
      exitApp: vi.fn(() => Promise.resolve()),
      wingetListUpgrades: resolved([]),
      wingetPinList: resolved([]),
      skipListGet: resolved([]),
      windowsUpdatesScan: resolved([]),
      // Tipli varsayılanlar: testler bu mock'ları kendi değerleriyle ezer.
      aptListUpgrades: resolved<AptPackage[]>([]),
      aptSecurityCount: resolved(null),
      applicationListUpdates: resolved([]),
      snapList: resolved<SnapPackage[]>([]),
      aptUpgrade: resolved<UpgradeOutcome>({ status: "success" }),
      snapRefresh: resolved<UpgradeOutcome>({ status: "success" }),
    },
  };
});

vi.mock("./lib/api", () => ({
  api: mocks.api,
  appVersion: mocks.appVersion,
  detectPlatform: mocks.detectPlatform,
  onUpdateLog: mocks.onUpdateLog,
  onUpdateStatus: mocks.onUpdateStatus,
  onUpdateProgress: mocks.onUpdateProgress,
  onCloseRequested: mocks.onCloseRequested,
}));

/** Sonradan elle sonuçlandırılabilen söz (askıda bekleyen kayıt ya da komut taklidi). */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Store'dan okunan kapatma durumunu ekrana yazan ölçüm bileşeni. */
function CloseProbe() {
  const { closeRequested, dismissCloseRequest, confirmCloseRequest } = useStore();
  return (
    <div>
      <span>{closeRequested ? "AÇIK" : "KAPALI"}</span>
      <button onClick={dismissCloseRequest}>Bekleyeceğim</button>
      <button onClick={() => void confirmCloseRequest()}>Yine de çık</button>
    </div>
  );
}

/** Dört dinleyicinin kayıt sözlerini verilen kaldırma işlevlerine bağlar. */
function listenWith(un: {
  log: () => void;
  status: () => void;
  progress: () => void;
  close: () => void;
}) {
  mocks.onUpdateLog.mockReturnValue(Promise.resolve(un.log));
  mocks.onUpdateStatus.mockReturnValue(Promise.resolve(un.status));
  mocks.onUpdateProgress.mockReturnValue(Promise.resolve(un.progress));
  mocks.onCloseRequested.mockReturnValue(Promise.resolve(un.close));
}

const APT: AptPackage[] = [
  { name: "curl", current: "7.81", available: "8.5", origin: "jammy", security: false },
];
const SNAP: SnapPackage[] = [
  { name: "firefox", publisher: "mozilla", current: "", available: "1" },
];

/** Linux "Tümünü Güncelle" zincirini tetikleyen ve `upgrading`'i yazan ölçüm bileşeni. */
function ChainProbe() {
  const { upgrading, upgradeAllLinux } = useStore();
  return (
    <div>
      <span>upgrading: {String(upgrading)}</span>
      <button onClick={() => void upgradeAllLinux()}>Zinciri başlat</button>
    </div>
  );
}

/** Linux platformunda mağazayı açar ve açılış taramalarının bitmesini bekler:
 *  apt ve snap listelerine birer paket konur. */
async function mountLinuxChain() {
  mocks.detectPlatform.mockResolvedValue("linux");
  mocks.api.aptListUpgrades.mockResolvedValue(APT);
  mocks.api.snapList.mockResolvedValue(SNAP);
  render(
    <StoreProvider>
      <ChainProbe />
    </StoreProvider>,
  );
  await act(async () => {});
}

const clickStart = () => fireEvent.click(screen.getByRole("button", { name: "Zinciri başlat" }));

describe("StoreProvider", () => {
  afterEach(() => {
    // Her test kendi mock kurulumunu yapar; geçersiz kılmalar sonraki teste taşınmaz.
    vi.resetAllMocks();
  });

  it("temizlikten sonra çözülen dinleyici hemen ve yalnız bir kez kaldırılır (D4.1)", async () => {
    const late = vi.fn();
    const others = { status: vi.fn(), progress: vi.fn(), close: vi.fn() };
    const registration = deferred<() => void>();
    listenWith({ log: late, ...others });
    mocks.onUpdateLog.mockReturnValue(registration.promise);

    const { unmount } = render(
      <StoreProvider>
        <CloseProbe />
      </StoreProvider>,
    );
    unmount();
    // Henüz hiçbir kayıt sözü çözülmedi: hiçbir dinleyici kaldırılmadı.
    expect(late).not.toHaveBeenCalled();

    await act(async () => {
      registration.resolve(late);
    });
    // Geç çözülen (log) ve unmount'tan sonra çözülen diğerleri: her biri bir kez.
    expect(late).toHaveBeenCalledTimes(1);
    expect(others.status).toHaveBeenCalledTimes(1);
    expect(others.progress).toHaveBeenCalledTimes(1);
    expect(others.close).toHaveBeenCalledTimes(1);
  });

  it("temizlikten önce çözülen dinleyiciler unmount'ta birer kez kaldırılır", async () => {
    const un = { log: vi.fn(), status: vi.fn(), progress: vi.fn(), close: vi.fn() };
    listenWith(un);
    const { unmount } = render(
      <StoreProvider>
        <CloseProbe />
      </StoreProvider>,
    );
    // Kayıt sözlerinin çözülmesini bekle.
    await act(async () => {});
    for (const fn of Object.values(un)) expect(fn).not.toHaveBeenCalled();

    unmount();
    for (const fn of Object.values(un)) expect(fn).toHaveBeenCalledTimes(1);
  });

  it("close-requested diyalogu açar; Bekleyeceğim kapatır (D2)", async () => {
    listenWith({ log: vi.fn(), status: vi.fn(), progress: vi.fn(), close: vi.fn() });
    render(
      <StoreProvider>
        <CloseProbe />
      </StoreProvider>,
    );
    await act(async () => {});
    expect(screen.getByText("KAPALI")).toBeInTheDocument();

    // Arka ucun olayı taklit edilir: store'un kaydettiği geri çağırma çağrılır.
    const calls = mocks.onCloseRequested.mock.calls;
    const onCloseRequested = calls[calls.length - 1][0];
    act(() => {
      onCloseRequested();
    });
    expect(screen.getByText("AÇIK")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Bekleyeceğim" }));
    expect(screen.getByText("KAPALI")).toBeInTheDocument();
  });
});

describe("StoreProvider — Linux güncelleme zinciri (D4.3)", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("upgrading zincir boyunca açık kalır ve zincir bitince kapanır", async () => {
    const aptRun = deferred<UpgradeOutcome>();
    mocks.api.aptUpgrade.mockReturnValue(aptRun.promise);
    mocks.api.snapRefresh.mockResolvedValue({ status: "success" });
    await mountLinuxChain();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();

    clickStart();
    // apt adımı askıda: zincir sürüyor, snap'e geçilmedi.
    expect(screen.getByText("upgrading: true")).toBeInTheDocument();
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();

    await act(async () => {
      aptRun.resolve({ status: "success" });
    });
    // apt başarılı → snap koştu → zincir bitti.
    expect(mocks.api.snapRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });

  it("zincirin ilk adımı (apt) hata ile bitince zincir durur; snap başlatılmaz", async () => {
    mocks.api.aptUpgrade.mockResolvedValue({
      status: "failed",
      message: "apt: kilitli",
    });
    await mountLinuxChain();
    clickStart();
    await act(async () => {});

    expect(mocks.api.aptUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });

  it("iptal edilen adımdan sonra zincir durur; snap başlatılmaz", async () => {
    mocks.api.aptUpgrade.mockResolvedValue({
      status: "cancelled",
      message: "Şifre diyaloğu kapatıldı; güncelleme başlatılmadı.",
    });
    await mountLinuxChain();
    clickStart();
    await act(async () => {});

    expect(mocks.api.aptUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });
});

/** Windows Update tarama alanlarını ekrana yazan ölçüm bileşeni. */
function WuProbe() {
  const { wu, wuLoading, wuError } = useStore();
  return (
    <div>
      <span>wu: {wu === null ? "null" : `${wu.length}`}</span>
      <span>wuLoading: {String(wuLoading)}</span>
      <span>wuError: {wuError ?? "null"}</span>
    </div>
  );
}

/** Mağazayı verilen platformda açar ve açılış taramalarının başlamasını bekler. */
async function mountOnPlatform(platform: "windows" | "linux") {
  mocks.detectPlatform.mockResolvedValue(platform);
  render(
    <StoreProvider>
      <WuProbe />
    </StoreProvider>,
  );
  await act(async () => {});
}

describe("StoreProvider — açılışta Windows Update taraması (D5.2)", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("Windows'ta açılış Windows Update taramasını bir kez başlatır", async () => {
    await mountOnPlatform("windows");
    expect(mocks.api.windowsUpdatesScan).toHaveBeenCalledTimes(1);
    // Mevcut iki açılış taraması yerinde kalır; aynı zamanda etkinin koştuğunun kanıtıdır.
    expect(mocks.api.wingetListUpgrades).toHaveBeenCalledTimes(1);
    expect(mocks.api.skipListGet).toHaveBeenCalledTimes(1);
  });

  it("Linux'ta açılış Windows Update taramasını hiç başlatmaz", async () => {
    await mountOnPlatform("linux");
    // Linux taraması başladı (etkinin koştuğunun kanıtı); Windows taraması hiç çağrılmadı.
    expect(mocks.api.aptListUpgrades).toHaveBeenCalledTimes(1);
    expect(mocks.api.windowsUpdatesScan).not.toHaveBeenCalled();
  });

  it("Windows'ta başarısız açılış taraması wuError'ı doldurur (Taranamadı durumu)", async () => {
    mocks.api.windowsUpdatesScan.mockRejectedValue("Windows Update hizmetine erişilemedi.");
    await mountOnPlatform("windows");
    expect(screen.getByText("wuError: Windows Update hizmetine erişilemedi.")).toBeInTheDocument();
    expect(screen.getByText("wuLoading: false")).toBeInTheDocument();
    expect(screen.getByText("wu: null")).toBeInTheDocument();
  });
});

describe("StoreProvider — LogContext yalitimi (D10)", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("yeni günluk satiri eklendiginde Dashboard (useStore) yeniden cizilmez", async () => {
    listenWith({ log: vi.fn(), status: vi.fn(), progress: vi.fn(), close: vi.fn() });
    let dashboardRenders = 0;

    function DashboardProbe() {
      const { platform } = useStore();
      dashboardRenders += 1;
      return <span>platform: {platform}</span>;
    }

    function LogProbe() {
      const { logs } = useLogs();
      return <span>logs: {logs.length}</span>;
    }

    render(
      <StoreProvider>
        <DashboardProbe />
        <LogProbe />
      </StoreProvider>,
    );
    await act(async () => {});

    const rendersBefore = dashboardRenders;
    const calls = mocks.onUpdateLog.mock.calls;
    const onLog = calls[calls.length - 1][0] as (line: { line: string; kind: string }) => void;

    act(() => {
      onLog({ line: "satir 1", kind: "info" });
      onLog({ line: "satir 2", kind: "info" });
      onLog({ line: "satir 3", kind: "done" });
    });

    expect(screen.getByText("logs: 3")).toBeInTheDocument();
    expect(dashboardRenders).toBe(rendersBefore);
  });
});

describe("StoreProvider — winget kontrolü ve Tekrar Dene (v0.6.1)", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  function WingetProbe() {
    const { wingetAvailable, wingetCheckError, wingetVer, recheckWinget } = useStore();
    return (
      <div>
        <span>available: {String(wingetAvailable)}</span>
        <span>ver: {wingetVer ?? "null"}</span>
        <span>checkError: {wingetCheckError ?? "null"}</span>
        <button onClick={() => void recheckWinget()}>Tekrar Dene</button>
      </div>
    );
  }

  it("wingetVersion hatası gerçek mesajı saklar; Tekrar Dene başarılıysa durumu ve listeyi yeniler", async () => {
    mocks.detectPlatform.mockResolvedValue("windows");
    mocks.api.wingetVersion
      .mockRejectedValueOnce("winget bulundu ancak çalıştırılamadı: os error 1920")
      .mockResolvedValueOnce("v1.29.380");
    mocks.api.wingetListUpgrades
      .mockRejectedValueOnce("winget başlatılamadı")
      .mockResolvedValueOnce([]);
    mocks.api.windowsUpdatesScan.mockResolvedValue([]);
    mocks.api.skipListGet.mockResolvedValue([]);

    render(
      <StoreProvider>
        <WingetProbe />
      </StoreProvider>,
    );
    await act(async () => {});

    expect(screen.getByText("available: false")).toBeInTheDocument();
    expect(
      screen.getByText("checkError: winget bulundu ancak çalıştırılamadı: os error 1920"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tekrar Dene" }));
    await act(async () => {});

    expect(screen.getByText("available: true")).toBeInTheDocument();
    expect(screen.getByText("ver: v1.29.380")).toBeInTheDocument();
    expect(screen.getByText("checkError: null")).toBeInTheDocument();
    expect(mocks.api.wingetListUpgrades).toHaveBeenCalledTimes(2);
  });
});
