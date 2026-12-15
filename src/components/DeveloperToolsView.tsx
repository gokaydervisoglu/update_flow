import { NodeRemoval } from "./NodeRemoval";
import { RuntimeVersionsView } from "./RuntimeVersionsView";
import { t } from "../i18n";
import { Fragment, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Code2, RefreshCw, Search, ShieldAlert, Copy } from "lucide-react";
import { useStore } from "../store";
import type { DeveloperItem } from "../types";
import { Badge, Button, Card, EmptyState } from "./ui";
import { useCopyFeedback } from "./ManualCommandButton";

function Preview({ row }: { row: DeveloperItem }) {
  const { copy, copied } = useCopyFeedback();
  return (
    <details className="mt-1 text-xs text-slate-400">
      <summary className="cursor-pointer">{t("command")}</summary>
      <code className="break-all">{row.command}</code>
      {row.source === "NVM" && row.nodeAction !== "setDefault" ? (
        <p>{t("isolatedInstallationStepDoNotRun")}</p>
      ) : (
        <button
          className="ml-2 text-indigo-300"
          onClick={() => copy(row.command)}
          aria-label={t("copyCommand")}
        >
          {copied ? t("copied") : <Copy size={13} />}
        </button>
      )}
    </details>
  );
}

const filters = [
  "allTools",
  "hasUpdate",
  "upToDate",
  "trackedOnly",
  "securityFix",
  "checkFailed",
] as const;
function status(row: DeveloperItem) {
  if (row.checkFailed) return "checkFailed";
  if (row.targetInstalled) return row.security ? "secureInstalled" : "alreadyInstalled";
  if (row.target) return "hasUpdate";
  return row.checked ? "upToDate" : "trackedOnly";
}

