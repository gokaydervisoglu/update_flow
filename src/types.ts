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

export type PkgRunStatus = "queued" | "running" | "success" | "failed" | "cancelled";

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
  finishedAt: number;
}

export type ViewId = "dashboard" | "winget" | "windows-update" | "drivers" | "log";
