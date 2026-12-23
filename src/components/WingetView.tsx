import { t } from "../i18n";
import { useMemo, useState } from "react";
import {
  Package,
  RefreshCw,
  Search,
  Zap,
  CheckCircle2,
  AlertTriangle,
  History,
  Pin,
  PinOff,
  Globe,
  GitBranch,
  Play,
  MessageCircle,
  Music,
  Monitor,
  Shield,
  Image as ImageIcon,
  Video,
  Gamepad2,
  Coffee,
  Terminal,
  Ban,
  XCircle,
  Clock,
  SkipForward,
  type LucideIcon,
} from "lucide-react";
import { snoozeUntilDays } from "../lib/tracking";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { CancelButton, PkgStatusBadge, SkipButton } from "./RunControls";
import { SkipModal } from "./SkipModal";
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";

/** iconPath string'inden Lucide ikonu döndürür. Backend publisher bazlı seçer. */
const ICON_MAP: Record<string, LucideIcon> = {
  "lucide:package": Package,
  "lucide:globe": Globe,
  "lucide:git-branch": GitBranch,
  "lucide:play": Play,
  "lucide:message-circle": MessageCircle,
  "lucide:music": Music,
  "lucide:monitor": Monitor,
  "lucide:shield": Shield,
  "lucide:image": ImageIcon,
  "lucide:video": Video,
  "lucide:gamepad-2": Gamepad2,
  "lucide:coffee": Coffee,
  "lucide:terminal": Terminal,
};

function AppIcon({ iconPath }: { iconPath: string }) {
  const Icon = ICON_MAP[iconPath] ?? Package;
  return <Icon size={18} className="shrink-0 text-slate-400" />;
}

