import { Fragment, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Layers,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { t } from "../i18n";
import { useStore } from "../store";
import type { LinuxSourceItem } from "../types";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
import { useCopyFeedback } from "./ManualCommandButton";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput, cx } from "./ui";

type FilterKey = "all" | "packages" | "system" | "update" | "failed";

function StatusBadge({ status }: { status: LinuxSourceItem["status"] }) {
  const cls = "h-6 w-28 justify-center !py-0";
  if (status === "update") {
    return (
      <Badge tone="amber" className={cls}>
        {t("linuxSourcesStatusUpdate")}
      </Badge>
    );
  }
  if (status === "up-to-date") {
    return (
      <Badge tone="green" className={cls}>
        {t("linuxSourcesStatusUpToDate")}
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge tone="rose" className={cls}>
        {t("linuxSourcesStatusFailed")}
      </Badge>
    );
  }
  return (
    <Badge tone="default" className={cls}>
      {t("linuxSourcesStatusTracked")}
    </Badge>
  );
}

function SourceRowActions({
  item,
  expanded,
  onToggleExpand,
}: {
  item: LinuxSourceItem;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const { copy, copied } = useCopyFeedback();
  const hasDetails = Boolean(item.note || item.advisory || item.command);

  const menuItems: ActionMenuItem[] = [
    ...(item.command
      ? [
          {
            id: "copy-cmd",
            label: copied ? t("copied") : t("copyCommand"),
            icon: copied ? <Check size={13} className="text-ok" /> : <Terminal size={13} />,
            onSelect: () => void copy(item.command),
          } satisfies ActionMenuItem,
        ]
      : []),
    ...(hasDetails
      ? [
          {
            id: "toggle-details",
            label: t("toggleDetails"),
            icon: <Info size={13} />,
            dividerBefore: Boolean(item.command),
            onSelect: onToggleExpand,
          } satisfies ActionMenuItem,
        ]
      : []),
  ];

  return (
    <ActionMenu
      label={`${item.name} · ${expanded ? t("close") : t("moreActions")}`}
      items={menuItems}
      feedback={copied ? t("copied") : null}
    />
  );
}

function CommandLine({ command }: { command: string }) {
  const { copy, copied } = useCopyFeedback();
  if (!command) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="select-text rounded-control border border-edge bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink">
        {command}
      </code>
      <button
        type="button"
        onClick={() => void copy(command)}
        aria-label={t("copyCommand")}
        className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-edge px-2 py-1 text-xs text-accent-text transition-colors hover:border-edge-strong hover:bg-surface-2"
      >
        {copied ? <Check size={12} className="text-ok" /> : <Copy size={12} />}
        <span>{copied ? t("copied") : t("copy")}</span>
      </button>
    </div>
  );
}

