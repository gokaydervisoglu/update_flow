import { t } from "../i18n";
import { useState } from "react";
import {
  MonitorCog,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Terminal,
} from "lucide-react";
import { api } from "../lib/api";
import { useStore } from "../store";
import { ActionMenu } from "./ActionMenu";
import { Badge, Button, Card, EmptyState, PageHeader } from "./ui";
import { ManualCommandPanel } from "./ManualCommandButton";

export function WindowsUpdateView() {
  const { wu, wuLoading, wuError, refreshWindowsUpdates } = useStore();
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [showCommand, setShowCommand] = useState(false);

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
      <PageHeader
        title="Windows Update"
        subtitle={t("pendingSystemUpdatesFromTheMicrosoft")}
        actions={
          <>
            <Button variant="ghost" busy={wuLoading} onClick={() => refreshWindowsUpdates()}>
              <RefreshCw size={14} /> {t("scan")}
            </Button>
            <Button busy={installing} onClick={openSettings}>
              <ExternalLink size={14} /> {t("openWindowsUpdate")}
            </Button>
            <ActionMenu
              label={t("moreActions")}
              size="md"
              items={[
                {
                  id: "toggle-command",
                  label: showCommand ? t("hideTerminalCommand") : t("showTerminalCommand"),
                  icon: <Terminal size={13} />,
                  onSelect: () => setShowCommand((v) => !v),
                },
              ]}
            />
          </>
        }
      />

      {showCommand && (
        <ManualCommandPanel
          source="windows-update"
          selection={[]}
          onClose={() => setShowCommand(false)}
        />
      )}

      {installMsg && (
        <Card className="border-accent-border bg-accent-soft p-3.5 text-xs text-accent-text">
          {installMsg}
        </Card>
      )}

      {wuError && (
        <Card className="border-danger-border border-l-2 border-l-danger bg-danger-bg p-4">
          <div className="flex items-start gap-3 text-[13px] text-danger-text">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="font-semibold">{t("windowsUpdateScanFailed")}</p>
              <p className="mt-1 text-xs text-danger-text/85">{wuError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {wuLoading ? (
          <EmptyState
            icon={<RefreshCw size={20} className="animate-spin" />}
            title={t("checkingWindowsUpdate")}
            description={t("contactingMicrosoftUpdateThisMayTake")}
          />
        ) : wu === null ? (
          <EmptyState
            icon={<MonitorCog size={20} />}
            title={t("noScanYet")}
            description={t("selectScanToCheckForWindows")}
          />
        ) : wu.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={20} />}
            title={t("windowsIsUpToDate")}
            description={t("noPendingSystemUpdatesFound")}
          />
        ) : (
          <ul className="divide-y divide-edge">
            {wu.map((u, i) => (
              <li
                key={`${u.kb}-${i}`}
                className="flex items-start justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-surface-hover"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-ink">{u.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                  <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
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
