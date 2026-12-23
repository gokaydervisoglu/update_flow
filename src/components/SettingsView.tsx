import { useState } from "react";
import {
  BatteryCharging,
  Bell,
  CheckCircle2,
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
  type UiDensity,
  type UiPreferences,
} from "../lib/uiPreferences";
import { useStore } from "../store";
import type { ViewId } from "../types";
import { Badge, Button, Card, cx } from "./ui";

type SettingsTab = "general" | "tracking" | "appearance" | "dashboard" | "sidebar";

const SWITCH_CLS =
  "h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-600 p-1 transition-colors before:block before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-transform checked:bg-indigo-500 checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-indigo-300 disabled:cursor-not-allowed disabled:opacity-50";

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
    <label className="flex items-center justify-between gap-5 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 text-sm transition-colors hover:border-slate-700/80">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-medium text-white">
          <span>{title}</span>
          {badge}
        </span>
        {description && (
          <span className="mt-1 block text-xs leading-5 text-slate-400">{description}</span>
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
      {
        id: "pendingWinget",
        title: t("settingsSectionPendingApps"),
        description: t("settingsSectionPendingAppsDesc"),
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
    {
      id: "pendingApps",
      title: t("settingsSectionPendingApps"),
      description: t("settingsSectionPendingAppsDesc"),
      group: "sections",
    },
    {
      id: "pendingSystem",
      title: t("settingsSectionPendingSystem"),
      description: t("settingsSectionPendingSystemDesc"),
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("settings")}</h1>
          <p className="text-sm text-slate-400">{t("settingsSubtitle")}</p>
        </div>
        <Button
          variant="ghost"
          disabled={upgrading || developerLoading}
          onClick={handleReset}
        >
          <RotateCcw size={15} /> {t("settingsResetDefaults")}
        </Button>
      </div>

      {resetNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200"
        >
          <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
          <span>{t("settingsResetDone")}</span>
        </div>
      )}

      <div role="tablist" className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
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
                "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors",
                active
                  ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-200"
                  : "border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200",
              )}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {tab === "general" && (
        <div className="space-y-3">
          <label className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 text-sm">
            <span className="font-medium text-white">{t("interfaceLanguage")}</span>
            <select
              aria-label={t("interfaceLanguage")}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
              value={languageChoice}
              onChange={(event) => onLanguageChange(event.target.value as Preference)}
            >
              <option value="system">{t("systemLanguage")}</option>
              <option value="tr" lang="tr">
                Türkçe
              </option>
              <option value="en" lang="en">
                English
              </option>
            </select>
          </label>

          <label className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 text-sm">
            <span>
              <span className="font-medium text-white">{t("settingsDefaultStartupView")}</span>
              <span className="mt-1 block text-xs leading-5 text-slate-400">
                {t("settingsDefaultStartupViewHint")}
              </span>
            </span>
            <select
              aria-label={t("settingsDefaultStartupView")}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
              value={visibleTabs.includes(uiPrefs.defaultView) ? uiPrefs.defaultView : "dashboard"}
              onChange={(event) =>
                onUpdateUiPrefs((prev) => ({
                  ...prev,
                  defaultView: event.target.value as ViewId,
                }))
              }
            >
              {visibleTabs.map((id) => (
                <option key={id} value={id}>
                  {viewLabel(id)}
                </option>
              ))}
            </select>
          </label>

          {platform === "windows" && (
            <>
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
            </>
          )}
        </div>
      )}

      {tab === "tracking" && (
        <div className="space-y-3">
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

          <label className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 text-sm">
            <span>
              <span className="font-medium text-white">{t("settingsScheduleInterval")}</span>
              <span className="mt-1 block text-xs leading-5 text-slate-400">
                {t("settingsScheduleIntervalHint")}
              </span>
            </span>
            <select
              aria-label={t("settingsScheduleInterval")}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
              value={String(trackingSettings.scheduleHours)}
              onChange={(event) =>
                updateTracking({
                  scheduleHours: Number(event.target.value) as 0 | 6 | 12 | 24,
                })
              }
            >
              <option value="0">{t("scheduleOff")}</option>
              <option value="6">{t("scheduleEveryHours", 6)}</option>
              <option value="12">{t("scheduleEveryHours", 12)}</option>
              <option value="24">{t("scheduleEveryHours", 24)}</option>
            </select>
          </label>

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

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-medium text-white">{t("trackingStatusTitle")}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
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
                  <span className="inline-flex items-center gap-1">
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
                  <p className="text-xs text-rose-300">
                    {t("lastScanFailed", scanState.lastError || t("scanFailed"))}
                  </p>
                )}
                {scanState?.lastStatus === "skipped-offline" && (
                  <p className="text-xs text-amber-300">{t("lastScanSkippedOffline")}</p>
                )}
                {scanState?.lastStatus === "deferred-power" && (
                  <p className="text-xs text-amber-300">{t("lastScanDeferredPower")}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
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
            </div>
          </Card>
        </div>
      )}

      {tab === "appearance" && (
        <div className="space-y-3">
          <Card className="p-4">
            <div className="mb-3">
              <p className="text-sm font-medium text-white">{t("settingsDensity")}</p>
              <p className="mt-1 text-xs text-slate-400">{t("settingsDensityHint")}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                      "cursor-pointer rounded-xl border p-3.5 text-left transition-colors",
                      selected
                        ? "border-indigo-500/70 bg-indigo-500/15 text-white"
                        : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700",
                    )}
                  >
                    <p className="text-sm font-medium">{option.title}</p>
                    <p className="mt-1 text-xs text-slate-400">{option.desc}</p>
                  </button>
                );
              })}
            </div>
          </Card>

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
        </div>
      )}

      {tab === "dashboard" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-400">{t("settingsDashboardHint")}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                className="!px-3 !py-1.5 text-xs"
                onClick={() => handleSetAllDashboardSections(true)}
              >
                {t("settingsShowAll")}
              </Button>
              <Button
                variant="ghost"
                className="!px-3 !py-1.5 text-xs"
                onClick={() => handleSetAllDashboardSections(false)}
              >
                {t("settingsHideAll")}
              </Button>
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t("settingsDashboardCardsGroup")}
            </h2>
            {cardOptions.map((opt) => (
              <ToggleRow
                key={opt.id}
                title={opt.title}
                description={opt.description}
                checked={uiPrefs.dashboardSections[opt.id] !== false}
                onChange={(checked) => handleToggleDashboardSection(opt.id, checked)}
              />
            ))}
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t("settingsDashboardSectionsGroup")}
            </h2>
            {sectionOptions.map((opt) => (
              <ToggleRow
                key={opt.id}
                title={opt.title}
                description={opt.description}
                checked={uiPrefs.dashboardSections[opt.id] !== false}
                onChange={(checked) => handleToggleDashboardSection(opt.id, checked)}
              />
            ))}
          </div>
        </div>
      )}

      {tab === "sidebar" && (
        <div className="space-y-3">
          <p className="text-xs text-slate-400">{t("settingsSidebarHint")}</p>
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
        </div>
      )}
    </section>
  );
}
