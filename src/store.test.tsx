import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useStore } from "./store";
import type { AptPackage, NpmPackage, SnapPackage, UpgradeOutcome } from "./types";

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
      npmListOutdated: resolved<NpmPackage[]>([]),
      aptUpgrade: resolved<UpgradeOutcome>({ status: "success" }),
      snapRefresh: resolved<UpgradeOutcome>({ status: "success" }),
      npmUpgrade: resolved(true),
    },
  };
});

vi.mock("./lib/api", () => ({
  api: mocks.api,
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
