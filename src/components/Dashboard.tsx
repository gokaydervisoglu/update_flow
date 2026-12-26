import { t } from "../i18n";
import { LinuxNotice } from "./LinuxNotice";
import {
  Package,
  MonitorCog,
  Cpu,
  ArrowRight,
  Zap,
  CheckCircle2,
  HardDrive,
  Boxes,
  ShieldAlert,
  AppWindow,
  Clock,
  Layers,
  Code2,
} from "lucide-react";
import { useStore } from "../store";
import { nvidiaFriendlyVersion } from "../lib/api";
import { isAiToolRow, isDeveloperUpdateRow, sortDeveloperItems } from "../lib/developer";
import { cardTone, countLabel, headline, scanState, type CardTone } from "../lib/scanStatus";
import { Badge, Button, Card, cx } from "./ui";
import { CancelButton } from "./RunControls";
import { defaultUiPreferences, type DashboardSectionId } from "../lib/uiPreferences";
import type { ViewId } from "../types";

function StatCard({
  icon,
  title,
  value,
  hint,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  hint: string;
  tone: CardTone;
  onClick?: () => void;
}) {
  // "error" tonu: başarısız tarama — üst tehlike şeridi ve tehlike değer rengi (D5.2).
  const topBar =
    tone === "error"
      ? "border-t-2 border-t-danger"
      : tone === "warn"
        ? "border-t-2 border-t-warn"
        : tone === "ok"
          ? "border-t-2 border-t-ok"
          : "";
  return (
    <Card
      className={cx(
        "group cursor-pointer p-4 transition-colors hover:border-edge-strong hover:bg-surface-hover",
        topBar,
      )}
    >
      <button type="button" onClick={onClick} className="w-full cursor-pointer text-left">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            <span className="text-ink-muted">{icon}</span>
            {title}
          </span>
          <ArrowRight
            size={14}
            className="text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
          />
        </div>
        <p
          className={cx(
            "text-2xl font-semibold tracking-[-0.02em] tabular-nums",
            tone === "error" ? "text-danger" : "text-ink",
          )}
        >
          {value}
        </p>
        <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>
      </button>
    </Card>
  );
}

