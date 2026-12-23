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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="skip-modal-title"
        className="w-full max-w-lg rounded-card border border-edge-strong bg-surface-2 shadow-2xl shadow-black/80"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-edge px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Ban size={16} className="text-amber-400" />
            <h2 id="skip-modal-title" className="text-sm font-semibold text-ink">
              {t("skippedPackages")}
            </h2>
            {skipped.length > 0 && <Badge tone="amber">{skipped.length}</Badge>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="cursor-pointer rounded-control p-1 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        {/* İçerik */}
        <div className="max-h-96 overflow-y-auto p-4">
          {platform === "linux" && (
            <p className="mb-3 rounded-control border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {t("updateflowHidesSkippedPackagesAptDependencies")}
            </p>
          )}
          {skipped.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-ink-muted">{t("noSkippedPackages")}</p>
          ) : (
            <ul className="divide-y divide-edge rounded-card border border-edge bg-surface">
              {skipped.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          entry.reason === "auto-failed"
                            ? "h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500"
                            : "h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                        }
                      />
                      <p className="truncate text-[13px] font-medium text-ink">{entry.name}</p>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-3.5">
                      <span className="truncate font-mono text-[11px] text-ink-muted">
                        {entry.id}
                      </span>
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
                    className="!px-2.5 !py-1 text-xs"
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
          <div className="flex justify-end border-t border-edge px-5 py-3">
            <Button variant="ghost" onClick={() => void unskipAll()}>
              <RotateCcw size={13} /> {t("restoreAll")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
