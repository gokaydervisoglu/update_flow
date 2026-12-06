import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  appVersion as readAppVersion,
  detectPlatform,
  onCloseRequested,
  onUpdateLog,
  onUpdateProgress,
  onUpdateStatus,
} from "./lib/api";
import type {
  AptPackage,
  CompletedPackage,
  GpuInfo,
  LinuxApplicationUpdate,
  LogLine,
  PkgRunState,
  Platform,
  RunSummary,
  SecurityCount,
  SkipEntry,
  SnapPackage,
  SystemInfo,
  UpgradeOutcome,
  WindowsUpdateItem,
  WingetPackage,
} from "./types";

/** Yetki kanadı: root gerektiren kaynaklar (pkexec). */
type LinuxPrivilege = "root";

interface Store {
  // Platform
  platform: Platform;
  /** Kurulu uygulamanın sürümü; okunamazsa (tarayıcıda geliştirme) null. */
  appVersion: string | null;

  // ─── Windows ─────────────────────────────────────────────────────────────
  winget: WingetPackage[] | null;
  wingetLoading: boolean;
  wingetError: string | null;
  refreshWinget: () => Promise<void>;
  /** Askıdaki (pin'li) paket ID'leri. winget pin list'ten gelir. */
  pinned: Set<string>;
  /** Paketi askıya alır/sürdürür; optimistic update, hata durumunda geri alır. */
  togglePin: (id: string) => Promise<void>;
  /** Kalıcı atlama listesi. */
  skipped: SkipEntry[];
  /** Atlama listesini yeniden çeker. */
  refreshSkipped: () => Promise<void>;
  /** Paketi kalıcı atlama listesine ekler (UI'dan anında gizler). */
  skipPackagePermanent: (id: string, name: string) => Promise<void>;
  /** Paketi atlama listesinden çıkarır (ana panele geri getirir). */
  unskipPackage: (id: string) => Promise<void>;
  /** Tüm atlanan paketleri geri getirir. */
  unskipAll: () => Promise<void>;

  wu: WindowsUpdateItem[] | null;
  wuLoading: boolean;
  wuError: string | null;
  refreshWindowsUpdates: () => Promise<void>;

  gpus: GpuInfo[];
  sys: SystemInfo | null;
  wingetVer: string | null;
  /** null = henüz kontrol edilmedi, false = winget yok/çalışmıyor, true = mevcut */
  wingetAvailable: boolean | null;
  /** winget kontrolü başarısız olduysa gerçek hata mesajı. */
  wingetCheckError: string | null;
  /** winget varlığını yeniden dener; başarılıysa paket taramasını da yeniler. */
  recheckWinget: () => Promise<void>;

  // ─── Linux ───────────────────────────────────────────────────────────────
  apt: AptPackage[] | null;
  aptLoading: boolean;
  aptError: string | null;
  aptSec: SecurityCount | null;
  refreshApt: () => Promise<void>;

  linuxApps: LinuxApplicationUpdate[] | null;
  linuxAppsLoading: boolean;
  linuxAppsError: string | null;
  refreshLinuxApps: () => Promise<void>;

  snap: SnapPackage[] | null;
  snapLoading: boolean;
  snapError: string | null;
  refreshSnap: () => Promise<void>;

  // ─── Ortak ───────────────────────────────────────────────────────────────
  /** Güncelleme sürerken pencere kapatılmak istendi (arka uç `close-requested`). */
  closeRequested: boolean;
  /** "Bekleyeceğim": diyalogu kapatır, güncelleme sürer. */
  dismissCloseRequest: () => void;
  /** "Yine de çık": `exit_app` çağırır. Başarısızsa diyalog kapatılır ve sebep günlüğe yazılır. */
  confirmCloseRequest: () => Promise<void>;

  upgrading: boolean;
  busyIds: Set<string>;
  /** Windows: winget güncelleme (paket bazlı canlı durum). */
  upgrade: (ids: string[]) => Promise<void>;
  /** Linux tek kaynak güncelleme (apt/snap). privilege root ise pkexec.
   *  İşlem başlatılamadıysa null döner. */
  upgradeLinux: (
    source: "apt" | "snap",
    pkgs: string[],
    privilege: LinuxPrivilege,
  ) => Promise<UpgradeOutcome | null>;
  /** Linux "Tümünü Güncelle": apt ve snap paketlerini sırayla günceller. */
  upgradeAllLinux: () => Promise<void>;

