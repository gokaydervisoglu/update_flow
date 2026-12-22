import { t } from "./i18n";
import { milestone, type Activity } from "./lib/activity";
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
  LinuxHealth,
  LinuxSourcesReport,
  DeveloperReport,
  DeveloperItem,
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
  skipError: string | null;
  skipReady: boolean;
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
  refreshApt: () => Promise<{ packages: AptPackage[]; security: number } | null>;
  linuxHealth: LinuxHealth | null;
  healthError: boolean;
  remainingApt: string[];
  linuxResult: string;

  linuxApps: LinuxApplicationUpdate[] | null;
  linuxAppsLoading: boolean;
  linuxAppsError: string | null;
  refreshLinuxApps: () => Promise<void>;

  developer: DeveloperReport | null;
  developerLoading: boolean;
  developerResult: string;
  refreshDeveloper: () => Promise<void>;
  runDeveloper: (rows: DeveloperItem[], confirmation?: string) => Promise<void>;
  snap: SnapPackage[] | null;
  snapLoading: boolean;
  snapError: string | null;
  refreshSnap: () => Promise<SnapPackage[] | null>;

  linuxSources: LinuxSourcesReport | null;
  linuxSourcesLoading: boolean;
  linuxSourcesError: string | null;
  refreshLinuxSources: () => Promise<void>;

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
  /** Yalnız bu kuyruğun etkin winget sürecini durdurur. */
  killWinget: () => Promise<void>;

  openNvidiaAfterUpdate: boolean;
  setOpenNvidiaAfterUpdate: (v: boolean) => void;

  /** Windows: kuyruk başlamadan yönetici iznini bir kez iste (varsayılan açık). */
  adminOnce: boolean;
  setAdminOnce: (v: boolean) => void;
  /** Windows: UpdateFlow yönetici olarak mı çalışıyor (null = bilinmiyor). */
  elevated: boolean | null;
}

const StoreContext = createContext<Store | null>(null);

interface LogState {
  activity: Activity | null;
  logs: LogLine[];
  pushLog: (line: string, kind: LogLine["kind"]) => void;
  clearLogs: () => void;
}

interface LogActions {
  setActivity: (activity: Activity) => void;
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
const ADMIN_ONCE_KEY = "updateflow.adminOnce";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "0";
  } catch {
    return true;
  }
}

/** Günlük durumunu ayrı bağlamda tutar: yeni log satırları yalnız `useLogs()`
 *  tüketicilerini yeniden çizer; `StoreContext` aboneleri etkilenmez (D10). */
