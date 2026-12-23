import { t } from "../i18n";
import { LinuxRowActions, LinuxSkipped, useLinuxSelection } from "./LinuxSkip";
import { LinuxNotice } from "./LinuxNotice";
import { useMemo, useState } from "react";
import {
  Package,
  RefreshCw,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useStore } from "../store";
import { ActionMenu } from "./ActionMenu";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput } from "./ui";
import { ManualCommandPanel } from "./ManualCommandButton";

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
  const [showCommand, setShowCommand] = useState(false);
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
      <PageHeader
        title={t("systemPackages")}
        subtitle={t("aptPackagesAndSecurityUpdates")}
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => refreshApt()}
              busy={aptLoading}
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
                disabled={!apt || apt.length === 0 || blocked}
                onClick={() => upgradeLinux("apt", [], "root")}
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

      <LinuxNotice aptDetails />

      {/* Güvenlik özeti kartı — apt-check yoksa da (aptSec null) listedeki
          güvenlik paketlerinden gösterilir (D5.5). */}
      {!aptError && !aptLoading && secCount > 0 && (
        <div className="flex items-center gap-3 rounded-card border border-danger-border border-l-2 border-l-danger bg-danger-bg px-4 py-3">
          <ShieldCheck size={18} className="shrink-0 text-danger" />
          <div className="text-[13px]">
            <p className="font-semibold text-danger-text">{t("pendingSecurityUpdates", secCount)}</p>
            <p className="mt-0.5 text-xs text-danger-text/80">
              {limited
                ? t("theCountIncludesSkippedPackagesCheck")
                : t("updateAllIncludesApplicableAptSecurity")}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByPackageName")}
        />
        <LinuxSkipped />
      </div>

      {aptError && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-danger-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t("couldNotStartApt")}</p>
              <p className="mt-1 text-xs text-danger-text/85">{aptError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {aptLoading ? (
          <EmptyState
            icon={<RefreshCw size={20} className="animate-spin" />}
            title={t("scanning")}
            description={t("loadingAptPackagesThisMayTake")}
          />
        ) : aptError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={20} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !apt || apt.length === 0 ? (
          <EmptyState
            icon={apt ? <CheckCircle2 size={20} /> : <Package size={20} />}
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
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-edge text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                <th className="w-10 px-4 py-2.5" />
                <th className="px-2 py-2.5">{t("package")}</th>
                <th className="px-2 py-2.5">{t("current")}</th>
                <th className="px-2 py-2.5">{t("new")}</th>
                <th className="px-2 py-2.5">{t("type")}</th>
                <th className="w-36 px-4 py-2.5 text-right">{t("actionColumn")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {sorted.map((p) => {
                const busy = upgrading && (busyIds.has(p.name) || busyIds.has("__all__"));
                return (
                  <tr key={p.name} className="transition-colors hover:bg-surface-hover">
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={selected.has(p.name)}
                        onChange={() => toggle(p.name)}
                        disabled={upgrading}
                        className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
                      />
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="font-medium text-ink">{p.name}</p>
                      <p className="font-mono text-[11px] text-ink-muted">{p.origin}</p>
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs text-ink-secondary tabular-nums">
                      {p.current || "—"}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs font-medium text-ok tabular-nums">
                      {p.available}
                    </td>
                    <td className="px-2 py-2.5">
                      {p.security ? (
                        <Badge tone="rose" className="h-6 w-20 justify-center !py-0">
                          {t("security")}
                        </Badge>
                      ) : (
                        <Badge tone="default" className="h-6 w-20 justify-center !py-0">
                          {t("standardType")}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          variant="subtle"
                          className="!px-2.5 !py-1 text-xs"
                          busy={busy}
                          disabled={upgrading || blocked}
                          onClick={() => upgradeLinux("apt", [p.name], "root")}
                        >
                          {t("updateAction")}
                        </Button>
                        <LinuxRowActions
                          source="apt"
                          name={p.name}
                          version={p.available}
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