  /** Paket kimliği → bu çalıştırmadaki durumu (sırada/güncelleniyor/bitti…) */
  pkgRun: Record<string, PkgRunState>;
  /** Bu oturumda başarıyla güncellenen paketler (liste yenilense de kalır) */
  completed: CompletedPackage[];
  lastRun: RunSummary | null;

  cancelling: boolean;
  cancel: (force: boolean) => Promise<void>;
  /** Mevcut paketi atlar, sıradakilere geçer. */
  skipPackage: () => Promise<void>;
  /** Sahipsiz kalanlar dahil tüm winget süreçlerini durdurur. */
  killWinget: () => Promise<void>;

  openNvidiaAfterUpdate: boolean;
  setOpenNvidiaAfterUpdate: (v: boolean) => void;
}

const StoreContext = createContext<Store | null>(null);

interface LogState {
  logs: LogLine[];
  pushLog: (line: string, kind: LogLine["kind"]) => void;
  clearLogs: () => void;
}

interface LogActions {
  pushLog: (line: string, kind: LogLine["kind"]) => void;
  clearLogs: () => void;
}

const LogContext = createContext<LogState | null>(null);
const LogActionsContext = createContext<LogActions | null>(null);

function errText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}

const PROGRESS_RE = /[█▒░]|\d{1,3}\s?%|\d+(\.\d+)?\s?(KB|MB|GB)\s*\/\s*\d+/;
const NVIDIA_SETTING_KEY = "updateflow.openNvidiaApp";

/** Günlük durumunu ayrı bağlamda tutar: yeni log satırları yalnız `useLogs()`
 *  tüketicilerini yeniden çizer; `StoreContext` aboneleri etkilenmez (D10). */
