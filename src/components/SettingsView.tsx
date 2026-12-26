import { useState, type ReactNode } from "react";
import {
  BatteryCharging,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  LayoutDashboard,
  Lock,
  Palette,
  PanelLeft,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from "lucide-react";
import { t, type Preference } from "../i18n";
import { defaultTrackingSettings } from "../lib/tracking";
import {
  isLockedSidebarView,
  isSidebarViewVisible,
  platformViews,
  visibleViewsForPlatform,
  type DashboardSectionId,
  type UiAccent,
  type UiDensity,
  type UiPreferences,
  type UiSurface,
} from "../lib/uiPreferences";
import { useStore } from "../store";
import type { ViewId } from "../types";
import { Badge, Button, Card, PageHeader, cx } from "./ui";

type SettingsTab = "general" | "tracking" | "appearance" | "dashboard" | "sidebar";

const SWITCH_CLS =
  "h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-edge-strong p-0.5 transition-colors before:block before:h-4 before:w-4 before:rounded-full before:bg-ink-secondary before:transition-transform checked:bg-accent checked:before:translate-x-4 checked:before:bg-accent-fg disabled:cursor-not-allowed disabled:opacity-50";

const SURFACE_OPTIONS: readonly {
  value: UiSurface;
  titleKey: "surfaceMidnight" | "surfaceCarbon" | "surfaceOled" | "surfaceLight";
  descKey: "surfaceMidnightDesc" | "surfaceCarbonDesc" | "surfaceOledDesc" | "surfaceLightDesc";
  swatch: string;
}[] = [
  {
    value: "midnight",
    titleKey: "surfaceMidnight",
    descKey: "surfaceMidnightDesc",
    swatch: "#0d1324",
  },
  {
    value: "carbon",
    titleKey: "surfaceCarbon",
    descKey: "surfaceCarbonDesc",
    swatch: "#08080b",
  },
  {
    value: "oled",
    titleKey: "surfaceOled",
    descKey: "surfaceOledDesc",
    swatch: "#000000",
  },
  {
    value: "light",
    titleKey: "surfaceLight",
    descKey: "surfaceLightDesc",
    swatch: "#ffffff",
  },
];

const ACCENT_OPTIONS: readonly {
  value: UiAccent;
  titleKey: "accentIndigo" | "accentMono" | "accentSteel" | "accentViolet";
  descKey: "accentIndigoDesc" | "accentMonoDesc" | "accentSteelDesc" | "accentVioletDesc";
  darkColor: string;
  lightColor: string;
}[] = [
  {
    value: "indigo",
    titleKey: "accentIndigo",
    descKey: "accentIndigoDesc",
    darkColor: "#585be6",
    lightColor: "#4f46e5",
  },
  {
    value: "mono",
    titleKey: "accentMono",
    descKey: "accentMonoDesc",
    darkColor: "#f4f4f5",
    lightColor: "#111827",
  },
  {
    value: "steel",
    titleKey: "accentSteel",
    descKey: "accentSteelDesc",
    darkColor: "#2563eb",
    lightColor: "#1d4ed8",
  },
  {
    value: "violet",
    titleKey: "accentViolet",
    descKey: "accentVioletDesc",
    darkColor: "#7c3aed",
    lightColor: "#6d28d9",
  },
];

export function viewLabel(id: ViewId): string {
  switch (id) {
    case "dashboard":
      return t("overview");
    case "linux-apps":
    case "winget":
      return t("applications");
    case "apt":
      return t("systemPackages");
    case "snap":
      return "Snap";
    case "linux-sources":
      return t("linuxSourcesTitle");
    case "developer":
      return t("developerTitle");
    case "windows-update":
      return "Windows Update";
    case "drivers":
      return t("driversGpu");
    case "history":
      return t("updateHistory");
    case "log":
      return t("activityLog");
    case "diagnostics":
      return t("diagnostics");
    case "settings":
      return t("settings");
  }
}

function SettingsSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="relative w-48 shrink-0">
      <select
        aria-label={label}
        className="w-full cursor-pointer appearance-none rounded-control border border-edge-strong bg-canvas py-1.5 pl-3 pr-8 text-[13px] text-ink transition-colors hover:border-ink-muted focus:border-accent-border focus:outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
      />
    </div>
  );
}

