import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, onUpdateLog, onUpdateProgress, onUpdateStatus } from "./lib/api";
import type {
  CompletedPackage,
  GpuInfo,
  LogLine,
  PkgRunState,
  RunSummary,
  SystemInfo,
  WindowsUpdateItem,
  WingetPackage,
} from "./types";

interface Store {
  winget: WingetPackage[] | null;
  wingetLoading: boolean;
  wingetError: string | null;
  refreshWinget: () => Promise<void>;

  wu: WindowsUpdateItem[] | null;
  wuLoading: boolean;
  wuError: string | null;
  refreshWindowsUpdates: () => Promise<void>;

  gpus: GpuInfo[];
  sys: SystemInfo | null;
  wingetVer: string | null;
  /** null = henüz kontrol edilmedi, false = winget yok, true = mevcut */
  wingetAvailable: boolean | null;

  logs: LogLine[];
  clearLogs: () => void;

  upgrading: boolean;
  upgrade: (ids: string[]) => Promise<void>;

  /** Paket kimliği → bu çalıştırmadaki durumu (sırada/güncelleniyor/bitti…) */
  pkgRun: Record<string, PkgRunState>;
  /** Bu oturumda başarıyla güncellenen paketler (liste yenilense de kalır) */
  completed: CompletedPackage[];
  lastRun: RunSummary | null;

  cancelling: boolean;
  cancel: (force: boolean) => Promise<void>;
  /** Sahipsiz kalanlar dahil tüm winget süreçlerini durdurur. */
  killWinget: () => Promise<void>;

  openNvidiaAfterUpdate: boolean;
  setOpenNvidiaAfterUpdate: (v: boolean) => void;
}

const StoreContext = createContext<Store | null>(null);

function errText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}

