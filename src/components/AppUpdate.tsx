import { useEffect, useState } from "react";
import { t } from "../i18n";
import { api } from "../lib/api";

type Status = "checking" | "ready" | "current" | "installing" | "failed" | "apt" | "unsupported" | "elevated";

export function AppUpdate({ busy }: { busy: boolean }) {
  const [status, setStatus] = useState<Status>("checking");
  const [version, setVersion] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<"updateFailed" | "updateBusy" | "updateChanged">("updateFailed");

  useEffect(() => {
    let active = true;
    setStatus("checking");
    api.checkUpdate().then((next) => {
      if (!active) return;
      setVersion(next ?? "");
      setStatus(next ? "ready" : "current");
    }).catch((reason) => {
      if (!active) return;
      if (reason === "apt" || reason === "unsupported" || reason === "elevated") {
        setStatus(reason);
      } else {
        setError("updateFailed");
        setStatus("failed");
      }
    });
    return () => { active = false; };
  }, [attempt]);

  async function install() {
    if (busy || status !== "ready") return;
    setStatus("installing");
    try {
      await api.installUpdate(version);
    } catch (reason) {
      if (reason === "busy") setError("updateBusy");
      else if (reason === "changed") setError("updateChanged");
      else setError("updateFailed");
      setStatus("failed");
    }
  }

  if (status === "unsupported") return null;
  const button = "w-full rounded-lg border border-slate-700 px-2 py-2 text-slate-200 hover:bg-slate-800 disabled:opacity-50";
  return (
    <div className="mt-2 space-y-2 px-1 text-xs text-slate-400" aria-live="polite">
      {status === "apt" && <p>{t("appUpdateApt")}</p>}
      {status === "elevated" && <p>{t("appUpdateElevated")}</p>}
      {status === "checking" && <p>{t("checkingAppUpdate")}</p>}
      {status === "ready" && <>
        <p className="text-emerald-300">{t("appUpdateAvailable", version)}</p>
        {busy && <p>{t("updateBusy")}</p>}
        <button className={button} disabled={busy} onClick={install}>{t("installAppUpdate")}</button>
      </>}
      {status === "installing" && <p>{t("installingAppUpdate")}</p>}
      {status === "current" && attempt > 0 && <p>{t("appCurrent")}</p>}
      {status === "failed" && <p className="text-amber-300">{t(error)}</p>}
      {(status === "current" || status === "failed") && (
        <button className={button} onClick={() => setAttempt((n) => n + 1)}>{t("checkAppUpdate")}</button>
      )}
    </div>
  );
}