function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      {title && (
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          {title}
        </h2>
      )}
      <Card className="divide-y divide-edge">{children}</Card>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  disabled,
  badge,
  onChange,
}: {
  title: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  badge?: React.ReactNode;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-5 px-4 py-3.5 text-[13px] transition-colors hover:bg-surface-hover">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
          <span>{title}</span>
          {badge}
        </span>
        {description && (
          <span className="mt-0.5 block text-xs leading-5 text-ink-muted">{description}</span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={title}
        className={SWITCH_CLS}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

interface SectionOption {
  id: DashboardSectionId;
  title: string;
  description: string;
  group: "cards" | "sections";
}

function dashboardOptionsFor(platform: string): SectionOption[] {
  if (platform === "windows") {
    return [
      {
        id: "cardWinget",
        title: t("settingsSectionCardWinget"),
        description: t("settingsSectionCardWingetDesc"),
        group: "cards",
      },
      {
        id: "cardWindowsUpdate",
        title: t("settingsSectionCardWu"),
        description: t("settingsSectionCardWuDesc"),
        group: "cards",
      },
      {
        id: "cardGpu",
        title: t("settingsSectionCardGpu"),
        description: t("settingsSectionCardGpuDesc"),
        group: "cards",
      },
      {
        id: "lastRun",
        title: t("settingsSectionLastRun"),
        description: t("settingsSectionLastRunDesc"),
        group: "sections",
      },
    ];
  }

  return [
    {
      id: "cardApps",
      title: t("settingsSectionCardApps"),
      description: t("settingsSectionCardAppsDesc"),
      group: "cards",
    },
    {
      id: "cardApt",
      title: t("settingsSectionCardApt"),
      description: t("settingsSectionCardAptDesc"),
      group: "cards",
    },
    {
      id: "cardSnap",
      title: t("settingsSectionCardSnap"),
      description: t("settingsSectionCardSnapDesc"),
      group: "cards",
    },
    {
      id: "securityAlert",
      title: t("settingsSectionSecurityAlert"),
      description: t("settingsSectionSecurityAlertDesc"),
      group: "sections",
    },
    {
      id: "linuxSourcesBanner",
      title: t("settingsSectionLinuxSources"),
      description: t("settingsSectionLinuxSourcesDesc"),
      group: "sections",
    },
    {
      id: "developerBanner",
      title: t("settingsSectionDeveloper"),
      description: t("settingsSectionDeveloperDesc"),
      group: "sections",
    },
  ];
}

export function SettingsView({
  languageChoice,
  onLanguageChange,
  developerEnabled,
  uiPrefs,
  onUpdateUiPrefs,
  onResetDefaults,
}: {
  languageChoice: Preference;
  onLanguageChange: (next: Preference) => void;
  developerEnabled: boolean;
  uiPrefs: UiPreferences;
  onUpdateUiPrefs: (updater: (prev: UiPreferences) => UiPreferences) => void;
  onResetDefaults: () => void;
}) {
  const {
    platform,
    developerLoading,
    upgrading,
    adminOnce,
    setAdminOnce,
    openNvidiaAfterUpdate,
    setOpenNvidiaAfterUpdate,
    trackingSettings = defaultTrackingSettings(),
    saveTrackingSettings,
    scanState,
    envStatus,
    refreshEnvironment,
    runTrackedScan,
  } = useStore();

  const [tab, setTab] = useState<SettingsTab>("general");
  const [resetNotice, setResetNotice] = useState(false);

  const visibleTabs = visibleViewsForPlatform(platform, uiPrefs, developerEnabled);
  const allPlatformTabs = platformViews(platform);
  const dashOptions = dashboardOptionsFor(platform);
  const cardOptions = dashOptions.filter((o) => o.group === "cards");
  const sectionOptions = dashOptions.filter((o) => o.group === "sections");

  const tabs: { id: SettingsTab; label: string; icon: typeof SlidersHorizontal }[] = [
    { id: "general", label: t("settingsTabGeneral"), icon: SlidersHorizontal },
    { id: "tracking", label: t("settingsTabTracking"), icon: Bell },
    { id: "appearance", label: t("settingsTabAppearance"), icon: Palette },
    { id: "dashboard", label: t("settingsTabDashboard"), icon: LayoutDashboard },
    { id: "sidebar", label: t("settingsTabSidebar"), icon: PanelLeft },
  ];

  const handleToggleDashboardSection = (id: DashboardSectionId, visible: boolean) => {
    onUpdateUiPrefs((prev) => ({
      ...prev,
      dashboardSections: { ...prev.dashboardSections, [id]: visible },
    }));
  };

  const handleSetAllDashboardSections = (visible: boolean) => {
    onUpdateUiPrefs((prev) => {
      const next = { ...prev.dashboardSections };
      for (const opt of dashOptions) {
        next[opt.id] = visible;
      }
      return { ...prev, dashboardSections: next };
    });
  };

  const handleToggleSidebarView = (id: ViewId, visible: boolean) => {
    if (isLockedSidebarView(id)) return;
    onUpdateUiPrefs((prev) => {
      const hidden = new Set(prev.hiddenSidebarViews);
      if (visible) hidden.delete(id);
      else hidden.add(id);
      const nextHidden = [...hidden];
      const nextDefault = hidden.has(prev.defaultView) ? "dashboard" : prev.defaultView;
      return {
        ...prev,
        hiddenSidebarViews: nextHidden,
        defaultView: nextDefault,
      };
    });
  };

  const handleSurfaceChange = (surface: UiSurface) => {
    onUpdateUiPrefs((prev) => ({ ...prev, surface }));
  };

  const handleAccentChange = (accent: UiAccent) => {
    onUpdateUiPrefs((prev) => ({ ...prev, accent }));
  };

  const handleDensityChange = (density: UiDensity) => {
    onUpdateUiPrefs((prev) => ({ ...prev, density }));
  };

  const handleReset = () => {
    onResetDefaults();
    void saveTrackingSettings?.(defaultTrackingSettings());
    setResetNotice(true);
  };

  const updateTracking = (patch: Partial<typeof trackingSettings>) => {
    void saveTrackingSettings?.({ ...trackingSettings, ...patch });
  };

  return (
    <section className="space-y-5">
      <PageHeader
        title={t("settings")}
        subtitle={t("settingsSubtitle")}
        actions={
          <Button
            variant="ghost"
            disabled={upgrading || developerLoading}
            onClick={handleReset}
          >
            <RotateCcw size={14} /> {t("settingsResetDefaults")}
          </Button>
        }
      />

      {resetNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-card border border-ok-border border-l-2 border-l-ok bg-ok-bg px-4 py-2.5 text-xs text-ok"
        >
          <CheckCircle2 size={14} className="shrink-0" />
          <span>{t("settingsResetDone")}</span>
        </div>
      )}

      <div role="tablist" className="flex flex-wrap gap-5 border-b border-edge">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={cx(
                "inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-0.5 pb-2.5 text-[13px] font-medium transition-colors",
                active
                  ? "border-accent-bar text-ink"
                  : "border-transparent text-ink-muted hover:text-ink-secondary",
              )}
            >
              <Icon size={14} className={active ? "text-accent-text" : ""} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {tab === "general" && (
        <div className="space-y-4">
          <SettingsGroup title={t("settingsGroupGeneral")}>
            <label className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 text-[13px]">
              <span className="font-medium text-ink">{t("interfaceLanguage")}</span>
              <SettingsSelect
                label={t("interfaceLanguage")}
                value={languageChoice}
                onChange={(val) => onLanguageChange(val as Preference)}
              >
                <option value="system" className="bg-surface-2 text-ink">
                  {t("systemLanguage")}
                </option>
                <option value="tr" lang="tr" className="bg-surface-2 text-ink">
                  Türkçe
                </option>
                <option value="en" lang="en" className="bg-surface-2 text-ink">
                  English
                </option>
              </SettingsSelect>
            </label>

            <label className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{t("settingsDefaultStartupView")}</span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-muted">
                  {t("settingsDefaultStartupViewHint")}
                </span>
              </span>
              <SettingsSelect
                label={t("settingsDefaultStartupView")}
                value={visibleTabs.includes(uiPrefs.defaultView) ? uiPrefs.defaultView : "dashboard"}
                onChange={(val) =>
                  onUpdateUiPrefs((prev) => ({
                    ...prev,
                    defaultView: val as ViewId,
                  }))
                }
              >
                {visibleTabs.map((id) => (
                  <option key={id} value={id} className="bg-surface-2 text-ink">
                    {viewLabel(id)}
                  </option>
                ))}
              </SettingsSelect>
            </label>
          </SettingsGroup>

          {platform === "windows" && (
            <SettingsGroup title={t("settingsGroupWindows")}>
              <ToggleRow
                title={t("askForAdministratorRightsOnce")}
                description={t("askForAdministratorRightsOnceHint")}
                checked={adminOnce}
                disabled={upgrading}
                onChange={setAdminOnce}
              />
              <ToggleRow
                title={t("settingsOpenNvidiaAfterUpdate")}
                description={t("settingsOpenNvidiaAfterUpdateHint")}
                checked={openNvidiaAfterUpdate}
                disabled={upgrading}
                onChange={setOpenNvidiaAfterUpdate}
              />
            </SettingsGroup>
          )}
        </div>
      )}

      {tab === "tracking" && (
        <div className="space-y-4">
          <SettingsGroup title={t("settingsGroupBackground")}>
            <ToggleRow
              title={t("settingsCloseToTray")}
              description={t("settingsCloseToTrayHint")}
              checked={trackingSettings.closeToTray}
              onChange={(closeToTray) => updateTracking({ closeToTray })}
            />

            <ToggleRow
              title={t("settingsAutostart")}
              description={t("settingsAutostartHint")}
              checked={trackingSettings.autostart}
              onChange={(autostart) => updateTracking({ autostart })}
            />

            <label className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{t("settingsScheduleInterval")}</span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-muted">
                  {t("settingsScheduleIntervalHint")}
                </span>
              </span>
              <SettingsSelect
                label={t("settingsScheduleInterval")}
                value={String(trackingSettings.scheduleHours)}
                onChange={(val) =>
                  updateTracking({
                    scheduleHours: Number(val) as 0 | 6 | 12 | 24,
                  })
                }
              >
                <option value="0" className="bg-surface-2 text-ink">
                  {t("scheduleOff")}
                </option>
                <option value="6" className="bg-surface-2 text-ink">
                  {t("scheduleEveryHours", 6)}
                </option>
                <option value="12" className="bg-surface-2 text-ink">
                  {t("scheduleEveryHours", 12)}
                </option>
                <option value="24" className="bg-surface-2 text-ink">
                  {t("scheduleEveryHours", 24)}
                </option>
              </SettingsSelect>
            </label>
          </SettingsGroup>

          <SettingsGroup title={t("settingsGroupNotifications")}>
            <ToggleRow
              title={t("settingsNotifySecurity")}
              description={t("settingsNotifySecurityHint")}
              checked={trackingSettings.notifySecurity}
              onChange={(notifySecurity) => updateTracking({ notifySecurity })}
            />

            <ToggleRow
              title={t("settingsNotifyUpdates")}
              description={t("settingsNotifyUpdatesHint")}
              checked={trackingSettings.notifyUpdates}
              onChange={(notifyUpdates) => updateTracking({ notifyUpdates })}
            />

            <ToggleRow
              title={t("settingsRespectPowerSaver")}
              description={t("settingsRespectPowerSaverHint")}
              checked={trackingSettings.respectPowerSaver}
              onChange={(respectPowerSaver) => updateTracking({ respectPowerSaver })}
            />

            {platform === "linux" && (
              <ToggleRow
                title={t("settingsTrackDeveloperTools")}
                description={t("settingsTrackDeveloperToolsHint")}
                checked={trackingSettings.trackDeveloperTools !== false}
                onChange={(trackDeveloperTools) => updateTracking({ trackDeveloperTools })}
              />
            )}
          </SettingsGroup>

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <p className="text-[13px] font-semibold text-ink">{t("trackingStatusTitle")}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                  {envStatus && (
                    <Badge tone={envStatus.online ? "green" : "amber"}>
                      {envStatus.online ? (
                        <Wifi size={11} className="mr-1" />
                      ) : (
                        <WifiOff size={11} className="mr-1" />
                      )}
                      {envStatus.online ? t("envOnline") : t("envOffline")}
                    </Badge>
                  )}
                  {envStatus && (envStatus.powerSaver || envStatus.onBattery) && (
                    <Badge tone="amber">
                      <BatteryCharging size={11} className="mr-1" />
                      {envStatus.powerSaver ? t("envPowerSaver") : t("envOnBattery")}
                    </Badge>
                  )}
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted tabular-nums">
                    <Clock size={12} />
                    {scanState?.lastSuccessfulScanAt
                      ? t(
                          "lastSuccessfulScanAt",
                          new Date(scanState.lastSuccessfulScanAt * 1000).toLocaleString(),
                        )
                      : t("noSuccessfulScanYet")}
                  </span>
                </div>
                {scanState?.lastStatus === "failed" && (
                  <p className="text-xs text-danger">
                    {t("lastScanFailed", scanState.lastError || t("scanFailed"))}
                  </p>
                )}
                {scanState?.lastStatus === "skipped-offline" && (
                  <p className="text-xs text-warn">{t("lastScanSkippedOffline")}</p>
                )}
                {scanState?.lastStatus === "deferred-power" && (
                  <p className="text-xs text-warn">{t("lastScanDeferredPower")}</p>
                )}
              </div>
              <Button
                variant="subtle"
                className="!px-3 !py-1.5 text-xs"
                disabled={upgrading}
                onClick={() => {
                  void refreshEnvironment?.();
                  void runTrackedScan?.(false);
                }}
              >
                <RefreshCw size={13} /> {t("checkNow")}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {tab === "appearance" && (
        <div className="space-y-4">
          <Card className="divide-y divide-edge">
            <div className="p-4">
              <div className="mb-3">
                <p className="text-[13px] font-semibold text-ink">{t("settingsSurface")}</p>
                <p className="mt-0.5 text-xs text-ink-muted">{t("settingsSurfaceHint")}</p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {SURFACE_OPTIONS.map((option) => {
                  const selected = uiPrefs.surface === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSurfaceChange(option.value)}
                      className={cx(
                        "flex cursor-pointer items-start justify-between gap-2 rounded-control border p-3 text-left transition-colors",
                        selected
                          ? "border-accent-border bg-accent-soft text-ink"
                          : "border-edge bg-canvas text-ink-secondary hover:border-edge-strong hover:text-ink",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 rounded-xs border border-edge-strong"
                            style={{ backgroundColor: option.swatch }}
                          />
                          <span className="text-[13px] font-medium text-ink">
                            {t(option.titleKey)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] text-ink-muted">{t(option.descKey)}</p>
                      </div>
                      {selected && <Check size={14} className="mt-0.5 shrink-0 text-accent-text" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4">
              <div className="mb-3">
                <p className="text-[13px] font-semibold text-ink">{t("settingsAccent")}</p>
                <p className="mt-0.5 text-xs text-ink-muted">{t("settingsAccentHint")}</p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {ACCENT_OPTIONS.map((option) => {
                  const selected = uiPrefs.accent === option.value;
                  const swatchColor =
                    uiPrefs.surface === "light" ? option.lightColor : option.darkColor;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleAccentChange(option.value)}
                      className={cx(
                        "flex cursor-pointer items-start justify-between gap-2 rounded-control border p-3 text-left transition-colors",
                        selected
                          ? "border-accent-border bg-accent-soft text-ink"
                          : "border-edge bg-canvas text-ink-secondary hover:border-edge-strong hover:text-ink",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-edge-strong"
                            style={{ backgroundColor: swatchColor }}
                          />
                          <span className="text-[13px] font-medium text-ink">
                            {t(option.titleKey)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] text-ink-muted">{t(option.descKey)}</p>
                      </div>
                      {selected && <Check size={14} className="mt-0.5 shrink-0 text-accent-text" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <div className="mb-3">
              <p className="text-[13px] font-semibold text-ink">{t("settingsDensity")}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{t("settingsDensityHint")}</p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    value: "standard" as const,
                    title: t("settingsDensityStandard"),
                    desc: t("settingsDensityStandardDesc"),
                  },
                  {
                    value: "compact" as const,
                    title: t("settingsDensityCompact"),
                    desc: t("settingsDensityCompactDesc"),
                  },
                ]
              ).map((option) => {
                const selected = uiPrefs.density === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleDensityChange(option.value)}
                    className={cx(
                      "cursor-pointer rounded-control border p-3 text-left transition-colors",
                      selected
                        ? "border-accent-border bg-accent-soft text-ink"
                        : "border-edge bg-canvas text-ink-secondary hover:border-edge-strong hover:text-ink",
                    )}
                  >
                    <p className="text-[13px] font-medium text-ink">{option.title}</p>
                    <p className="mt-1 text-xs text-ink-muted">{option.desc}</p>
                  </button>
                );
              })}
            </div>
          </Card>

          <SettingsGroup title={t("settingsGroupInterface")}>
            <ToggleRow
              title={t("settingsShowSidebarBadges")}
              description={t("settingsShowSidebarBadgesHint")}
              checked={uiPrefs.showSidebarBadges}
              onChange={(showSidebarBadges) =>
                onUpdateUiPrefs((prev) => ({ ...prev, showSidebarBadges }))
              }
            />

            <ToggleRow
              title={t("settingsShowSidebarSystemCard")}
              description={t("settingsShowSidebarSystemCardHint")}
              checked={uiPrefs.showSystemCardInSidebar}
              onChange={(showSystemCardInSidebar) =>
                onUpdateUiPrefs((prev) => ({ ...prev, showSystemCardInSidebar }))
              }
            />
          </SettingsGroup>
        </div>
      )}

      {tab === "dashboard" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">{t("settingsDashboardHint")}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                className="!px-2.5 !py-1 text-xs"
                onClick={() => handleSetAllDashboardSections(true)}
              >
                {t("settingsShowAll")}
              </Button>
              <Button
                variant="ghost"
                className="!px-2.5 !py-1 text-xs"
                onClick={() => handleSetAllDashboardSections(false)}
              >
                {t("settingsHideAll")}
              </Button>
            </div>
          </div>

          <SettingsGroup title={t("settingsDashboardCardsGroup")}>
            {cardOptions.map((opt) => (
              <ToggleRow
                key={opt.id}
                title={opt.title}
                description={opt.description}
                checked={uiPrefs.dashboardSections[opt.id] !== false}
                onChange={(checked) => handleToggleDashboardSection(opt.id, checked)}
              />
            ))}
          </SettingsGroup>

          <SettingsGroup title={t("settingsDashboardSectionsGroup")}>
            {sectionOptions.map((opt) => (
              <ToggleRow
                key={opt.id}
                title={opt.title}
                description={opt.description}
                checked={uiPrefs.dashboardSections[opt.id] !== false}
                onChange={(checked) => handleToggleDashboardSection(opt.id, checked)}
              />
            ))}
          </SettingsGroup>
        </div>
      )}

      {tab === "sidebar" && (
        <div className="space-y-3">
          <p className="text-xs text-ink-muted">{t("settingsSidebarHint")}</p>
          <SettingsGroup>
            {allPlatformTabs.map((id) => {
              const locked = isLockedSidebarView(id);
              const devDisabled = id === "developer" && !developerEnabled;
              const visible = isSidebarViewVisible(id, uiPrefs, developerEnabled);
              return (
                <ToggleRow
                  key={id}
                  title={viewLabel(id)}
                  description={
                    devDisabled ? t("settingsSidebarDeveloperDisabledHint") : undefined
                  }
                  checked={visible}
                  disabled={locked || devDisabled}
                  badge={
                    locked ? (
                      <Badge tone="default">
                        <Lock size={10} className="mr-1" />
                        {t("settingsSidebarLocked")}
                      </Badge>
                    ) : id === "developer" ? (
                      <Badge tone="amber">{t("betaBadge")}</Badge>
                    ) : undefined
                  }
                  onChange={(checked) => handleToggleSidebarView(id, checked)}
                />
              );
            })}
          </SettingsGroup>
        </div>
      )}
    </section>
  );
}
