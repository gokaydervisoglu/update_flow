import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useLogs, useStore } from "./store";
import type { DeveloperReport, SkipEntry, AptPackage, SnapPackage, UpgradeOutcome, WingetPackage } from "./types";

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
    onTrayScanRequested: listening(),
    api: {
      systemInfo: resolved(sys),
      gpuInfo: resolved([]),
      wingetVersion: resolved("1.8"),
      systemInfoLinux: resolved(sys),
      exitApp: vi.fn(() => Promise.resolve()),
      wingetListUpgrades: resolved<WingetPackage[]>([]),
      wingetPinList: resolved([]),
      skipListGet: resolved<SkipEntry[]>([]),
      skipListAdd: resolved(undefined),
      skipListRemove: resolved(undefined),
      windowsUpdatesScan: resolved([]),
      wingetUpgrade: resolved(true),
      elevationStatus: resolved(false),
      relaunchElevated: resolved<"elevated" | "relaunched" | "declined">("declined"),
      takeElevatedUpgrade: resolved<string[] | null>(null),
      // Tipli varsayılanlar: testler bu mock'ları kendi değerleriyle ezer.
      aptListUpgrades: resolved<AptPackage[]>([]),
      aptSecurityCount: resolved<{ total: number; security: number } | null>(null),
      applicationListUpdates: resolved([]),
      snapList: resolved<SnapPackage[]>([]),
      linuxHealth: resolved({ auditPending: false, rebootRequired: false, sessionActive: false }),
      developerScan: resolved<DeveloperReport>({ items: [], errors: [] }),
      developerUpdate: resolved<string[]>([]),
      trackingGetSettings: resolved({
        closeToTray: false,
        autostart: false,
        scheduleHours: 0,
        notifySecurity: true,
        notifyUpdates: false,
        respectPowerSaver: true,
        trackDeveloperTools: true,
      }),
      trackingRecordScan: resolved({
        lastSuccessfulScanAt: 1,
        lastAttemptAt: 1,
        lastStatus: "ok",
        lastError: null,
        securityCount: 0,
        totalCount: 0,
        lastNotifiedFingerprint: null,
      }),
      historyRecord: resolved([]),
      linuxUpgradeAll: resolved<UpgradeOutcome>({ status: "success" }),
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
  onTrayScanRequested: mocks.onTrayScanRequested,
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
  const { activity } = useLogs();
  const {
    upgrading, upgradeAllLinux, linuxResult, apt, snap, developer, linuxAppsError,
    refreshApt, refreshLinuxApps, skipPackagePermanent, unskipAll, runDeveloper, runTrackedScan,
  } = useStore();
  return (
    <div>
      <span>upgrading: {String(upgrading)}</span>
      <output>{activity?.state}</output>
      <span>{linuxResult}</span>
      <button onClick={() => void runDeveloper([{
        id: "plan-1", source: "npm", name: "demo", current: "1.0.0", target: "1.0.1",
        channel: "latest", change: "Patch", security: false, advisory: null,
        note: "", command: "demo", single: false,
      }])}>Aracı güncelle</button>
      <button onClick={() => void runDeveloper([
        {
          id: "b-1", source: "npm", name: "alpha", current: "1.0.0", target: "1.0.1",
          channel: "latest", change: "Patch", security: false, advisory: null,
          note: "", command: "alpha", single: false,
        },
        {
          id: "b-2", source: "npm", name: "beta", current: "1.0.0", target: "1.0.1",
          channel: "latest", change: "Patch", security: false, advisory: null,
          note: "", command: "beta", single: false,
        },
        {
          id: "b-3", source: "npm", name: "gamma", current: "1.0.0", target: "1.0.1",
          channel: "latest", change: "Patch", security: false, advisory: null,
          note: "", command: "gamma", single: false,
        },
      ])}>Toplu güncelle</button>
      <span>{linuxAppsError}</span>
      <button onClick={() => { void refreshApt(); void refreshLinuxApps(); }}>İkisini tara</button>
      <span>APT {apt?.length} Snap {snap?.length} DEV {developer?.items.length ?? "null"}</span>
      <button onClick={() => void skipPackagePermanent("apt:curl", "curl")}>Atla</button>
      <button onClick={() => void skipPackagePermanent("dev:npm:24.11.0:@openai/codex", "@openai/codex", { skippedVersion: "0.180.0" })}>Codex atla</button>
      <button onClick={() => void runTrackedScan?.(true)}>Takip tara</button>
      <button onClick={() => void unskipAll()}>Geri getir</button>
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
  it("E/F/H geliştirici işlemi sürerken sistem kuyruğu ve ikinci araç işlemi başlamaz", async () => {
    const run = deferred<string[]>();
    mocks.api.developerUpdate.mockReturnValue(run.promise);
    await mountLinuxChain();
    const start = screen.getByText("Aracı güncelle");
    fireEvent.click(start);
    clickStart();
    fireEvent.click(start);
    expect(mocks.api.developerUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.api.developerUpdate).toHaveBeenCalledWith(["plan-1"], false);
    expect(mocks.api.linuxUpgradeAll).not.toHaveBeenCalled();
    await act(async () => run.resolve(["doğrulandı"]));
    // Açılışta 1 kez + işlem sonunda 1 kez.
    expect(mocks.api.developerScan).toHaveBeenCalledTimes(2);
    expect(mocks.api.historyRecord).toHaveBeenCalledWith([
      expect.objectContaining({
        packageName: "demo",
        fromVersion: "1.0.0",
        toVersion: "1.0.1",
        status: "success",
      }),
    ]);
    expect(mocks.api.aptListUpgrades).toHaveBeenCalledTimes(1);
    expect(mocks.api.snapList).toHaveBeenCalledTimes(1);
  });

  it("E/F/H sistem kuyruğu geliştirici araçlarını çalıştırmaz", async () => {
    const run = deferred<UpgradeOutcome>();
    mocks.api.linuxUpgradeAll.mockReturnValue(run.promise);
    await mountLinuxChain();
    const scansBefore = mocks.api.developerScan.mock.calls.length;
    clickStart();
    fireEvent.click(screen.getByText("Aracı güncelle"));
    await act(async () => run.resolve({ status: "failed" }));
    expect(mocks.api.developerUpdate).not.toHaveBeenCalled();
    expect(mocks.api.developerScan).toHaveBeenCalledTimes(scansBefore);
  });

  it("trackDeveloperTools kapalıyken açılış taraması çalışmaz; açıkken takip sayısına ve atlamaya dahildir", async () => {
    mocks.api.trackingGetSettings.mockResolvedValueOnce({
      closeToTray: false,
      autostart: false,
      scheduleHours: 0,
      notifySecurity: true,
      notifyUpdates: false,
      respectPowerSaver: true,
      trackDeveloperTools: false,
    });
    await mountLinuxChain();
    expect(mocks.api.developerScan).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByText("Takip tara")); });
    expect(mocks.api.trackingRecordScan).toHaveBeenCalledWith(
      expect.objectContaining({ totalCount: 2, securityCount: 0 }),
    );
  });

  it("runTrackedScan ve skipPackagePermanent geliştirici güncellemelerini kapsar", async () => {
    mocks.api.developerScan.mockResolvedValue({
      items: [
        {
          id: "d-1",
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
          skipKey: "dev:npm:24.11.0:@openai/codex",
        },
      ],
      errors: [],
    });
    await mountLinuxChain();
    expect(screen.getByText("APT 1 Snap 1 DEV 1")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByText("Takip tara")); });
    expect(mocks.api.trackingRecordScan).toHaveBeenLastCalledWith(
      expect.objectContaining({ totalCount: 3, securityCount: 0, notify: true }),
    );
    await act(async () => { fireEvent.click(screen.getByText("Codex atla")); });
    expect(screen.getByText("APT 1 Snap 1 DEV 0")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByText("Takip tara")); });
    expect(mocks.api.trackingRecordScan).toHaveBeenLastCalledWith(
      expect.objectContaining({ totalCount: 2, securityCount: 0, notify: true }),
    );
  });

  it("kısmi geliştirici tarama hatasını ok yerine partial kaydeder ve toplu hatada geçmişi doğru ayırır", async () => {
    mocks.api.developerScan.mockResolvedValue({
      items: [],
      errors: ["OpenCode · Ağ hatası"],
    });
    await mountLinuxChain();
    await act(async () => { fireEvent.click(screen.getByText("Takip tara")); });
    expect(mocks.api.trackingRecordScan).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "partial" }),
    );

    mocks.api.developerUpdate.mockRejectedValueOnce(
      "alpha · npm — doğrulandı\nbeta · npm — hata Kalan işlemler başlatılmadı.",
    );
    await act(async () => { fireEvent.click(screen.getByText("Toplu güncelle")); });
    expect(mocks.api.historyRecord).toHaveBeenCalledWith([
      expect.objectContaining({ packageName: "alpha", status: "success" }),
      expect.objectContaining({ packageName: "beta", status: "failed" }),
      expect.objectContaining({ packageName: "gamma", status: "cancelled" }),
    ]);
  });

  it("H1 tercihler okunamazsa toplu işlem başlamaz", async () => {
    mocks.api.skipListGet.mockRejectedValueOnce("bozuk liste");
    await mountLinuxChain();
    await act(async () => { clickStart(); });
    expect(screen.getByText("bozuk liste")).toBeInTheDocument();
    expect(mocks.api.linuxUpgradeAll).not.toHaveBeenCalled();
    expect(mocks.api.aptUpgrade).not.toHaveBeenCalled();
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
  });

  it("H2 iki görünüm tek taramayı paylaşır, eşleştirme hatası APT listesini silmez", async () => {
    await mountLinuxChain();
    expect(mocks.api.applicationListUpdates).toHaveBeenCalledWith(APT);
    mocks.api.applicationListUpdates.mockRejectedValueOnce("dpkg-query hatası");
    await act(async () => { fireEvent.click(screen.getByText("İkisini tara")); });
    expect(mocks.api.aptListUpgrades).toHaveBeenCalledTimes(2);
    expect(mocks.api.applicationListUpdates).toHaveBeenCalledTimes(2);
    expect(screen.getByText("dpkg-query hatası")).toBeInTheDocument();
    expect(screen.getByText("APT 1 Snap 1 DEV 0")).toBeInTheDocument();
  });

  it("H2 boş APT listesi için masaüstü taraması başlatılmaz", async () => {
    mocks.api.aptListUpgrades.mockResolvedValue([]);
    await mountOnPlatform("linux");
    expect(mocks.api.applicationListUpdates).not.toHaveBeenCalled();
  });

  it("H1 aynı isimli Snap kaydını korur, iki listeyi tek oturuma sınırlar", async () => {
    mocks.detectPlatform.mockResolvedValue("linux");
    mocks.api.skipListGet.mockResolvedValue([{ id: "apt:curl", name: "curl", reason: "manual", addedAt: "epoch:1" }]);
    mocks.api.aptListUpgrades.mockResolvedValue([...APT, { ...APT[0], name: "code" }]);
    mocks.api.snapList.mockResolvedValue([{ ...SNAP[0], name: "curl" }]);
    render(<StoreProvider><ChainProbe /></StoreProvider>);
    await act(async () => {});
    expect(screen.getByText("APT 1 Snap 1 DEV 0")).toBeInTheDocument();
    await act(async () => { clickStart(); });
    expect(mocks.api.linuxUpgradeAll).toHaveBeenCalledWith(["code"], ["curl"]);
  });

  it("H1 boş kalan kaynağı tümüne genişletmez, geri getirmede tarama yapmaz", async () => {
    await mountLinuxChain();
    await act(async () => { fireEvent.click(screen.getByText("Atla")); });
    expect(screen.getByText("APT 0 Snap 1 DEV 0")).toBeInTheDocument();
    await act(async () => { clickStart(); });
    expect(mocks.api.snapRefresh).toHaveBeenCalledWith([]);
    expect(mocks.api.linuxUpgradeAll).not.toHaveBeenCalled();
    expect(mocks.api.aptUpgrade).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByText("Geri getir")); });
    expect(screen.getByText("APT 1 Snap 1 DEV 0")).toBeInTheDocument();
    expect(mocks.api.aptListUpgrades).toHaveBeenCalledTimes(1);
    expect(mocks.api.wingetListUpgrades).not.toHaveBeenCalled();
  });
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