export function Dashboard({
  onNavigate,
  developerEnabled = true,
  sections,
}: {
  developerEnabled?: boolean;
  sections?: Record<DashboardSectionId, boolean>;
  onNavigate: (v: ViewId) => void;
}) {
  const {
    platform,
    winget,
    wingetLoading,
    wingetError,
    wu,
    wuLoading,
    wuError,
    gpus,
    sys,
    upgrading,
    upgrade,
    pinned,
    wingetVer,
    lastRun,
    pkgRun,
    scanState: trackingScanState,
  } = useStore();

  const visible = sections ?? defaultUiPreferences().dashboardSections;

  if (platform === "linux") {
    return (
      <LinuxDashboard
        developerEnabled={developerEnabled}
        sections={visible}
        onNavigate={onNavigate}
      />
    );
  }

  // ─── Windows (sade durum özeti — tek tek paket listesi yok) ───────────────
  const runningId = Object.entries(pkgRun).find(([, st]) => st.status === "running")?.[0];
  const runningPct = runningId ? pkgRun[runningId]?.percent : undefined;

  const wingetCount = winget?.length ?? null;
  const eligible = winget?.filter((p) => !pinned?.has(p.id)).length ?? 0;
  const wuCount = wu?.length ?? null;
  const wingetScan = scanState({ count: wingetCount, loading: wingetLoading, error: wingetError });
  const wuScan = scanState({ count: wuCount, loading: wuLoading, error: wuError });
  // Başlıktaki toplam yalnız "Tümünü Güncelle"nin kapsadığı paketleri sayar:
  // winget. Windows Update bu düğmeyle güncellenmez, toplama girmez (D5.2).
  const head = headline([wingetScan, wuScan], eligible);
  const nvidia = gpus.find((g) => /nvidia/i.test(g.name));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-edge pb-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-[-0.015em] text-ink">
            {sys?.computerName ? sys.computerName : t("welcome")}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
            <span>
              {upgrading && runningId
                ? t("updating01", runningId, runningPct !== undefined ? ` (%${runningPct})` : "")
                : head.text}
            </span>
            {wingetVer && (
              <>
                <span className="text-edge-strong">·</span>
                <span className="font-mono text-ink-muted">winget {wingetVer}</span>
              </>
            )}
            {trackingScanState?.lastSuccessfulScanAt && (
              <>
                <span className="text-edge-strong">·</span>
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Clock size={11} />
                  {t(
                    "lastSuccessfulScanAt",
                    new Date(trackingScanState.lastSuccessfulScanAt * 1000).toLocaleString(),
                  )}
                </span>
              </>
            )}
          </div>
          {trackingScanState?.lastStatus === "skipped-offline" && (
            <p className="mt-1 text-xs text-warn">{t("lastScanSkippedOffline")}</p>
          )}
          {trackingScanState?.lastStatus === "deferred-power" && (
            <p className="mt-1 text-xs text-warn">{t("lastScanDeferredPower")}</p>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {/* "Güncel" yalnız her kaynak başarıyla tarandıysa ve bekleyen güncelleme
              yoksa (head.fresh); güncelleme sürerken asla. */}
          {head.fresh && !upgrading && (
            <Badge tone="green">
              <CheckCircle2 size={12} className="mr-1" /> {t("upToDate")}
            </Badge>
          )}
          <CancelButton />
          <Button
            busy={upgrading}
            disabled={wingetLoading || !!wingetError || eligible === 0}
            onClick={() => upgrade([])}
          >
            <Zap size={14} />
            {t("updateAll")}
          </Button>
        </div>
      </div>

      {visible.lastRun && lastRun && !upgrading && (
        <Card className="flex flex-wrap items-center gap-2.5 px-4 py-3 text-xs">
          <span className="font-semibold text-ink">{t("lastRun")}</span>
          {lastRun.success > 0 && (
            <Badge tone="green">
              {lastRun.success} {t("updated")}
            </Badge>
          )}
          {lastRun.failed > 0 && (
            <Badge tone="rose">
              {lastRun.failed} {t("failed")}
            </Badge>
          )}
          {lastRun.cancelled > 0 && (
            <Badge tone="amber">
              {lastRun.cancelled} {t("cancelled")}
            </Badge>
          )}
          {/* D5.3: yalnız atlama olduysa "işlem yapılmadı" denmez. */}
          {lastRun.skipped > 0 && (
            <Badge tone="amber">
              {lastRun.skipped} {t("skipped")}
            </Badge>
          )}
          {lastRun.success === 0 &&
            lastRun.failed === 0 &&
            lastRun.cancelled === 0 &&
            lastRun.skipped === 0 && <span className="text-ink-secondary">{t("noChanges")}</span>}
          <button
            type="button"
            onClick={() => onNavigate("winget")}
            className="ml-auto cursor-pointer text-xs font-medium text-accent-text hover:underline"
          >
            {t("details")}
          </button>
        </Card>
      )}

      {(visible.cardWinget || visible.cardWindowsUpdate || visible.cardGpu) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.cardWinget && (
            <StatCard
              icon={<Package size={14} />}
              title={t("appUpdates")}
              value={countLabel(wingetScan, wingetCount)}
              hint={
                wingetCount && wingetCount > eligible
                  ? t("pinnedPackages0", wingetCount - eligible)
                  : t("wingetPackages")
              }
              tone={cardTone(wingetScan)}
              onClick={() => onNavigate("winget")}
            />
          )}
          {visible.cardWindowsUpdate && (
            <StatCard
              icon={<MonitorCog size={14} />}
              title={t("windowsUpdates")}
              value={wuScan === "unscanned" ? t("scan") : countLabel(wuScan, wuCount)}
              hint={t("microsoftUpdateCatalog")}
              tone={cardTone(wuScan)}
              onClick={() => onNavigate("windows-update")}
            />
          )}
          {visible.cardGpu && (
            <StatCard
              icon={<Cpu size={14} />}
              title={t("gpuDriver")}
              value={
                nvidia
                  ? (nvidiaFriendlyVersion(nvidia.driverVersion) ?? nvidia.driverVersion)
                  : gpus[0]
                    ? gpus[0].driverVersion
                    : "—"
              }
              hint={nvidia?.name ?? gpus[0]?.name ?? t("graphicsAdapterDetails")}
              tone="neutral"
              onClick={() => onNavigate("drivers")}
            />
          )}
        </div>
      )}

      {!visible.lastRun &&
        !visible.cardWinget &&
        !visible.cardWindowsUpdate &&
        !visible.cardGpu && (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
            <div>
              <p className="font-medium text-ink">{t("dashboardAllHiddenTitle")}</p>
              <p className="mt-1 text-xs text-ink-secondary">{t("dashboardAllHiddenDesc")}</p>
            </div>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("settings")}
            >
              {t("settings")}
            </Button>
          </Card>
        )}
    </div>
  );
}

// ─── Linux Dashboard (sade durum özeti — tek tek paket listesi yok) ──────────

