import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  WingetPackage,
  WindowsUpdateItem,
  GpuInfo,
  SystemInfo,
  LogLine,
} from "../types";

export const api = {
  wingetVersion: () => invoke<string>("winget_version"),
  wingetListUpgrades: () => invoke<WingetPackage[]>("winget_list_upgrades"),
  /** Boş liste gönderilirse `winget upgrade --all` çalışır. */
  wingetUpgrade: (ids: string[]) => invoke<boolean>("winget_upgrade", { ids }),
  windowsUpdatesScan: () => invoke<WindowsUpdateItem[]>("windows_updates_scan"),
  windowsUpdateStartInstall: () => invoke<boolean>("windows_update_start_install"),
  openWindowsUpdateSettings: () => invoke<void>("open_windows_update_settings"),
  gpuInfo: () => invoke<GpuInfo[]>("gpu_info"),
  systemInfo: () => invoke<SystemInfo>("system_info"),
};

export function onUpdateLog(handler: (line: LogLine) => void): Promise<UnlistenFn> {
  return listen<LogLine>("update-log", (e) => handler(e.payload));
}

/** NVIDIA WDDM sürümünü (ör. 32.0.15.6094) bilinen "560.94" biçimine çevirir. */
export function nvidiaFriendlyVersion(driverVersion: string): string | null {
  const digits = driverVersion.replace(/\./g, "");
  if (digits.length < 5) return null;
  const tail = digits.slice(-5);
  return `${tail.slice(0, 3)}.${tail.slice(3)}`;
}