export function LinuxSourcesView() {
  const { linuxSources, linuxSourcesLoading, linuxSourcesError, refreshLinuxSources, upgrading } =
    useStore();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!linuxSources && !linuxSourcesLoading && !linuxSourcesError) {
      void refreshLinuxSources();
    }
  }, [linuxSources, linuxSourcesLoading, linuxSourcesError, refreshLinuxSources]);

  const items = linuxSources?.items ?? [];
  const errors = linuxSources?.errors ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "packages" && item.category !== "packages") return false;
      if (filter === "system" && item.category !== "system") return false;
      if (filter === "update" && item.status !== "update") return false;
      if (filter === "failed" && item.status !== "failed") return false;
      if (!q) return true;
      return [item.name, item.source, item.origin, item.current, item.available, item.note]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [items, filter, query]);

  const filterButtons: { key: FilterKey; label: string; count: number }[] = [
    { key: "all", label: t("linuxSourcesFilterAll"), count: items.length },
    {
      key: "packages",
      label: t("linuxSourcesFilterPackages"),
      count: items.filter((i) => i.category === "packages").length,
    },
    {
      key: "system",
      label: t("linuxSourcesFilterSystem"),
      count: items.filter((i) => i.category === "system").length,
    },
    {
      key: "update",
      label: t("linuxSourcesFilterUpdates"),
      count: items.filter((i) => i.status === "update").length,
    },
    {
      key: "failed",
      label: t("linuxSourcesFilterFailed"),
      count: items.filter((i) => i.status === "failed").length,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("linuxSourcesTitle")}
        subtitle={t("linuxSourcesSubtitle")}
        actions={
          <Button
            variant="ghost"
            busy={linuxSourcesLoading}
            disabled={upgrading}
            onClick={() => void refreshLinuxSources()}
          >
            <RefreshCw size={14} /> {t("rescan")}
          </Button>
        }
      />

      <div className="flex items-start gap-2.5 rounded-card border border-accent-border bg-accent-soft px-3.5 py-2.5 text-xs text-accent-text">
        <ShieldCheck size={14} className="mt-0.5 shrink-0" />
        <span>{t("linuxSourcesReadOnlyNotice")}</span>
      </div>

      {linuxSourcesError && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-danger-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t("scanFailed")}</p>
              <p className="mt-1 text-xs text-danger-text/85">{linuxSourcesError}</p>
            </div>
          </div>
        </Card>
      )}

      {errors.length > 0 && (
        <Card className="border-warn-border border-l-2 border-l-warn bg-warn-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-warn-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t("linuxSourcesFailedBanner")}</p>
              <ul className="mt-1.5 space-y-1 text-xs text-warn-text/85">
                {errors.map((err, idx) => (
                  <li key={`${err.source}-${idx}`}>
                    <span className="font-medium text-warn-text">{err.source}:</span> {err.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {filterButtons.map((btn) => (
          <button
            key={btn.key}
            type="button"
            onClick={() => setFilter(btn.key)}
            className={cx(
              "cursor-pointer rounded-control border px-2.5 py-1.5 text-xs font-medium transition-colors",
              filter === btn.key
                ? "border-accent-border bg-accent-soft text-accent-text"
                : "border-edge bg-surface text-ink-secondary hover:border-edge-strong hover:text-ink",
            )}
          >
            {btn.label} ({btn.count})
          </button>
        ))}
      </div>

      <SearchInput
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("linuxSourcesSearchPlaceholder")}
      />

      <Card>
        {linuxSourcesLoading ? (
          <EmptyState
            icon={<RefreshCw size={20} className="animate-spin" />}
            title={t("scanning")}
            description={t("linuxSourcesLoading")}
          />
        ) : linuxSourcesError ? (
          <EmptyState
            icon={<AlertTriangle size={20} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Layers size={20} />}
            title={t("linuxSourcesEmptyTitle")}
            description={t("linuxSourcesEmptyDesc")}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={20} />}
            title={t("noMatches")}
            description={t("linuxSourcesSearchPlaceholder")}
          />
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-edge text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                <th className="px-4 py-2.5">{t("linuxSourcesColName")}</th>
                <th className="px-3 py-2.5">{t("linuxSourcesColOrigin")}</th>
                <th className="px-3 py-2.5">{t("linuxSourcesColCurrent")}</th>
                <th className="px-3 py-2.5">{t("linuxSourcesColAvailable")}</th>
                <th className="px-3 py-2.5">{t("linuxSourcesColStatus")}</th>
                <th className="w-16 px-4 py-2.5 text-right">{t("actionColumn")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {filtered.map((item) => {
                const isExpanded = expandedId === item.id;
                const hasDetails = Boolean(item.note || item.advisory || item.command);
                return (
                  <Fragment key={item.id}>
                    <tr
                      className={cx(
                        "transition-colors",
                        isExpanded ? "bg-accent-soft" : "hover:bg-surface-hover",
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <div className="min-w-0">
                          <button
                            type="button"
                            disabled={!hasDetails}
                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                            className={cx(
                              "block max-w-full truncate text-left font-medium text-ink",
                              hasDetails && "cursor-pointer hover:text-accent-text",
                            )}
                          >
                            {item.name}
                          </button>
                          <div className="mt-1">
                            <Badge tone={item.category === "system" ? "violet" : "default"}>
                              {item.source}
                            </Badge>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-2.5 font-mono text-[11px] text-ink-muted">
                        {item.origin || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-ink-secondary tabular-nums">
                        {item.current || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-ok tabular-nums">
                        {item.available || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <SourceRowActions
                          item={item}
                          expanded={isExpanded}
                          onToggleExpand={() => setExpandedId(isExpanded ? null : item.id)}
                        />
                      </td>
                    </tr>
                    {isExpanded && hasDetails && (
                      <tr className="bg-canvas/70">
                        <td colSpan={6} className="space-y-2 px-5 py-3 text-xs text-ink-secondary">
                          {item.note && <p>{item.note}</p>}
                          {item.advisory && (
                            <p className="flex items-start gap-1.5 text-ink-muted">
                              <Info size={13} className="mt-0.5 shrink-0" />
                              <span>{item.advisory}</span>
                            </p>
                          )}
                          <CommandLine command={item.command} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
