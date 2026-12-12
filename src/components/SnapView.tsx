import { t } from "../i18n";
import { LinuxSkip, LinuxSkipped, useLinuxSelection } from "./LinuxSkip";
import { LinuxNotice } from "./LinuxNotice";
import { useMemo, useState } from "react";
import { Package, RefreshCw, Search, Zap, CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";

export function SnapView() {
  const {
    linuxHealth,
    snap,
    snapLoading,
    snapError,
    refreshSnap,
    upgradeLinux,
    upgrading,
    busyIds,
  } = useStore();
  const blocked = !!(linuxHealth?.sessionActive || snapError || snapLoading);
  const [query, setQuery] = useState("");
  const { selected, setSelected, toggle, limited, commandNames, canCopy } = useLinuxSelection(
    "snap",
    snap?.map((row) => row.name) ?? [],
  );

  const filtered = useMemo(() => {
    if (!snap) return [];
    const q = query.trim().toLowerCase();
    if (!q) return snap;
    return snap.filter(
      (p) => p.name.toLowerCase().includes(q) || p.publisher.toLowerCase().includes(q),
    );
  }, [snap, query]);

  const runSelected = async () => {
    const names = [...selected];
    setSelected(new Set());
    await upgradeLinux("snap", names, "root");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("snapTitle")}</h1>
          <p className="text-sm text-slate-400">{t("sandboxedAppsWithUpdatesAvailableThrough")}</p>
        </div>
        <div className="flex items-center gap-2">
          <LinuxSkipped />
          {canCopy && <ManualCommandButton source="snap" selection={commandNames} />}
          <Button
            variant="ghost"
            onClick={() => refreshSnap()}
            busy={snapLoading}
            disabled={upgrading}
          >
            <RefreshCw size={15} /> {t("rescan")}
          </Button>
          {selected.size > 0 ? (
            <Button busy={upgrading} disabled={blocked} onClick={runSelected}>
              <Zap size={15} /> {t("refreshSelected")}
              {selected.size})
            </Button>
          ) : (
            <Button
              busy={upgrading}
              disabled={!snap || snap.length === 0 || blocked}
              onClick={() => upgradeLinux("snap", [], "root")}
            >
              <Zap size={15} /> {t("refreshAll")}
            </Button>
          )}
        </div>
      </div>

      <LinuxNotice />
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByPackageOrPublisher")}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {snapError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("couldNotStartSnap")}</p>
              <p className="mt-1 text-rose-300/80">{snapError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {snapLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title={t("scanning")}
            description={t("loadingSnapPackages")}
          />
        ) : snapError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !snap || snap.length === 0 ? (
          <EmptyState
            icon={snap ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={
              limited && snap
                ? t("noUpdatesExceptSkippedPackages")
                : snap
                  ? t("everythingIsUpToDate")
                  : t("noScanYet")
            }
            description={snap ? t("allSnapPackagesAreUpTo") : t("thisListStaysEmptyWithoutSnapd")}
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">{t("package")}</th>
                <th className="px-2 py-3 font-medium">{t("publisher")}</th>
                <th className="px-2 py-3 font-medium">{t("newVersion")}</th>
                <th className="w-56 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((p) => {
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
                    </td>
                    <td className="px-2 py-3">
                      <Badge tone="violet">{p.publisher}</Badge>
                    </td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{p.available}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <LinuxSkip source="snap" name={p.name} disabled={upgrading || blocked} />
                        <CopyCommandIcon source="snap" name={p.name} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading || blocked}
                          onClick={() => upgradeLinux("snap", [p.name], "root")}
                        >
                          {t("refresh")}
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

      {/* snap yoksa bilgilendirme notu */}
      {snap && snap.length === 0 && !snapLoading && (
        <Card className="flex items-start gap-3 border-slate-700/50 p-4">
          <Info size={17} className="mt-0.5 shrink-0 text-slate-400" />
          <p className="text-sm text-slate-400">
            {t("snapPackagesRequireSnapdUbuntuDesktop")}{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-300">
              sudo apt install snapd
            </code>{" "}
            {t("toInstallIt")}
          </p>
        </Card>
      )}
    </div>
  );
}
