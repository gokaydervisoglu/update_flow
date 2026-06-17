import {
  Package,
  MonitorCog,
  Cpu,
  ArrowRight,
  Zap,
  CheckCircle2,
  RefreshCw,
  HardDrive,
  Boxes,
  Globe,
  ShieldAlert,
  AppWindow,
} from "lucide-react";
import { useStore } from "../store";
import { nvidiaFriendlyVersion } from "../lib/api";
import { Badge, Button, Card } from "./ui";
import { CancelButton } from "./RunControls";
import type { ViewId } from "../types";

function StatCard({
  icon,
  title,
  value,
  hint,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  hint: string;
  tone: "ok" | "warn" | "neutral";
  onClick?: () => void;
}) {
  const ring =
    tone === "warn"
      ? "border-amber-500/30"
      : tone === "ok"
        ? "border-emerald-500/30"
        : "border-slate-800/80";
  return (
    <Card className={`group cursor-pointer p-5 transition-colors hover:bg-slate-900/80 ${ring}`}>
      <button onClick={onClick} className="w-full text-left">
        <div className="mb-3 flex items-center justify-between">
          <div className="rounded-xl bg-slate-800/70 p-2.5 text-slate-300">{icon}</div>
          <ArrowRight
            size={16}
            className="text-slate-600 transition-transform group-hover:translate-x-1 group-hover:text-slate-400"
          />
        </div>
        <p className="text-2xl font-semibold text-white">{value}</p>
        <p className="mt-0.5 text-sm text-slate-400">{title}</p>
        <p className="mt-2 text-xs text-slate-500">{hint}</p>
      </button>
    </Card>
  );
}

