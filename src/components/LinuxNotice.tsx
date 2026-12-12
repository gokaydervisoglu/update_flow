import { t } from "../i18n";
import { useCopyFeedback } from "./ManualCommandButton";
import { useStore } from "../store";
import { Button, Card } from "./ui";

function Diagnostic({ command }: { command: string }) {
  const { copy, copied } = useCopyFeedback();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <code className="select-text break-all text-xs text-slate-200">{command}</code>
      <Button variant="subtle" className="!px-2 !py-1 text-xs" onClick={() => copy(command)}>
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
    <Card className="space-y-2 border-amber-500/25 p-4 text-sm text-slate-300">
      {skipError && (
        <div>
          {t("couldNotVerifyTheSkipList")} {skipError}{" "}
          <Button variant="subtle" onClick={() => void refreshSkipped()}>
            {t("reloadList")}
          </Button>
        </div>
      )}
      {linuxHealth?.sessionActive && <p>{t("anEarlierUpdateIsStillRunning")}</p>}
      {linuxResult && <p role="status">{linuxResult}</p>}
      {healthError && <p>{t("systemCheckFailedRescanThePackages")}</p>}
      {linuxHealth?.auditPending && !linuxHealth.sessionActive && (
        <div>
          <p className="font-medium text-amber-300">{t("thePackageDatabaseNeedsAttention")}</p>
          <p>
            {t("reviewTheReadonlyCheckBelowIf")}{" "}
            <code className="select-text">sudo dpkg --configure -a</code>{" "}
            {t("inATerminalNoAutomaticRepair")}
          </p>
          <Diagnostic command="dpkg --audit" />
        </div>
      )}
      {linuxHealth?.rebootRequired && (
        <p className="text-amber-300">{t("aRestartIsRequiredSaveYour")}</p>
      )}
      {mismatch && !left.length && (
        <div>
          <p>{t("theSecurityCountExceedsTheVisible")}</p>
          <Diagnostic command="apt-get --simulate --no-remove --no-install-recommends --with-new-pkgs upgrade" />
        </div>
      )}
      {left.length > 0 && (
        <div>
          <p className="font-medium text-amber-300">
            {t("remainingPackages")}
            {left.length})
          </p>
          <p className="break-words">{left.map((p) => p.name).join(", ")}</p>
          {security > 0 && (
            <p className="text-rose-300">{t("securityUpdatesStillPending", security)}</p>
          )}
          <p>{t("dependenciesHeldPackagesOrPhasedReleases")}</p>
          <Diagnostic command="apt-get --simulate --no-remove --no-install-recommends --with-new-pkgs upgrade" />
        </div>
      )}
    </Card>
  );
}
