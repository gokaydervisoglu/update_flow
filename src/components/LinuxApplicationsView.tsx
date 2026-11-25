import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { localIconSrc } from "../lib/api";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";

function AppIcon({ path, name }: { path: string; name: string }) {
  const src = localIconSrc(path);
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/70">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          onError={() => setFailed(true)}
          className="h-7 w-7 object-contain"
          draggable={false}
        />
      ) : (
        <Package size={18} className="text-slate-400" aria-label={name} />
      )}
    </div>
  );
}

function categoryLabel(categories: string[]) {
  if (categories.includes("Network")) return "İnternet";
  if (categories.includes("Development")) return "Geliştirme";
  if (categories.includes("Office")) return "Ofis";
  if (categories.includes("Graphics")) return "Grafik";
  if (categories.includes("AudioVideo")) return "Medya";
  if (categories.includes("Game")) return "Oyun";
  if (categories.includes("System")) return "Sistem";
  if (categories.includes("Utility")) return "Araç";
  return "Uygulama";
}

export function LinuxApplicationsView() {
  const {
    linuxApps,
    linuxAppsLoading,
    linuxAppsError,
    refreshLinuxApps,
    upgradeLinux,
    upgrading,
    busyIds,
  } = useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!linuxApps) return [];
    const q = query.trim().toLowerCase();
    if (!q) return linuxApps;
    return linuxApps.filter(
      (app) =>
        app.name.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q) ||
        app.summary.toLowerCase().includes(q),
    );
  }, [linuxApps, query]);

  const sorted = useMemo(
    () =>
      [...filtered].sort(
        (a, b) => Number(b.security) - Number(a.security) || a.name.localeCompare(b.name),
      ),
    [filtered],
  );

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const runSelected = async () => {
    const names = [...selected];
    setSelected(new Set());
    await upgradeLinux("apt", names, "root");
  };

  const secCount = linuxApps?.filter((app) => app.security).length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Uygulamalar</h1>
          <p className="text-sm text-slate-400">
            apt üzerinden güncellenebilir masaüstü uygulamaları
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ManualCommandButton source="apt" selection={[...selected]} />
          <Button
            variant="ghost"
            onClick={() => refreshLinuxApps()}
            busy={linuxAppsLoading}
            disabled={upgrading}
          >
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
          {selected.size > 0 ? (
            <Button busy={upgrading} onClick={runSelected}>
              <Zap size={15} /> Seçilenleri Güncelle ({selected.size})
            </Button>
          ) : (
            <Button
              busy={upgrading}
              disabled={!linuxApps || linuxApps.length === 0 || linuxAppsLoading}
              onClick={() =>
                upgradeLinux("apt", linuxApps?.map((app) => app.packageName) ?? [], "root")
              }
            >
              <Zap size={15} /> Tümünü Güncelle
            </Button>
          )}
        </div>
      </div>

      {secCount > 0 && (
        <Card className="flex items-center gap-3 border-rose-500/30 p-4">
          <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
            <ShieldCheck size={20} />
          </div>
          <div className="text-sm">
            <p className="font-medium text-rose-200">
              {secCount} uygulama güvenlik güncellemesi içeriyor
            </p>
            <p className="mt-0.5 text-rose-300/70">
              Bunlar apt güvenlik kaynağından gelen uygulama paketleri.
            </p>
          </div>
        </Card>
      )}

      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Uygulama veya paket adı ara…"
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {linuxAppsError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Uygulamalar taranamadı</p>
              <p className="mt-1 text-rose-300/80">{linuxAppsError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {linuxAppsLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title="Taranıyor…"
            description="Masaüstü uygulamaları apt güncellemeleriyle eşleştiriliyor."
          />
        ) : linuxAppsError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Taranamadı"
            description="Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."
          />
        ) : !linuxApps || linuxApps.length === 0 ? (
          <EmptyState
            icon={linuxApps ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={linuxApps ? "Uygulama güncellemesi yok" : "Henüz tarama yapılmadı"}
            description={
              linuxApps
                ? "Chrome, VS Code gibi masaüstü uygulamaları güncel görünüyor."
                : "Yeniden Tara ile uygulama güncellemelerini kontrol edin."
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">Uygulama</th>
                <th className="px-2 py-3 font-medium">Mevcut</th>
                <th className="px-2 py-3 font-medium">Yeni</th>
                <th className="px-2 py-3 font-medium">Kaynak</th>
                <th className="w-44 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sorted.map((app) => {
                const busy =
                  upgrading && (busyIds.has(app.packageName) || busyIds.has("__all__"));
                return (
                  <tr key={app.packageName} className="transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(app.packageName)}
                        onChange={() => toggle(app.packageName)}
                        disabled={upgrading}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                      />
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppIcon path={app.iconPath} name={app.name} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-200">{app.name}</p>
                          <p className="truncate text-xs text-slate-500">
                            {app.packageName}
                            {app.summary ? ` · ${app.summary}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3 text-slate-400">{app.current || "—"}</td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{app.available}</td>
                    <td className="px-2 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="violet">{app.source}</Badge>
                        <Badge tone={app.security ? "rose" : "default"}>
                          {app.security ? "güvenlik" : categoryLabel(app.categories)}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <CopyCommandIcon source="apt" name={app.packageName} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading}
                          onClick={() => upgradeLinux("apt", [app.packageName], "root")}
                        >
                          Güncelle
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
