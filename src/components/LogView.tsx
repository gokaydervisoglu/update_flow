import { displayLine } from "../lib/activity";
import { t } from "../i18n";
import { ActivityCard } from "./ActivityCard";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, ScrollText, Trash2 } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useLogs, useStore } from "../store";
import { Button, Card, EmptyState, cx } from "./ui";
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("activityLog")}</h1>
          <p className="text-sm text-slate-400">
            {platform === "linux" ? t("liveAptAndSnapOutput") : t("liveWingetOutput")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* CancelButton/KillWingetButton Windows winget cancel'ı çağırır.
              Linux'ta (apt/snap) bu komutlar çalışmaz — gizlenir. */}
          {platform === "windows" ? (
            <>
              <CancelButton />
              <KillWingetButton />
            </>
          ) : (
            <span className="text-xs text-slate-500">
              {t("aptAndSnapRequireAuthorizationRunning")}
            </span>
          )}
          {/* D7: tüm günlük panoya. Sonuç ekran okuyucuya da bildirilir. */}
          <span aria-live="polite">
            <Button variant="ghost" onClick={copyAll} disabled={logs.length === 0}>
              {copyState === "done" ? <Check size={15} /> : <Copy size={15} />}
              {copyState === "done"
                ? t("copied")
                : copyState === "failed"
                  ? t("copyFailed")
                  : t("copyAll")}
            </Button>
          </span>
          <Button variant="ghost" onClick={clearLogs} disabled={logs.length === 0}>
            <Trash2 size={15} /> {t("clear")}
          </Button>
        </div>
      </div>

      <ActivityCard />
      <Card className="flex-1 overflow-hidden">
        {logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText size={22} />}
            title={t("noLogEntries")}
            description={t("updateOutputWillAppearHere")}
          />
        ) : (
          // select-text: gövdedeki select-none burada geçersiz kılınır; fareyle
          // seçme ve Ctrl+C çalışır (D7).
          <div className="h-full max-h-[calc(100vh-220px)] overflow-y-auto p-4 font-mono text-xs leading-6 select-text cursor-text">
            {logs.map((l, i) => (
              <p
                key={i}
                className={cx(
                  "whitespace-pre-wrap break-all",
                  l.kind === "error" && "text-rose-400",
                  l.kind === "done" && "text-emerald-400",
                  l.kind === "info" && "font-semibold text-indigo-300",
                  l.kind === "progress" && "text-slate-400",
                )}
              >
                {platform === "linux" ? displayLine(l.line) : l.line}
              </p>
            ))}
            {upgrading && <p className="animate-pulse text-slate-500">▌</p>}
            <div ref={endRef} />
          </div>
        )}
      </Card>
    </div>
  );
}
