import { t } from "../i18n";
import { Ban, RotateCcw, X } from "lucide-react";
import { useStore } from "../store";
import { useEscape } from "../lib/useEscape";
import { Badge, Button } from "./ui";

/** Kalıcı atlama listesini gösteren ve geri getirme sağlayan modal. */
export function SkipModal({ onClose }: { onClose: () => void }) {
  const { platform, skipped, unskipPackage, unskipAll } = useStore();
  // D5.6: Esc kapatır. Bileşen yalnız açıkken mount edilir.
  useEscape(true, onClose);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="skip-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Ban size={18} className="text-amber-400" />
            <h2 id="skip-modal-title" className="text-base font-semibold text-white">
              {t("skippedPackages")}
            </h2>
            {skipped.length > 0 && <Badge tone="amber">{skipped.length}</Badge>}
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 transition-colors hover:text-slate-300"
          >
            <X size={18} />
          </button>
        </div>

        {/* İçerik */}
        <div className="max-h-96 overflow-y-auto p-4">
          {platform === "linux" && (
            <p className="mb-3 text-xs text-amber-200">
              {t("updateflowHidesSkippedPackagesAptDependencies")}
            </p>
          )}
          {skipped.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{t("noSkippedPackages")}</p>
          ) : (
            <ul className="space-y-2">
              {skipped.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-800/40 p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          entry.reason === "auto-failed"
                            ? "h-2 w-2 shrink-0 rounded-full bg-rose-500"
                            : "h-2 w-2 shrink-0 rounded-full bg-amber-400"
                        }
                      />
                      <p className="truncate text-sm font-medium text-slate-200">{entry.name}</p>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 pl-4">
                      <span className="truncate text-xs text-slate-500">{entry.id}</span>
                      <Badge tone={entry.reason === "auto-failed" ? "rose" : "amber"}>
                        {entry.reason === "auto-failed" ? t("autoSkip") : t("manualSkip")}
                      </Badge>
                      {entry.skippedVersion && (
                        <Badge tone="default">
                          {t("skippedVersionBadge", entry.skippedVersion)}
                        </Badge>
                      )}
                      {typeof entry.snoozeUntil === "number" && (
                        <Badge tone="default">
                          {t(
                            "snoozedUntilBadge",
                            new Date(entry.snoozeUntil * 1000).toLocaleDateString(),
                          )}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="subtle"
                    className="!px-3 !py-1.5 text-xs"
                    onClick={() => void unskipPackage(entry.id)}
                  >
                    <RotateCcw size={12} /> {t("restore")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Alt bar */}
        {skipped.length > 0 && (
          <div className="flex justify-end border-t border-slate-800 px-5 py-3">
            <Button variant="ghost" onClick={() => void unskipAll()}>
              <RotateCcw size={14} /> {t("restoreAll")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
