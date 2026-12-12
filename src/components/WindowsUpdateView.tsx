import { t } from "../i18n";
import { useState } from "react";
import { MonitorCog, RefreshCw, ExternalLink, CheckCircle2, AlertTriangle } from "lucide-react";
import { api } from "../lib/api";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { ManualCommandButton } from "./ManualCommandButton";

export function WindowsUpdateView() {
  const { wu, wuLoading, wuError, refreshWindowsUpdates } = useStore();
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  const openSettings = async () => {
    setInstalling(true);
    setInstallMsg(null);
    try {
      await api.openWindowsUpdateSettings();
      setInstallMsg(t("manageInstallationAndRestartOptionsIn"));
    } catch (e) {
      setInstallMsg(t("couldNotOpenSettings0", e instanceof Error ? e.message : e));
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Windows Update</h1>
          <p className="text-sm text-slate-400">{t("pendingSystemUpdatesFromTheMicrosoft")}</p>
        </div>
        <div className="flex items-center gap-2">
          <ManualCommandButton source="windows-update" selection={[]} />
          <Button variant="ghost" busy={wuLoading} onClick={() => refreshWindowsUpdates()}>
            <RefreshCw size={15} /> {t("scan")}
          </Button>
          <Button busy={installing} onClick={openSettings}>
            <ExternalLink size={15} /> {t("openWindowsUpdate")}
          </Button>
        </div>
      </div>

      {installMsg && (
        <Card className="border-indigo-500/30 p-4 text-sm text-indigo-200">{installMsg}</Card>
      )}

      {wuError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">{t("windowsUpdateScanFailed")}</p>
              <p className="mt-1 text-rose-300/80">{wuError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {wuLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title={t("checkingWindowsUpdate")}
            description={t("contactingMicrosoftUpdateThisMayTake")}
          />
        ) : wu === null ? (
          <EmptyState
            icon={<MonitorCog size={22} />}
            title={t("noScanYet")}
            description={t("selectScanToCheckForWindows")}
          />
        ) : wu.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={22} />}
            title={t("windowsIsUpToDate")}
            description={t("noPendingSystemUpdatesFound")}
          />
        ) : (
          <ul className="divide-y divide-slate-800/60">
            {wu.map((u, i) => (
              <li key={`${u.kb}-${i}`} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-200">{u.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {u.kb && <Badge>KB{u.kb.replace(/^KB/i, "")}</Badge>}
                    {u.severity && (
                      <Badge tone={/critical/i.test(u.severity) ? "rose" : "amber"}>
                        {u.severity}
                      </Badge>
                    )}
                    {u.mandatory && <Badge tone="violet">{t("required")}</Badge>}
                  </div>
                </div>
                {u.sizeMb > 0 && (
                  <span className="shrink-0 text-xs text-slate-500">
                    {u.sizeMb >= 1024
                      ? `${(u.sizeMb / 1024).toFixed(1)} GB`
                      : `${u.sizeMb.toFixed(1)} MB`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
