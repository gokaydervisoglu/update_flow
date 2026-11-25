// ─── Windows ───────────────────────────────────────────────────────────────

export interface WingetPackage {
  name: string;
  id: string;
  version: string;
  available: string;
  source: string;
  /** "lucide:<name>" publisher bazlı fallback icon. */
  iconPath: string;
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

export interface LinuxApplicationUpdate {
  name: string;
  packageName: string;
  current: string;
  available: string;
  origin: string;
  security: boolean;
  source: "apt" | string;
  desktopId: string;
  iconName: string;
  iconPath: string;
  summary: string;
  categories: string[];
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

/** Yetkili Linux güncellemesinin sonucu. */
export type UpgradeStatus = "success" | "failed" | "cancelled";

export interface UpgradeOutcome {
  status: UpgradeStatus;
  message?: string;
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

// ─── Güncelleme çalışma durumu (v0.2.0: paket bazlı canlı durum + iptal) ────

export type PkgRunStatus = "queued" | "running" | "success" | "failed" | "cancelled" | "skipped";

export interface UpdateStatusEvent {
  id: string;
  status: PkgRunStatus;
  message?: string;
}

export interface UpdateProgressEvent {
  id: string;
  percent: number;
}

export interface PkgRunState {
  status: PkgRunStatus;
  percent?: number;
  message?: string;
}

/** Bu oturumda başarıyla güncellenen paket (liste yenilense de görünür kalır). */
export interface CompletedPackage {
  id: string;
  name: string;
  from: string;
  to: string;
  at: number;
}

export interface RunSummary {
  success: number;
  failed: number;
  cancelled: number;
  skipped: number;
  finishedAt: number;
}

export type ViewId =
  | "dashboard"
  | "log"
  // Windows
  | "winget"
  | "windows-update"
  | "drivers"
  // Linux
  | "linux-apps"
  | "apt"
  | "snap"
  | "npm";

/** Kalıcı atlama listesinde bir paket. */
export interface SkipEntry {
  id: string;
  name: string;
  /** "manual" (kullanıcı attı) veya "auto-failed" (güncelleme başarısız). */
  reason: "manual" | "auto-failed";
  /** Eklendiği zaman (epoch saniye, "epoch:..." biçiminde). */
  addedAt: string;
}
