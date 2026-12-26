import { describe, expect, it } from "vitest";
import {
  defaultTrackingSettings,
  evaluateClientSchedule,
  isSkipEntryActive,
  snoozeUntilDays,
} from "./tracking";
import type { SkipEntry } from "../types";

describe("tracking helpers", () => {
  it("defaults closeToTray, autostart, and scheduleHours to off", () => {
    const s = defaultTrackingSettings();
    expect(s.closeToTray).toBe(false);
    expect(s.autostart).toBe(false);
    expect(s.scheduleHours).toBe(0);
    expect(s.notifySecurity).toBe(true);
    expect(s.respectPowerSaver).toBe(true);
    expect(s.trackDeveloperTools).toBe(true);
  });

  it("evaluates offline, power saver, battery, and due schedules", () => {
    const settings = { ...defaultTrackingSettings(), scheduleHours: 6 as const };
    expect(
      evaluateClientSchedule(
        settings,
        { online: false, onBattery: false, powerSaver: false },
        null,
        100_000,
      ),
    ).toBe("offline");

    expect(
      evaluateClientSchedule(
        settings,
        { online: true, onBattery: true, powerSaver: true },
        null,
        100_000,
      ),
    ).toBe("power-saver");

    // Pil kullanımında 6 saatlik aralık 12 saate çıkar.
    expect(
      evaluateClientSchedule(
        settings,
        { online: true, onBattery: true, powerSaver: false },
        100_000,
        100_000 + 8 * 3600,
      ),
    ).toBe("not-due");

    expect(
      evaluateClientSchedule(
        settings,
        { online: true, onBattery: true, powerSaver: false },
        100_000,
        100_000 + 12 * 3600,
      ),
    ).toBe("run");
  });

  it("handles permanent skip, version skip, and snooze expiration", () => {
    const perm: SkipEntry = {
      id: "apt:vim",
      name: "vim",
      reason: "manual",
      addedAt: "epoch:100",
    };
    expect(isSkipEntryActive(perm, "9.1", 500)).toBe(true);

    const verSkip: SkipEntry = {
      id: "apt:curl",
      name: "curl",
      reason: "manual",
      addedAt: "epoch:100",
      skippedVersion: "8.1.0",
    };
    expect(isSkipEntryActive(verSkip, "8.1.0", 500)).toBe(true);
    expect(isSkipEntryActive(verSkip, "8.2.0", 500)).toBe(false);

    const until = snoozeUntilDays(7, 1_000);
    const snoozed: SkipEntry = {
      id: "apt:git",
      name: "git",
      reason: "manual",
      addedAt: "epoch:100",
      snoozeUntil: until,
    };
    expect(isSkipEntryActive(snoozed, "2.45", until - 1)).toBe(true);
    expect(isSkipEntryActive(snoozed, "2.45", until)).toBe(false);
  });
});
