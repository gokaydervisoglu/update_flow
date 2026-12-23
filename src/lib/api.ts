import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { platform as tauriPlatform } from "@tauri-apps/plugin-os";
import { getVersion } from "@tauri-apps/api/app";
import type {
  WingetPackage,
  WindowsUpdateItem,
  GpuInfo,
  SystemInfo,
  AptPackage,
  LinuxApplicationUpdate,
  SnapPackage,
  SecurityCount,
  Platform,
  LogLine,
  UpdateStatusEvent,
  UpdateProgressEvent,
  SkipEntry,
  UpgradeOutcome,
  ElevationOutcome,
  TrackingSettings,
  EnvironmentStatus,
  ScanState,
  RecordScanInput,
  HistoryEntry,
} from "../types";

/** Runtime platform tespiti. Rust `std::env::consts::OS` üzerinden döner. */
export async function detectPlatform(): Promise<Platform> {
  try {
    const p = await tauriPlatform();
    // Tauri plugin-os "windows" | "macos" | "linux" | ... döndürür.
    if (p === "windows" || p === "linux" || p === "macos") return p;
    return "unknown";
  } catch {
    // Tarayıcı (vite dev) ortamında invoke çalışmaz → bilinmeyen.
    return "unknown";
  }
}

/** Kurulu uygulamanın sürümü (`tauri.conf.json` → `version`). Okunamazsa
 *  (tarayıcıda geliştirme modu) null. */
export async function appVersion(): Promise<string | null> {
  try {
    return await getVersion();
  } catch {
    return null;
  }
}

export const api = {
  checkUpdate: () => invoke<string | null>("check_update"),
  installUpdate: (version: string) => invoke<void>("install_update", { version }),
  setLanguage: (language: import("../i18n").Language) => invoke<void>("set_language", { language }),
  diagnostics: (snapshot: import("../types").Snapshot) => invoke<import("../types").DiagnosticReport>("diagnostics", { snapshot }),
  exportDiagnostics: (report: import("../types").DiagnosticReport) => invoke<string>("export_diagnostics", { report }),
  // ─── Windows ─────────────────────────────────────────────────────────────
  wingetVersion: () => invoke<string>("winget_version"),
  wingetListUpgrades: () => invoke<WingetPackage[]>("winget_list_upgrades"),
  /** Boş liste gönderilirse tüm paketler kuyruğa alınır. */
  wingetUpgrade: (ids: string[]) => invoke<boolean>("winget_upgrade", { ids }),
  /** force=false: mevcut paket biter, sıra durur. force=true: süreç hemen öldürülür. */
  cancelUpgrade: (force: boolean) => invoke<void>("cancel_upgrade", { force }),
  /** Mevcut paketi atlar, sıradakilere geçer (kuyruk durmaz). */
  skipPackage: () => invoke<void>("skip_package"),
  /** Yalnız etkin UpdateFlow kuyruğundaki winget tanıtıcısını sonlandırır. */
  killAllWinget: () => invoke<string>("kill_all_winget"),
  /** Paketi askıya alır (winget upgrade --all atlar). */
  wingetPinAdd: (id: string) => invoke<void>("winget_pin_add", { id }),
  /** Askıdaki paketi sürdürür (pin'i kaldırır). */
  wingetPinRemove: (id: string) => invoke<void>("winget_pin_remove", { id }),
  /** Askıdaki (pin'li) paket ID'lerini döndürür. */
  wingetPinList: () => invoke<string[]>("winget_pin_list"),
  /** Paketi kalıcı atlama, sürüm atlama veya erteleme listesine ekler. */
  skipListAdd: (
    id: string,
    name: string,
    reason: "manual" | "auto-failed",
    options?: { skippedVersion?: string; snoozeUntil?: number },
  ) =>
    invoke<void>("skip_list_add", {
      id,
      name,
      reason,
      skippedVersion: options?.skippedVersion ?? null,
      snoozeUntil: options?.snoozeUntil ?? null,
    }),
  /** Paketi kalıcı atlama listesinden çıkarır. */
  skipListRemove: (id: string) => invoke<void>("skip_list_remove", { id }),
  /** Kalıcı atlama listesini döndürür. */
  skipListGet: () => invoke<SkipEntry[]>("skip_list_get"),
  launchNvidiaApp: () => invoke<string>("launch_nvidia_app"),
  windowsUpdatesScan: () => invoke<WindowsUpdateItem[]>("windows_updates_scan"),
  openNvidiaDownload: () => invoke<void>("open_nvidia_download"),
  openWindowsUpdateSettings: () => invoke<void>("open_windows_update_settings"),
  openAppInstallerStore: () => invoke<void>("open_app_installer_store"),
  gpuInfo: () => invoke<GpuInfo[]>("gpu_info"),
  systemInfo: () => invoke<SystemInfo>("system_info"),
  /** UpdateFlow yönetici (yükseltilmiş) olarak mı çalışıyor? */
  elevationStatus: () => invoke<boolean>("elevation_status"),
  /** Kuyruk başlamadan yönetici iznini bir kez ister. `relaunched`: onay
   *  verildi, UpdateFlow bu kuyrukla yönetici olarak yeniden açılıyor (bu örnek
   *  kapanır). `elevated`: zaten yönetici. `declined`: UAC reddedildi. */
  relaunchElevated: (ids: string[]) =>
    invoke<ElevationOutcome>("relaunch_elevated", { ids }),
  /** Yönetici olarak yeniden açılışta devralınan kuyruk (bir kez verilir). */
  takeElevatedUpgrade: () => invoke<string[] | null>("take_elevated_upgrade"),

  // ─── Linux ───────────────────────────────────────────────────────────────
  // ÖNEMLİ: invoke komut adları Rust tarafındaki #[tauri::command] fonksiyon
  // adlarıyla BİREBİR olmalı — Tauri komutları fn adıyla kaydeder. Backend:
  // apt_*/snap_*/system_info_linux (src-tauri/src/linux/mod.rs).
  linuxUpgradeAll: (apt: string[], snap: string[]) => invoke<UpgradeOutcome>("linux_upgrade_all", { apt, snap }),
  linuxHealth: () => invoke<import("../types").LinuxHealth>("linux_health"),
  aptListUpgrades: () => invoke<AptPackage[]>("apt_list_upgrades"),
  aptSecurityCount: () => invoke<SecurityCount>("apt_security_count"),
  /** Boş liste → `apt upgrade` (tümü). pkexec ile şifre diyaloğu açar. */
  aptUpgrade: (pkgs: string[]) => invoke<UpgradeOutcome>("apt_upgrade", { pkgs }),
  applicationListUpdates: (updates: AptPackage[]) =>
    invoke<LinuxApplicationUpdate[]>("application_list_updates", { updates }),
  developerScan: () => invoke<import("../types").DeveloperReport>("developer_scan"),
  reviewRemoval: (id:string) => invoke<import("../types").DeveloperItem>("review_removal",{id}),
  developerUpdate: (ids: string[], risk: boolean, removalConfirmation?: string) => invoke<string[]>("developer_update", { ids, risk, removalConfirmation }),
  developerVersionsScan: (includeProjects: boolean) => invoke<import("../types").VersionsReport>("developer_versions_scan", { includeProjects }),
  developerVersionSwitch: (id: string) => invoke<string>("developer_version_switch", { id }),
  developerProjectPathsPick: () => invoke<string[] | null>("developer_project_paths_pick"),
  developerProjectPathsAdd: (path: string) => invoke<string[]>("developer_project_paths_add", { path }),
  developerProjectPathsRemove: (path: string) => invoke<string[]>("developer_project_paths_remove", { path }),
  snapList: () => invoke<SnapPackage[]>("snap_list"),
  /** Boş liste → `snap refresh` (tümü). pkexec ile şifre diyaloğu açar. */
  snapRefresh: (pkgs: string[]) => invoke<UpgradeOutcome>("snap_refresh", { pkgs }),
  linuxSourcesScan: () => invoke<import("../types").LinuxSourcesReport>("linux_sources_scan"),
  systemInfoLinux: () => invoke<SystemInfo>("system_info_linux"),

  // ─── Ortak ───────────────────────────────────────────────────────────────
  /** Kapatma onay diyaloğunun "Yine de çık" düğmesi; uygulamayı kapatır. */
  exitApp: () => invoke<void>("exit_app"),
  trackingGetSettings: () => invoke<TrackingSettings>("tracking_get_settings"),
  trackingSaveSettings: (settings: TrackingSettings) =>
    invoke<TrackingSettings>("tracking_save_settings", { settings }),
  trackingEnvironmentStatus: () => invoke<EnvironmentStatus>("tracking_environment_status"),
  trackingGetState: () => invoke<ScanState>("tracking_get_state"),
  trackingRecordScan: (input: RecordScanInput) =>
    invoke<ScanState>("tracking_record_scan", { input }),
  historyList: () => invoke<HistoryEntry[]>("history_list"),
  historyRecord: (entries: HistoryEntry[]) =>
    invoke<HistoryEntry[]>("history_record", { entries }),
  historyClear: () => invoke<void>("history_clear"),
};

