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
  NpmPackage,
  SecurityCount,
  Platform,
  LogLine,
  UpdateStatusEvent,
  UpdateProgressEvent,
  SkipEntry,
  UpgradeOutcome,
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
  // ─── Windows ─────────────────────────────────────────────────────────────
  wingetVersion: () => invoke<string>("winget_version"),
  wingetListUpgrades: () => invoke<WingetPackage[]>("winget_list_upgrades"),
  /** Boş liste gönderilirse tüm paketler kuyruğa alınır. */
  wingetUpgrade: (ids: string[]) => invoke<boolean>("winget_upgrade", { ids }),
  /** force=false: mevcut paket biter, sıra durur. force=true: süreç hemen öldürülür. */
  cancelUpgrade: (force: boolean) => invoke<void>("cancel_upgrade", { force }),
  /** Mevcut paketi atlar, sıradakilere geçer (kuyruk durmaz). */
  skipPackage: () => invoke<void>("skip_package"),
  /** Sahipsiz kalanlar dahil TÜM winget süreçlerini ağaçlarıyla sonlandırır. */
  killAllWinget: () => invoke<string>("kill_all_winget"),
  /** Paketi askıya alır (winget upgrade --all atlar). */
  wingetPinAdd: (id: string) => invoke<void>("winget_pin_add", { id }),
  /** Askıdaki paketi sürdürür (pin'i kaldırır). */
  wingetPinRemove: (id: string) => invoke<void>("winget_pin_remove", { id }),
  /** Askıdaki (pin'li) paket ID'lerini döndürür. */
  wingetPinList: () => invoke<string[]>("winget_pin_list"),
  /** Paketi kalıcı atlama listesine ekler. */
  skipListAdd: (id: string, name: string, reason: "manual" | "auto-failed") =>
    invoke<void>("skip_list_add", { id, name, reason }),
  /** Paketi kalıcı atlama listesinden çıkarır. */
  skipListRemove: (id: string) => invoke<void>("skip_list_remove", { id }),
  /** Kalıcı atlama listesini döndürür. */
  skipListGet: () => invoke<SkipEntry[]>("skip_list_get"),
  launchNvidiaApp: () => invoke<string>("launch_nvidia_app"),
  windowsUpdatesScan: () => invoke<WindowsUpdateItem[]>("windows_updates_scan"),
  windowsUpdateStartInstall: () => invoke<boolean>("windows_update_start_install"),
  openWindowsUpdateSettings: () => invoke<void>("open_windows_update_settings"),
  gpuInfo: () => invoke<GpuInfo[]>("gpu_info"),
  systemInfo: () => invoke<SystemInfo>("system_info"),

  // ─── Linux ───────────────────────────────────────────────────────────────
  // ÖNEMLİ: invoke komut adları Rust tarafındaki #[tauri::command] fonksiyon
  // adlarıyla BİREBİR olmalı — Tauri komutları fn adıyla kaydeder. Backend:
  // apt_*/snap_*/npm_*/system_info_linux (src-tauri/src/linux/mod.rs).
  aptListUpgrades: () => invoke<AptPackage[]>("apt_list_upgrades"),
  aptSecurityCount: () => invoke<SecurityCount>("apt_security_count"),
  /** Boş liste → `apt upgrade` (tümü). pkexec ile şifre diyaloğu açar. */
  aptUpgrade: (pkgs: string[]) => invoke<UpgradeOutcome>("apt_upgrade", { pkgs }),
  applicationListUpdates: () =>
    invoke<LinuxApplicationUpdate[]>("application_list_updates"),
  snapList: () => invoke<SnapPackage[]>("snap_list"),
  /** Boş liste → `snap refresh` (tümü). pkexec ile şifre diyaloğu açar. */
  snapRefresh: (pkgs: string[]) => invoke<UpgradeOutcome>("snap_refresh", { pkgs }),
  npmListOutdated: () => invoke<NpmPackage[]>("npm_list_outdated"),
  /** Boş liste → tümü. Önek kullanıcıya aitse kullanıcı yetkisiyle; root'a
   *  aitse (apt npm, /usr) pkexec şifre diyaloğu ile günceller. */
  npmUpgrade: (pkgs: string[]) => invoke<boolean>("npm_upgrade", { pkgs }),
  systemInfoLinux: () => invoke<SystemInfo>("system_info_linux"),

  // ─── Ortak ───────────────────────────────────────────────────────────────
  /** Kapatma onay diyaloğunun "Yine de çık" düğmesi; uygulamayı kapatır. */
  exitApp: () => invoke<void>("exit_app"),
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

/** NVIDIA WDDM sürümünü (ör. 32.0.15.6094) bilinen "560.94" biçimine çevirir. */
export function nvidiaFriendlyVersion(driverVersion: string): string | null {
  const digits = driverVersion.replace(/\./g, "");
  if (digits.length < 5) return null;
  const tail = digits.slice(-5);
  return `${tail.slice(0, 3)}.${tail.slice(3)}`;
}
