import { displayLine } from "../lib/activity";
import { t } from "../i18n";
import { ActivityCard } from "./ActivityCard";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, ScrollText, Trash2 } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useLogs, useStore } from "../store";
import { Button, Card, EmptyState, PageHeader, cx } from "./ui";
import { CancelButton, KillWingetButton } from "./RunControls";

/** "Kopyalandı" / "Kopyalanamadı" geri bildiriminin ekranda kaldığı süre (ms). */
const COPY_FEEDBACK_MS = 2000;

export function LogView() {
  const { logs, clearLogs } = useLogs();
  const { upgrading, platform } = useStore();
  const endRef = useRef<HTMLDivElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "done" | "failed">("idle");
  // Geri bildirim zamanlayıcısı ref'te tutulur: bileşen kapanınca temizlenir.
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [logs.length]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    },
    [],
  );

  const copyAll = async () => {
    try {
      await writeText(logs.map((l) => l.line).join("\n"));
      setCopyState("done");
    } catch {
      setCopyState("failed");
    }
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState("idle"), COPY_FEEDBACK_MS);
  };

  return (
    <div className="flex h-full flex-col space-y-4">
      <PageHeader
        title={t("activityLog")}
        subtitle={platform === "linux" ? t("liveAptAndSnapOutput") : t("liveWingetOutput")}
        actions={
          <>
            {/* CancelButton/KillWingetButton Windows winget cancel'ı çağırır.
                Linux'ta (apt/snap) bu komutlar çalışmaz — gizlenir. */}
            {platform === "windows" && (
              <>
                <CancelButton />
                <KillWingetButton />
              </>
            )}
            {/* D7: tüm günlük panoya. Sonuç ekran okuyucuya da bildirilir. */}
            <span aria-live="polite">
              <Button variant="ghost" onClick={copyAll} disabled={logs.length === 0}>
                {copyState === "done" ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                {copyState === "done"
                  ? t("copied")
                  : copyState === "failed"
                    ? t("copyFailed")
                    : t("copyAll")}
              </Button>
            </span>
            <Button variant="ghost" onClick={clearLogs} disabled={logs.length === 0}>
              <Trash2 size={14} /> {t("clear")}
            </Button>
          </>
        }
      />

      {platform !== "windows" && (
        <p className="text-xs text-ink-muted">{t("aptAndSnapRequireAuthorizationRunning")}</p>
      )}

      <ActivityCard />

      <Card className="flex-1 overflow-hidden bg-sidebar">
        {logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText size={20} />}
            title={t("noLogEntries")}
            description={t("updateOutputWillAppearHere")}
          />
        ) : (
          // select-text: gövdedeki select-none burada geçersiz kılınır; fareyle
          // seçme ve Ctrl+C çalışır (D7).
          <div className="h-full max-h-[calc(100vh-220px)] cursor-text select-text overflow-y-auto p-4 font-mono text-xs leading-6">
            {logs.map((l, i) => (
              <p
                key={i}
                className={cx(
                  "whitespace-pre-wrap break-all",
                  l.kind === "error" && "text-rose-400",
                  l.kind === "done" && "text-emerald-400",
                  l.kind === "info" && "font-semibold text-accent-text",
                  l.kind === "progress" && "text-ink-secondary",
                )}
              >
                {platform === "linux" ? displayLine(l.line) : l.line}
              </p>
            ))}
            {upgrading && <p className="animate-pulse text-ink-muted">▌</p>}
            <div ref={endRef} />
          </div>
        )}
      </Card>
    </div>
  );
}
