import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  WingetPackage,
  WindowsUpdateItem,
  GpuInfo,
  SystemInfo,
  LogLine,
  UpdateStatusEvent,
  UpdateProgressEvent,
} from "../types";

export const api = {
  wingetVersion: () => invoke<string>("winget_version"),
  wingetListUpgrades: () => invoke<WingetPackage[]>("winget_list_upgrades"),
  /** Boş liste gönderilirse tüm paketler kuyruğa alınır. */
  wingetUpgrade: (ids: string[]) => invoke<boolean>("winget_upgrade", { ids }),
  /** force=false: mevcut paket biter, sıra durur. force=true: süreç hemen öldürülür. */
  cancelUpgrade: (force: boolean) => invoke<void>("cancel_upgrade", { force }),
  /** Sahipsiz kalanlar dahil TÜM winget süreçlerini ağaçlarıyla sonlandırır. */
  killAllWinget: () => invoke<string>("kill_all_winget"),
  launchNvidiaApp: () => invoke<string>("launch_nvidia_app"),
  windowsUpdatesScan: () => invoke<WindowsUpdateItem[]>("windows_updates_scan"),
  windowsUpdateStartInstall: () => invoke<boolean>("windows_update_start_install"),
  openWindowsUpdateSettings: () => invoke<void>("open_windows_update_settings"),
  gpuInfo: () => invoke<GpuInfo[]>("gpu_info"),
  systemInfo: () => invoke<SystemInfo>("system_info"),
};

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

/** NVIDIA WDDM sürümünü (ör. 32.0.15.6094) bilinen "560.94" biçimine çevirir. */
export function nvidiaFriendlyVersion(driverVersion: string): string | null {
  const digits = driverVersion.replace(/\./g, "");
  if (digits.length < 5) return null;
  const tail = digits.slice(-5);
  return `${tail.slice(0, 3)}.${tail.slice(3)}`;
}