export function Dashboard({ onNavigate }: { onNavigate: (v: ViewId) => void }) {
  const {
    platform,
    winget,
    wingetLoading,
    wu,
    gpus,
    sys,
    upgrading,
    upgrade,
    wingetVer,
    lastRun,
    pkgRun,
  } = useStore();

  if (platform === "linux") {
    return <LinuxDashboard onNavigate={onNavigate} />;
  }

  // ─── Windows (v0.2.0: paket bazlı canlı durum + iptal) ─────────────────────
  const runningId = Object.entries(pkgRun).find(([, st]) => st.status === "running")?.[0];
  const runningPct = runningId ? pkgRun[runningId]?.percent : undefined;

  const wingetCount = winget?.length ?? null;
  const wuCount = wu?.length ?? null;
  const nvidia = gpus.find((g) => /nvidia/i.test(g.name));
  const totalPending = (wingetCount ?? 0) + (wuCount ?? 0);

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-32 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Merhaba 👋 {sys ? sys.computerName : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {upgrading && runningId
                ? `Güncelleniyor: ${runningId}${runningPct !== undefined ? ` (%${runningPct})` : ""}`
                : wingetLoading
                  ? "Güncellemeler taranıyor…"
                  : totalPending > 0
                    ? `${totalPending} bekleyen güncelleme bulundu.`
                    : "Sistem güncel görünüyor."}
            </p>
            {wingetVer && <p className="mt-1 text-xs text-slate-500">winget {wingetVer}</p>}
          </div>
          <div className="flex items-center gap-3">
            {!wingetLoading && !upgrading && totalPending === 0 && (
              <Badge tone="green">
                <CheckCircle2 size={13} className="mr-1" /> Güncel
              </Badge>
            )}
            <CancelButton />
            <Button
              busy={upgrading}
              disabled={wingetLoading || (wingetCount ?? 0) === 0}
              onClick={() => upgrade([])}
            >
              <Zap size={15} />
              Tümünü Güncelle
            </Button>
          </div>
        </div>
      </Card>

      {lastRun && !upgrading && (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="font-medium text-slate-200">Son çalıştırma:</span>
          {lastRun.success > 0 && <Badge tone="green">{lastRun.success} güncellendi</Badge>}
          {lastRun.failed > 0 && <Badge tone="rose">{lastRun.failed} başarısız</Badge>}
          {lastRun.cancelled > 0 && (
            <Badge tone="amber">{lastRun.cancelled} iptal edildi</Badge>
          )}
          {lastRun.success === 0 && lastRun.failed === 0 && lastRun.cancelled === 0 && (
            <span className="text-slate-400">işlem yapılmadı</span>
          )}
          <button
            onClick={() => onNavigate("winget")}
            className="ml-auto text-xs text-indigo-400 hover:text-indigo-300"
          >
            Ayrıntılar →
          </button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={<Package size={18} />}
          title="Uygulama güncellemesi"
          value={wingetLoading ? "…" : wingetCount === null ? "—" : String(wingetCount)}
          hint="winget kaynaklı paketler"
          tone={wingetCount ? "warn" : "ok"}
          onClick={() => onNavigate("winget")}
        />
        <StatCard
          icon={<MonitorCog size={18} />}
          title="Windows güncellemesi"
          value={wuCount === null ? "Tara" : String(wuCount)}
          hint="Microsoft Update kataloğu"
          tone={wuCount ? "warn" : wuCount === 0 ? "ok" : "neutral"}
          onClick={() => onNavigate("windows-update")}
        />
        <StatCard
          icon={<Cpu size={18} />}
          title="GPU sürücüsü"
          value={
            nvidia
              ? (nvidiaFriendlyVersion(nvidia.driverVersion) ?? nvidia.driverVersion)
              : gpus[0]
                ? gpus[0].driverVersion
                : "—"
          }
          hint={nvidia?.name ?? gpus[0]?.name ?? "Ekran kartı bilgisi"}
          tone="neutral"
          onClick={() => onNavigate("drivers")}
        />
      </div>

      {winget && winget.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              Bekleyen uygulama güncellemeleri
            </h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("winget")}
            >
              Tümünü gör <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {winget.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{p.name}</p>
                  <p className="truncate text-xs text-slate-500">{p.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate-500">{p.version}</span>
                  <RefreshCw size={11} className="text-slate-600" />
                  <span className="font-medium text-emerald-400">{p.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

// ─── Linux Dashboard ─────────────────────────────────────────────────────────

function LinuxDashboard({ onNavigate }: { onNavigate: (v: ViewId) => void }) {
  const {
    apt,
    aptLoading,
    aptSec,
    linuxApps,
    linuxAppsLoading,
    snap,
    snapLoading,
    npm,
    npmLoading,
    sys,
    upgrading,
    upgradeAllLinux,
  } = useStore();

  const aptCount = apt?.length ?? 0;
  const appCount = linuxApps?.length ?? 0;
  const secCount = aptSec?.security ?? apt?.filter((p) => p.security).length ?? 0;
  const snapCount = snap?.length ?? 0;
  const npmCount = npm?.length ?? 0;
  const totalPending = aptCount + snapCount + npmCount;
  const anyLoading = aptLoading || linuxAppsLoading || snapLoading || npmLoading;

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-32 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Merhaba 👋 {sys ? sys.computerName : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {anyLoading
                ? "Güncellemeler taranıyor…"
                : totalPending > 0
                  ? `${totalPending} bekleyen güncelleme bulundu`
                  : "Sistem güncel görünüyor."}
            </p>
            {sys && <p className="mt-1 text-xs text-slate-500">{sys.osName}</p>}
          </div>
          <div className="flex items-center gap-3">
            {!anyLoading && totalPending === 0 && (
              <Badge tone="green">
                <CheckCircle2 size={13} className="mr-1" /> Güncel
              </Badge>
            )}
            <Button
              busy={upgrading}
              disabled={anyLoading || totalPending === 0}
              onClick={() => upgradeAllLinux()}
            >
              <Zap size={15} />
              Tümünü Güncelle
            </Button>
          </div>
        </div>
      </Card>

      {/* Güvenlik özeti — bekleyen security update varsa öne çıkar */}
      {secCount > 0 && !aptLoading && (
        <Card className="flex items-center gap-3 border-rose-500/30 p-4">
          <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
            <ShieldAlert size={20} />
          </div>
          <div className="text-sm">
            <p className="font-medium text-rose-200">{secCount} güvenlik güncellemesi bekliyor</p>
            <p className="mt-0.5 text-rose-300/70">
              Güvenlik güncellemeleri öncelikli olarak uygulanması önerilir.
            </p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={<AppWindow size={18} />}
          title="Uygulama güncellemesi"
          value={linuxAppsLoading ? "…" : String(appCount)}
          hint="Chrome, VS Code gibi masaüstü uygulamaları"
          tone={appCount ? "warn" : "ok"}
          onClick={() => onNavigate("linux-apps")}
        />
        <StatCard
          icon={<HardDrive size={18} />}
          title="Sistem paketi (apt)"
          value={aptLoading ? "…" : String(aptCount)}
          hint={secCount > 0 ? `${secCount} güvenlik güncellemesi` : "apt kaynaklı paketler"}
          tone={aptCount ? "warn" : "ok"}
          onClick={() => onNavigate("apt")}
        />
        <StatCard
          icon={<Boxes size={18} />}
          title="Snap paketi"
          value={snapLoading ? "…" : String(snapCount)}
          hint="snap refresh ile yenilenebilir"
          tone={snapCount ? "warn" : "ok"}
          onClick={() => onNavigate("snap")}
        />
        <StatCard
          icon={<Globe size={18} />}
          title="npm global paketi"
          value={npmLoading ? "…" : String(npmCount)}
          hint="kullanıcı yetkisiyle güncellenir"
          tone={npmCount ? "warn" : "ok"}
          onClick={() => onNavigate("npm")}
        />
      </div>

      {linuxApps && linuxApps.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              Bekleyen uygulama güncellemeleri
            </h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("linux-apps")}
            >
              Tümünü gör <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {linuxApps.slice(0, 5).map((app) => (
              <li key={app.packageName} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{app.name}</p>
                  <p className="truncate text-xs text-slate-500">{app.packageName}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate-500">{app.current || "—"}</span>
                  <RefreshCw size={11} className="text-slate-600" />
                  <span className="font-medium text-emerald-400">{app.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {apt && apt.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              Bekleyen sistem paketleri
            </h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("apt")}
            >
              Tümünü gör <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {apt
              .slice()
              .sort((a, b) => Number(b.security) - Number(a.security))
              .slice(0, 5)
              .map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-200">{p.name}</p>
                    <p className="truncate text-xs text-slate-500">{p.origin}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    {p.security && (
                      <Badge tone="rose">güvenlik</Badge>
                    )}
                    <span className="text-slate-500">{p.current || "—"}</span>
                    <RefreshCw size={11} className="text-slate-600" />
                    <span className="font-medium text-emerald-400">{p.available}</span>
                  </div>
                </li>
              ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
