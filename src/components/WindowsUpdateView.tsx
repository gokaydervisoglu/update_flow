import { useState } from "react";
import {
  MonitorCog,
  RefreshCw,
  ExternalLink,
  Download,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { api } from "../lib/api";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { ManualCommandButton } from "./ManualCommandButton";

export function WindowsUpdateView() {
  const { wu, wuLoading, wuError, refreshWindowsUpdates } = useStore();
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  const startInstall = async () => {
    setInstalling(true);
    setInstallMsg(null);
    try {
      await api.windowsUpdateStartInstall();
      setInstallMsg(
        "Yükleme isteği Windows Update'e iletildi. İlerlemeyi Ayarlar > Windows Update ekranından izleyebilirsiniz.",
      );
    } catch (e) {
      setInstallMsg(`Yükleme başlatılamadı: ${e instanceof Error ? e.message : e}`);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Windows Update</h1>
          <p className="text-sm text-slate-400">
            Microsoft Update kataloğundaki bekleyen sistem güncellemeleri
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ManualCommandButton source="windows-update" selection={[]} />
          <Button variant="ghost" onClick={() => api.openWindowsUpdateSettings()}>
            <ExternalLink size={15} /> Ayarları Aç
          </Button>
          <Button variant="ghost" busy={wuLoading} onClick={() => refreshWindowsUpdates()}>
            <RefreshCw size={15} /> Tara
          </Button>
          <Button
            busy={installing}
            disabled={!wu || wu.length === 0}
            onClick={startInstall}
          >
            <Download size={15} /> Yüklemeyi Başlat
          </Button>
        </div>
      </div>

      {installMsg && (
        <Card className="border-indigo-500/30 p-4 text-sm text-indigo-200">{installMsg}</Card>
      )}

      {wuError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Windows Update taraması başarısız</p>
              <p className="mt-1 text-rose-300/80">{wuError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {wuLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title="Windows Update taranıyor…"
            description="Microsoft Update sunucusuna soruluyor; bu işlem bir dakikaya kadar sürebilir."
          />
        ) : wu === null ? (
          <EmptyState
            icon={<MonitorCog size={22} />}
            title="Henüz tarama yapılmadı"
            description="Tara düğmesine basarak bekleyen Windows güncellemelerini kontrol edin."
          />
        ) : wu.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 size={22} />}
            title="Windows güncel 🎉"
            description="Bekleyen sistem güncellemesi bulunamadı."
          />
        ) : (
          <ul className="divide-y divide-slate-800/60">
            {wu.map((u, i) => (
              <li key={`${u.kb}-${i}`} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-200">{u.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {u.kb && <Badge>KB{u.kb.replace(/^KB/i, "")}</Badge>}
                    {u.severity && (
                      <Badge tone={/critical/i.test(u.severity) ? "rose" : "amber"}>
                        {u.severity}
                      </Badge>
                    )}
                    {u.mandatory && <Badge tone="violet">Zorunlu</Badge>}
                  </div>
                </div>
                {u.sizeMb > 0 && (
                  <span className="shrink-0 text-xs text-slate-500">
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