const PROGRESS_RE = /[█▒░]|\d{1,3}\s?%|\d+(\.\d+)?\s?(KB|MB|GB)\s*\/\s*\d+/;
const NVIDIA_SETTING_KEY = "updateflow.openNvidiaApp";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [winget, setWinget] = useState<WingetPackage[] | null>(null);
  const [wingetLoading, setWingetLoading] = useState(false);
  const [wingetError, setWingetError] = useState<string | null>(null);

  const [wu, setWu] = useState<WindowsUpdateItem[] | null>(null);
  const [wuLoading, setWuLoading] = useState(false);
  const [wuError, setWuError] = useState<string | null>(null);

  const [gpus, setGpus] = useState<GpuInfo[]>([]);
  const [sys, setSys] = useState<SystemInfo | null>(null);
  const [wingetVer, setWingetVer] = useState<string | null>(null);
  const [wingetAvailable, setWingetAvailable] = useState<boolean | null>(null);

  const [logs, setLogs] = useState<LogLine[]>([]);
  const [upgrading, setUpgrading] = useState(false);
  const [pkgRun, setPkgRun] = useState<Record<string, PkgRunState>>({});
  const [completed, setCompleted] = useState<CompletedPackage[]>([]);
  const [lastRun, setLastRun] = useState<RunSummary | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [openNvidiaAfterUpdate, setOpenNvidiaState] = useState(
    () => localStorage.getItem(NVIDIA_SETTING_KEY) !== "0",
  );

  const upgradingRef = useRef(false);
  const wingetRef = useRef<WingetPackage[] | null>(null);
  const nvidiaOpenRef = useRef(openNvidiaAfterUpdate);
  const countsRef = useRef({ success: 0, failed: 0, cancelled: 0 });

  useEffect(() => {
    wingetRef.current = winget;
  }, [winget]);

  const setOpenNvidiaAfterUpdate = useCallback((v: boolean) => {
    localStorage.setItem(NVIDIA_SETTING_KEY, v ? "1" : "0");
    nvidiaOpenRef.current = v;
    setOpenNvidiaState(v);
  }, []);

  const pushLog = useCallback((line: string, kind: LogLine["kind"]) => {
    setLogs((prev) => [...prev, { line, kind }]);
  }, []);

  useEffect(() => {
    const unlisteners: Array<() => void> = [];

    onUpdateLog((line) => {
      setLogs((prev) => {
        // Ardışık ilerleme satırlarını (% / indirme çubuğu) tek satırda güncelle
        const last = prev[prev.length - 1];
        if (last && PROGRESS_RE.test(last.line) && PROGRESS_RE.test(line.line)) {
          return [...prev.slice(0, -1), line];
        }
        return prev.length > 800 ? [...prev.slice(-600), line] : [...prev, line];
      });
    })
      .then((fn) => unlisteners.push(fn))
      .catch(() => {});

    onUpdateStatus((ev) => {
      setPkgRun((prev) => ({
        ...prev,
        [ev.id]: { status: ev.status, message: ev.message, percent: prev[ev.id]?.percent },
      }));
      if (ev.status === "success") {
        countsRef.current.success += 1;
        const pkg = wingetRef.current?.find((p) => p.id === ev.id);
        setCompleted((prev) => [
          ...prev,
          {
            id: ev.id,
            name: pkg?.name ?? ev.id,
            from: pkg?.version ?? "",
            to: pkg?.available ?? "",
            at: Date.now(),
          },
        ]);
        if (/nvidia/i.test(ev.id) && nvidiaOpenRef.current) {
          api
            .launchNvidiaApp()
            .then(() => pushLog("🚀 NVIDIA App açıldı.", "info"))
            .catch((e) => pushLog(`NVIDIA App açılamadı: ${errText(e)}`, "error"));
        }
      } else if (ev.status === "failed") {
        countsRef.current.failed += 1;
      } else if (ev.status === "cancelled") {
        countsRef.current.cancelled += 1;
      }
    })
      .then((fn) => unlisteners.push(fn))
      .catch(() => {});

    onUpdateProgress((ev) => {
      setPkgRun((prev) => {
        const cur = prev[ev.id] ?? { status: "running" as const };
        return { ...prev, [ev.id]: { ...cur, percent: ev.percent } };
      });
    })
      .then((fn) => unlisteners.push(fn))
      .catch(() => {});

    return () => unlisteners.forEach((fn) => fn());
  }, [pushLog]);

  useEffect(() => {
    api.systemInfo().then(setSys).catch(() => {});
    api.gpuInfo().then(setGpus).catch(() => {});
    api.wingetVersion()
      .then((v) => { setWingetVer(v); setWingetAvailable(true); })
      .catch(() => { setWingetAvailable(false); });
  }, []);

  const refreshWinget = useCallback(async () => {
    setWingetLoading(true);
    setWingetError(null);
    try {
      setWinget(await api.wingetListUpgrades());
    } catch (e) {
      setWingetError(errText(e));
    } finally {
      setWingetLoading(false);
    }
  }, []);

  const refreshWindowsUpdates = useCallback(async () => {
    setWuLoading(true);
    setWuError(null);
    try {
      setWu(await api.windowsUpdatesScan());
    } catch (e) {
      setWuError(errText(e));
    } finally {
      setWuLoading(false);
    }
  }, []);

  const upgrade = useCallback(
    async (ids: string[]) => {
      if (upgradingRef.current) return;
      upgradingRef.current = true;
      setUpgrading(true);
      setCancelling(false);
      setLastRun(null);
      countsRef.current = { success: 0, failed: 0, cancelled: 0 };

      // Kuyruk önden biliniyorsa hepsini "sırada" işaretle; bilinmiyorsa
      // (boş istek + liste yüklenmemiş) backend queued olaylarını yayınlar.
      const queue = ids.length ? ids : (wingetRef.current?.map((p) => p.id) ?? []);
      setPkgRun(Object.fromEntries(queue.map((id) => [id, { status: "queued" as const }])));

      pushLog(
        ids.length === 0
          ? `▶ Tüm paketler sırayla güncelleniyor (${queue.length || "?"} paket)…`
          : `▶ Güncelleniyor: ${ids.join(", ")}`,
        "info",
      );
      try {
        const ok = await api.wingetUpgrade(ids);
        pushLog(
          ok ? "✔ Güncelleme tamamlandı." : "⚠ Güncelleme bitti; özet için Uygulamalar paneline bakın.",
          ok ? "done" : "error",
        );
      } catch (e) {
        pushLog(`✖ Hata: ${errText(e)}`, "error");
      } finally {
        upgradingRef.current = false;
        setUpgrading(false);
        setCancelling(false);
        setLastRun({ ...countsRef.current, finishedAt: Date.now() });
        // Başarılı/sırada işaretleri temizlenir (satırlar listeden düşer);
        // başarısız ve iptal işaretleri ne olduğunu göstermek için kalır.
        setPkgRun((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(
              ([, st]) => st.status === "failed" || st.status === "cancelled",
            ),
          ),
        );
        refreshWinget().catch(() => {});
      }
    },
    [pushLog, refreshWinget],
  );

  const cancel = useCallback(
    async (force: boolean) => {
      setCancelling(true);
      try {
        await api.cancelUpgrade(force);
        pushLog(
          force
            ? "⏹ Zorla durduruluyor — aktif kurulum yarım kalabilir."
            : "⏹ Sıra durduruluyor — mevcut paket tamamlanacak, sonrakiler başlamayacak.",
          "info",
        );
      } catch (e) {
        pushLog(`İptal başarısız: ${errText(e)}`, "error");
        setCancelling(false);
      }
    },
    [pushLog],
  );

  const killWinget = useCallback(async () => {
    if (upgradingRef.current) setCancelling(true);
    try {
      const msg = await api.killAllWinget();
      pushLog(`⛔ ${msg}`, "info");
    } catch (e) {
      pushLog(`winget durdurulamadı: ${errText(e)}`, "error");
      setCancelling(false);
    }
  }, [pushLog]);

  const clearLogs = useCallback(() => setLogs([]), []);

  // İlk açılışta winget taramasını başlat
  useEffect(() => {
    refreshWinget().catch(() => {});
  }, [refreshWinget]);

  return (
    <StoreContext.Provider
      value={{
        winget,
        wingetLoading,
        wingetError,
        refreshWinget,
        wu,
        wuLoading,
        wuError,
        refreshWindowsUpdates,
        gpus,
        sys,
        wingetVer,
        wingetAvailable,
        logs,
        clearLogs,
        upgrading,
        upgrade,
        pkgRun,
        completed,
        lastRun,
        cancelling,
        cancel,
        killWinget,
        openNvidiaAfterUpdate,
        setOpenNvidiaAfterUpdate,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore, StoreProvider içinde kullanılmalı");
  return ctx;
}