export function localIconSrc(path: string): string | null {
  if (!path) return null;
  try {
    return convertFileSrc(path);
  } catch {
    return null;
  }
}

export function onUpdateLog(handler: (line: LogLine) => void): Promise<UnlistenFn> {
  return listen<LogLine>("update-log", (e) => handler(e.payload));
}

export function onUpdateStatus(
  handler: (ev: UpdateStatusEvent) => void,
): Promise<UnlistenFn> {
  return listen<UpdateStatusEvent>("update-status", (e) => handler(e.payload));
}

export function onUpdateProgress(
  handler: (ev: UpdateProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<UpdateProgressEvent>("update-progress", (e) => handler(e.payload));
}

/** Arka uç, güncelleme sürerken pencere kapatılmak istenince yollar (yüksüz
 *  olay). Arayüz onay diyaloğunu açar (D2). */
export function onCloseRequested(handler: () => void): Promise<UnlistenFn> {
  return listen("close-requested", () => handler());
}

/** Sistem tepsisinden "Şimdi Tara" seçildiğinde tetiklenir (Faz N). */
export function onTrayScanRequested(handler: () => void): Promise<UnlistenFn> {
  return listen("tray-scan-requested", () => handler());
}

/** NVIDIA WDDM sürümünü (ör. 32.0.15.6094) bilinen "560.94" biçimine çevirir. */
export function nvidiaFriendlyVersion(driverVersion: string): string | null {
  const digits = driverVersion.replace(/\./g, "");
  if (digits.length < 5) return null;
  const tail = digits.slice(-5);
  return `${tail.slice(0, 3)}.${tail.slice(3)}`;
}
