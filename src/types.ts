// ─── Windows ───────────────────────────────────────────────────────────────

export interface WingetPackage {
  name: string;
  id: string;
  version: string;
  available: string;
  source: string;
}

export interface WindowsUpdateItem {
  title: string;
  kb: string;
  sizeMb: number;
  severity: string;
  mandatory: boolean;
}

export interface GpuInfo {
  name: string;
  driverVersion: string;
  driverDate: string;
}

// ─── Linux ─────────────────────────────────────────────────────────────────

export interface AptPackage {
  name: string;
  current: string;
  available: string;
  /** Origin (ör. "jammy-updates,jammy-security,now"). */
  origin: string;
  /** Origin "-security" içeriyorsa true. Güvenlik güncellemesi rozeti için. */
  security: boolean;
}

export interface SnapPackage {
  name: string;
  publisher: string;
  /** snap refresh --list mevcut sürümü vermediği için ilk sürümde boş. */
  current: string;
  available: string;
}

export interface NpmPackage {
  name: string;
  current: string;
  wanted: string;
  latest: string;
}

export interface SecurityCount {
  total: number;
  security: number;
}

// ─── Ortak ─────────────────────────────────────────────────────────────────

export interface SystemInfo {
  osName: string;
  osVersion: string;
  build: string;
  computerName: string;
  lastBoot: string;
}

export interface LogLine {
  line: string;
  kind: "info" | "progress" | "error" | "done";
}

export type Platform = "windows" | "linux" | "macos" | "unknown";

export type ViewId =
  | "dashboard"
  | "log"
  // Windows
  | "winget"
  | "windows-update"
  | "drivers"
  // Linux
  | "apt"
  | "snap"
  | "npm";