function LogProvider({ children }: { children: ReactNode }) {
  const [logs, setLogs] = useState<LogLine[]>([]);

  const pushLog = useCallback((line: string, kind: LogLine["kind"]) => {
    setLogs((prev) => [...prev, { line, kind }]);
  }, []);

  const clearLogs = useCallback(() => setLogs([]), []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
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
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const actionsValue = useMemo(() => ({ pushLog, clearLogs }), [pushLog, clearLogs]);
  const logValue = useMemo(() => ({ logs, pushLog, clearLogs }), [logs, pushLog, clearLogs]);

  return (
    <LogActionsContext.Provider value={actionsValue}>
      <LogContext.Provider value={logValue}>{children}</LogContext.Provider>
    </LogActionsContext.Provider>
  );
}

function useLogActions(): LogActions {
  const ctx = useContext(LogActionsContext);
  if (!ctx) throw new Error("useLogActions, LogProvider içinde kullanılmalı");
  return ctx;
}

const StoreInner = memo(function StoreInner({ children }: { children: ReactNode }) {
  const { pushLog } = useLogActions();
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appVersion, setAppVersion] = useState<string | null>(null);

  // Windows state
  const [winget, setWinget] = useState<WingetPackage[] | null>(null);
  const [wingetLoading, setWingetLoading] = useState(false);
  const [wingetError, setWingetError] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<SkipEntry[]>([]);

  const [wu, setWu] = useState<WindowsUpdateItem[] | null>(null);
  const [wuLoading, setWuLoading] = useState(false);
  const [wuError, setWuError] = useState<string | null>(null);

  const [gpus, setGpus] = useState<GpuInfo[]>([]);
  const [sys, setSys] = useState<SystemInfo | null>(null);
  const [wingetVer, setWingetVer] = useState<string | null>(null);
  const [wingetAvailable, setWingetAvailable] = useState<boolean | null>(null);
  const [wingetCheckError, setWingetCheckError] = useState<string | null>(null);

  // Linux state
  const [apt, setApt] = useState<AptPackage[] | null>(null);
  const [aptLoading, setAptLoading] = useState(false);
  const [aptError, setAptError] = useState<string | null>(null);
  const [aptSec, setAptSec] = useState<SecurityCount | null>(null);

  const [linuxApps, setLinuxApps] = useState<LinuxApplicationUpdate[] | null>(null);
  const [linuxAppsLoading, setLinuxAppsLoading] = useState(false);
  const [linuxAppsError, setLinuxAppsError] = useState<string | null>(null);

  const [snap, setSnap] = useState<SnapPackage[] | null>(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);

  // Ortak state
  const [upgrading, setUpgrading] = useState(false);
  // Güncelleme sürerken kapatma isteği geldi mi (onay diyaloğu açık mı).
  const [closeRequested, setCloseRequested] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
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
  const countsRef = useRef({ success: 0, failed: 0, cancelled: 0, skipped: 0 });

  useEffect(() => {
    wingetRef.current = winget;
  }, [winget]);

  const setOpenNvidiaAfterUpdate = useCallback((v: boolean) => {
    localStorage.setItem(NVIDIA_SETTING_KEY, v ? "1" : "0");
    nvidiaOpenRef.current = v;
    setOpenNvidiaState(v);
  }, []);

  const dismissCloseRequest = useCallback(() => setCloseRequested(false), []);

  const confirmCloseRequest = useCallback(async () => {
    try {
      await api.exitApp();
    } catch (e) {
      // Uygulama kapatılamadı: diyalog kapanır, sebep günlükte kalır.
      setCloseRequested(false);
      pushLog(`Uygulama kapatılamadı: ${errText(e)}`, "error");
    }
  }, [pushLog]);

  // update-status + update-progress + close-requested dinleyicileri. status/progress
  // yalnızca Windows winget güncellemesinde (paket bazlı canlı durum) backend tarafından
  // yayınlanır. close-requested: güncelleme sürerken kapatma isteği (onay diyaloğu, D2).
  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    // D4.1: temizlik koştuysa sonra çözülen kayıt hemen kaldırılır; önce
    // çözülenler dizide bekler ve temizlikte kaldırılır. StrictMode'un çift
    // kurulumunda ilk kopyanın dinleyicisi böylece geride kalmaz.
    let cancelled = false;
    const track = (registration: Promise<() => void>) => {
      registration
        .then((fn) => {
          if (cancelled) fn();
          else unlisteners.push(fn);
        })
        .catch(() => {});
    };

    track(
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
        } else if (ev.status === "skipped") {
          countsRef.current.skipped += 1;
        }
      }),
    );

    track(
      onUpdateProgress((ev) => {
        setPkgRun((prev) => {
          const cur = prev[ev.id] ?? { status: "running" as const };
          return { ...prev, [ev.id]: { ...cur, percent: ev.percent } };
        });
      }),
    );

    track(onCloseRequested(() => setCloseRequested(true)));

    return () => {
      cancelled = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [pushLog]);

  // Platform tespiti — uygulama açılışında bir kez.
  useEffect(() => {
    detectPlatform().then(setPlatform).catch(() => setPlatform("unknown"));
  }, []);

  // Kurulu uygulama sürümü — açılışta bir kez okunur (sürüm notları düğmesi).
  useEffect(() => {
    readAppVersion().then(setAppVersion).catch(() => {});
  }, []);

  const wingetErrorRef = useRef<string | null>(null);
  useEffect(() => {
    wingetErrorRef.current = wingetError;
  }, [wingetError]);

  // ─── Windows action'ları ──────────────────────────────────────────────────
  const refreshWinget = useCallback(async () => {
    setWingetLoading(true);
    setWingetError(null);
    try {
      // Paket listesi ile pin listesini paralel çek. wingetPinList eski
      // winget'te fail edebilir — boş liste düşer, uygulama crash olmaz.
      const [pkgs, pinIds] = await Promise.all([
        api.wingetListUpgrades(),
        api.wingetPinList().catch(() => [] as string[]),
      ]);
      setWinget(pkgs);
      setPinned(new Set(pinIds));
    } catch (e) {
      setWingetError(errText(e));
    } finally {
      setWingetLoading(false);
    }
  }, []);

  const checkWinget = useCallback(
    async (refreshIfNeeded: boolean) => {
      try {
        const v = await api.wingetVersion();
        setWingetVer(v);
        setWingetAvailable(true);
        setWingetCheckError(null);
        if (refreshIfNeeded && (wingetRef.current === null || wingetErrorRef.current !== null)) {
          refreshWinget().catch(() => {});
        }
      } catch (e) {
        setWingetAvailable(false);
        setWingetCheckError(errText(e));
      }
    },
    [refreshWinget],
  );

  const recheckWinget = useCallback(() => checkWinget(true), [checkWinget]);

  // Statik bilgiler — platform'a göre. Windows'ta winget varlığı da saptanır.
  useEffect(() => {
    if (platform === "windows") {
      api.systemInfo().then(setSys).catch(() => {});
      api.gpuInfo().then(setGpus).catch(() => {});
      checkWinget(false).catch(() => {});
    } else if (platform === "linux") {
      api.systemInfoLinux().then(setSys).catch(() => {});
    }
  }, [platform, checkWinget]);

  const refreshSkipped = useCallback(async () => {
    try {
      setSkipped(await api.skipListGet());
    } catch (e) {
      pushLog(`Atlama listesi alınamadı: ${errText(e)}`, "error");
    }
  }, [pushLog]);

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

  // Windows winget güncelleme — paket bazlı canlı durum (v0.2.0).
  const upgrade = useCallback(
    async (ids: string[]) => {
      if (upgradingRef.current) return;
      upgradingRef.current = true;
      setUpgrading(true);
      setCancelling(false);
      setLastRun(null);
      countsRef.current = { success: 0, failed: 0, cancelled: 0, skipped: 0 };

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
          ok
            ? "✔ Güncelleme tamamlandı."
            : "⚠ Güncelleme bitti; özet için Uygulamalar paneline bakın.",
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
        // başarısız, iptal ve atlanan işaretleri ne olduğunu göstermek için kalır.
        setPkgRun((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(
              ([, st]) =>
                st.status === "failed" || st.status === "cancelled" || st.status === "skipped",
            ),
          ),
        );
        refreshWinget().catch(() => {});
        refreshSkipped().catch(() => {});
      }
    },
    [pushLog, refreshWinget, refreshSkipped],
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

  const skipPackage = useCallback(async () => {
    try {
      await api.skipPackage();
      pushLog("⏭ Paket atlandı, sıradakilere geçiliyor…", "info");
    } catch (e) {
      pushLog(`Atlama başarısız: ${errText(e)}`, "error");
    }
  }, [pushLog]);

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

  const togglePin = useCallback(
    async (id: string) => {
      const wasPinned = pinned.has(id);
      // Optimistic: hemen UI güncelle, hata olursa geri al.
      setPinned((prev) => {
        const next = new Set(prev);
        if (wasPinned) next.delete(id);
        else next.add(id);
        return next;
      });
      try {
        if (wasPinned) {
          await api.wingetPinRemove(id);
          pushLog(`↩ ${id} sürdürüldü (pin kaldırıldı).`, "info");
        } else {
          await api.wingetPinAdd(id);
          pushLog(`📌 ${id} askıya alındı.`, "info");
        }
      } catch (e) {
        // Geri al
        setPinned((prev) => {
          const next = new Set(prev);
          if (wasPinned) next.add(id);
          else next.delete(id);
          return next;
        });
        pushLog(`Pin işlemi başarısız: ${errText(e)}`, "error");
      }
    },
    [pinned, pushLog],
  );

  const skipPackagePermanent = useCallback(
    async (id: string, name: string) => {
      // Optimistic: anında listeden gizle.
      setWinget((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
      setSkipped((prev) => [
        { id, name, reason: "manual", addedAt: `epoch:${Date.now() / 1000}` },
        ...prev,
      ]);
      try {
        await api.skipListAdd(id, name, "manual");
        pushLog(`⏭ ${name} kalıcı atlama listesine eklendi.`, "info");
      } catch (e) {
        pushLog(`Atlama başarısız: ${errText(e)}`, "error");
        refreshWinget().catch(() => {});
        refreshSkipped().catch(() => {});
      }
    },
    [pushLog, refreshWinget, refreshSkipped],
  );

  const unskipPackage = useCallback(
    async (id: string) => {
      setSkipped((prev) => prev.filter((s) => s.id !== id));
      try {
        await api.skipListRemove(id);
        pushLog("↩ Paket geri getirildi, ana panel yenileniyor…", "info");
        await refreshWinget();
      } catch (e) {
        pushLog(`Geri getirme başarısız: ${errText(e)}`, "error");
        refreshSkipped().catch(() => {});
      }
    },
    [pushLog, refreshWinget, refreshSkipped],
  );

  const unskipAll = useCallback(async () => {
    const ids = skipped.map((s) => s.id);
    setSkipped([]);
    try {
      for (const id of ids) {
        await api.skipListRemove(id);
      }
      pushLog("↩ Tüm atlanan paketler geri getirildi.", "info");
      await refreshWinget();
    } catch (e) {
      pushLog(`Geri getirme başarısız: ${errText(e)}`, "error");
      refreshSkipped().catch(() => {});
    }
  }, [skipped, pushLog, refreshWinget, refreshSkipped]);

  // ─── Linux action'ları ────────────────────────────────────────────────────
  const refreshApt = useCallback(async () => {
    setAptLoading(true);
    setAptError(null);
    try {
      const [pkgs, sec] = await Promise.all([
        api.aptListUpgrades(),
        api.aptSecurityCount().catch(() => null),
      ]);
      setApt(pkgs);
      setAptSec(sec);
    } catch (e) {
      setAptError(errText(e));
    } finally {
      setAptLoading(false);
    }
  }, []);

  const refreshLinuxApps = useCallback(async () => {
    setLinuxAppsLoading(true);
    setLinuxAppsError(null);
    try {
      setLinuxApps(await api.applicationListUpdates());
    } catch (e) {
      setLinuxAppsError(errText(e));
    } finally {
      setLinuxAppsLoading(false);
    }
  }, []);

  const refreshSnap = useCallback(async () => {
    setSnapLoading(true);
    setSnapError(null);
    try {
      setSnap(await api.snapList());
    } catch (e) {
      setSnapError(errText(e));
    } finally {
      setSnapLoading(false);
    }
  }, []);

  /** Zincirin tek adımı (iç): başlangıç satırını yazar, kaynağı çalıştırır,
   *  sonucu olduğu gibi günlüğe yazar ve o kaynağı yeniden tarar. `upgrading`'e
   *  dokunmaz; komut başlatılamadıysa (fırlatılan hata) sonuç "failed" olur. */
  const runLinuxStep = useCallback(
    async (
      source: "apt" | "snap",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome> => {
      pushLog(
        pkgs.length === 0
          ? `▶ ${source}: tüm paketler güncelleniyor${privilege === "root" ? " (şifre gerekli)…" : "…"}`
          : `▶ ${source}: ${pkgs.join(", ")}${privilege === "root" ? " (şifre gerekli)" : ""}`,
        "info",
      );
      let outcome: UpgradeOutcome;
      try {
        outcome =
          source === "apt" ? await api.aptUpgrade(pkgs) : await api.snapRefresh(pkgs);
      } catch (e) {
        // Komut hiç başlatılamadı (ör. helper kurulu değil): sonuç "failed".
        outcome = { status: "failed", message: errText(e) };
      }
      // Günlük gerçeği yazar: iptal "tamamlandı" diye gösterilmez.
      if (outcome.status === "success") {
        pushLog(`✔ ${source} güncelleme tamamlandı.`, "done");
      } else if (outcome.status === "cancelled") {
        pushLog(`⏹ ${source}: ${outcome.message ?? "güncelleme iptal edildi."}`, "info");
      } else {
        pushLog(`✖ ${source}: ${outcome.message ?? "güncelleme hata ile sonlandı."}`, "error");
      }
      // İlgili kaynağı yeniden tara.
      if (source === "apt") {
        refreshApt().catch(() => {});
        refreshLinuxApps().catch(() => {});
      } else {
        refreshSnap().catch(() => {});
      }
      return outcome;
    },
    [pushLog, refreshApt, refreshLinuxApps, refreshSnap],
  );

  const upgradeLinux = useCallback(
    async (
      source: "apt" | "snap",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome | null> => {
      if (upgradingRef.current) return null;
      upgradingRef.current = true;
      setUpgrading(true);
      setBusyIds(new Set(pkgs.length ? pkgs : ["__all__"]));
      try {
        return await runLinuxStep(source, pkgs, privilege);
      } finally {
        upgradingRef.current = false;
        setUpgrading(false);
        setBusyIds(new Set());
      }
    },
    [runLinuxStep],
  );

  /** Linux "Tümünü Güncelle": root gerektiren (apt, snap) kaynaklar sıralı
   *  koşar. `upgrading` zincir boyunca bir kez açılır (adımlar arasında yanıp
   *  sönmez, D4.3). `success` dışı ilk adımda zincir durur: sonraki kaynak
   *  için yeniden şifre sorulmaz. */
  const upgradeAllLinux = useCallback(async () => {
    if (upgradingRef.current) return;
    const steps: Array<["apt" | "snap", LinuxPrivilege]> = [];
    if (apt && apt.length > 0) steps.push(["apt", "root"]);
    if (snap && snap.length > 0) steps.push(["snap", "root"]);
    if (steps.length === 0) return;

    upgradingRef.current = true;
    setUpgrading(true);
    try {
      for (const [source, privilege] of steps) {
        // busyIds her adımın başında konur, zincirin sonunda bir kez temizlenir.
        setBusyIds(new Set(["__all__"]));
        if ((await runLinuxStep(source, [], privilege)).status !== "success") break;
      }
    } finally {
      upgradingRef.current = false;
      setUpgrading(false);
      setBusyIds(new Set());
    }
  }, [apt, snap, runLinuxStep]);

  // İlk açılışta platform'a göre ilgili taramayı başlat. Windows'ta Windows Update
  // de açılışta taranır (D5.2): her kaynağın sonucu bilinmeden Genel Bakış
  // "güncel" diyemez; tarama yalnız "Tara" düğmesine bağlı kalsaydı başlık Windows
  // Update sayfası açılana kadar "1 kaynak henüz taranmadı" derdi.
  useEffect(() => {
    if (platform === "windows") {
      refreshWinget().catch(() => {});
      refreshSkipped().catch(() => {});
      refreshWindowsUpdates().catch(() => {});
    } else if (platform === "linux") {
      refreshApt().catch(() => {});
      refreshLinuxApps().catch(() => {});
      refreshSnap().catch(() => {});
    }
  }, [
    platform,
    refreshWinget,
    refreshSkipped,
    refreshWindowsUpdates,
    refreshApt,
    refreshLinuxApps,
    refreshSnap,
  ]);

  const value = useMemo<Store>(
    () => ({
      platform,
      appVersion,
      winget,
      wingetLoading,
      wingetError,
      refreshWinget,
      pinned,
      togglePin,
      skipped,
      refreshSkipped,
      skipPackagePermanent,
      unskipPackage,
      unskipAll,
      wu,
      wuLoading,
      wuError,
      refreshWindowsUpdates,
      gpus,
      sys,
      wingetVer,
      wingetAvailable,
      wingetCheckError,
      recheckWinget,
      apt,
      aptLoading,
      aptError,
      aptSec,
      refreshApt,
      linuxApps,
      linuxAppsLoading,
      linuxAppsError,
      refreshLinuxApps,
      snap,
      snapLoading,
      snapError,
      refreshSnap,
      closeRequested,
      dismissCloseRequest,
      confirmCloseRequest,
      upgrading,
      busyIds,
      upgrade,
      upgradeLinux,
      upgradeAllLinux,
      pkgRun,
      completed,
      lastRun,
      cancelling,
      cancel,
      skipPackage,
      killWinget,
      openNvidiaAfterUpdate,
      setOpenNvidiaAfterUpdate,
    }),
    [
      platform,
      appVersion,
      winget,
      wingetLoading,
      wingetError,
      refreshWinget,
      pinned,
      togglePin,
      skipped,
      refreshSkipped,
      skipPackagePermanent,
      unskipPackage,
      unskipAll,
      wu,
      wuLoading,
      wuError,
      refreshWindowsUpdates,
      gpus,
      sys,
      wingetVer,
      wingetAvailable,
      wingetCheckError,
      recheckWinget,
      apt,
      aptLoading,
      aptError,
      aptSec,
      refreshApt,
      linuxApps,
      linuxAppsLoading,
      linuxAppsError,
      refreshLinuxApps,
      snap,
      snapLoading,
      snapError,
      refreshSnap,
      closeRequested,
      dismissCloseRequest,
      confirmCloseRequest,
      upgrading,
      busyIds,
      upgrade,
      upgradeLinux,
      upgradeAllLinux,
      pkgRun,
      completed,
      lastRun,
      cancelling,
      cancel,
      skipPackage,
      killWinget,
      openNvidiaAfterUpdate,
      setOpenNvidiaAfterUpdate,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
});

export function StoreProvider({ children }: { children: ReactNode }) {
  return (
    <LogProvider>
      <StoreInner>{children}</StoreInner>
    </LogProvider>
  );
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore, StoreProvider içinde kullanılmalı");
  return ctx;
}

export function useLogs(): LogState {
  const ctx = useContext(LogContext);
  if (!ctx) throw new Error("useLogs, StoreProvider içinde kullanılmalı");
  return ctx;
}
