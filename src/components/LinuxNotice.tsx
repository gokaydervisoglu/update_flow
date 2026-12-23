import { t } from "../i18n";
import { useCopyFeedback } from "./ManualCommandButton";
import { useStore } from "../store";
import { Button, Card } from "./ui";

function Diagnostic({ command }: { command: string }) {
  const { copy, copied } = useCopyFeedback();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2.5">
      <code className="select-text break-all rounded-control border border-edge bg-canvas px-2.5 py-1 font-mono text-xs text-ink">
        {command}
      </code>
      <Button variant="subtle" className="!px-2.5 !py-1 text-xs" onClick={() => copy(command)}>
        {copied ? t("copied") : t("copyDiagnosticCommand")}
      </Button>
    </div>
  );
}

export function LinuxNotice({ aptDetails = false }: { aptDetails?: boolean }) {
  const {
    skipError,
    refreshSkipped,
    linuxHealth,
    healthError,
    linuxResult,
    remainingApt,
    aptSec,
    aptError,
    aptLoading,
    apt,
  } = useStore();
  const left =
    aptDetails && !aptError && !aptLoading
      ? (apt?.filter((p) => remainingApt?.includes(p.name)) ?? [])
      : [];
  const mismatch =
    aptDetails &&
    !aptError &&
    !aptLoading &&
    apt != null &&
    (aptSec?.security ?? 0) > apt.filter((p) => p.security).length;
  const security = left.filter((p) => p.security).length;
  if (
    !skipError &&
    !linuxResult &&
    !healthError &&
    !linuxHealth?.auditPending &&
    !linuxHealth?.sessionActive &&
    !linuxHealth?.rebootRequired &&
    !mismatch &&
    !left.length
  )
    return null;
  return (
    <Card className="space-y-2 border-warn-border border-l-2 border-l-warn bg-warn-bg p-4 text-[13px] text-ink-secondary">
      {skipError && (
        <div>
          {t("couldNotVerifyTheSkipList")} {skipError}{" "}
          <Button variant="subtle" className="!px-2.5 !py-1 text-xs" onClick={() => void refreshSkipped()}>
            {t("reloadList")}
          </Button>
        </div>
      )}
      {linuxHealth?.sessionActive && <p>{t("anEarlierUpdateIsStillRunning")}</p>}
      {linuxResult && <p role="status" className="text-ink">{linuxResult}</p>}
      {healthError && <p>{t("systemCheckFailedRescanThePackages")}</p>}
      {linuxHealth?.auditPending && !linuxHealth.sessionActive && (
        <div>
          <p className="font-semibold text-warn-text">{t("thePackageDatabaseNeedsAttention")}</p>
          <p className="mt-1">
            {t("reviewTheReadonlyCheckBelowIf")}{" "}
            <code className="select-text rounded-badge bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-ink">
              sudo dpkg --configure -a
            </code>{" "}
            {t("inATerminalNoAutomaticRepair")}
          </p>
          <Diagnostic command="dpkg --audit" />
        </div>
      )}
      {linuxHealth?.rebootRequired && (
        <p className="font-medium text-warn-text">{t("aRestartIsRequiredSaveYour")}</p>
      )}
      {mismatch && !left.length && (
        <div>
          <p>{t("theSecurityCountExceedsTheVisible")}</p>
          <Diagnostic command="apt-get --simulate --no-remove --no-install-recommends --with-new-pkgs upgrade" />
        </div>
      )}
      {left.length > 0 && (
        <div>
          <p className="font-semibold text-warn-text">
            {t("remainingPackages")}
            {left.length})
          </p>
          <p className="mt-0.5 break-words font-mono text-xs text-ink">{left.map((p) => p.name).join(", ")}</p>
          {security > 0 && (
            <p className="mt-1 text-danger">{t("securityUpdatesStillPending", security)}</p>
          )}
          <p className="mt-1">{t("dependenciesHeldPackagesOrPhasedReleases")}</p>
          <Diagnostic command="apt-get --simulate --no-remove --no-install-recommends --with-new-pkgs upgrade" />
        </div>
      )}
    </Card>
  );
}
