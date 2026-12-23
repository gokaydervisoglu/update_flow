import { useMemo, useState } from "react";
import { CheckCircle2, Clock, History, Trash2, XCircle, Ban } from "lucide-react";
import { t } from "../i18n";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState, PageHeader, cx } from "./ui";

type StatusFilter = "all" | "success" | "failed" | "cancelled";

function formatTimestamp(epochSecs: number): string {
  try {
    return new Date(epochSecs * 1000).toLocaleString();
  } catch {
    return String(epochSecs);
  }
}

export function HistoryView() {
  const { history = [], clearHistory, upgrading } = useStore();
  const [filter, setFilter] = useState<StatusFilter>("all");

  const filtered = useMemo(
    () => (filter === "all" ? history : history.filter((item) => item.status === filter)),
    [history, filter],
  );

  return (
    <section className="space-y-4">
      <PageHeader
        title={t("updateHistory")}
        subtitle={t("updateHistorySubtitle")}
        actions={
          history.length > 0 ? (
            <Button
              variant="ghost"
              disabled={upgrading}
              onClick={() => void clearHistory?.()}
              className="hover:!border-rose-500/35 hover:!text-rose-300"
            >
              <Trash2 size={14} /> {t("clearHistory")}
            </Button>
          ) : undefined
        }
      />

      {history.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all" as const, label: t("historyFilterAll") },
              { id: "success" as const, label: t("updated") },
              { id: "failed" as const, label: t("failed") },
              { id: "cancelled" as const, label: t("cancelled") },
            ]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={cx(
                "cursor-pointer rounded-control border px-2.5 py-1.5 text-xs font-medium transition-colors",
                filter === tab.id
                  ? "border-accent-border bg-accent-soft text-accent-text"
                  : "border-edge bg-surface text-ink-secondary hover:border-edge-strong hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<History size={22} />}
            title={t("noHistoryYet")}
            description={t("noHistoryYetDesc")}
          />
        ) : (
          <ul className="divide-y divide-edge">
            {filtered.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] transition-colors hover:bg-surface-hover"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium text-ink">{entry.packageName}</span>
                    <Badge tone="default">{entry.source}</Badge>
                    {entry.status === "success" && (
                      <Badge tone="green">
                        <CheckCircle2 size={11} className="mr-1" />
                        {t("updated")}
                      </Badge>
                    )}
                    {entry.status === "failed" && (
                      <Badge tone="rose">
                        <XCircle size={11} className="mr-1" />
                        {t("failed")}
                      </Badge>
                    )}
                    {entry.status === "cancelled" && (
                      <Badge tone="amber">
                        <Ban size={11} className="mr-1" />
                        {t("cancelled")}
                      </Badge>
                    )}
                  </div>
                  {(entry.fromVersion || entry.toVersion) && (
                    <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                      {entry.fromVersion || "—"} →{" "}
                      <span className="text-emerald-400">{entry.toVersion || "—"}</span>
                    </p>
                  )}
                  {entry.message && (
                    <p className="mt-1 text-xs text-rose-300/85">{entry.message}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-ink-muted tabular-nums">
                  <Clock size={12} />
                  <span>{formatTimestamp(entry.timestamp)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
