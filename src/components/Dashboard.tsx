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
  // "error" tonu: başarısız tarama — üst kırmızı şerit ve gül değer (D5.2).
  const topBar =
    tone === "error"
      ? "border-t-2 border-t-rose-500"
      : tone === "warn"
        ? "border-t-2 border-t-amber-500"
        : tone === "ok"
          ? "border-t-2 border-t-emerald-500"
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
            tone === "error" ? "text-rose-300" : "text-ink",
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

  // ─── Windows (v0.2.0: paket bazlı canlı durum + iptal) ─────────────────────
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
    <div className="space-y-5">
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
            <p className="mt-1 text-xs text-amber-300">{t("lastScanSkippedOffline")}</p>
          )}
          {trackingScanState?.lastStatus === "deferred-power" && (
            <p className="mt-1 text-xs text-amber-300">{t("lastScanDeferredPower")}</p>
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

      {visible.pendingWinget && winget && winget.length > 0 && (
        <Card>
          <div className="flex items-center justify-between border-b border-edge px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">{t("pendingAppUpdates")}</h2>
            <Button
              variant="ghost"
              className="!px-2.5 !py-1 text-xs"
              onClick={() => onNavigate("winget")}
            >
              {t("viewAll")} <ArrowRight size={12} />
            </Button>
          </div>
          <ul className="divide-y divide-edge">
            {winget.slice(0, 5).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-4 px-4 py-2.5 transition-colors hover:bg-surface-hover"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">{p.name}</p>
                  <p className="truncate font-mono text-[11px] text-ink-muted">{p.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                  <span className="text-ink-muted">{p.version}</span>
                  <span className="text-ink-muted">→</span>
                  <span className="font-medium text-emerald-400">{p.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!visible.lastRun &&
        !visible.cardWinget &&
        !visible.cardWindowsUpdate &&
        !visible.cardGpu &&
        !visible.pendingWinget && (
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

// ─── Linux Dashboard ─────────────────────────────────────────────────────────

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
  const bothSecondary = sections.linuxSourcesBanner && showDevBanner;

  return (
    <div className="space-y-5">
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
            <p className="mt-1 text-xs text-amber-300">{t("lastScanSkippedOffline")}</p>
          )}
          {trackingScanState?.lastStatus === "deferred-power" && (
            <p className="mt-1 text-xs text-amber-300">{t("lastScanDeferredPower")}</p>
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

      {/* Güvenlik özeti — bekleyen security update varsa öne çıkar */}
      {sections.securityAlert && secCount > 0 && !aptLoading && (
        <div className="flex items-center gap-3 rounded-card border border-rose-500/30 border-l-2 border-l-rose-400 bg-rose-500/10 px-4 py-3">
          <ShieldAlert size={18} className="shrink-0 text-rose-400" />
          <div className="min-w-0 flex-1 text-[13px]">
            <p className="font-semibold text-rose-200">{t("pendingSecurityUpdates", secCount)}</p>
            <p className="mt-0.5 text-xs text-rose-300/80">
              {t("weRecommendInstallingSecurityUpdatesFirst")}
            </p>
          </div>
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

      {(sections.linuxSourcesBanner || showDevBanner) && (
        <div className={cx("grid grid-cols-1 gap-3", bothSecondary && "sm:grid-cols-2")}>
          {sections.linuxSourcesBanner && (
            <button
              type="button"
              onClick={() => onNavigate("linux-sources")}
              className="group flex cursor-pointer items-center justify-between gap-3 rounded-card border border-edge bg-surface px-4 py-3 text-left transition-colors hover:border-edge-strong hover:bg-surface-hover"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Layers size={15} className="shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">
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
                  </p>
                </div>
              </div>
              <ArrowRight
                size={14}
                className="shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              />
            </button>
          )}
          {showDevBanner && (
            <button
              type="button"
              onClick={() => onNavigate("developer")}
              className="group flex cursor-pointer items-center justify-between gap-3 rounded-card border border-edge bg-surface px-4 py-3 text-left transition-colors hover:border-edge-strong hover:bg-surface-hover"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Code2 size={15} className="shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">
                    {t("developerTools")}{" "}
                    <span className="font-normal text-ink-secondary">
                      {developerLoading
                        ? t("scanning")
                        : !developer
                          ? t("scanSeparately")
                          : t(
                              "versionDifferences",
                              developer.items.filter(
                                (r) => r.target && !r.nodeAction && !r.targetInstalled,
                              ).length,
                            ) + (developer.errors.length ? " · " + t("incompleteScan") : "")}
                    </span>
                  </p>
                </div>
              </div>
              <ArrowRight
                size={14}
                className="shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              />
            </button>
          )}
        </div>
      )}

      {sections.pendingApps && linuxApps && linuxApps.length > 0 && (
        <Card>
          <div className="flex items-center justify-between border-b border-edge px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">{t("pendingAppUpdates")}</h2>
            <Button
              variant="ghost"
              className="!px-2.5 !py-1 text-xs"
              onClick={() => onNavigate("linux-apps")}
            >
              {t("viewAll")} <ArrowRight size={12} />
            </Button>
          </div>
          <ul className="divide-y divide-edge">
            {linuxApps.slice(0, 5).map((app) => (
              <li
                key={app.packageName}
                className="flex items-center justify-between gap-4 px-4 py-2.5 transition-colors hover:bg-surface-hover"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">{app.name}</p>
                  <p className="truncate font-mono text-[11px] text-ink-muted">{app.packageName}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                  <span className="text-ink-muted">{app.current || "—"}</span>
                  <span className="text-ink-muted">→</span>
                  <span className="font-medium text-emerald-400">{app.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {sections.pendingSystem && apt && apt.length > 0 && (
        <Card>
          <div className="flex items-center justify-between border-b border-edge px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">{t("pendingSystemPackages")}</h2>
            <Button
              variant="ghost"
              className="!px-2.5 !py-1 text-xs"
              onClick={() => onNavigate("apt")}
            >
              {t("viewAll")} <ArrowRight size={12} />
            </Button>
          </div>
          <ul className="divide-y divide-edge">
            {apt
              .slice()
              .sort((a, b) => Number(b.security) - Number(a.security))
              .slice(0, 5)
              .map((p) => (
                <li
                  key={p.name}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 transition-colors hover:bg-surface-hover"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-ink">{p.name}</p>
                    <p className="truncate font-mono text-[11px] text-ink-muted">{p.origin}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums">
                    {p.security && <Badge tone="rose">{t("security")}</Badge>}
                    <span className="text-ink-muted">{p.current || "—"}</span>
                    <span className="text-ink-muted">→</span>
                    <span className="font-medium text-emerald-400">{p.available}</span>
                  </div>
                </li>
              ))}
          </ul>
        </Card>
      )}

      {!sections.securityAlert &&
        !sections.cardApps &&
        !sections.cardApt &&
        !sections.cardSnap &&
        !sections.linuxSourcesBanner &&
        (!developerEnabled || !sections.developerBanner) &&
        !sections.pendingApps &&
        !sections.pendingSystem && (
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
