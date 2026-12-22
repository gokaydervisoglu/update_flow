import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { t } from "../i18n";
import { useStore } from "../store";
import type { LinuxSourceItem } from "../types";
import { useCopyFeedback } from "./ManualCommandButton";
import { Badge, Button, Card, EmptyState } from "./ui";

type FilterKey = "all" | "packages" | "system" | "update" | "failed";

function StatusBadge({ status }: { status: LinuxSourceItem["status"] }) {
  if (status === "update") {
    return <Badge tone="amber">{t("linuxSourcesStatusUpdate")}</Badge>;
  }
  if (status === "up-to-date") {
    return <Badge tone="green">{t("linuxSourcesStatusUpToDate")}</Badge>;
  }
  if (status === "failed") {
    return <Badge tone="rose">{t("linuxSourcesStatusFailed")}</Badge>;
  }
  return <Badge tone="default">{t("linuxSourcesStatusTracked")}</Badge>;
}

function CommandSnippet({ command }: { command: string }) {
  const { copy, copied } = useCopyFeedback();
  if (!command) return null;
  return (
    <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
      <code className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-300">
        {command}
      </code>
      <button
        type="button"
        onClick={() => copy(command)}
        aria-label={t("copyCommand")}
        className="inline-flex cursor-pointer items-center gap-1 text-indigo-300 hover:text-indigo-200"
      >
        {copied ? t("copied") : <Copy size={12} />}
      </button>
    </div>
  );
}

export function LinuxSourcesView() {
  const { linuxSources, linuxSourcesLoading, linuxSourcesError, refreshLinuxSources, upgrading } =
    useStore();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("linuxSourcesTitle")}</h1>
          <p className="text-sm text-slate-400">{t("linuxSourcesSubtitle")}</p>
        </div>
        <Button
          variant="ghost"
          busy={linuxSourcesLoading}
          disabled={upgrading}
          onClick={() => void refreshLinuxSources()}
        >
          <RefreshCw size={15} /> {t("rescan")}
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-indigo-400" />
        <span>{t("linuxSourcesReadOnlyNotice")}</span>
      </div>

      {linuxSourcesError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("scanFailed")}</p>
              <p className="mt-1 text-rose-300/80">{linuxSourcesError}</p>
            </div>
          </div>
        </Card>
      )}

      {errors.length > 0 && (
        <Card className="border-amber-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-amber-200">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t("linuxSourcesFailedBanner")}</p>
              <ul className="mt-1.5 space-y-1 text-xs text-amber-200/80">
                {errors.map((err, idx) => (
                  <li key={`${err.source}-${idx}`}>
                    <span className="font-medium text-amber-100">{err.source}:</span> {err.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {filterButtons.map((btn) => (
          <button
            key={btn.key}
            type="button"
            onClick={() => setFilter(btn.key)}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === btn.key
                ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
            }`}
          >
            {btn.label} ({btn.count})
          </button>
        ))}
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("linuxSourcesSearchPlaceholder")}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      <Card>
        {linuxSourcesLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title={t("scanning")}
            description={t("linuxSourcesLoading")}
          />
        ) : linuxSourcesError ? (
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title={t("scanFailed")}
            description={t("theScanCouldNotFinishSelect")}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Layers size={22} />}
            title={t("linuxSourcesEmptyTitle")}
            description={t("linuxSourcesEmptyDesc")}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={22} />}
            title={t("noMatches")}
            description={t("linuxSourcesSearchPlaceholder")}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3 font-medium">{t("linuxSourcesColName")}</th>
                  <th className="px-3 py-3 font-medium">{t("linuxSourcesColOrigin")}</th>
                  <th className="px-3 py-3 font-medium">{t("linuxSourcesColCurrent")}</th>
                  <th className="px-3 py-3 font-medium">{t("linuxSourcesColAvailable")}</th>
                  <th className="px-4 py-3 font-medium">{t("linuxSourcesColStatus")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((item) => (
                  <tr key={item.id} className="align-top transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-200">{item.name}</span>
                        <Badge tone={item.category === "system" ? "violet" : "default"}>
                          {item.source}
                        </Badge>
                      </div>
                      {item.note && <p className="mt-1 text-xs text-slate-400">{item.note}</p>}
                      {item.advisory && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <Info size={12} className="shrink-0" />
                          <span>{item.advisory}</span>
                        </p>
                      )}
                      <CommandSnippet command={item.command} />
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-400">{item.origin || "—"}</td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-300">
                      {item.current || "—"}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs font-medium text-emerald-400">
                      {item.available || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
