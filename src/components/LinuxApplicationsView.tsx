import { t } from "../i18n";
import { LinuxSkip, LinuxSkipped, useLinuxSelection } from "./LinuxSkip";
import { LinuxNotice } from "./LinuxNotice";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { localIconSrc } from "../lib/api";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";

function AppIcon({ path, name }: { path: string; name: string }) {
  const src = localIconSrc(path);
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/70">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          onError={() => setFailed(true)}
          className="h-7 w-7 object-contain"
          draggable={false}
        />
      ) : (
        <Package size={18} className="text-slate-400" aria-label={name} />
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("applications")}</h1>
          <p className="text-sm text-slate-400">{t("desktopAppUpdatesAvailableThroughApt")}</p>
        </div>
        <div className="flex items-center gap-2">
          <LinuxSkipped />
          {canCopy && <ManualCommandButton source="apt" selection={commandNames} />}
          <Button
            variant="ghost"
            onClick={() => refreshLinuxApps()}
            busy={linuxAppsLoading}
            disabled={upgrading}
          >
            <RefreshCw size={15} /> {t("rescan")}
          </Button>
          {selected.size > 0 ? (
            <Button busy={upgrading} disabled={blocked} onClick={runSelected}>
              <Zap size={15} /> {t("updateSelected")}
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
              <Zap size={15} /> {t("updateAll")}
            </Button>
          )}
        </div>
      </div>

      {secCount > 0 && (
        <Card className="flex items-center gap-3 border-rose-500/30 p-4">
          <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
            <ShieldCheck size={20} />
          </div>
          <div className="text-sm">
            <p className="font-medium text-rose-200">{t("appsWithSecurityUpdates", secCount)}</p>
            <p className="mt-0.5 text-rose-300/70">{t("thesePackagesComeFromAnApt")}</p>
          </div>
        </Card>
      )}

      <LinuxNotice />
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByAppOrPackageName")}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {linuxAppsError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("couldNotScanApplications")}</p>
              <p className="mt-1 text-rose-300/80">{linuxAppsError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {linuxAppsLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title={t("scanning")}
            description={t("matchingDesktopApplicationsToAptUpdates")}
          />
        ) : linuxAppsError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !linuxApps || linuxApps.length === 0 ? (
          <EmptyState
            icon={linuxApps ? <CheckCircle2 size={22} /> : <Package size={22} />}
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
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">{t("app")}</th>
                <th className="px-2 py-3 font-medium">{t("current")}</th>
                <th className="px-2 py-3 font-medium">{t("new")}</th>
                <th className="px-2 py-3 font-medium">{t("source")}</th>
                <th className="w-56 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sorted.map((app) => {
                const busy = upgrading && (busyIds.has(app.packageName) || busyIds.has("__all__"));
                return (
                  <tr key={app.packageName} className="transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(app.packageName)}
                        onChange={() => toggle(app.packageName)}
                        disabled={upgrading}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                      />
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppIcon path={app.iconPath} name={app.name} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-200">{app.name}</p>
                          <p className="truncate text-xs text-slate-500">
                            {app.packageName}
                            {app.summary ? ` · ${app.summary}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3 text-slate-400">{app.current || "—"}</td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{app.available}</td>
                    <td className="px-2 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="violet">{app.source}</Badge>
                        <Badge tone={app.security ? "rose" : "default"}>
                          {app.security ? t("security") : categoryLabel(app.categories)}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <LinuxSkip
                          source="apt"
                          name={app.packageName}
                          disabled={upgrading || blocked}
                        />
                        <CopyCommandIcon source="apt" name={app.packageName} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading || blocked}
                          onClick={() => upgradeLinux("apt", [app.packageName], "root")}
                        >
                          {t("updateAction")}
                        </Button>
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