function LinuxDashboard({
  onNavigate,
  developerEnabled = true,
  sections,
}: {
  developerEnabled?: boolean;
  sections: Record<DashboardSectionId, boolean>;
  onNavigate: (v: ViewId) => void;
}) {
  const {
    apt,
    aptLoading,
    aptError,
    aptSec,
    skipped,
    linuxHealth,
    healthError,
    linuxApps,
    linuxAppsLoading,
    linuxAppsError,
    snap,
    snapLoading,
    linuxSources,
    linuxSourcesLoading,
    developer,
    developerLoading,
    snapError,
    sys,
    upgrading,
    upgradeAllLinux,
    scanState: trackingScanState,
  } = useStore();

  const appCount = linuxApps?.length ?? null;
  const aptCount = apt?.length ?? null;
  const snapCount = snap?.length ?? null;
  const appsScan = scanState({
    count: appCount,
    loading: linuxAppsLoading,
    error: linuxAppsError,
  });
  const aptScan = scanState({ count: aptCount, loading: aptLoading, error: aptError });
  const snapScan = scanState({ count: snapCount, loading: snapLoading, error: snapError });
  // Başlıktaki toplam yalnız "Tümünü Güncelle"nin kapsadığı paketleri sayar.
  // Uygulamalar, Sistem Paketleri'nin alt kümesidir; toplamda ayrı sayılmaz (D5.2).
  const updatable = (aptCount ?? 0) + (snapCount ?? 0);
  const coveredLoading = aptScan === "loading" || snapScan === "loading";
  const summary = headline([appsScan, aptScan, snapScan], updatable);
  const secCount = Math.max(aptSec?.security ?? 0, apt?.filter((p) => p.security).length ?? 0);
  const problem = linuxHealth?.sessionActive
    ? t("busySummary")
    : linuxHealth?.auditPending
      ? t("checkThePackageDatabase")
      : healthError
        ? t("systemCheckFailed")
        : skipped?.length
          ? t("noPendingUpdatesExceptSkippedPackages")
          : secCount && !aptCount
            ? t("couldNotVerifySecurityUpdates")
            : "";
  const head = summary.fresh && problem ? { fresh: false, text: problem } : summary;
  const showDevBanner = developerEnabled && sections.developerBanner;
  const hasSecondary = sections.linuxSourcesBanner || showDevBanner;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-edge pb-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-[-0.015em] text-ink">
            {sys?.computerName ? sys.computerName : t("welcome")}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
            <span>{head.text}</span>
            {sys?.osName && (
              <>
                <span className="text-edge-strong">·</span>
                <span className="text-ink-muted">{sys.osName}</span>
              </>
            )}
            {trackingScanState?.lastSuccessfulScanAt && (
              <>
                <span className="text-edge-strong">·</span>
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Clock size={11} />
                  {t(
                    "lastSuccessfulScanAt",
                    new Date(trackingScanState.lastSuccessfulScanAt * 1000).toLocaleString(),
                  )}
                </span>
              </>
            )}
          </div>
          {trackingScanState?.lastStatus === "skipped-offline" && (
            <p className="mt-1 text-xs text-warn">{t("lastScanSkippedOffline")}</p>
          )}
          {trackingScanState?.lastStatus === "deferred-power" && (
            <p className="mt-1 text-xs text-warn">{t("lastScanDeferredPower")}</p>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {/* "Güncel" yalnız üç kaynağın hepsi başarıyla tarandıysa ve boşsa. */}
          {head.fresh && !upgrading && (
            <Badge tone="green">
              <CheckCircle2 size={12} className="mr-1" /> {t("upToDate")}
            </Badge>
          )}
          <Button
            busy={upgrading}
            disabled={
              coveredLoading ||
              updatable === 0 ||
              !!linuxHealth?.sessionActive ||
              (!!aptCount && !!linuxHealth?.auditPending)
            }
            onClick={() => upgradeAllLinux()}
          >
            <Zap size={14} />
            {t("updateAll")}
          </Button>
        </div>
      </div>

      {/* Güvenlik özeti — yalnızca güvenlik güncellemesi varsa kompakt uyarı */}
      {sections.securityAlert && secCount > 0 && !aptLoading && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger-border border-l-2 border-l-danger bg-danger-bg px-4 py-3">
          <div className="flex items-center gap-3">
            <ShieldAlert size={17} className="shrink-0 text-danger" />
            <div className="text-[13px]">
              <p className="font-semibold text-danger-text">
                {t("pendingSecurityUpdates", secCount)}
              </p>
              <p className="mt-0.5 text-xs text-danger-text/80">
                {t("weRecommendInstallingSecurityUpdatesFirst")}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            className="!border-danger-border !px-2.5 !py-1 text-xs !text-danger-text hover:!bg-surface"
            onClick={() => onNavigate("apt")}
          >
            {t("systemPackages")} <ArrowRight size={12} />
          </Button>
        </div>
      )}

      {(sections.cardApps || sections.cardApt || sections.cardSnap) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sections.cardApps && (
            <StatCard
              icon={<AppWindow size={14} />}
              title={t("appUpdates")}
              value={countLabel(appsScan, appCount)}
              hint={t("includedInSystemPackagesAndCounted")}
              tone={cardTone(appsScan)}
              onClick={() => onNavigate("linux-apps")}
            />
          )}
          {sections.cardApt && (
            <StatCard
              icon={<HardDrive size={14} />}
              title={t("systemPackagesApt")}
              value={countLabel(aptScan, aptCount)}
              hint={secCount > 0 ? t("securityUpdates0", secCount) : t("aptPackages")}
              tone={cardTone(aptScan)}
              onClick={() => onNavigate("apt")}
            />
          )}
          {sections.cardSnap && (
            <StatCard
              icon={<Boxes size={14} />}
              title={t("snapPackages")}
              value={countLabel(snapScan, snapCount)}
              hint={t("availableThroughSnapRefresh")}
              tone={cardTone(snapScan)}
              onClick={() => onNavigate("snap")}
            />
          )}
        </div>
      )}

      <LinuxNotice />

      {hasSecondary && (
        <div className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            {t("dashboardOtherSources")}
          </h2>
          <Card className="divide-y divide-edge overflow-hidden">
            {sections.linuxSourcesBanner && (
              <button
                type="button"
                onClick={() => onNavigate("linux-sources")}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Layers size={15} className="shrink-0 text-ink-muted" />
                  <span className="truncate text-[13px] font-medium text-ink">
                    {t("linuxSourcesDashboardLabel")}{" "}
                    <span className="font-normal text-ink-secondary">
                      {linuxSourcesLoading
                        ? t("scanning")
                        : !linuxSources
                          ? t("scanSeparately")
                          : t(
                              "linuxSourcesUpdatesCount",
                              linuxSources.items.filter((r) => r.status === "update").length,
                            ) + (linuxSources.errors.length ? " · " + t("incompleteScan") : "")}
                    </span>
                  </span>
                </div>
                <ArrowRight
                  size={14}
                  className="shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                />
              </button>
            )}
            {showDevBanner && (() => {
              const devUpdates = sortDeveloperItems(
                (developer?.items ?? []).filter(isDeveloperUpdateRow),
              );
              const aiUpdates = devUpdates.filter(isAiToolRow);
              const highlights = devUpdates.slice(0, 3);
              const remaining = devUpdates.length - highlights.length;
              return (
                <button
                  type="button"
                  onClick={() => onNavigate("developer")}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Code2 size={15} className="shrink-0 text-ink-muted" />
                      <span className="truncate text-[13px] font-medium text-ink">
                        {t("developerTools")}{" "}
                        <span className="font-normal text-ink-secondary">
                          {developerLoading
                            ? t("scanning")
                            : !developer
                              ? t("scanSeparately")
                              : (devUpdates.length === 0
                                  ? t("developerUpToDate")
                                  : aiUpdates.length > 0
                                    ? `${t("aiPendingUpdates", aiUpdates.length)}${
                                        devUpdates.length > aiUpdates.length
                                          ? ` · ${t("developerPendingUpdates", devUpdates.length)}`
                                          : ""
                                      }`
                                    : t("developerPendingUpdates", devUpdates.length)) +
                                (developer.errors.length ? " · " + t("incompleteScan") : "")}
                        </span>
                      </span>
                    </div>
                    {!developerLoading && highlights.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-6">
                        {highlights.map((item) => (
                          <Badge
                            key={item.id}
                            tone={isAiToolRow(item) ? "amber" : "default"}
                            className="font-mono text-[10px]"
                          >
                            {item.name} {item.current} → {item.target}
                          </Badge>
                        ))}
                        {remaining > 0 && (
                          <span className="text-[11px] text-ink-muted">
                            {t("moreItemsCount", remaining)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <ArrowRight
                    size={14}
                    className="shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                  />
                </button>
              );
            })()}
          </Card>
        </div>
      )}

      {!sections.securityAlert &&
        !sections.cardApps &&
        !sections.cardApt &&
        !sections.cardSnap &&
        !sections.linuxSourcesBanner &&
        (!developerEnabled || !sections.developerBanner) && (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
            <div>
              <p className="font-medium text-ink">{t("dashboardAllHiddenTitle")}</p>
              <p className="mt-1 text-xs text-ink-secondary">{t("dashboardAllHiddenDesc")}</p>
            </div>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("settings")}
            >
              {t("settings")}
            </Button>
          </Card>
        )}
    </div>
  );
}
