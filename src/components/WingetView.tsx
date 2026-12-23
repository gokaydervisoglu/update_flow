import { t } from "../i18n";
import { useMemo, useState } from "react";
import {
  Package,
  RefreshCw,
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
  Clock,
  SkipForward,
  Check,
  type LucideIcon,
} from "lucide-react";
import { snoozeUntilDays } from "../lib/tracking";
import { manualCommand } from "../lib/manualCommands";
import { useStore } from "../store";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput } from "./ui";
import { CancelButton, PkgStatusBadge, SkipButton } from "./RunControls";
import { SkipModal } from "./SkipModal";
import { ManualCommandPanel, useCopyFeedback } from "./ManualCommandButton";
import type { WingetPackage } from "../types";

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
  return <Icon size={16} className="shrink-0 text-ink-muted" />;
}

function WingetRowActions({
  pkg,
  isPinned,
  canPin,
  upgrading,
  onTogglePin,
  onSkip,
}: {
  pkg: WingetPackage;
  isPinned: boolean;
  canPin: boolean;
  upgrading: boolean;
  onTogglePin: () => void;
  onSkip: (opts?: { skippedVersion?: string; snoozeUntil?: number }) => void;
}) {
  const { copied, copy } = useCopyFeedback();

  const items: ActionMenuItem[] = [
    {
      id: "copy-cmd",
      label: copied ? t("copied") : t("copyTerminalCommand"),
      icon: copied ? <Check size={13} className="text-ok" /> : <Terminal size={13} />,
      onSelect: () => void copy(manualCommand("winget", [pkg.id])),
    },
    {
      id: "pin",
      label: isPinned ? t("resumeUnpin") : t("pin"),
      title: !canPin
        ? t("updateAppInstallerToEnablePinning")
        : isPinned
          ? t("resumeUnpin")
          : t("pin"),
      icon: isPinned ? <PinOff size={13} /> : <Pin size={13} />,
      tone: isPinned ? "warn" : "default",
      dividerBefore: true,
      disabled: upgrading || !canPin,
      onSelect: onTogglePin,
    },
    {
      id: "skip-version",
      label: t("skipVersion"),
      hint: pkg.available,
      title: t("skipThisVersionHint", pkg.available),
      icon: <SkipForward size={13} />,
      disabled: upgrading,
      onSelect: () => onSkip({ skippedVersion: pkg.available }),
    },
    {
      id: "snooze-7d",
      label: t("snooze7d"),
      title: t("snooze7DaysHint"),
      icon: <Clock size={13} />,
      disabled: upgrading,
      onSelect: () => onSkip({ snoozeUntil: snoozeUntilDays(7) }),
    },
    {
      id: "skip-perm",
      label: t("skipPermanentlyHide"),
      icon: <Ban size={13} />,
      tone: "danger",
      disabled: upgrading,
      onSelect: () => onSkip(),
    },
  ];

  return (
    <ActionMenu
      label={`${pkg.name} · ${t("packageActions")}`}
      items={items}
      feedback={copied ? t("copied") : null}
    />
  );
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
  const [showCommand, setShowCommand] = useState(false);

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
      <PageHeader
        title={t("applicationUpdates")}
        subtitle={t("newVersionsOfPackagesInstalledThrough")}
        actions={
          <>
            <CancelButton />
            <SkipButton />
            <Button
              variant="ghost"
              onClick={() => refreshWinget()}
              busy={wingetLoading}
              disabled={upgrading}
            >
              <RefreshCw size={14} /> {t("rescan")}
            </Button>
            {ids.length > 0 ? (
              <Button busy={upgrading} onClick={runSelected}>
                <Zap size={14} /> {t("updateSelected")}
                {ids.length})
              </Button>
            ) : (
              <Button
                busy={upgrading}
                disabled={!winget?.some((p) => !pinned.has(p.id)) || wingetLoading || !!wingetError}
                onClick={() => upgrade([])}
              >
                <Zap size={14} /> {t("updateAll")}
              </Button>
            )}
            <ActionMenu
              label={t("moreActions")}
              size="md"
              items={[
                {
                  id: "toggle-command",
                  label: showCommand ? t("hideTerminalCommand") : t("showTerminalCommand"),
                  icon: <Terminal size={13} />,
                  onSelect: () => setShowCommand((v) => !v),
                },
                ...(skipped.length > 0
                  ? [
                      {
                        id: "open-skipped",
                        label: t("skippedTab"),
                        hint: String(skipped.length),
                        icon: <Ban size={13} />,
                        onSelect: () => setSkipModalOpen(true),
                      } satisfies ActionMenuItem,
                    ]
                  : []),
              ]}
            />
          </>
        }
      />

      {showCommand && (
        <ManualCommandPanel
          source="winget"
          selection={ids}
          onClose={() => setShowCommand(false)}
        />
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
        {elevated ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-ok">
            <Shield size={14} /> {t("runningAsAdministrator")}
          </span>
        ) : (
          <label
            className="flex cursor-pointer items-center gap-2.5"
            title={t("askForAdministratorRightsOnceHint")}
          >
            <input
              type="checkbox"
              checked={adminOnce}
              disabled={upgrading}
              onChange={(e) => setAdminOnce(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
            />
            <Shield size={14} className="text-ink-muted" />
            <span>{t("askForAdministratorRightsOnce")}</span>
          </label>
        )}
      </div>

      {lastRun && !upgrading && (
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
          {lastRun.skipped > 0 && (
            <Badge tone="amber">
              {lastRun.skipped} {t("skipped")}
            </Badge>
          )}
          {lastRun.success === 0 &&
            lastRun.failed === 0 &&
            lastRun.cancelled === 0 &&
            lastRun.skipped === 0 && <span className="text-ink-secondary">{t("noChanges")}</span>}
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByPackageNameOrId")}
        />
        {skipped.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => setSkipModalOpen(true)}
            className="!border-warn-border !bg-warn-bg !px-3 !py-1.5 text-xs !text-warn hover:opacity-85"
          >
            <Ban size={13} className="text-warn" /> {t("skippedTab")} ({skipped.length})
          </Button>
        )}
      </div>

      {wingetError && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-danger-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t("couldNotStartWinget")}</p>
              <p className="mt-1 text-xs text-danger-text/85">{wingetError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {wingetLoading && !upgrading ? (
          <EmptyState
            icon={<RefreshCw size={20} className="animate-spin" />}
            title={t("scanning")}
            description={t("loadingWingetPackagesThisMayTake")}
          />
        ) : wingetError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={20} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !winget || winget.length === 0 ? (
          <EmptyState
            icon={winget ? <CheckCircle2 size={20} /> : <Package size={20} />}
            title={winget ? t("everythingIsUpToDate") : t("noScanYet")}
            description={winget ? t("allWingetPackagesAreUpTo") : t("wingetRescan")}
          />
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-edge text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                <th className="w-10 px-4 py-2.5" />
                <th className="px-2 py-2.5">{t("package")}</th>
                <th className="px-2 py-2.5">{t("current")}</th>
                <th className="px-2 py-2.5">{t("new")}</th>
                <th className="px-2 py-2.5">{t("source")}</th>
                <th className="w-44 px-4 py-2.5 text-right">{t("status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {filtered.map((p) => {
                const run = pkgRun[p.id];
                const running = run?.status === "running";
                const isPinned = pinned.has(p.id);
                return (
                  <tr
                    key={p.id}
                    className={
                      running ? "bg-accent-soft" : "transition-colors hover:bg-surface-hover"
                    }
                  >
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={!isPinned && selected.has(p.id)}
                        onChange={() => toggle(p.id)}
                        disabled={upgrading || isPinned}
                        className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
                      />
                    </td>
                    <td className={isPinned ? "px-2 py-2.5 opacity-60" : "px-2 py-2.5"}>
                      <div className="flex items-center gap-2">
                        <AppIcon iconPath={p.iconPath} />
                        <p className="font-medium text-ink">{p.name}</p>
                        {isPinned && (
                          <Badge tone="amber">
                            <Pin size={10} className="mr-1" /> {t("pinned")}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 pl-6 font-mono text-[11px] text-ink-muted">{p.id}</p>
                      {running && (
                        <div className="mt-2 ml-6 h-1 w-full max-w-52 overflow-hidden rounded-full bg-surface-2">
                          <div
                            className="h-full rounded-full bg-accent transition-[width] duration-300"
                            style={{ width: `${run?.percent ?? 4}%` }}
                          />
                        </div>
                      )}
                      {run?.status === "failed" && run.message && (
                        <p className="mt-1 pl-6 text-xs text-danger">{run.message}</p>
                      )}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs text-ink-secondary tabular-nums">
                      {p.version}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs font-medium text-ok tabular-nums">
                      {p.available}
                    </td>
                    <td className="px-2 py-2.5">
                      <Badge tone="violet">{p.source || "winget"}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isPinned ? (
                          <span className="text-xs text-warn">{t("unpinFirst")}</span>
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
                            className="!px-2.5 !py-1 text-xs"
                            disabled={upgrading}
                            onClick={() => upgrade([p.id])}
                          >
                            {t("updateAction")}
                          </Button>
                        )}
                        <WingetRowActions
                          pkg={p}
                          isPinned={isPinned}
                          canPin={canPin}
                          upgrading={upgrading}
                          onTogglePin={() => togglePin(p.id)}
                          onSkip={(opts) => void skipPackagePermanent(p.id, p.name, opts)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {completed.length > 0 && (
        <Card>
          <div className="flex items-center gap-2 border-b border-edge px-4 py-3">
            <History size={14} className="text-ok" />
            <h2 className="text-[13px] font-semibold text-ink">
              {t("updatedThisSession")}
              {completed.length})
            </h2>
          </div>
          <ul className="divide-y divide-edge">
            {[...completed].reverse().map((c) => (
              <li
                key={`${c.id}-${c.at}`}
                className="flex items-center justify-between gap-4 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">{c.name}</p>
                  <p className="truncate font-mono text-[11px] text-ink-muted">{c.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums">
                  {c.from && c.to && (
                    <span className="text-ink-muted">
                      {c.from} → <span className="text-ok">{c.to}</span>
                    </span>
                  )}
                  <span className="text-ink-muted">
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