export function WingetView() {
  const {
    winget,
    wingetLoading,
    wingetError,
    refreshWinget,
    upgrade,
    upgrading,
    pkgRun,
    completed,
    lastRun,
    pinned,
    wingetVer,
    togglePin,
    skipped,
    skipPackagePermanent,
    adminOnce,
    setAdminOnce,
    elevated,
  } = useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [skipModalOpen, setSkipModalOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!winget) return [];
    const q = query.trim().toLowerCase();
    if (!q) return winget;
    return winget.filter((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [winget, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const ids = [...selected].filter((id) => !pinned.has(id) && winget?.some((p) => p.id === id));
  const canPin = !wingetVer || !/^v?1\.[0-4](?:\.|$)/.test(wingetVer);
  const runSelected = async () => {
    if (!ids.length) return;
    setSelected(new Set());
    await upgrade(ids);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("applicationUpdates")}</h1>
          <p className="text-sm text-slate-400">{t("newVersionsOfPackagesInstalledThrough")}</p>
        </div>
        <div className="flex items-center gap-2">
          <ManualCommandButton source="winget" selection={ids} />
          {skipped.length > 0 && (
            <Button variant="ghost" onClick={() => setSkipModalOpen(true)}>
              <Ban size={15} className="text-amber-400" /> {t("skippedTab")}
              <Badge tone="amber">{skipped.length}</Badge>
            </Button>
          )}
          <CancelButton />
          <SkipButton />
          <Button
            variant="ghost"
            onClick={() => refreshWinget()}
            busy={wingetLoading}
            disabled={upgrading}
          >
            <RefreshCw size={15} /> {t("rescan")}
          </Button>
          {ids.length > 0 ? (
            <Button busy={upgrading} onClick={runSelected}>
              <Zap size={15} /> {t("updateSelected")}
              {ids.length})
            </Button>
          ) : (
            <Button
              busy={upgrading}
              disabled={!winget?.some((p) => !pinned.has(p.id)) || wingetLoading || !!wingetError}
              onClick={() => upgrade([])}
            >
              <Zap size={15} /> {t("updateAll")}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
        {elevated ? (
          <span className="flex items-center gap-2 text-emerald-300">
            <Shield size={15} /> {t("runningAsAdministrator")}
          </span>
        ) : (
          <label
            className="flex cursor-pointer items-center gap-3"
            title={t("askForAdministratorRightsOnceHint")}
          >
            <input
              type="checkbox"
              checked={adminOnce}
              disabled={upgrading}
              onChange={(e) => setAdminOnce(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
            />
            <Shield size={15} className="text-slate-400" />
            {t("askForAdministratorRightsOnce")}
          </label>
        )}
      </div>

      {lastRun && !upgrading && (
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
          {lastRun.skipped > 0 && (
            <Badge tone="amber">
              {lastRun.skipped} {t("skipped")}
            </Badge>
          )}
          {lastRun.success === 0 &&
            lastRun.failed === 0 &&
            lastRun.cancelled === 0 &&
            lastRun.skipped === 0 && <span className="text-slate-400">{t("noChanges")}</span>}
        </Card>
      )}

      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByPackageNameOrId")}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {wingetError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("couldNotStartWinget")}</p>
              <p className="mt-1 text-rose-300/80">{wingetError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {wingetLoading && !upgrading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title={t("scanning")}
            description={t("loadingWingetPackagesThisMayTake")}
          />
        ) : wingetError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !winget || winget.length === 0 ? (
          <EmptyState
            icon={winget ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={winget ? t("everythingIsUpToDate") : t("noScanYet")}
            description={winget ? t("allWingetPackagesAreUpTo") : t("wingetRescan")}
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">{t("package")}</th>
                <th className="px-2 py-3 font-medium">{t("current")}</th>
                <th className="px-2 py-3 font-medium">{t("new")}</th>
                <th className="px-2 py-3 font-medium">{t("source")}</th>
                <th className="w-60 px-4 py-3 text-right font-medium">{t("status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((p) => {
                const run = pkgRun[p.id];
                const running = run?.status === "running";
                const isPinned = pinned.has(p.id);
                return (
                  <tr
                    key={p.id}
                    className={
                      running ? "bg-violet-500/[0.06]" : "transition-colors hover:bg-slate-800/30"
                    }
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={!isPinned && selected.has(p.id)}
                        onChange={() => toggle(p.id)}
                        disabled={upgrading || isPinned}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                      />
                    </td>
                    <td className={isPinned ? "px-2 py-3 opacity-60" : "px-2 py-3"}>
                      <div className="flex items-center gap-2">
                        <AppIcon iconPath={p.iconPath} />
                        <p className="font-medium text-slate-200">{p.name}</p>
                        {isPinned && (
                          <Badge tone="amber">
                            <Pin size={10} className="mr-1" /> {t("pinned")}
                          </Badge>
                        )}
                        <button
                          title={
                            !canPin
                              ? t("updateAppInstallerToEnablePinning")
                              : isPinned
                                ? t("resumeUnpin")
                                : t("pin")
                          }
                          disabled={upgrading || !canPin}
                          onClick={() => togglePin(p.id)}
                          className="text-slate-500 transition-colors hover:text-amber-400 disabled:opacity-40"
                        >
                          {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                        </button>
                        <button
                          title={t("skipThisVersionHint", p.available)}
                          disabled={upgrading}
                          onClick={() =>
                            void skipPackagePermanent(p.id, p.name, {
                              skippedVersion: p.available,
                            })
                          }
                          className="text-slate-500 transition-colors hover:text-indigo-400 disabled:opacity-40"
                        >
                          <SkipForward size={13} />
                        </button>
                        <button
                          title={t("snooze7DaysHint")}
                          disabled={upgrading}
                          onClick={() =>
                            void skipPackagePermanent(p.id, p.name, {
                              snoozeUntil: snoozeUntilDays(7),
                            })
                          }
                          className="text-slate-500 transition-colors hover:text-amber-400 disabled:opacity-40"
                        >
                          <Clock size={13} />
                        </button>
                        <button
                          title={t("skipPermanentlyHide")}
                          disabled={upgrading}
                          onClick={() => void skipPackagePermanent(p.id, p.name)}
                          className="text-slate-500 transition-colors hover:text-rose-400 disabled:opacity-40"
                        >
                          <XCircle size={13} />
                        </button>
                      </div>
                      <p className="text-xs text-slate-500">{p.id}</p>
                      {running && (
                        <div className="mt-2 h-1 w-full max-w-52 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-300"
                            style={{ width: `${run?.percent ?? 4}%` }}
                          />
                        </div>
                      )}
                      {run?.status === "failed" && run.message && (
                        <p className="mt-1 text-xs text-rose-400/80">{run.message}</p>
                      )}
                    </td>
                    <td className="px-2 py-3 text-slate-400">{p.version}</td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{p.available}</td>
                    <td className="px-2 py-3">
                      <Badge tone="violet">{p.source || "winget"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-2">
                        <CopyCommandIcon source="winget" name={p.id} />
                        {isPinned ? (
                          <span className="text-xs text-amber-300">{t("unpinFirst")}</span>
                        ) : run ? (
                          <>
                            <PkgStatusBadge state={run} />
                            {run.status === "failed" && !upgrading && (
                              <Button
                                variant="subtle"
                                className="!px-2.5 !py-1 text-xs"
                                onClick={() => upgrade([p.id])}
                              >
                                {t("retryPackage")}
                              </Button>
                            )}
                          </>
                        ) : (
                          <Button
                            variant="subtle"
                            className="!px-3 !py-1.5 text-xs"
                            disabled={upgrading}
                            onClick={() => upgrade([p.id])}
                          >
                            {t("updateAction")}
                          </Button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {completed.length > 0 && (
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <History size={15} className="text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-200">
              {t("updatedThisSession")}
              {completed.length})
            </h2>
          </div>
          <ul className="divide-y divide-slate-800/60">
            {[...completed].reverse().map((c) => (
              <li
                key={`${c.id}-${c.at}`}
                className="flex items-center justify-between gap-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{c.name}</p>
                  <p className="truncate text-xs text-slate-500">{c.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs">
                  {c.from && c.to && (
                    <span className="text-slate-500">
                      {c.from} → <span className="text-emerald-400">{c.to}</span>
                    </span>
                  )}
                  <span className="text-slate-600">
                    {new Date(c.at).toLocaleTimeString(document.documentElement.lang || undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {skipModalOpen && <SkipModal onClose={() => setSkipModalOpen(false)} />}
    </div>
  );
}
