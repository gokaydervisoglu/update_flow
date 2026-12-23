import { t } from "../i18n";
import { LinuxNotice } from "./LinuxNotice";
import {
  Package,
  MonitorCog,
  Cpu,
  ArrowRight,
  Zap,
  CheckCircle2,
  RefreshCw,
  HardDrive,
  Boxes,
  ShieldAlert,
  AppWindow,
  Clock,
} from "lucide-react";
import { useStore } from "../store";
import { nvidiaFriendlyVersion } from "../lib/api";
import { cardTone, countLabel, headline, scanState, type CardTone } from "../lib/scanStatus";
import { Badge, Button, Card, HeroGlow } from "./ui";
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
  // "error" tonu: başarısız tarama — gül çerçeve ve gül renkli değer (D5.2).
  const ring =
    tone === "error"
      ? "border-rose-500/30"
      : tone === "warn"
        ? "border-amber-500/30"
        : tone === "ok"
          ? "border-emerald-500/30"
          : "border-slate-800/80";
  return (
    <Card className={`group cursor-pointer p-5 transition-colors hover:bg-slate-900/80 ${ring}`}>
      <button onClick={onClick} className="w-full text-left">
        <div className="mb-3 flex items-center justify-between">
          <div className="rounded-xl bg-slate-800/70 p-2.5 text-slate-300">{icon}</div>
          <ArrowRight
            size={16}
            className="text-slate-600 transition-transform group-hover:translate-x-1 group-hover:text-slate-400"
          />
        </div>
        <p
          className={
            tone === "error"
              ? "text-2xl font-semibold text-rose-300"
              : "text-2xl font-semibold text-white"
          }
        >
          {value}
        </p>
        <p className="mt-0.5 text-sm text-slate-400">{title}</p>
        <p className="mt-2 text-xs text-slate-500">{hint}</p>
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
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6">
        <HeroGlow />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              {t("welcome")} {sys ? sys.computerName : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {upgrading && runningId
                ? t("updating01", runningId, runningPct !== undefined ? ` (%${runningPct})` : "")
                : head.text}
            </p>
            {wingetVer && <p className="mt-1 text-xs text-slate-500">winget {wingetVer}</p>}
            {trackingScanState?.lastSuccessfulScanAt && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock size={11} />
                {t(
                  "lastSuccessfulScanAt",
                  new Date(trackingScanState.lastSuccessfulScanAt * 1000).toLocaleString(),
                )}
              </p>
            )}
            {trackingScanState?.lastStatus === "skipped-offline" && (
              <p className="mt-1 text-xs text-amber-300">{t("lastScanSkippedOffline")}</p>
            )}
            {trackingScanState?.lastStatus === "deferred-power" && (
              <p className="mt-1 text-xs text-amber-300">{t("lastScanDeferredPower")}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {/* "Güncel" yalnız her kaynak başarıyla tarandıysa ve bekleyen güncelleme
                yoksa (head.fresh); güncelleme sürerken asla. */}
            {head.fresh && !upgrading && (
              <Badge tone="green">
                <CheckCircle2 size={13} className="mr-1" /> {t("upToDate")}
              </Badge>
            )}
            <CancelButton />
            <Button
              busy={upgrading}
              disabled={wingetLoading || !!wingetError || eligible === 0}
              onClick={() => upgrade([])}
            >
              <Zap size={15} />
              {t("updateAll")}
            </Button>
          </div>
        </div>
      </Card>

      {visible.lastRun && lastRun && !upgrading && (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="font-medium text-slate-200">{t("lastRun")}</span>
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
            lastRun.skipped === 0 && <span className="text-slate-400">{t("noChanges")}</span>}
          <button
            onClick={() => onNavigate("winget")}
            className="ml-auto text-xs text-indigo-400 hover:text-indigo-300"
          >
            {t("details")}
          </button>
        </Card>
      )}

      {(visible.cardWinget || visible.cardWindowsUpdate || visible.cardGpu) && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.cardWinget && (
            <StatCard
              icon={<Package size={18} />}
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
              icon={<MonitorCog size={18} />}
              title={t("windowsUpdates")}
              value={wuScan === "unscanned" ? t("scan") : countLabel(wuScan, wuCount)}
              hint={t("microsoftUpdateCatalog")}
              tone={cardTone(wuScan)}
              onClick={() => onNavigate("windows-update")}
            />
          )}
          {visible.cardGpu && (
            <StatCard
              icon={<Cpu size={18} />}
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
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">{t("pendingAppUpdates")}</h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("winget")}
            >
              {t("viewAll")} <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {winget.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{p.name}</p>
                  <p className="truncate text-xs text-slate-500">{p.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate-500">{p.version}</span>
                  <RefreshCw size={11} className="text-slate-600" />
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
              <p className="font-medium text-slate-200">{t("dashboardAllHiddenTitle")}</p>
              <p className="mt-1 text-xs text-slate-400">{t("dashboardAllHiddenDesc")}</p>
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

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6">
        <HeroGlow />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              {t("welcome")} {sys ? sys.computerName : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-400">{head.text}</p>
            {sys && <p className="mt-1 text-xs text-slate-500">{sys.osName}</p>}
            {trackingScanState?.lastSuccessfulScanAt && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock size={11} />
                {t(
                  "lastSuccessfulScanAt",
                  new Date(trackingScanState.lastSuccessfulScanAt * 1000).toLocaleString(),
                )}
              </p>
            )}
            {trackingScanState?.lastStatus === "skipped-offline" && (
              <p className="mt-1 text-xs text-amber-300">{t("lastScanSkippedOffline")}</p>
            )}
            {trackingScanState?.lastStatus === "deferred-power" && (
              <p className="mt-1 text-xs text-amber-300">{t("lastScanDeferredPower")}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {/* "Güncel" yalnız üç kaynağın hepsi başarıyla tarandıysa ve boşsa. */}
            {head.fresh && !upgrading && (
              <Badge tone="green">
                <CheckCircle2 size={13} className="mr-1" /> {t("upToDate")}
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
              <Zap size={15} />
              {t("updateAll")}
            </Button>
          </div>
        </div>
      </Card>

      {/* Güvenlik özeti — bekleyen security update varsa öne çıkar */}
      {sections.securityAlert && secCount > 0 && !aptLoading && (
        <Card className="flex items-center gap-3 border-rose-500/30 p-4">
          <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
            <ShieldAlert size={20} />
          </div>
          <div className="text-sm">
            <p className="font-medium text-rose-200">{t("pendingSecurityUpdates", secCount)}</p>
            <p className="mt-0.5 text-rose-300/70">
              {t("weRecommendInstallingSecurityUpdatesFirst")}
            </p>
          </div>
        </Card>
      )}

      {(sections.cardApps || sections.cardApt || sections.cardSnap) && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sections.cardApps && (
            <StatCard
              icon={<AppWindow size={18} />}
              title={t("appUpdates")}
              value={countLabel(appsScan, appCount)}
              hint={t("includedInSystemPackagesAndCounted")}
              tone={cardTone(appsScan)}
              onClick={() => onNavigate("linux-apps")}
            />
          )}
          {sections.cardApt && (
            <StatCard
              icon={<HardDrive size={18} />}
              title={t("systemPackagesApt")}
              value={countLabel(aptScan, aptCount)}
              hint={secCount > 0 ? t("securityUpdates0", secCount) : t("aptPackages")}
              tone={cardTone(aptScan)}
              onClick={() => onNavigate("apt")}
            />
          )}
          {sections.cardSnap && (
            <StatCard
              icon={<Boxes size={18} />}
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
      {sections.linuxSourcesBanner && (
        <Button
          variant="ghost"
          className="w-full !justify-between"
          onClick={() => onNavigate("linux-sources")}
        >
          {t("linuxSourcesDashboardLabel")}{" "}
          {linuxSourcesLoading
            ? t("scanning")
            : !linuxSources
              ? t("scanSeparately")
              : t(
                  "linuxSourcesUpdatesCount",
                  linuxSources.items.filter((r) => r.status === "update").length,
                ) + (linuxSources.errors.length ? " · " + t("incompleteScan") : "")}
          <ArrowRight size={16} />
        </Button>
      )}
      {developerEnabled && sections.developerBanner && (
        <Button
          variant="ghost"
          className="w-full !justify-between"
          onClick={() => onNavigate("developer")}
        >
          {t("developerTools")}{" "}
          {developerLoading
            ? t("scanning")
            : !developer
              ? t("scanSeparately")
              : t(
                  "versionDifferences",
                  developer.items.filter((r) => r.target && !r.nodeAction && !r.targetInstalled)
                    .length,
                ) + (developer.errors.length ? " · " + t("incompleteScan") : "")}
          <ArrowRight size={16} />
        </Button>
      )}
      {sections.pendingApps && linuxApps && linuxApps.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">{t("pendingAppUpdates")}</h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("linux-apps")}
            >
              {t("viewAll")} <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {linuxApps.slice(0, 5).map((app) => (
              <li key={app.packageName} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{app.name}</p>
                  <p className="truncate text-xs text-slate-500">{app.packageName}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate-500">{app.current || "—"}</span>
                  <RefreshCw size={11} className="text-slate-600" />
                  <span className="font-medium text-emerald-400">{app.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {sections.pendingSystem && apt && apt.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">{t("pendingSystemPackages")}</h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("apt")}
            >
              {t("viewAll")} <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {apt
              .slice()
              .sort((a, b) => Number(b.security) - Number(a.security))
              .slice(0, 5)
              .map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-200">{p.name}</p>
                    <p className="truncate text-xs text-slate-500">{p.origin}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    {p.security && <Badge tone="rose">{t("security")}</Badge>}
                    <span className="text-slate-500">{p.current || "—"}</span>
                    <RefreshCw size={11} className="text-slate-600" />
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
              <p className="font-medium text-slate-200">{t("dashboardAllHiddenTitle")}</p>
              <p className="mt-1 text-xs text-slate-400">{t("dashboardAllHiddenDesc")}</p>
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
