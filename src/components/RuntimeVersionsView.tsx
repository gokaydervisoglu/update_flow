import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  FolderSearch,
  Layers,
  RotateCcw,
  X,
} from "lucide-react";
import { t } from "../i18n";
import { api } from "../lib/api";
import type {
  DeveloperItem,
  EolStatus,
  InstalledVersion,
  RuntimeGroup,
  VersionsReport,
} from "../types";
import { Badge, Button, Card, EmptyState, cx } from "./ui";

const PROJECTS_PER_PAGE = 5;

function eolLabel(status: EolStatus): string {
  switch (status) {
    case "supported":
      return t("eolSupported");
    case "maintenance":
      return t("eolMaintenance");
    case "eol":
      return t("eolEnded");
    default:
      return t("eolUnknown");
  }
}

export function RuntimeVersionsView({
  busy: parentBusy,
  nodeMajorReleases = [],
  onReviewMajor,
  onSwitched,
}: {
  busy: boolean;
  nodeMajorReleases?: DeveloperItem[];
  onReviewMajor?: (item: DeveloperItem) => void;
  onSwitched?: () => void;
}) {
  const [includeProjects, setIncludeProjects] = useState(false);
  const [report, setReport] = useState<VersionsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, setPending] = useState<{ group: RuntimeGroup; version: InstalledVersion } | null>(
    null,
  );
  const [switching, setSwitching] = useState(false);
  const [majorId, setMajorId] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [openDetails, setOpenDetails] = useState<Record<string, boolean>>({});
  const [openProjects, setOpenProjects] = useState<Record<string, boolean>>({});
  const [projectPages, setProjectPages] = useState<Record<string, number>>({});
  const [pathBusy, setPathBusy] = useState(false);

  const load = useCallback(async (withProjects: boolean) => {
    setLoading(true);
    setError(null);
    setPending(null);
    try {
      const data = await api.developerVersionsScan(withProjects);
      setReport(data);
      setOpenGroups((prev) => {
        if (Object.keys(prev).length > 0 || data.runtimes.length === 0) return prev;
        const first = data.runtimes[0];
        return { [`${first.runtime}-${first.manager}`]: true };
      });
    } catch (e) {
      setError(typeof e === "string" ? e : t("versionCheckFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(includeProjects);
  }, [includeProjects, load]);

  const confirmSwitch = async () => {
    if (!pending) return;
    setSwitching(true);
    setError(null);
    setFeedback(null);
    try {
      const msg = await api.developerVersionSwitch(pending.version.id);
      setFeedback(msg);
      setPending(null);
      await load(includeProjects);
      onSwitched?.();
    } catch (e) {
      setError(typeof e === "string" ? e : t("versionCheckFailed"));
    } finally {
      setSwitching(false);
    }
  };

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleProjects = (key: string) => {
    setOpenProjects((prev) => ({ ...prev, [key]: !(prev[key] ?? true) }));
  };

  const handlePickFolder = async () => {
    setPathBusy(true);
    setError(null);
    try {
      const updated = await api.developerProjectPathsPick();
      if (updated) {
        await load(true);
      }
    } catch (e) {
      setError(typeof e === "string" ? e : t("versionCheckFailed"));
    } finally {
      setPathBusy(false);
    }
  };

  const handleRemovePath = async (target: string) => {
    setPathBusy(true);
    setError(null);
    try {
      await api.developerProjectPathsRemove(target);
      await load(includeProjects);
    } catch (e) {
      setError(typeof e === "string" ? e : t("versionCheckFailed"));
    } finally {
      setPathBusy(false);
    }
  };

  const disabled = parentBusy || loading || switching || pathBusy;

  return (
    <div className="space-y-3">
      <Card className="divide-y divide-edge">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">{t("smartVersionsTitle")}</h2>
            <p className="text-xs text-ink-secondary">{t("smartVersionsDesc")}</p>
          </div>
          <label
            title={t("scanProjectsHint")}
            className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary"
          >
            <input
              type="checkbox"
              checked={includeProjects}
              disabled={disabled}
              onChange={(e) => setIncludeProjects(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
            />
            <FolderSearch size={14} className="text-accent-text" />
            <span>{t("scanProjectsToggle")}</span>
          </label>
        </div>

        {includeProjects && (
          <div className="space-y-2.5 bg-canvas/50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-ink-secondary">
                {(report?.projectPaths?.length ?? 0) === 0
                  ? t("noProjectPathsYet")
                  : t("scanProjectsHint")}
              </p>
              <Button
                variant="ghost"
                className="!px-2.5 !py-1 text-xs"
                disabled={disabled}
                onClick={() => void handlePickFolder()}
              >
                <FolderPlus size={13} /> {t("pickProjectFolder")}
              </Button>
            </div>
            {(report?.projectPaths?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {report?.projectPaths.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1.5 rounded-control border border-edge-strong bg-surface-2 px-2.5 py-1 text-xs text-ink"
                  >
                    <code className="max-w-xs truncate font-mono text-[11px]">{p}</code>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`${t("removeProjectPath")} ${p}`}
                      onClick={() => void handleRemovePath(p)}
                      className="cursor-pointer text-ink-muted hover:text-danger disabled:opacity-50"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {feedback && (
        <Card className="border-ok-border border-l-2 border-l-ok bg-ok-bg p-3 text-xs text-ok">
          {feedback}
        </Card>
      )}
      {error && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-3 text-xs text-danger-text">
          {error}
        </Card>
      )}
      {report?.errors.map((err, i) => (
        <Card key={i} className="border-warn-border border-l-2 border-l-warn bg-warn-bg p-3 text-xs text-warn-text">
          {err}
        </Card>
      ))}

      {pending && (
        <Card className="space-y-3 border-accent-border bg-surface-2 p-4 text-[13px] text-ink">
          <h3 className="font-semibold text-ink">
            {t("confirmSwitchTitle")} — {pending.group.runtime} ({pending.group.manager})
          </h3>
          <p className="font-mono text-xs text-ink-secondary">
            {pending.group.activeVersion ?? "—"} →{" "}
            <span className="text-ok">{pending.version.label}</span>
          </p>
          {pending.version.compatibilityWarnings.length > 0 && (
            <div className="space-y-1 rounded-control border border-warn-border bg-warn-bg p-3 text-xs text-warn-text">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangle size={13} /> {t("compatibilityWarnings")}
              </div>
              <ul className="list-disc pl-4">
                {pending.version.compatibilityWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {pending.version.command && (
            <code className="block rounded-control border border-edge bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink">
              {pending.version.command}
            </code>
          )}
          <div className="flex gap-2">
            <Button disabled={disabled} onClick={() => void confirmSwitch()}>
              {pending.version.isRollback ? t("rollbackVersion") : t("confirmSwitchApply")}
            </Button>
            <Button variant="ghost" disabled={switching} onClick={() => setPending(null)}>
              {t("cancel")}
            </Button>
          </div>
        </Card>
      )}

      {loading && !report ? (
        <Card className="p-5 text-[13px] text-ink-secondary">{t("scanning")}</Card>
      ) : !report || report.runtimes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers size={20} />}
            title={t("noVerifiedRuntimes")}
            description={t("smartVersionsDesc")}
          />
        </Card>
      ) : (
        report.runtimes.map((group) => {
          const groupKey = `${group.runtime}-${group.manager}`;
          const isOpen = !!openGroups[groupKey];
          const rollbackTarget = group.versions.find((v) => v.isRollback && v.canSwitch);
          // Aktif sürümü her zaman en üstte göster
          const sortedVersions = [...group.versions].sort(
            (a, b) => Number(b.isActive) - Number(a.isActive),
          );

          return (
            <Card key={groupKey} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(groupKey)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                >
                  {isOpen ? (
                    <ChevronDown size={15} className="shrink-0 text-ink-muted" />
                  ) : (
                    <ChevronRight size={15} className="shrink-0 text-ink-muted" />
                  )}
                  <span className="text-[13px] font-semibold text-ink">{group.runtime}</span>
                  <Badge tone="default">{group.manager}</Badge>
                  <span className="font-mono text-xs text-ink-muted">
                    {t("versionCount", String(group.versions.length))}
                  </span>
                  {group.checkFailed && <Badge tone="rose">{t("checkFailed")}</Badge>}
                </button>
                <div className="flex items-center gap-2">
                  {group.activeVersion && (
                    <Badge tone="green">{t("activeVersionBadge", group.activeVersion)}</Badge>
                  )}
                  {rollbackTarget && (
                    <Button
                      variant="ghost"
                      className="!px-2.5 !py-1 text-xs"
                      disabled={disabled}
                      onClick={() => setPending({ group, version: rollbackTarget })}
                    >
                      <RotateCcw size={12} /> {t("rollbackVersion")} ({rollbackTarget.version})
                    </Button>
                  )}
                </div>
              </div>

              {isOpen && (
                <div className="divide-y divide-edge border-t border-edge">
                  {sortedVersions.map((ver) => {
                    const hasDetails =
                      ver.compatibilityWarnings.length > 0 ||
                      ver.packageDiff !== null ||
                      Boolean(ver.eolNote);
                    const detailOpen = !!openDetails[ver.id];

                    return (
                      <div
                        key={ver.id}
                        className={cx("px-4 py-2.5 text-[13px]", ver.isActive && "bg-ok-bg")}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span
                              className={cx(
                                "font-mono text-xs font-semibold tabular-nums",
                                ver.isActive ? "text-ok" : "text-ink",
                              )}
                            >
                              {ver.label}
                            </span>
                            {ver.isActive && <Badge tone="green">{t("inUseBadge")}</Badge>}
                            {ver.eolStatus === "eol" && (
                              <Badge tone="rose">{eolLabel(ver.eolStatus)}</Badge>
                            )}
                            <span className="text-xs text-ink-muted">
                              {ver.channel}
                              {ver.eolStatus !== "eol" && ` · ${eolLabel(ver.eolStatus)}`}
                              {ver.unused && ` · ${t("unusedBadge")}`}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {hasDetails && (
                              <button
                                type="button"
                                aria-expanded={detailOpen}
                                onClick={() =>
                                  setOpenDetails((prev) => ({ ...prev, [ver.id]: !prev[ver.id] }))
                                }
                                className={cx(
                                  "inline-flex cursor-pointer items-center gap-1 rounded-control border px-2 py-1 text-xs font-medium transition-colors",
                                  detailOpen
                                    ? "border-edge-strong bg-surface-2 text-ink"
                                    : ver.compatibilityWarnings.length > 0
                                      ? "border-warn-border bg-warn-bg text-warn hover:opacity-85"
                                      : "border-edge bg-transparent text-ink-secondary hover:border-edge-strong hover:text-ink",
                                )}
                              >
                                <ChevronDown
                                  size={12}
                                  className={cx(
                                    "transition-transform",
                                    !detailOpen && "-rotate-90",
                                  )}
                                />
                                <span>
                                  {ver.compatibilityWarnings.length > 0
                                    ? t("warningCount", String(ver.compatibilityWarnings.length))
                                    : t("detailsSummary")}
                                </span>
                              </button>
                            )}
                            {ver.canSwitch && (
                              <Button
                                variant="subtle"
                                className="!px-2.5 !py-1 text-xs whitespace-nowrap"
                                disabled={disabled}
                                onClick={() => setPending({ group, version: ver })}
                              >
                                {ver.isRollback ? t("rollbackVersion") : t("switchVersion")}
                              </Button>
                            )}
                          </div>
                        </div>

                        {hasDetails && detailOpen && (
                          <div className="mt-2.5 space-y-1.5 rounded-control border border-edge bg-canvas p-3 text-xs text-ink-secondary">
                            {ver.eolNote && <p className="text-ink-muted">{ver.eolNote}</p>}
                            {ver.compatibilityWarnings.length > 0 && (
                              <ul className="list-disc pl-4 text-warn">
                                {ver.compatibilityWarnings.map((w, idx) => (
                                  <li key={idx}>{w}</li>
                                ))}
                              </ul>
                            )}
                            {ver.packageDiff && (
                              <div className="space-y-1 border-t border-edge pt-1.5 font-mono text-[11px]">
                                <p className="font-sans text-[11px] font-medium text-accent-text">
                                  {t("globalPackageDiffs")}
                                </p>
                                {ver.packageDiff.onlyInActive.length > 0 && (
                                  <p>
                                    <span className="font-sans text-warn">
                                      {t("onlyInActivePkgs")}:
                                    </span>{" "}
                                    {ver.packageDiff.onlyInActive.join(", ")}
                                  </p>
                                )}
                                {ver.packageDiff.onlyInTarget.length > 0 && (
                                  <p>
                                    <span className="font-sans text-ok">
                                      {t("onlyInTargetPkgs")}:
                                    </span>{" "}
                                    {ver.packageDiff.onlyInTarget.join(", ")}
                                  </p>
                                )}
                                {ver.packageDiff.versionDiffs.length > 0 && (
                                  <p>
                                    <span className="font-sans text-accent-text">
                                      {t("differentVersionPkgs")}:
                                    </span>{" "}
                                    {ver.packageDiff.versionDiffs.join(", ")}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {group.runtime === "Node.js" &&
                    group.manager === "NVM" &&
                    nodeMajorReleases.length > 0 &&
                    onReviewMajor && (
                      <div className="flex flex-wrap items-center gap-3 bg-canvas/50 px-4 py-3 text-sm">
                        <label
                          htmlFor="node-major-install"
                          className="mr-auto text-xs font-medium text-ink-secondary"
                        >
                          {t("availableVersions")}
                        </label>
                        <div className="relative w-52 max-w-full">
                          <select
                            id="node-major-install"
                            value={majorId}
                            disabled={disabled}
                            className="w-full cursor-pointer appearance-none rounded-control border border-edge-strong bg-surface py-1.5 pl-3 pr-8 text-xs text-ink focus:border-accent-border focus:outline-none disabled:opacity-50"
                            onChange={(e) => setMajorId(e.target.value)}
                          >
                            <option value="" className="bg-surface-2 text-ink">
                              {t("chooseVersion")}
                            </option>
                            {nodeMajorReleases.map((row) => (
                              <option key={row.id} value={row.id} className="bg-surface-2 text-ink">
                                {row.target} {row.channel}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            size={13}
                            aria-hidden="true"
                            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                          />
                        </div>
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          disabled={disabled || !majorId}
                          onClick={() => {
                            const picked = nodeMajorReleases.find((r) => r.id === majorId);
                            if (picked) onReviewMajor(picked);
                          }}
                        >
                          {t("reviewInstall")}
                        </Button>
                      </div>
                    )}

                  {group.projects.length > 0 &&
                    (() => {
                      const projOpen = openProjects[groupKey] ?? true;
                      const totalPages = Math.ceil(group.projects.length / PROJECTS_PER_PAGE);
                      const currentPage = Math.min(projectPages[groupKey] ?? 1, totalPages);
                      const start = (currentPage - 1) * PROJECTS_PER_PAGE;
                      const visibleProjects = group.projects.slice(
                        start,
                        start + PROJECTS_PER_PAGE,
                      );

                      return (
                        <div className="bg-canvas/50 px-4 py-3 text-xs">
                          <button
                            type="button"
                            aria-expanded={projOpen}
                            onClick={() => toggleProjects(groupKey)}
                            className="flex w-full cursor-pointer items-center gap-1.5 text-left font-medium text-ink-secondary hover:text-ink"
                          >
                            {projOpen ? (
                              <ChevronDown size={13} className="shrink-0 text-ink-muted" />
                            ) : (
                              <ChevronRight size={13} className="shrink-0 text-ink-muted" />
                            )}
                            <span>
                              {t("projectRefsTitle")} ({group.projects.length})
                            </span>
                          </button>
                          {projOpen && (
                            <div className="mt-2 space-y-1.5">
                              {visibleProjects.map((pr, idx) => (
                                <div
                                  key={`${start + idx}-${pr.project}-${pr.file}`}
                                  className="flex flex-wrap items-center justify-between gap-2"
                                >
                                  <span className="text-ink-secondary">
                                    {pr.project} ·{" "}
                                    <code className="font-mono text-ink-muted">{pr.file}</code> (
                                    {pr.required})
                                  </span>
                                  <Badge tone={pr.matchesActive ? "green" : "amber"}>
                                    {pr.matchesActive
                                      ? t("projectMatchesActive")
                                      : t("projectMismatchesActive")}
                                  </Badge>
                                </div>
                              ))}
                              {totalPages > 1 && (
                                <div className="flex flex-wrap items-center justify-end gap-1 pt-2">
                                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                                    (page) => (
                                      <button
                                        key={page}
                                        type="button"
                                        aria-current={page === currentPage ? "page" : undefined}
                                        onClick={() =>
                                          setProjectPages((prev) => ({
                                            ...prev,
                                            [groupKey]: page,
                                          }))
                                        }
                                        className={cx(
                                          "min-w-6 cursor-pointer rounded-control border px-2 py-0.5 font-mono text-xs font-medium transition-colors",
                                          page === currentPage
                                            ? "border-accent-border bg-accent-soft text-accent-text"
                                            : "border-transparent text-ink-muted hover:bg-surface-2 hover:text-ink",
                                        )}
                                      >
                                        {page}
                                      </button>
                                    ),
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </div>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
