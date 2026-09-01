import { useEffect, useRef } from "react";
import { ScrollText, Trash2 } from "lucide-react";
import { useStore } from "../store";
import { Button, Card, EmptyState, cx } from "./ui";
import { CancelButton, KillWingetButton } from "./RunControls";

export function LogView() {
  const { logs, clearLogs, upgrading, platform } = useStore();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [logs.length]);

  return (
    <div className="flex h-full flex-col space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">İşlem Günlüğü</h1>
          <p className="text-sm text-slate-400">winget çıktıları gerçek zamanlı akar</p>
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
              Linux güncellemeleri (apt/snap; npm öneki root'a aitse o da) yetki
              ister; çalışırken iptal desteklenmez.
            </span>
          )}
          <Button variant="ghost" onClick={clearLogs} disabled={logs.length === 0}>
            <Trash2 size={15} /> Temizle
          </Button>
        </div>
      </div>

      <Card className="flex-1 overflow-hidden">
        {logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText size={22} />}
            title="Günlük boş"
            description="Bir güncelleme başlattığınızda çıktılar burada görünür."
          />
        ) : (
          <div className="h-full max-h-[calc(100vh-220px)] overflow-y-auto p-4 font-mono text-xs leading-6">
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
                {l.line}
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
