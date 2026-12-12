import { t } from "../i18n";
import { useState } from "react";
import { Download, Stethoscope } from "lucide-react";
import { useStore } from "../store";
import { api } from "../lib/api";
import type { CheckStatus, DiagnosticReport, Snapshot } from "../types";
import { Button, Card } from "./ui";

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
      <h1 className="text-lg font-semibold text-white">{t("diagnostics")}</h1>
      <p className="text-sm text-slate-400">{t("checkRecentScansAndLocalUpdate")}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={s.upgrading || busy} onClick={() => run(false)}>
          <Stethoscope size={15} />
          {t("runDiagnostics")}
        </Button>
        <Button variant="ghost" disabled={!report || busy} onClick={() => run(true)}>
          <Download size={15} />
          {t("saveAsJson")}
        </Button>
      </div>
      {report && (
        <Card className="divide-y divide-slate-800 px-4">
          <p className="py-3 text-xs text-slate-400">
            UpdateFlow {s.appVersion} · {s.platform} ·{" "}
            {new Date(report.timestamp * 1000).toLocaleString(
              document.documentElement.lang || undefined,
            )}
          </p>
          {rows.map(
            ([name, state]) =>
              state && (
                <div key={name} className="flex justify-between py-3 text-sm">
                  <span>{name}</span>
                  <span className={state === "ok" ? "text-emerald-400" : "text-amber-300"}>
                    {labels[state]}
                  </span>
                </div>
              ),
          )}
        </Card>
      )}
      {linux && report?.worker === "missing" && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          {t("workerMissing")}
        </p>
      )}
      {linux && report && report.worker !== "missing" && (
        <p className="text-sm text-slate-400">{t("snapIsOptionalIfTheHelper")}</p>
      )}
      <p className="text-xs text-slate-400">{t("theJsonFileContainsTheVersion")}</p>
      <p role="status" className="text-sm text-indigo-300">
        {busy ? t("working") : message}
      </p>
    </div>
  );
}
