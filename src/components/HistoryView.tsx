import { useMemo, useState } from "react";
import { CheckCircle2, Clock, History, Trash2, XCircle, Ban } from "lucide-react";
import { t } from "../i18n";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";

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
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("updateHistory")}</h1>
          <p className="text-sm text-slate-400">{t("updateHistorySubtitle")}</p>
        </div>
        {history.length > 0 && (
          <Button
            variant="ghost"
            disabled={upgrading}
            onClick={() => void clearHistory?.()}
          >
            <Trash2 size={15} /> {t("clearHistory")}
          </Button>
        )}
      </div>

      {history.length > 0 && (
        <div className="flex flex-wrap gap-2">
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
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-200"
                  : "border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<History size={28} />}
            title={t("noHistoryYet")}
            description={t("noHistoryYetDesc")}
          />
        ) : (
          <ul className="divide-y divide-slate-800/70">
            {filtered.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium text-slate-200">
                      {entry.packageName}
                    </span>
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
                    <p className="mt-1 text-xs text-slate-400">
                      {entry.fromVersion || "—"} →{" "}
                      <span className="text-emerald-400">{entry.toVersion || "—"}</span>
                    </p>
                  )}
                  {entry.message && (
                    <p className="mt-1 text-xs text-rose-300/80">{entry.message}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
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
