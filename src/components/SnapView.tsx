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
  Info,
  Terminal,
} from "lucide-react";
import { useStore } from "../store";
import { ActionMenu } from "./ActionMenu";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput } from "./ui";
import { ManualCommandPanel } from "./ManualCommandButton";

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
  const [showCommand, setShowCommand] = useState(false);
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
      <PageHeader
        title={t("snapTitle")}
        subtitle={t("sandboxedAppsWithUpdatesAvailableThrough")}
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => refreshSnap()}
              busy={snapLoading}
              disabled={upgrading}
            >
              <RefreshCw size={14} /> {t("rescan")}
            </Button>
            {selected.size > 0 ? (
              <Button busy={upgrading} disabled={blocked} onClick={runSelected}>
                <Zap size={14} /> {t("refreshSelected")}
                {selected.size})
              </Button>
            ) : (
              <Button
                busy={upgrading}
                disabled={!snap || snap.length === 0 || blocked}
                onClick={() => upgradeLinux("snap", [], "root")}
              >
                <Zap size={14} /> {t("refreshAll")}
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
          source="snap"
          selection={commandNames}
          onClose={() => setShowCommand(false)}
        />
      )}

      <LinuxNotice />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchByPackageOrPublisher")}
        />
        <LinuxSkipped />
      </div>

      {snapError && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-danger-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t("couldNotStartSnap")}</p>
              <p className="mt-1 text-xs text-danger-text/85">{snapError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {snapLoading ? (
          <EmptyState
            icon={<RefreshCw size={20} className="animate-spin" />}
            title={t("scanning")}
            description={t("loadingSnapPackages")}
          />
        ) : snapError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={20} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : !snap || snap.length === 0 ? (
          <EmptyState
            icon={snap ? <CheckCircle2 size={20} /> : <Package size={20} />}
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
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-edge text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                <th className="w-10 px-4 py-2.5" />
                <th className="px-2 py-2.5">{t("package")}</th>
                <th className="px-2 py-2.5">{t("publisher")}</th>
                <th className="px-2 py-2.5">{t("newVersion")}</th>
                <th className="w-36 px-4 py-2.5 text-right">{t("actionColumn")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {filtered.map((p) => {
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
                    </td>
                    <td className="px-2 py-2.5">
                      <Badge tone="violet">{p.publisher}</Badge>
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs font-medium text-ok tabular-nums">
                      {p.available}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          variant="subtle"
                          className="!px-2.5 !py-1 text-xs"
                          busy={busy}
                          disabled={upgrading || blocked}
                          onClick={() => upgradeLinux("snap", [p.name], "root")}
                        >
                          {t("refresh")}
                        </Button>
                        <LinuxRowActions
                          source="snap"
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

      {/* snap yoksa bilgilendirme notu */}
      {snap && snap.length === 0 && !snapLoading && (
        <Card className="flex items-start gap-3 p-4">
          <Info size={16} className="mt-0.5 shrink-0 text-ink-muted" />
          <p className="text-xs leading-5 text-ink-secondary">
            {t("snapPackagesRequireSnapdUbuntuDesktop")}{" "}
            <code className="rounded-badge border border-edge bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
              sudo apt install snapd
            </code>{" "}
            {t("toInstallIt")}
          </p>
        </Card>
      )}
    </div>
  );
}
