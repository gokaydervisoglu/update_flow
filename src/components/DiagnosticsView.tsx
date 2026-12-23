import { t } from "../i18n";
import { useState } from "react";
import { Download, Stethoscope } from "lucide-react";
import { useStore } from "../store";
import { api } from "../lib/api";
import type { CheckStatus, DiagnosticReport, Snapshot } from "../types";
import { Badge, Button, Card, PageHeader } from "./ui";

function scan(rows: unknown[] | null, busy: boolean, error: string | null): CheckStatus {
  return busy ? "busy" : error ? "failed" : rows === null ? "unknown" : "ok";
}

export function DiagnosticsView() {
  const labels = {
    ok: t("passed"),
    failed: t("needsAttention"),
    unknown: t("unknown"),
    busy: t("inProgress"),
    missing: t("notFound"),
  };
  const s = useStore();
  const linux = s.platform === "linux";
  const [report, setReport] = useState<DiagnosticReport>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(save: boolean) {
    setBusy(true);
    setMessage("");
    try {
      if (save && report) {
        const name = await api.exportDiagnostics(report);
        setMessage(t("savedToDownloads") + name);
      } else {
        setReport(undefined);
        const snapshot: Snapshot = {
          packages: linux
            ? scan(s.apt, s.aptLoading, s.aptError)
            : scan(s.winget, s.wingetLoading, s.wingetError),
          secondary: linux
            ? scan(s.snap, s.snapLoading, s.snapError)
            : scan(s.wu, s.wuLoading, s.wuError),
          system: linux
            ? s.healthError || s.linuxHealth?.auditPending
              ? "failed"
              : !s.linuxHealth
                ? "unknown"
                : s.linuxHealth.sessionActive
                  ? "busy"
                  : "ok"
            : s.sys
              ? "ok"
              : "unknown",
          preferences: s.skipError ? "failed" : s.skipReady ? "ok" : "unknown",
        };
        setReport(await api.diagnostics(snapshot));
      }
    } catch (error) {
      setMessage(typeof error === "string" ? error : t("couldNotCompleteDiagnostics"));
    } finally {
      setBusy(false);
    }
  }
  const rows: [string, CheckStatus | undefined][] = report
    ? [
        [linux ? t("aptScan") : t("wingetScan"), report.snapshot.packages],
        [linux ? t("snapScan") : "Windows Update", report.snapshot.secondary],
        [linux ? t("packageDatabaseAndSession") : t("systemInformation"), report.snapshot.system],
        [t("skipList"), report.snapshot.preferences],
        [t("snapBinary"), report.snap],
        [t("authorizationHelper"), report.helper],
        [t("updateWorker"), report.worker],
        ["systemd", report.systemd],
        [t("wingetAccess"), report.winget],
      ]
    : [];
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("diagnostics")}
        subtitle={t("checkRecentScansAndLocalUpdate")}
        actions={
          <>
            <Button variant="ghost" disabled={!report || busy} onClick={() => run(true)}>
              <Download size={14} />
              {t("saveAsJson")}
            </Button>
            <Button disabled={s.upgrading || busy} onClick={() => run(false)}>
              <Stethoscope size={14} />
              {t("runDiagnostics")}
            </Button>
          </>
        }
      />

      {report && (
        <Card className="divide-y divide-edge">
          <p className="px-4 py-2.5 font-mono text-[11px] text-ink-muted tabular-nums">
            UpdateFlow {s.appVersion} · {s.platform} ·{" "}
            {new Date(report.timestamp * 1000).toLocaleString(
              document.documentElement.lang || undefined,
            )}
          </p>
          {rows.map(
            ([name, state]) =>
              state && (
                <div key={name} className="flex items-center justify-between px-4 py-3 text-[13px]">
                  <span className="text-ink">{name}</span>
                  <Badge
                    tone={state === "ok" ? "green" : state === "failed" ? "rose" : "amber"}
                    className="h-6 w-28 justify-center !py-0"
                  >
                    {labels[state]}
                  </Badge>
                </div>
              ),
          )}
        </Card>
      )}
      {linux && report?.worker === "missing" && (
        <p className="rounded-card border border-warn-border border-l-2 border-l-warn bg-warn-bg p-3.5 text-xs text-warn-text">
          {t("workerMissing")}
        </p>
      )}
      {linux && report && report.worker !== "missing" && (
        <p className="text-xs text-ink-secondary">{t("snapIsOptionalIfTheHelper")}</p>
      )}
      <p className="text-xs text-ink-muted">{t("theJsonFileContainsTheVersion")}</p>
      <p role="status" className="text-xs font-medium text-accent-text">
        {busy ? t("working") : message}
      </p>
    </div>
  );
}