function LogProvider({ children }: { children: ReactNode }) {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [logs, setLogs] = useState<LogLine[]>([]);

  const pushLog = useCallback((line: string, kind: LogLine["kind"]) => {
    setLogs((prev) => [...prev, { line, kind }]);
  }, []);

  const clearLogs = useCallback(() => {
    setLogs([]);
    setActivity(old => old?.state === "running" || old?.state === "checking" ? old : null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    onUpdateLog((line) => {
      if (line.line.startsWith("▶")) setActivity(old => milestone(old, line.line));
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

  const actionsValue = useMemo(() => ({ pushLog, clearLogs, setActivity }), [pushLog, clearLogs]);
  const logValue = useMemo(() => ({ logs, activity, pushLog, clearLogs }), [logs, activity, pushLog, clearLogs]);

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
  const { pushLog, setActivity } = useLogActions();
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appVersion, setAppVersion] = useState<string | null>(null);

  // Windows state
  const [winget, setWinget] = useState<WingetPackage[] | null>(null);
  const [wingetLoading, setWingetLoading] = useState(false);
  const [wingetError, setWingetError] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [skipError, setSkipError] = useState<string | null>(null);
  const [skipReady, setSkipReady] = useState(false);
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
  const [linuxHealth, setLinuxHealth] = useState<LinuxHealth | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [remainingApt, setRemainingApt] = useState<string[]>([]);
  const [linuxResult, setLinuxResult] = useState("");
  const [aptRaw, setApt] = useState<AptPackage[] | null>(null);
  const [aptLoading, setAptLoading] = useState(false);
  const [aptError, setAptError] = useState<string | null>(null);
  const [aptSec, setAptSec] = useState<SecurityCount | null>(null);

  const [linuxAppsRaw, setLinuxApps] = useState<LinuxApplicationUpdate[] | null>(null);
  const [linuxAppsLoading, setLinuxAppsLoading] = useState(false);
  const [linuxAppsError, setLinuxAppsError] = useState<string | null>(null);

  const [snapRaw, setSnap] = useState<SnapPackage[] | null>(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);

  // Aynı APT paketi iki görünümde tek tercihi paylaşır. Ham tarama
  // korunur, geri getirme için yeni bir paket yöneticisi çağrısı gerekmez.
  const hidden = useMemo(() => new Set(skipped.map((item) => item.id)), [skipped]);
  const apt = useMemo(() => aptRaw?.filter(p => !hidden.has(`apt:${p.name}`)) ?? null, [aptRaw, hidden]);
  const linuxApps = useMemo(() => linuxAppsRaw?.filter(p => !hidden.has(`apt:${p.packageName}`)) ?? null, [linuxAppsRaw, hidden]);
  const snap = useMemo(() => snapRaw?.filter(p => !hidden.has(`snap:${p.name}`)) ?? null, [snapRaw, hidden]);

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

  const [adminOnce, setAdminOnceState] = useState(() => readFlag(ADMIN_ONCE_KEY));
  const [elevated, setElevated] = useState<boolean | null>(null);
  const adminOnceRef = useRef(adminOnce);
  /** Yönetici olarak yeniden açılışta devralınan, henüz başlatılmamış kuyruk. */
  const pendingElevatedRef = useRef<string[] | null>(null);
  const [pendingElevated, setPendingElevated] = useState(false);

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

  const setAdminOnce = useCallback((v: boolean) => {
    try {
      localStorage.setItem(ADMIN_ONCE_KEY, v ? "1" : "0");
    } catch {
      /* Depolama kapalıysa tercih yalnız bu oturumda geçerli. */
    }
    adminOnceRef.current = v;
    setAdminOnceState(v);
  }, []);

  const dismissCloseRequest = useCallback(() => setCloseRequested(false), []);

  const confirmCloseRequest = useCallback(async () => {
    try {
      await api.exitApp();
    } catch (e) {
      // Uygulama kapatılamadı: diyalog kapanır, sebep günlükte kalır.
      setCloseRequested(false);
      pushLog(t("couldNotCloseTheApp0", errText(e)), "error");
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
              .then(() => pushLog(t("nvidiaAppOpened"), "info"))
              .catch((e) => pushLog(t("couldNotOpenNvidiaApp0", errText(e)), "error"));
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
      // Askı sorgusu başarısızsa paketleri yanlışlıkla etkin göstermeyin.
      const [pkgs, pinIds] = await Promise.all([
        api.wingetListUpgrades(),
        api.wingetPinList(),
      ]);
      setWinget(pkgs);
      const pinnedIds = new Set(pinIds.map((id) => id.toLowerCase()));
      setPinned(new Set(pkgs.filter((p) => pinnedIds.has(p.id.toLowerCase())).map((p) => p.id)));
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
      api.elevationStatus().then(setElevated).catch(() => setElevated(null));
      // Yönetici olarak yeniden açıldıysak eski örneğin kuyruğunu devral.
      api
        .takeElevatedUpgrade()
        .then((ids) => {
          if (ids?.length) {
            pendingElevatedRef.current = ids;
            setPendingElevated(true);
          }
        })
        .catch(() => {});
    } else if (platform === "linux") {
      api.systemInfoLinux().then(setSys).catch(() => {});
    }
  }, [platform, checkWinget]);

  const refreshSkipped = useCallback(async () => {
    try {
      setSkipped(await api.skipListGet());
      setSkipError(null);
      setSkipReady(true);
    } catch (e) {
      setSkipError(errText(e));
      setSkipReady(false);
      pushLog(t("couldNotLoadTheSkipList", errText(e)), "error");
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
      if (upgradingRef.current || wingetErrorRef.current) return;
      const queue = (ids.length ? ids : wingetRef.current?.map(p => p.id) ?? []).filter(id => !pinned.has(id));
      if (!queue.length) {
        pushLog(t("noEligiblePackagesPinnedPackagesAre"), "info");
        return;
      }
      upgradingRef.current = true;
      setUpgrading(true);
      setCancelling(false);
      setLastRun(null);
      setActivity({ source: "WinGet", stage: t("preparingTheQueue"), state: "running" });
      countsRef.current = { success: 0, failed: 0, cancelled: 0, skipped: 0 };

      // Yönetici izni kuyruk başında bir kez alınır: UpdateFlow yönetici
      // olarak çalışınca kurulumlar paket paket UAC sormaz.
      if (adminOnceRef.current) {
        setActivity({ source: "WinGet", stage: t("requestingAdministratorRights"), state: "running" });
        try {
          const outcome = await api.relaunchElevated(queue);
          if (outcome === "relaunched") {
            // Yönetici örneği açıldı ve kuyruğu devralacak; bu örnek kapanıyor.
            pushLog(t("administratorRightsGrantedRelaunching"), "info");
            setActivity({ source: "WinGet", stage: t("relaunchingAsAdministrator"), state: "running" });
            return;
          }
          if (outcome === "elevated") setElevated(true);
          else pushLog(t("administratorRightsDeclinedContinuing"), "info");
        } catch (e) {
          pushLog(t("couldNotRequestAdministratorRights0", errText(e)), "error");
        }
        setActivity({ source: "WinGet", stage: t("preparingTheQueue"), state: "running" });
      }

      setPkgRun(Object.fromEntries(queue.map((id) => [id, { status: "queued" as const }])));

      pushLog(
        ids.length === 0
          ? t("updatingPackagesInOrder0", queue.length || "?")
          : t("updating0", ids.join(", ")),
        "info",
      );
      try {
        const ok = await api.wingetUpgrade(queue);
        const counts = countsRef.current;
        const state = ok ? "success" : counts.cancelled && !counts.failed ? "cancelled" : "failed";
        setActivity({ source: "WinGet", state, stage: ok ? t("queueComplete") : t("somePackagesWereNotUpdated") });
        pushLog(
          ok
            ? t("updateComplete")
            : t("updateFinishedSeeApplicationsForA"),
          ok ? "done" : "error",
        );
      } catch (e) {
        setActivity({ source: "WinGet", stage: t("couldNotCompleteTheQueue"), state: "failed" });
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
    [pushLog, refreshWinget, refreshSkipped, pinned],
  );

  // Yönetici olarak yeniden açılışta devralınan kuyruğu, paket listesi
  // yüklenince başlat. Yalnız listede hâlâ güncellemesi görünen paketler
  // kuyruğa girer; liste yeniden taranırken beklenir.
  useEffect(() => {
    const ids = pendingElevatedRef.current;
    if (!pendingElevated || !ids || winget === null || wingetLoading || upgradingRef.current) return;
    pendingElevatedRef.current = null;
    setPendingElevated(false);
    const known = ids.filter((id) => winget.some((p) => p.id === id));
    if (known.length) upgrade(known).catch(() => {});
    else pushLog(t("noEligiblePackagesPinnedPackagesAre"), "info");
  }, [pendingElevated, winget, wingetLoading, upgrade, pushLog]);

  const cancel = useCallback(
    async (force: boolean) => {
      setCancelling(true);
      try {
        await api.cancelUpgrade(force);
        pushLog(
          force
            ? t("stoppingWingetIndependentInstallersMayContinue")
            : t("stoppingTheQueueAfterTheCurrent"),
          "info",
        );
      } catch (e) {
        pushLog(t("cancellationFailed0", errText(e)), "error");
        setCancelling(false);
      }
    },
    [pushLog],
  );

  const skipPackage = useCallback(async () => {
    try {
      await api.skipPackage();
      pushLog(t("packageSkippedContinuingWithTheQueue"), "info");
    } catch (e) {
      pushLog(t("couldNotSkipPackage0", errText(e)), "error");
    }
  }, [pushLog]);

  const killWinget = useCallback(async () => {
    if (upgradingRef.current) setCancelling(true);
    try {
      const msg = await api.killAllWinget();
      pushLog(`⛔ ${msg}`, "info");
    } catch (e) {
      pushLog(t("couldNotStopWinget0", errText(e)), "error");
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
          pushLog(t("resumed0Unpinned", id), "info");
        } else {
          await api.wingetPinAdd(id);
          pushLog(t("pinned0", id), "info");
        }
      } catch (e) {
        // Geri al
        setPinned((prev) => {
          const next = new Set(prev);
          if (wasPinned) next.add(id);
          else next.delete(id);
          return next;
        });
        pushLog(t("couldNotChangePin0", errText(e)), "error");
      }
    },
    [pinned, pushLog],
  );

  const skipPackagePermanent = useCallback(
    async (id: string, name: string) => {
      if (platform === "linux") {
        if (upgradingRef.current) return;
        try {
          await api.skipListAdd(id, name, "manual");
          setSkipped(prev => [{ id, name, reason: "manual", addedAt: `epoch:${Date.now() / 1000}` },
            ...prev.filter(item => item.id !== id)]);
          pushLog(t("skipped0", name), "info");
        } catch (e) {
          setLinuxResult(t("couldNotSkipPackage0", errText(e)));
        }
        return;
      }
      // Optimistic: anında listeden gizle.
      setWinget((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
      setSkipped((prev) => [
        { id, name, reason: "manual", addedAt: `epoch:${Date.now() / 1000}` },
        ...prev,
      ]);
      try {
        await api.skipListAdd(id, name, "manual");
        pushLog(t("added0ToTheSkipList", name), "info");
      } catch (e) {
        pushLog(t("couldNotSkipPackage0", errText(e)), "error");
        refreshWinget().catch(() => {});
        refreshSkipped().catch(() => {});
      }
    },
    [platform, pushLog, refreshWinget, refreshSkipped],
  );

  const unskipPackage = useCallback(
    async (id: string) => {
      setSkipped((prev) => prev.filter((s) => s.id !== id));
      try {
        await api.skipListRemove(id);
        pushLog(t("packageRestored"), "info");
        if (platform === "windows") await refreshWinget();
      } catch (e) {
        pushLog(t("couldNotRestorePackage0", errText(e)), "error");
        refreshSkipped().catch(() => {});
      }
    },
    [platform, pushLog, refreshWinget, refreshSkipped],
  );

  const unskipAll = useCallback(async () => {
    const ids = skipped.map((s) => s.id);
    setSkipped([]);
    try {
      for (const id of ids) {
        await api.skipListRemove(id);
      }
      pushLog(t("restoredAllSkippedPackages"), "info");
      if (platform === "windows") await refreshWinget();
    } catch (e) {
      pushLog(t("couldNotRestorePackage0", errText(e)), "error");
      refreshSkipped().catch(() => {});
    }
  }, [skipped, platform, pushLog, refreshWinget, refreshSkipped]);

  // ─── Linux action'ları ────────────────────────────────────────────────────
  const refreshHealth = useCallback(async () => {
    try {
      setLinuxHealth(await api.linuxHealth());
      setHealthError(false);
    } catch {
      setLinuxHealth(null);
      setHealthError(true);
    }
  }, []);
  // Tek tarama, iki görünüm. Masaüstü eşleştirmesi başarısız olsa da
  // paketler ve güvenlik sayacı kullanılabilir durumda kalır.
  const scanApt = useCallback(async () => {
    const health = refreshHealth();
    setAptLoading(true);
    setLinuxAppsLoading(true);
    setAptError(null);
    setLinuxAppsError(null);
    try {
      const [pkgs, sec] = await Promise.all([
        api.aptListUpgrades(),
        api.aptSecurityCount().catch(() => null),
      ]);
      setApt(pkgs);
      const security = pkgs.filter(p => p.security).length;
      setAptSec(security > (sec?.security ?? 0) ? { total: pkgs.length, security } : sec);
      const pending = new Set(pkgs.map(p => p.name));
      setRemainingApt(old => old.filter(name => pending.has(name)));
      try {
        setLinuxApps(pkgs.length ? await api.applicationListUpdates(pkgs) : []);
      } catch (e) {
        setLinuxAppsError(errText(e));
      }
      return { packages: pkgs, security: sec?.security ?? 0 };
    } catch (e) {
      setAptError(errText(e));
      setLinuxAppsError(errText(e));
      return null;
    } finally {
      await health;
      setAptLoading(false);
      setLinuxAppsLoading(false);
    }
  }, [refreshHealth]);

  const aptFlight = useRef<ReturnType<typeof scanApt> | null>(null);
  const refreshApt = useCallback(() => {
    aptFlight.current ??= scanApt().finally(() => { aptFlight.current = null; });
    return aptFlight.current;
  }, [scanApt]);
  const refreshLinuxApps = useCallback(async () => { await refreshApt(); }, [refreshApt]);

  const [developer, setDeveloper] = useState<DeveloperReport | null>(null);
  const [developerLoading, setDeveloperLoading] = useState(false);
  const [developerResult, setDeveloperResult] = useState("");
  const scanningDeveloper = useRef(false);
  const [linuxSources, setLinuxSources] = useState<LinuxSourcesReport | null>(null);
  const [linuxSourcesLoading, setLinuxSourcesLoading] = useState(false);
  const [linuxSourcesError, setLinuxSourcesError] = useState<string | null>(null);
  const scanningLinuxSources = useRef(false);
  const refreshLinuxSources = useCallback(async () => {
    if (scanningLinuxSources.current) return;
    scanningLinuxSources.current = true;
    setLinuxSourcesLoading(true);
    setLinuxSourcesError(null);
    try {
      setLinuxSources(await api.linuxSourcesScan());
    } catch (e) {
      setLinuxSourcesError(errText(e));
    } finally {
      scanningLinuxSources.current = false;
      setLinuxSourcesLoading(false);
    }
  }, []);
  const refreshDeveloper = useCallback(async () => {
    if (scanningDeveloper.current || upgradingRef.current) return;
    scanningDeveloper.current = true;
    setDeveloperLoading(true);
    try {
      setDeveloper(await api.developerScan());
    } catch {
      setDeveloper({ items: [], errors: [t("couldNotScanDeveloperTools")] });
    } finally {
      scanningDeveloper.current = false;
      setDeveloperLoading(false);
    }
  }, []);

  const runDeveloper = useCallback(async (rows: DeveloperItem[], confirmation?: string) => {
    if (upgradingRef.current || scanningDeveloper.current || !rows.length) return;
    upgradingRef.current = true;
    setUpgrading(true);
    setDeveloperResult("");
    const source = t("developerTitle");
    const removing = rows[0].nodeAction === "remove";
    setActivity({ source, stage: removing ? t("removeTitle",rows[0].current) : t("toolsUpdatingAndVerifying", rows.length), state: "running" });
    const ids = rows.map((r) => r.id);
    setBusyIds(new Set(ids));
    pushLog(t("developerLog") + rows.map((r) => r.name + " (" + r.source + ")").join(", "), "info");
    try {
      const lines = removing ? await api.developerUpdate(ids,true,confirmation) : await api.developerUpdate(ids, rows.length === 1 && rows[0].single);
      lines.forEach((line) => pushLog(line, "done"));
      setActivity({ source, stage: removing ? lines.join(" ") : t("toolsVerified"), state: "success" });
      setDeveloperResult(lines.join("\n"));
    } catch (e) {
      const line = t("couldNotCompleteTheOperation") + errText(e);
      pushLog(line, "error");
      setActivity({ source, stage: t("operationIncomplete"), state: "failed" });
      setDeveloperResult(line);
    } finally {
      upgradingRef.current = false;
      setUpgrading(false);
      setBusyIds(new Set());
      await refreshDeveloper();
    }
  }, [pushLog, refreshDeveloper]);

  const refreshSnap = useCallback(async () => {
    setSnapLoading(true);
    setSnapError(null);
    try {
      const pkgs = await api.snapList();
      setSnap(pkgs);
      return pkgs;
    } catch (e) {
      setSnapError(errText(e));
      return null;
    } finally {
      setSnapLoading(false);
    }
  }, []);

  // İki kaynak varsa tek bir yetkili oturum. Yalnızca talep edilen kaynakları doğrula.
  const runLinuxStep = useCallback(async (
    source: "apt" | "snap" | "both", pkgs: string[], privilege: LinuxPrivilege,
  ): Promise<UpgradeOutcome> => {
    const label = source === "both" ? "APT + Snap" : source.toUpperCase();
    const limited = skipped.some(item => source === "both"
      ? /^(apt|snap):/.test(item.id) : item.id.startsWith(source + ":"));
    const targets = (kind: "apt" | "snap", rows: { name: string }[] | null) =>
      source !== "both" && source !== kind ? [] : pkgs.length ? pkgs : limited ? rows?.map(p => p.name) ?? [] : [];
    const aptNames = targets("apt", apt);
    const snapNames = targets("snap", snap);
    if (limited && ((source !== "snap" && !aptNames.length) || (source !== "apt" && !snapNames.length))) {
      const message = t("noRemainingPackagesToUpdateAfter");
      setLinuxResult(message);
      return { status: "cancelled", message };
    }
    const scope = pkgs.length ? pkgs.join(", ") : limited ? t("excludingSkippedPackages") : t("allPackagesScope");
    setActivity({ source: label, stage: t("authorizationAndPreparation"), state: "running" });
    setLinuxResult("");
    pushLog(`▶ ${label} · ${scope}${privilege === "root" ? t("authRequired") : ""}`, "info");
    let outcome: UpgradeOutcome;
    try {
      outcome = source === "both" ? await api.linuxUpgradeAll(aptNames, snapNames)
        : source === "apt" ? await api.aptUpgrade(aptNames) : await api.snapRefresh(snapNames);
    } catch (e) {
      outcome = { status: "failed", message: errText(e) };
    }
    let line: string;
    if (outcome.status === "cancelled") {
      line = outcome.message ?? t("updateCancelled");
    } else {
      setActivity({ source: label, stage: t("checkingPackagesAgain"), state: "checking" });
      const [aptAfter, snapAfter] = await Promise.all([
        source === "snap" ? { packages: [], security: 0 } : refreshApt(),
        source === "apt" ? [] : refreshSnap(),
        source === "snap" ? refreshHealth() : undefined,
      ]);
      const relevant = (names: string[]) => {
        const requested = new Set(names);
        return (p: { name: string }) => !requested.size || requested.has(p.name);
      };
      const left = aptAfter?.packages.filter(relevant(aptNames)) ?? [];
      const waiting = left.length + (snapAfter?.filter(relevant(snapNames)).length ?? 0);
      if (source !== "snap" && aptAfter) setRemainingApt(left.map((p) => p.name));
      if (outcome.status === "failed") {
        line = outcome.message ?? t("operationFailed");
      } else if (!aptAfter || !snapAfter) {
        line = t("theCommandFinishedButTheResult");
        outcome = { status: "failed", message: line };
      } else if (!aptNames.length && aptAfter.security > left.length) {
        line = t("theSecurityCountAndPackageList");
        outcome = { status: "failed", message: line };
      } else if (waiting) {
        line = t("updatesStillPendingAfterTheOperation", waiting);
        outcome = { status: "failed", message: line };
      } else {
        line = t("operationCompleteTheRequestedUpdatesAre");
      }
    }
    setActivity({ source: label, stage: line, state: outcome.status });
    setLinuxResult(`${label} · ${line}`);
    pushLog(`${label} · ${line}`, outcome.status === "success" ? "done" : outcome.status === "cancelled" ? "info" : "error");
    return outcome;
  }, [apt, snap, skipped, pushLog, refreshApt, refreshHealth, refreshSnap]);

  const upgradeLinux = useCallback(
    async (
      source: "apt" | "snap",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome | null> => {
      if (!skipReady || upgradingRef.current || linuxHealth?.sessionActive ||
          (source === "apt" && linuxHealth?.auditPending)) return null;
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
    [runLinuxStep, linuxHealth, skipReady],
  );

  const upgradeAllLinux = useCallback(async () => {
    if (!skipReady || upgradingRef.current || linuxHealth?.sessionActive) return;
    const hasApt = !!apt?.length && !aptError;
    const hasSnap = !!snap?.length && !snapError;
    if ((!hasApt && !hasSnap) || (hasApt && linuxHealth?.auditPending)) return;
    upgradingRef.current = true;
    setUpgrading(true);
    setBusyIds(new Set(["__all__"]));
    try {
      await runLinuxStep(hasApt && hasSnap ? "both" : hasApt ? "apt" : "snap", [], "root");
    } finally {
      upgradingRef.current = false;
      setUpgrading(false);
      setBusyIds(new Set());
    }
  }, [apt, snap, aptError, snapError, linuxHealth, runLinuxStep, skipReady]);

  // Arayüz kapalıyken başlatılmış hizmeti izler. Bittiğinde verileri yeniler.
  useEffect(() => {
    if (!linuxHealth?.sessionActive || upgrading) return;
    const timer = setTimeout(async () => {
      try {
        const state = await api.linuxHealth();
        setLinuxHealth(state);
        if (!state.sessionActive) {
          setLinuxResult(t("thePreviousSessionEndedRescanningPackages"));
          await Promise.all([refreshApt(), refreshSnap()]);
        }
      } catch {
        setHealthError(true);
        setLinuxHealth(null);
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [linuxHealth, upgrading, refreshApt, refreshSnap]);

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
      refreshSkipped().catch(() => {});
      refreshApt().catch(() => {});
      refreshSnap().catch(() => {});
    }
  }, [
    platform,
    refreshWinget,
    refreshSkipped,
    refreshWindowsUpdates,
    refreshApt,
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
      skipped, skipError, skipReady,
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
      aptLoading: aptLoading || (!skipReady && !skipError),
      aptError: aptError ?? skipError,
      aptSec,
      linuxHealth, healthError, remainingApt, linuxResult,
      refreshApt,
      linuxApps,
      linuxAppsLoading: linuxAppsLoading || (!skipReady && !skipError),
      linuxAppsError: linuxAppsError ?? skipError,
      refreshLinuxApps,
      snap,
      snapLoading: snapLoading || (!skipReady && !skipError),
      snapError: snapError ?? skipError,
      refreshSnap,
      linuxSources,
      linuxSourcesLoading,
      linuxSourcesError,
      refreshLinuxSources,
      developer, developerLoading, developerResult, refreshDeveloper, runDeveloper,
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
      adminOnce,
      setAdminOnce,
      elevated,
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
      skipped, skipError, skipReady,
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
      linuxHealth, healthError, remainingApt, linuxResult,
      refreshApt,
      linuxApps,
      linuxAppsLoading,
      linuxAppsError,
      refreshLinuxApps,
      snap,
      snapLoading,
      snapError,
      refreshSnap,
      linuxSources,
      linuxSourcesLoading,
      linuxSourcesError,
      refreshLinuxSources,
      developer, developerLoading, developerResult, refreshDeveloper, runDeveloper,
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
      adminOnce,
      setAdminOnce,
      elevated,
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
