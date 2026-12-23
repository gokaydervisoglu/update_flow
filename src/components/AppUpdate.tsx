import { useEffect, useState } from "react";
import { ArrowUpCircle, Loader2, RefreshCw } from "lucide-react";
import { t } from "../i18n";
import { api } from "../lib/api";

type Status =
  | "checking"
  | "ready"
  | "current"
  | "installing"
  | "failed"
  | "apt"
  | "unsupported"
  | "elevated";

export function AppUpdate({ busy }: { busy: boolean }) {
  const [status, setStatus] = useState<Status>("checking");
  const [version, setVersion] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<"updateFailed" | "updateBusy" | "updateChanged">(
    "updateFailed",
  );

  useEffect(() => {
    let active = true;
    setStatus("checking");
    api
      .checkUpdate()
      .then((next) => {
        if (!active) return;
        setVersion(next ?? "");
        setStatus(next ? "ready" : "current");
      })
      .catch((reason) => {
        if (!active) return;
        if (reason === "apt" || reason === "unsupported" || reason === "elevated") {
          setStatus(reason);
        } else {
          setError("updateFailed");
          setStatus("failed");
        }
      });
    return () => {
      active = false;
    };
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

  if (status === "unsupported" || status === "apt") return null;

  return (
    <div className="flex items-center gap-1.5" aria-live="polite">
      {status === "checking" && (
        <button
          type="button"
          disabled
          aria-label={t("checkingAppUpdate")}
          title={t("checkingAppUpdate")}
          className="inline-flex h-6 w-6 items-center justify-center rounded-control text-ink-muted"
        >
          <RefreshCw size={12} className="animate-spin" />
        </button>
      )}

      {status === "ready" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void install()}
          aria-label={t("installAppUpdate")}
          title={busy ? t("updateBusy") : t("appUpdateAvailable", version)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-badge border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          <ArrowUpCircle size={12} className="shrink-0" />
          <span>v{version}</span>
        </button>
      )}

      {status === "installing" && (
        <span
          title={t("installingAppUpdate")}
          className="inline-flex items-center gap-1 rounded-badge border border-accent-border bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent-text"
        >
          <Loader2 size={12} className="animate-spin" />
          <span>v{version}</span>
        </span>
      )}

      {(status === "current" || status === "failed") && (
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          aria-label={t("checkAppUpdate")}
          title={
            status === "failed"
              ? t(error)
              : attempt > 0
                ? t("appCurrent")
                : t("checkAppUpdate")
          }
          className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-control transition-colors ${
            status === "failed"
              ? "text-amber-400 hover:bg-amber-500/15"
              : "text-ink-muted hover:bg-surface-2 hover:text-ink"
          }`}
        >
          <RefreshCw size={12} />
        </button>
      )}

      {status === "elevated" && (
        <span title={t("appUpdateElevated")} className="text-[10px] font-semibold text-amber-300">
          !
        </span>
      )}
    </div>
  );
}
