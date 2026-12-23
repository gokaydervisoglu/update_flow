import { t } from "../i18n";
import { LinuxSkip, LinuxSkipped, useLinuxSelection } from "./LinuxSkip";
import { LinuxNotice } from "./LinuxNotice";
import { useMemo, useState } from "react";
import {
  Package,
  RefreshCw,
  Search,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";

export function AptView() {
  const {
    linuxHealth,
    apt,
    aptLoading,
    aptError,
    aptSec,
    refreshApt,
    upgradeLinux,
    upgrading,
    busyIds,
  } = useStore();
  const [query, setQuery] = useState("");
  const { selected, setSelected, toggle, limited, commandNames, canCopy } = useLinuxSelection(
    "apt",
    apt?.map((row) => row.name) ?? [],
  );

  const filtered = useMemo(() => {
    if (!apt) return [];
    const q = query.trim().toLowerCase();
    if (!q) return apt;
    return apt.filter((p) => p.name.toLowerCase().includes(q));
  }, [apt, query]);

  // Güvenlik paketlerini önce göster.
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

  const secCount = Math.max(aptSec?.security ?? 0, apt?.filter((p) => p.security).length ?? 0);
  const blocked = !!(
    linuxHealth?.auditPending ||
    linuxHealth?.sessionActive ||
    aptError ||
    aptLoading
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("systemPackages")}</h1>
          <p className="text-sm text-slate-400">{t("aptPackagesAndSecurityUpdates")}</p>
        </div>
        <div className="flex items-center gap-2">
          <LinuxSkipped />
          {canCopy && <ManualCommandButton source="apt" selection={commandNames} />}
          <Button
            variant="ghost"
            onClick={() => refreshApt()}
            busy={aptLoading}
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
              disabled={!apt || apt.length === 0 || blocked}
              onClick={() => upgradeLinux("apt", [], "root")}
            >
              <Zap size={15} /> {t("updateAll")}
            </Button>
          )}
        </div>
      </div>

      <LinuxNotice aptDetails />

      {/* Güvenlik özeti kartı — apt-check yoksa da (aptSec null) listedeki
          güvenlik paketlerinden gösterilir (D5.5). */}
      {!aptError && !aptLoading && secCount > 0 && (
        <Card className="flex items-center gap-3 border-rose-500/30 p-4">
          <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
            <ShieldCheck size={20} />
          </div>
          <div className="text-sm">
            <p className="font-medium text-rose-200">{t("pendingSecurityUpdates", secCount)}</p>
            <p className="mt-0.5 text-rose-300/70">
              {limited
                ? t("theCountIncludesSkippedPackagesCheck")
                : t("updateAllIncludesApplicableAptSecurity")}
            </p>
          </div>
        </Card>
      )}

      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByPackageName")}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {aptError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("couldNotStartApt")}</p>
              <p className="mt-1 text-rose-300/80">{aptError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {aptLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title={t("scanning")}
            description={t("loadingAptPackagesThisMayTake")}
          />
        ) : aptError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !apt || apt.length === 0 ? (
          <EmptyState
            icon={apt ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={
              limited && apt
                ? t("noUpdatesExceptSkippedPackages")
                : secCount
                  ? t("securityCountAndPackageListDiffer")
                  : apt
                    ? t("noPendingPackagesInTheLocal")
                    : t("noScanYet")
            }
            description={
              limited
                ? t("skippedPackagesMayIncludeSecurityUpdates")
                : secCount
                  ? t("theListedPackagesDoNotAccount")
                  : apt
                    ? t("thisScanUsesTheLocalApt")
                    : t("selectRescanToCheckForUpdates")
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">{t("package")}</th>
                <th className="px-2 py-3 font-medium">{t("current")}</th>
                <th className="px-2 py-3 font-medium">{t("new")}</th>
                <th className="px-2 py-3 font-medium">{t("type")}</th>
                <th className="w-56 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sorted.map((p) => {
                const busy = upgrading && (busyIds.has(p.name) || busyIds.has("__all__"));
                return (
                  <tr key={p.name} className="transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(p.name)}
                        onChange={() => toggle(p.name)}
                        disabled={upgrading}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                      />
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-medium text-slate-200">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.origin}</p>
                    </td>
                    <td className="px-2 py-3 text-slate-400">{p.current || "—"}</td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{p.available}</td>
                    <td className="px-2 py-3">
                      {p.security ? (
                        <Badge tone="rose">{t("security")}</Badge>
                      ) : (
                        <Badge tone="default">normal</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <LinuxSkip
                          source="apt"
                          name={p.name}
                          version={p.available}
                          disabled={upgrading || blocked}
                        />
                        <CopyCommandIcon source="apt" name={p.name} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading || blocked}
                          onClick={() => upgradeLinux("apt", [p.name], "root")}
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