export function DeveloperToolsView() {
  const {
    developer,
    developerLoading,
    developerResult,
    refreshDeveloper,
    runDeveloper,
    upgrading,
    busyIds,
  } = useStore();
  const [expanded, setExpanded] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("allTools");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const confirmRef = useRef<HTMLHeadingElement>(null);
  const [plan, setPlan] = useState<DeveloperItem[]>([]);
  useEffect(() => {
    if (!developer && !upgrading) void refreshDeveloper();
  }, [developer, refreshDeveloper, upgrading]);
  useEffect(() => {
    setExpanded("");
    setSelected([]);
    setPlan([]);
  }, [developer]);
  useEffect(() => {
    if (plan.length) confirmRef.current?.focus();
  }, [plan]);
  const rows = developer?.items.filter((r) => !r.nodeAction) ?? [];
  const [versions, setVersions] = useState(false);
  const action = plan[0]?.nodeAction;
  const filtered = rows.filter(
    (r) =>
      (filter === "allTools" ||
        (filter === "securityFix"
          ? r.security
          : filter === "trackedOnly"
            ? !r.targetInstalled && !r.command && !r.checkFailed && status(r) !== "upToDate"
            : status(r) === filter)) &&
      [r.name, r.source, r.channel, r.note, r.current, r.target]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const chosen = filtered.filter((r) => selected.includes(r.id) && !r.single && r.command);
  const busy = upgrading || developerLoading;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-white">{t("developerTitle")}</h1>
            <Badge tone="amber">{t("betaBadge")}</Badge>
          </div>
          <p className="text-sm text-slate-400">
            {t("userInstallationsManagedSeparatelyFromSystem")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            busy={developerLoading}
            disabled={upgrading}
            onClick={() => void refreshDeveloper()}
          >
            <RefreshCw size={15} /> {t("rescan")}
          </Button>
        </div>
      </div>
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
        <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" />
        <span>{t("developerBetaNotice")}</span>
      </div>
      <div className="flex gap-5 border-b border-slate-800">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            aria-pressed={versions === value}
            className={
              "border-b-2 px-1 pb-3 text-sm font-medium " +
              (versions === value
                ? "border-indigo-400 text-indigo-300"
                : "border-transparent text-slate-400 hover:text-white")
            }
            onClick={() => {
              setVersions(value);
              setPlan([]);
            }}
          >
            {value ? t("versionPage") : t("toolsPage")}
          </button>
        ))}
      </div>
      {!versions && (
        <>
          <div className="flex gap-3">
            <div className="relative min-w-0 flex-1">
              <Search size={15} className="absolute left-3 top-3 text-slate-500" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPlan([]);
                }}
                placeholder={t("searchByToolSourceOrVersion")}
                className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2 pl-10 pr-4 text-sm text-slate-200 focus:border-indigo-500/60 focus:outline-none"
              />
            </div>
            <select
              aria-label={t("filterStatus")}
              className="max-w-40 rounded-xl border border-slate-800 bg-slate-900 px-3 text-sm text-slate-200"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as typeof filter);
                setPlan([]);
              }}
            >
              {filters.map((key) => (
                <option key={key} value={key}>
                  {t(key)}
                </option>
              ))}
            </select>
            <Button disabled={busy || !chosen.length} onClick={() => setPlan(chosen)}>
              {t("updateSelected")}
              {chosen.length})
            </Button>
          </div>
        </>
      )}
      {versions && (
        <RuntimeVersionsView
          busy={busy}
          nodeMajorReleases={(developer?.items ?? []).filter((r) => r.nodeAction === "installMajor")}
          onReviewMajor={(row) => setPlan([row])}
          onSwitched={() => void refreshDeveloper()}
        />
      )}
      {developerResult && (
        <Card className="max-h-40 overflow-auto whitespace-pre-line break-words p-4 text-sm text-slate-200">
          {developerResult}
        </Card>
      )}
      {developer?.errors.map((e, i) => (
        <Card key={i} className="border-amber-500/30 p-3 text-sm text-amber-300">
          {e}
        </Card>
      ))}
      {plan.length > 0 && (
        <Card className="space-y-3 [overflow-wrap:anywhere] border-indigo-500/40 p-4 text-sm text-slate-200">
          <h2 tabIndex={-1} ref={confirmRef} className="font-semibold">
            {action === "setDefault"
              ? t("confirmDefault")
              : action === "installMajor"
                ? t("confirmMajor")
                : t("confirmUpdate")}
          </h2>
          {plan.map((r) => (
            <div key={r.id}>
              {r.name} · {r.source} · {r.current} → {r.target || t("latestVersionOnThisChannel")}
              <p className="max-h-36 overflow-auto break-words text-amber-300">
                {r.nodeAction === "setDefault"
                  ? t("switchWarning")
                  : r.single && t("separateApproval")}
                {r.change} {!r.nodeAction && r.note}
              </p>
              <Preview row={r} />
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              disabled={busy}
              onClick={() => {
                setPlan([]);
                void runDeveloper(plan);
              }}
            >
              {action === "setDefault"
                ? t("applyDefault")
                : action === "installMajor"
                  ? t("applyMajor")
                  : t("confirmAndUpdate")}
            </Button>
            <Button variant="ghost" onClick={() => setPlan([])}>
              {t("cancel")}
            </Button>
          </div>
        </Card>
      )}
      {!versions && (
        <Card className="overflow-x-auto">
          {developerLoading || !filtered.length ? (
            <EmptyState
              icon={<Code2 size={20} />}
              title={
                developerLoading
                  ? t("scanning")
                  : query || filter !== "allTools"
                    ? t("noMatches")
                    : developer?.errors.length
                      ? t("incompleteScan")
                      : t("noSupportedToolsFound")
              }
              description={t("onlyDetectedInstallationsAppearHere")}
            />
          ) : (
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col className="w-9" />
                <col />
                <col className="w-[16%]" />
                <col className="w-[17%]" />
                <col className="w-36" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
                  {["", t("toolAndSource"), t("installed"), t("target"), t("update")].map((h) => (
                    <th className="px-3 py-3 last:text-right" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filtered.map((r) => (
                  <Fragment key={r.id}>
                    <tr
                      className={
                        expanded === r.id
                          ? "bg-indigo-500/10 text-white"
                          : "text-slate-200 hover:bg-slate-800/30"
                      }
                    >
                      <td className="pl-3">
                        {r.command && !r.single && (
                          <input
                            type="checkbox"
                            aria-label={r.name + " " + r.source}
                            disabled={busy}
                            checked={selected.includes(r.id)}
                            onChange={() =>
                              setSelected((s) =>
                                s.includes(r.id) ? s.filter((i) => i !== r.id) : [...s, r.id],
                              )
                            }
                          />
                        )}
                      </td>
                      <td className="px-3 py-3 [overflow-wrap:anywhere]">
                        <button
                          className="flex w-full items-center gap-2 text-left"
                          aria-expanded={expanded === r.id}
                          onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                        >
                          <ChevronDown
                            size={15}
                            className={
                              "shrink-0 text-slate-400 " + (expanded === r.id ? "" : "-rotate-90")
                            }
                          />
                          <span className="min-w-0">
                            <span className="block font-medium">{r.name}</span>
                            <span className="block text-xs text-slate-400">
                              {r.source} {r.channel}
                            </span>
                            {r.automatic != null && (
                              <span className="text-xs text-indigo-300">
                                {t(r.automatic ? "autoOn" : "autoOff")}
                              </span>
                            )}
                            {r.security && (
                              <span className="flex items-center gap-1 text-xs text-rose-300">
                                <ShieldAlert size={13} />
                                {t("securityFix")}
                              </span>
                            )}
                          </span>
                        </button>
                      </td>
                      <td className="px-3 tabular-nums [overflow-wrap:anywhere]">
                        {r.current}
                        {r.isDefault && (
                          <span className="block text-xs text-indigo-300">{t("defaultNode")}</span>
                        )}
                      </td>
                      <td className="px-3">
                        <div className="text-emerald-400 tabular-nums [overflow-wrap:anywhere]">
                          {r.target || "—"}
                        </div>
                        {!r.targetInstalled && r.change && (
                          <Badge tone={r.single ? "amber" : "violet"}>{r.change}</Badge>
                        )}
                      </td>
                      <td className="px-3 text-right">
                        {r.command && !r.targetInstalled ? (
                          <Button
                            variant="subtle"
                            className="!px-3 text-xs"
                            disabled={busy}
                            busy={busyIds.has(r.id)}
                            onClick={() => setPlan([r])}
                          >
                            {r.single ? t("updateManually") : t("updateAction")}
                          </Button>
                        ) : (
                          <button
                            className={
                              "text-xs hover:underline " +
                              (r.checkFailed
                                ? "text-amber-300"
                                : status(r) === "upToDate"
                                  ? "text-emerald-400"
                                  : "text-slate-400")
                            }
                            aria-expanded={expanded === r.id}
                            onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                          >
                            {t(status(r) === "hasUpdate" ? "trackUpdate" : status(r))}
                          </button>
                        )}
                      </td>
                    </tr>
                    {expanded === r.id && (
                      <tr className="bg-slate-950/50">
                        <td colSpan={5} className="px-6 py-4 text-xs leading-5 text-slate-300">
                          <div className="space-y-2 whitespace-pre-line [overflow-wrap:anywhere]">
                            <p className="max-h-40 overflow-auto">{r.note}</p>
                            {r.targetInstalled && <p>{t("oldNodeNote", r.current, r.target)}</p>}
                            {r.target && !r.security && (
                              <p className="text-slate-400">{t("securityStatusUnknown")}</p>
                            )}
                            {r.advisory && (
                              <p>
                                {t("officialAdvisory")}{" "}
                                <code className="select-text">{r.advisory}</code>
                              </p>
                            )}
                            {r.command && !r.targetInstalled && <Preview row={r} />}
                            {r.targetInstalled && r.source === "NVM" && (
                              <NodeRemoval row={r} busy={busy || !!plan.length} />
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
      {!versions && (
        <details className="text-xs leading-5 text-slate-400">
          <summary className="cursor-pointer">{t("actionsHelp")}</summary>
          <p>{t("actionsExplanation")}</p>
          <p>{t("infoExplanation")}</p>
        </details>
      )}
    </div>
  );
}
