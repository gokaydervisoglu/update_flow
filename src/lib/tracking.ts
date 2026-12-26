import type { EnvironmentStatus, SkipEntry, TrackingSettings } from "../types";

export function defaultTrackingSettings(): TrackingSettings {
  return {
    closeToTray: false,
    autostart: false,
    scheduleHours: 0,
    notifySecurity: true,
    notifyUpdates: false,
    respectPowerSaver: true,
    trackDeveloperTools: true,
  };
}

/**
 * Bir atlama/erteleme kaydının verilen hedef sürüm ve şimdiki zaman için
 * hâlâ etkin olup olmadığını belirler.
 */
export function isSkipEntryActive(
  entry: SkipEntry,
  availableVersion?: string | null,
  nowSecs = Math.floor(Date.now() / 1000),
): boolean {
  if (typeof entry.snoozeUntil === "number" && nowSecs >= entry.snoozeUntil) {
    return false;
  }
  if (
    entry.skippedVersion &&
    availableVersion &&
    entry.skippedVersion.trim() !== "" &&
    availableVersion.trim() !== "" &&
    entry.skippedVersion !== availableVersion
  ) {
    return false;
  }
  return true;
}

/** Verilen gün sayısı kadar erteleme bitiş zamanını (epoch saniye) döndürür. */
export function snoozeUntilDays(days: number, nowSecs = Math.floor(Date.now() / 1000)): number {
  return nowSecs + Math.max(1, Math.round(days)) * 86_400;
}

export type ClientScheduleDecision =
  | "disabled"
  | "offline"
  | "power-saver"
  | "not-due"
  | "run";

/** Zamanlanmış arka plan taraması için istemci tarafı karar fonksiyonu. */
export function evaluateClientSchedule(
  settings: TrackingSettings,
  env: EnvironmentStatus,
  lastAttemptAt: number | null,
  nowSecs = Math.floor(Date.now() / 1000),
): ClientScheduleDecision {
  if (!settings.scheduleHours) return "disabled";
  if (!env.online) return "offline";
  if (settings.respectPowerSaver && env.powerSaver) return "power-saver";
  const baseSecs = settings.scheduleHours * 3600;
  const effectiveSecs =
    settings.respectPowerSaver && env.onBattery ? baseSecs * 2 : baseSecs;
  if (lastAttemptAt !== null && nowSecs - lastAttemptAt < effectiveSecs) {
    return "not-due";
  }
  return "run";
}
