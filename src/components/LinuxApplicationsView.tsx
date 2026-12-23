import { t } from "../i18n";
import { LinuxRowActions, LinuxSkipped, useLinuxSelection } from "./LinuxSkip";
import { LinuxNotice } from "./LinuxNotice";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { localIconSrc } from "../lib/api";
import { useStore } from "../store";
import { ActionMenu } from "./ActionMenu";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput } from "./ui";
import { ManualCommandPanel } from "./ManualCommandButton";

function AppIcon({ path, name }: { path: string; name: string }) {
  const src = localIconSrc(path);
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-edge bg-surface-2">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          onError={() => setFailed(true)}
          className="h-6 w-6 object-contain"
          draggable={false}
        />
      ) : (
        <Package size={16} className="text-ink-muted" aria-label={name} />
      )}
    </div>
  );
}

function categoryLabel(categories: string[]) {
  if (categories.includes("Network")) return t("internet");
  if (categories.includes("Development")) return t("development");
  if (categories.includes("Office")) return t("office");
  if (categories.includes("Graphics")) return t("graphics");
  if (categories.includes("AudioVideo")) return t("media");
  if (categories.includes("Game")) return t("games");
  if (categories.includes("System")) return t("system");
  if (categories.includes("Utility")) return t("utility");
  return t("app");
}

export function LinuxApplicationsView() {
  const {
    linuxHealth,
    linuxApps,
    linuxAppsLoading,
    linuxAppsError,
    refreshLinuxApps,
    upgradeLinux,
    upgrading,
    busyIds,
  } = useStore();
  const blocked = !!(
    linuxHealth?.sessionActive ||
    linuxHealth?.auditPending ||
    linuxAppsError ||
    linuxAppsLoading
  );
  const [query, setQuery] = useState("");
  const [showCommand, setShowCommand] = useState(false);
  const { selected, setSelected, toggle, limited, commandNames, canCopy } = useLinuxSelection(
    "apt",
    linuxApps?.map((row) => row.packageName) ?? [],
  );

  const filtered = useMemo(() => {
    if (!linuxApps) return [];
    const q = query.trim().toLowerCase();
    if (!q) return linuxApps;
    return linuxApps.filter(
      (app) =>
        app.name.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q) ||
        app.summary.toLowerCase().includes(q),
    );
  }, [linuxApps, query]);

  const sorted = useMemo(
    () =>
      [...filtered].sort(
        (a, b) => Number(b.security) - Number(a.security) || a.name.localeCompare(b.name),
      ),
    [filtered],
  );

  const runSelected = async () => {
    const names = [...selected];
    setSelected(new Set());
    await upgradeLinux("apt", names, "root");
  };

  const secCount = linuxApps?.filter((app) => app.security).length ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("applications")}
        subtitle={t("desktopAppUpdatesAvailableThroughApt")}
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => refreshLinuxApps()}
              busy={linuxAppsLoading}
              disabled={upgrading}
            >
              <RefreshCw size={14} /> {t("rescan")}
            </Button>
            {selected.size > 0 ? (
              <Button busy={upgrading} disabled={blocked} onClick={runSelected}>
                <Zap size={14} /> {t("updateSelected")}
                {selected.size})
              </Button>
            ) : (
              <Button
                busy={upgrading}
                disabled={!linuxApps || linuxApps.length === 0 || blocked}
                onClick={() =>
                  upgradeLinux("apt", linuxApps?.map((app) => app.packageName) ?? [], "root")
                }
              >
                <Zap size={14} /> {t("updateAll")}
              </Button>
            )}
            {canCopy && (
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
                ]}
              />
            )}
          </>
        }
      />

      {canCopy && showCommand && (
        <ManualCommandPanel
          source="apt"
          selection={commandNames}
          onClose={() => setShowCommand(false)}
        />
      )}

      {secCount > 0 && (
        <div className="flex items-center gap-3 rounded-card border border-danger-border border-l-2 border-l-danger bg-danger-bg px-4 py-3">
          <ShieldCheck size={18} className="shrink-0 text-danger" />
          <div className="text-[13px]">
            <p className="font-semibold text-danger-text">{t("appsWithSecurityUpdates", secCount)}</p>
            <p className="mt-0.5 text-xs text-danger-text/80">{t("thesePackagesComeFromAnApt")}</p>
          </div>
        </div>
      )}

      <LinuxNotice />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByAppOrPackageName")}
        />
        <LinuxSkipped />
      </div>

      {linuxAppsError && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-danger-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t("couldNotScanApplications")}</p>
              <p className="mt-1 text-xs text-danger-text/85">{linuxAppsError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {linuxAppsLoading ? (
          <EmptyState
            icon={<RefreshCw size={20} className="animate-spin" />}
            title={t("scanning")}
            description={t("matchingDesktopApplicationsToAptUpdates")}
          />
        ) : linuxAppsError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={20} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !linuxApps || linuxApps.length === 0 ? (
          <EmptyState
            icon={linuxApps ? <CheckCircle2 size={20} /> : <Package size={20} />}
            title={
              limited && linuxApps
                ? t("noAppUpdatesExceptSkippedPackages")
                : linuxApps
                  ? t("noAppUpdates")
                  : t("noScanYet")
            }
            description={
              linuxApps ? t("desktopAppsSuchAsChromeAnd") : t("selectRescanToCheckForApp")
            }
          />
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-edge text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                <th className="w-10 px-4 py-2.5" />
                <th className="px-2 py-2.5">{t("app")}</th>
                <th className="px-2 py-2.5">{t("current")}</th>
                <th className="px-2 py-2.5">{t("new")}</th>
                <th className="px-2 py-2.5">{t("source")}</th>
                <th className="w-36 px-4 py-2.5 text-right">{t("actionColumn")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {sorted.map((app) => {
                const busy = upgrading && (busyIds.has(app.packageName) || busyIds.has("__all__"));
                return (
                  <tr key={app.packageName} className="transition-colors hover:bg-surface-hover">
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={selected.has(app.packageName)}
                        onChange={() => toggle(app.packageName)}
                        disabled={upgrading}
                        className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
                      />
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppIcon path={app.iconPath} name={app.name} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{app.name}</p>
                          <p className="truncate text-[11px] text-ink-muted">
                            <span className="font-mono">{app.packageName}</span>
                            {app.summary ? ` · ${app.summary}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs text-ink-secondary tabular-nums">
                      {app.current || "—"}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs font-medium text-ok tabular-nums">
                      {app.available}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="violet">{app.source}</Badge>
                        <Badge tone={app.security ? "rose" : "default"}>
                          {app.security ? t("security") : categoryLabel(app.categories)}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          variant="subtle"
                          className="!px-2.5 !py-1 text-xs"
                          busy={busy}
                          disabled={upgrading || blocked}
                          onClick={() => upgradeLinux("apt", [app.packageName], "root")}
                        >
                          {t("updateAction")}
                        </Button>
                        <LinuxRowActions
                          source="apt"
                          name={app.packageName}
                          version={app.available}
                          disabled={upgrading || blocked}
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
    </div>
  );
}
