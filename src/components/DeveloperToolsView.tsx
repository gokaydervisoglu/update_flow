import { NodeRemoval } from "./NodeRemoval";
import { RuntimeVersionsView } from "./RuntimeVersionsView";
import { t } from "../i18n";
import { Fragment, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Code2, RefreshCw, ShieldAlert, Copy, Check } from "lucide-react";
import { useStore } from "../store";
import type { DeveloperItem } from "../types";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput, cx } from "./ui";
import { useCopyFeedback } from "./ManualCommandButton";

function Preview({ row }: { row: DeveloperItem }) {
  const { copy, copied } = useCopyFeedback();
  return (
    <details className="mt-1.5 text-xs text-ink-secondary">
      <summary className="cursor-pointer font-medium text-ink-secondary hover:text-ink">
        {t("command")}
      </summary>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <code className="select-text break-all rounded-control border border-edge bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink">
          {row.command}
        </code>
        {row.source === "NVM" && row.nodeAction !== "setDefault" ? (
          <p className="text-ink-muted">{t("isolatedInstallationStepDoNotRun")}</p>
        ) : (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-edge px-2 py-1 text-xs text-accent-text hover:border-edge-strong hover:bg-surface-2"
            onClick={() => void copy(row.command)}
            aria-label={t("copyCommand")}
          >
            {copied ? <Check size={12} className="text-ok" /> : <Copy size={12} />}
            {copied && <span>{t("copied")}</span>}
          </button>
        )}
      </div>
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

function formatChange(change: string): string {
  switch (change) {
    case "Major":
      return t("changeMajor");
    case "Minor":
      return t("changeMinor");
    case "Patch":
      return t("changePatch");
    case "Minor · 0.x riskli":
    case "Minor · 0.x risk":
    case "Uyumluluk riski":
    case "Breaking risk":
      return t("changeBreakingRisk");
    default:
      return change;
  }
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
  const [showBetaInfo, setShowBetaInfo] = useState(false);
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
      <PageHeader
        title={t("developerTitle")}
        badge={
          <button
            type="button"
            title={t("developerBetaNotice")}
            aria-expanded={showBetaInfo}
            onClick={() => setShowBetaInfo((v) => !v)}
            className="cursor-pointer rounded-badge"
          >
            <Badge tone="amber">{t("betaBadge")}</Badge>
          </button>
        }
        subtitle={t("userInstallationsManagedSeparatelyFromSystem")}
        actions={
          <Button
            variant="ghost"
            busy={developerLoading}
            disabled={upgrading}
            onClick={() => void refreshDeveloper()}
          >
            <RefreshCw size={14} /> {t("rescan")}
          </Button>
        }
      />

      {showBetaInfo && (
        <div className="flex items-start gap-2.5 rounded-card border border-warn-border border-l-2 border-l-warn bg-warn-bg px-3.5 py-2.5 text-xs text-warn-text">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" />
          <span>{t("developerBetaNotice")}</span>
        </div>
      )}

      <div className="flex gap-5 border-b border-edge">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={versions === value}
            className={cx(
              "cursor-pointer border-b-2 px-1 pb-2.5 text-[13px] font-medium transition-colors",
              versions === value
                ? "border-accent-bar text-ink"
                : "border-transparent text-ink-muted hover:text-ink-secondary",
            )}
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
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPlan([]);
            }}
            placeholder={t("searchByToolSourceOrVersion")}
          />
          <div className="relative w-44 shrink-0">
            <select
              aria-label={t("filterStatus")}
              className="w-full cursor-pointer appearance-none rounded-control border border-edge bg-surface py-2 pl-3 pr-8 text-[13px] text-ink transition-colors hover:border-edge-strong focus:border-accent-border focus:outline-none"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as typeof filter);
                setPlan([]);
              }}
            >
              {filters.map((key) => (
                <option key={key} value={key} className="bg-surface-2 text-ink">
                  {t(key)}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
            />
          </div>
          <Button disabled={busy || !chosen.length} onClick={() => setPlan(chosen)}>
            {t("updateSelected")}
            {chosen.length})
          </Button>
        </div>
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
        <Card className="max-h-40 overflow-auto whitespace-pre-line break-words p-4 font-mono text-xs text-ink">
          {developerResult}
        </Card>
      )}

      {developer?.errors.map((e, i) => (
        <Card key={i} className="border-warn-border border-l-2 border-l-warn bg-warn-bg p-3 text-xs text-warn-text">
          {e}
        </Card>
      ))}

      {plan.length > 0 && (
        <Card className="space-y-3 border-accent-border bg-surface-2 p-4 text-[13px] text-ink [overflow-wrap:anywhere]">
          <h2 tabIndex={-1} ref={confirmRef} className="font-semibold text-ink">
            {action === "setDefault"
              ? t("confirmDefault")
              : action === "installMajor"
                ? t("confirmMajor")
                : t("confirmUpdate")}
          </h2>
          {plan.map((r) => (
            <div key={r.id} className="rounded-control border border-edge bg-surface p-3">
              <p className="font-medium text-ink">
                {r.name} · <span className="text-ink-secondary">{r.source}</span> ·{" "}
                <span className="font-mono text-xs">
                  {r.current} →{" "}
                  <span className="text-ok">
                    {r.target || t("latestVersionOnThisChannel")}
                  </span>
                </span>
              </p>
              <p className="mt-1 max-h-36 overflow-auto break-words text-xs text-warn">
                {r.nodeAction === "setDefault"
                  ? t("switchWarning")
                  : r.single && t("separateApproval")}
                {formatChange(r.change)} {!r.nodeAction && r.note}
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
            <table className="w-full table-fixed text-[13px]">
              <colgroup>
                <col className="w-9" />
                <col />
                <col className="w-[16%]" />
                <col className="w-[19%]" />
                <col className="w-40" />
              </colgroup>
              <thead>
                <tr className="border-b border-edge text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  {["", t("toolAndSource"), t("installed"), t("target"), t("update")].map((h) => (
                    <th className="px-3 py-2.5 last:text-right" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {filtered.map((r) => (
                  <Fragment key={r.id}>
                    <tr
                      className={cx(
                        "transition-colors",
                        expanded === r.id
                          ? "bg-accent-soft text-ink"
                          : "text-ink hover:bg-surface-hover",
                      )}
                    >
                      <td className="pl-3">
                        {r.command && !r.single && (
                          <input
                            type="checkbox"
                            aria-label={r.name + " " + r.source}
                            disabled={busy}
                            checked={selected.includes(r.id)}
                            className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
                            onChange={() =>
                              setSelected((s) =>
                                s.includes(r.id) ? s.filter((i) => i !== r.id) : [...s, r.id],
                              )
                            }
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5 [overflow-wrap:anywhere]">
                        <button
                          type="button"
                          className="flex w-full cursor-pointer items-center gap-2 text-left"
                          aria-expanded={expanded === r.id}
                          onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                        >
                          <ChevronDown
                            size={14}
                            className={cx(
                              "shrink-0 text-ink-muted transition-transform",
                              expanded !== r.id && "-rotate-90",
                            )}
                          />
                          <span className="min-w-0">
                            <span className="block font-medium text-ink">{r.name}</span>
                            <span className="block text-[11px] text-ink-muted">
                              {r.source} {r.channel}
                            </span>
                            {r.automatic != null && (
                              <span className="text-[11px] text-accent-text">
                                {t(r.automatic ? "autoOn" : "autoOff")}
                              </span>
                            )}
                            {r.security && (
                              <span className="flex items-center gap-1 text-[11px] text-danger">
                                <ShieldAlert size={12} />
                                {t("securityFix")}
                              </span>
                            )}
                          </span>
                        </button>
                      </td>
                      <td className="px-3 font-mono text-xs text-ink-secondary tabular-nums [overflow-wrap:anywhere]">
                        {r.current}
                        {r.isDefault && (
                          <span className="block font-sans text-[11px] text-accent-text">
                            {t("defaultNode")}
                          </span>
                        )}
                      </td>
                      <td className="px-3">
                        <div className="font-mono text-xs font-medium text-ok tabular-nums [overflow-wrap:anywhere]">
                          {r.target || "—"}
                        </div>
                        {!r.targetInstalled && r.change && (
                          <span title={r.single ? t("riskyChangeHint") : undefined} className="mt-1 inline-block">
                            <Badge tone={r.single ? "amber" : "violet"}>
                              {formatChange(r.change)}
                            </Badge>
                          </span>
                        )}
                      </td>
                      <td className="px-3 text-right">
                        {r.command && !r.targetInstalled ? (
                          <Button
                            variant="subtle"
                            className="h-7 w-32 whitespace-nowrap !px-2 !py-0 text-xs"
                            disabled={busy}
                            busy={busyIds.has(r.id)}
                            onClick={() => setPlan([r])}
                          >
                            {r.single ? t("updateManually") : t("updateAction")}
                          </Button>
                        ) : (
                          (() => {
                            const st = status(r);
                            const badgeTone =
                              st === "checkFailed"
                                ? "rose"
                                : st === "upToDate" ||
                                    st === "alreadyInstalled" ||
                                    st === "secureInstalled"
                                  ? "green"
                                  : st === "hasUpdate"
                                    ? "amber"
                                    : "default";
                            const shortLabel =
                              st === "alreadyInstalled"
                                ? t("installedShort")
                                : st === "secureInstalled"
                                  ? t("secureInstalledShort")
                                  : st === "hasUpdate"
                                    ? t("trackUpdate")
                                    : t(st);
                            const fullLabel = st === "hasUpdate" ? t("trackUpdate") : t(st);
                            return (
                              <button
                                type="button"
                                title={fullLabel}
                                aria-label={fullLabel}
                                aria-expanded={expanded === r.id}
                                onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                                className="inline-flex cursor-pointer"
                              >
                                <Badge tone={badgeTone} className="h-7 w-32 justify-center !py-0">
                                  {shortLabel}
                                </Badge>
                              </button>
                            );
                          })()
                        )}
                      </td>
                    </tr>
                    {expanded === r.id && (
                      <tr className="bg-canvas/70">
                        <td colSpan={5} className="px-6 py-3.5 text-xs leading-5 text-ink-secondary">
                          <div className="space-y-2 whitespace-pre-line [overflow-wrap:anywhere]">
                            <p className="max-h-40 overflow-auto">{r.note}</p>
                            {r.targetInstalled && <p>{t("oldNodeNote", r.current, r.target)}</p>}
                            {r.target && !r.security && (
                              <p className="text-ink-muted">{t("securityStatusUnknown")}</p>
                            )}
                            {r.advisory && (
                              <p>
                                {t("officialAdvisory")}{" "}
                                <code className="select-text font-mono text-ink">{r.advisory}</code>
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
        <details className="text-xs leading-5 text-ink-muted">
          <summary className="cursor-pointer font-medium hover:text-ink-secondary">
            {t("actionsHelp")}
          </summary>
          <p className="mt-1">{t("actionsExplanation")}</p>
          <p>{t("infoExplanation")}</p>
        </details>
      )}
    </div>
  );
}
