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

export type ViewId = "dashboard" | "winget" | "windows-update" | "drivers" | "log";
