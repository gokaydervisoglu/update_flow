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

export type LinuxSourceCategory = "packages" | "system";
export type LinuxSourceStatus = "update" | "up-to-date" | "tracked" | "failed";

export interface LinuxSourceItem {
  id: string;
  name: string;
  category: LinuxSourceCategory;
  source: string;
  current: string;
  available: string;
  status: LinuxSourceStatus;
  origin: string;
  note: string;
  command: string;
  advisory: string;
}

export interface SourceCheckError {
  source: string;
  message: string;
}

export interface LinuxSourcesReport {
  items: LinuxSourceItem[];
  errors: SourceCheckError[];
}

export interface SecurityCount {
  total: number;
  security: number;
}

/** Yetkili Linux güncellemesinin sonucu. */
export type UpgradeStatus = "success" | "failed" | "cancelled";

/** Windows: kuyruk başında yönetici izni isteğinin sonucu. */
export type ElevationOutcome = "elevated" | "relaunched" | "declined";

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
  | "history"
  | "log"
  | "diagnostics"
  | "settings"
  // Windows
  | "winget"
  | "windows-update"
  | "drivers"
  // Linux
  | "linux-apps"
  | "apt"
  | "snap"
  | "linux-sources"
  | "developer";

/** Kalıcı atlama, sürüm atlama veya erteleme listesinde bir paket. */
export interface SkipEntry {
  id: string;
  name: string;
  /** "manual" (kullanıcı attı) veya "auto-failed" (güncelleme başarısız). */
  reason: "manual" | "auto-failed";
  /** Eklendiği zaman (epoch saniye, "epoch:..." biçiminde). */
  addedAt: string;
  /** Yalnız belirli bir sürüm atlandıysa dolu olur. */
  skippedVersion?: string;
  /** Erteleme bitiş zamanı (epoch saniye). */
  snoozeUntil?: number;
}

/** Faz N: Otomatik takip ve arka plan ayarları. */
export interface TrackingSettings {
  closeToTray: boolean;
  autostart: boolean;
  /** 0 (kapalı), 6, 12 veya 24 saat. */
  scheduleHours: 0 | 6 | 12 | 24;
  notifySecurity: boolean;
  notifyUpdates: boolean;
  respectPowerSaver: boolean;
  trackDeveloperTools?: boolean;
}

export interface EnvironmentStatus {
  online: boolean;
  onBattery: boolean;
  powerSaver: boolean;
}

export interface ScanState {
  lastSuccessfulScanAt: number | null;
  lastAttemptAt: number | null;
  lastStatus: string;
  lastError: string | null;
  securityCount: number;
  totalCount: number;
  lastNotifiedFingerprint: string | null;
}

export interface RecordScanInput {
  status: "ok" | "partial" | "failed" | "skipped-offline" | "deferred-power";
  error?: string | null;
  securityCount: number;
  totalCount: number;
  notify: boolean;
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  source: string;
  packageId: string;
  packageName: string;
  fromVersion: string;
  toVersion: string;
  status: "success" | "failed" | "cancelled";
  message?: string | null;
}

export interface DeveloperItem {
  checked?: boolean;
  checkFailed?: boolean;
  targetInstalled?: boolean;
  automatic?: boolean | null;
  nodeAction?: "setDefault" | "installMajor" | "remove" | null;
  isDefault?: boolean;
  category?: "ai" | "runtime" | "cli" | string;
  active?: boolean;
  launchers?: string[];
  installPath?: string;
  skipKey?: string;
  id: string;
  name: string;
  source: string;
  current: string;
  target: string;
  channel: string;
  change: string;
  security: boolean;
  advisory: string | null;
  note: string;
  command: string;
  single: boolean;
}

export interface DeveloperReport {
  items: DeveloperItem[];
  errors: string[];
}

export type EolStatus = "supported" | "maintenance" | "eol" | "unknown";

export interface PackageDiff {
  onlyInActive: string[];
  onlyInTarget: string[];
  versionDiffs: string[];
}

export interface ProjectRef {
  project: string;
  file: string;
  required: string;
  matchesActive: boolean;
}

export interface InstalledVersion {
  id: string;
  version: string;
  label: string;
  channel: string;
  eolStatus: EolStatus;
  eolNote: string;
  isActive: boolean;
  unused: boolean;
  canSwitch: boolean;
  isRollback: boolean;
  command: string;
  compatibilityWarnings: string[];
  packageDiff: PackageDiff | null;
}

export interface RuntimeGroup {
  runtime: string;
  manager: string;
  activeVersion: string | null;
  previousVersion: string | null;
  checkFailed: boolean;
  note: string;
  versions: InstalledVersion[];
  projects: ProjectRef[];
}

export interface VersionsReport {
  runtimes: RuntimeGroup[];
  projectScanIncluded: boolean;
  projectPaths: string[];
  errors: string[];
}

export interface LinuxHealth {
  auditPending: boolean;
  rebootRequired: boolean;
  sessionActive: boolean;
}

export type CheckStatus = "ok" | "failed" | "unknown" | "busy" | "missing";
export interface Snapshot {
  packages: CheckStatus;
  secondary: CheckStatus;
  system: CheckStatus;
  preferences: CheckStatus;
}
export interface DiagnosticReport {
  timestamp: number;
  snapshot: Snapshot;
  helper?: CheckStatus;
  worker?: CheckStatus;
  systemd?: CheckStatus;
  snap?: CheckStatus;
  winget?: CheckStatus;
}