describe("StoreProvider — Linux yetkili oturumu", () => {
  afterEach(() => vi.resetAllMocks());

  it("iki kaynak için tek oturum açar, iki taramayı da bekler", async () => {
    const run = deferred<UpgradeOutcome>();
    mocks.api.linuxUpgradeAll.mockReturnValue(run.promise);
    await mountLinuxChain();
    clickStart();
    clickStart();
    expect(screen.getByText("upgrading: true")).toBeInTheDocument();
    expect(mocks.api.linuxUpgradeAll).toHaveBeenCalledTimes(1);
    expect(mocks.api.aptUpgrade).not.toHaveBeenCalled();
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    mocks.api.aptListUpgrades.mockResolvedValue([]);
    mocks.api.snapList.mockResolvedValue([]);
    await act(async () => run.resolve({ status: "success" }));
    expect(mocks.api.snapList).toHaveBeenCalledTimes(2);
    expect(mocks.api.aptListUpgrades).toHaveBeenCalledTimes(2);
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });

  it("komut başarılı olsa bile bekleyen paketleri doğru bildirir", async () => {
    mocks.api.linuxUpgradeAll.mockResolvedValue({ status: "success" });
    await mountLinuxChain();
    clickStart();
    await act(async () => {});
    expect(screen.getByText("failed")).toBeInTheDocument();
    expect(screen.getByText(/2 güncelleme hâlâ listeleniyor/)).toBeInTheDocument();
  });

  it("güvenlik sayacı pozitif kaldığında başarı ilan etmez", async () => {
    mocks.api.linuxUpgradeAll.mockResolvedValue({ status: "success" });
    await mountLinuxChain();
    mocks.api.aptListUpgrades.mockResolvedValue([]);
    mocks.api.snapList.mockResolvedValue([]);
    mocks.api.aptSecurityCount.mockResolvedValue({ total: 1, security: 1 });
    clickStart();
    await act(async () => {});
    expect(screen.getByText(/Güvenlik sayacı ve paket listesi farklı/)).toBeInTheDocument();
  });

  it("son tarama başarısızsa başarılı güncelleme ilan etmez", async () => {
    mocks.api.linuxUpgradeAll.mockResolvedValue({ status: "success" });
    await mountLinuxChain();
    mocks.api.aptListUpgrades.mockRejectedValueOnce(new Error("erişim yok"));
    clickStart();
    await act(async () => {});
    expect(screen.getByText(/sonuç doğrulanamadı/)).toBeInTheDocument();
  });

  it.each(["failed", "cancelled"] as const)("sonuç %s ise ayrı Snap çağrısı yapmaz", async (status) => {
    mocks.api.linuxUpgradeAll.mockResolvedValue({ status, message: "Kesildi" });
    await mountLinuxChain();
    clickStart();
    await act(async () => {});
    expect(mocks.api.linuxUpgradeAll).toHaveBeenCalledTimes(1);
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

/** winget kuyruğunu başlatan ölçüm bileşeni (Windows). */
function UpgradeProbe() {
  const { winget, upgrade, upgrading } = useStore();
  return (
    <div>
      <span>winget: {winget === null ? "null" : winget.length}</span>
      <span>upgrading: {String(upgrading)}</span>
      <button onClick={() => void upgrade([])}>Hepsini güncelle</button>
    </div>
  );
}

const GIT: WingetPackage = {
  name: "Git",
  id: "Git.Git",
  version: "2.45.0",
  available: "2.46.0",
  source: "winget",
  iconPath: "",
};

describe("StoreProvider — yönetici izni kuyruk başında bir kez (Windows)", () => {
  afterEach(() => {
    vi.resetAllMocks();
    localStorage.removeItem("updateflow.adminOnce");
  });

  async function mountWindows() {
    mocks.detectPlatform.mockResolvedValue("windows");
    mocks.api.wingetListUpgrades.mockResolvedValue([GIT]);
    render(
      <StoreProvider>
        <UpgradeProbe />
      </StoreProvider>,
    );
    await act(async () => {});
    expect(screen.getByText("winget: 1")).toBeInTheDocument();
  }

  async function runAll() {
    fireEvent.click(screen.getByRole("button", { name: "Hepsini güncelle" }));
    await act(async () => {});
  }

  it("onay verilirse kuyruk bu örnekte başlamaz; yönetici örneği devralır", async () => {
    mocks.api.relaunchElevated.mockResolvedValue("relaunched");
    await mountWindows();
    await runAll();
    expect(mocks.api.relaunchElevated).toHaveBeenCalledWith(["Git.Git"]);
    expect(mocks.api.wingetUpgrade).not.toHaveBeenCalled();
    // Bu örnek kapanırken ikinci bir kuyruk başlatılamasın.
    expect(screen.getByText("upgrading: true")).toBeInTheDocument();
  });

  it("UAC reddedilirse kuyruk eskisi gibi izinsiz başlar", async () => {
    mocks.api.relaunchElevated.mockResolvedValue("declined");
    await mountWindows();
    await runAll();
    expect(mocks.api.wingetUpgrade).toHaveBeenCalledWith(["Git.Git"]);
  });

  it("UpdateFlow zaten yöneticiyse kuyruk hemen başlar", async () => {
    mocks.api.relaunchElevated.mockResolvedValue("elevated");
    await mountWindows();
    await runAll();
    expect(mocks.api.wingetUpgrade).toHaveBeenCalledWith(["Git.Git"]);
  });

  it("seçenek kapalıysa yönetici izni istenmez", async () => {
    localStorage.setItem("updateflow.adminOnce", "0");
    await mountWindows();
    await runAll();
    expect(mocks.api.relaunchElevated).not.toHaveBeenCalled();
    expect(mocks.api.wingetUpgrade).toHaveBeenCalledWith(["Git.Git"]);
  });

  it("yönetici olarak yeniden açılınca devralınan kuyruk kendiliğinden başlar", async () => {
    mocks.api.takeElevatedUpgrade.mockResolvedValue(["Git.Git", "Artik.Yok"]);
    mocks.api.relaunchElevated.mockResolvedValue("elevated");
    await mountWindows();
    await act(async () => {});
    // Listede artık görünmeyen paket kuyruğa girmez.
    expect(mocks.api.wingetUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.wingetUpgrade).toHaveBeenCalledWith(["Git.Git"]);
  });
});
