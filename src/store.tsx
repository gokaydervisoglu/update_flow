import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, onUpdateLog } from "./lib/api";
import type {
  GpuInfo,
  LogLine,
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

  logs: LogLine[];
  clearLogs: () => void;

  upgrading: boolean;
  busyIds: Set<string>;
  upgrade: (ids: string[]) => Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

function errText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}

const PROGRESS_RE = /[█▒░]|\d{1,3}\s?%|\d+(\.\d+)?\s?(KB|MB|GB)\s*\/\s*\d+/;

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

  const [logs, setLogs] = useState<LogLine[]>([]);
  const [upgrading, setUpgrading] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const upgradingRef = useRef(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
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
      .then((fn) => (unlisten = fn))
      .catch(() => {});
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    api.systemInfo().then(setSys).catch(() => {});
    api.gpuInfo().then(setGpus).catch(() => {});
    api.wingetVersion().then(setWingetVer).catch(() => {});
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
      setBusyIds(new Set(ids.length ? ids : ["__all__"]));
      setLogs((prev) => [
        ...prev,
        {
          line:
            ids.length === 0
              ? "▶ Tüm paketler güncelleniyor (winget upgrade --all)…"
              : `▶ Güncelleniyor: ${ids.join(", ")}`,
          kind: "info",
        },
      ]);
      try {
        const ok = await api.wingetUpgrade(ids);
        setLogs((prev) => [
          ...prev,
          ok
            ? { line: "✔ Güncelleme tamamlandı.", kind: "done" }
            : {
                line: "⚠ Güncelleme bitti ancak bazı paketler başarısız olmuş olabilir.",
                kind: "error",
              },
        ]);
      } catch (e) {
        setLogs((prev) => [...prev, { line: `✖ Hata: ${errText(e)}`, kind: "error" }]);
      } finally {
        upgradingRef.current = false;
        setUpgrading(false);
        setBusyIds(new Set());
        refreshWinget().catch(() => {});
      }
    },
    [refreshWinget],
  );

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
        logs,
        clearLogs,
        upgrading,
        busyIds,
        upgrade,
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
