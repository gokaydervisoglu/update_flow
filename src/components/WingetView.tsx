import { useMemo, useState } from "react";
import { Package, RefreshCw, Search, Zap, CheckCircle2, AlertTriangle } from "lucide-react";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";

export function WingetView() {
  const { winget, wingetLoading, wingetError, refreshWinget, upgrade, upgrading, busyIds } =
    useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!winget) return [];
    const q = query.trim().toLowerCase();
    if (!q) return winget;
    return winget.filter(
      (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q),
    );
  }, [winget, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const runSelected = async () => {
    const ids = [...selected];
    setSelected(new Set());
    await upgrade(ids);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Uygulama Güncellemeleri</h1>
          <p className="text-sm text-slate-400">
            winget üzerinden yüklü paketlerin yeni sürümleri
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => refreshWinget()}
            busy={wingetLoading}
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
              disabled={!winget || winget.length === 0 || wingetLoading}
              onClick={() => upgrade([])}
            >
              <Zap size={15} /> Tümünü Güncelle
            </Button>
          )}
        </div>
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Paket adı veya kimliği ara…"
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {wingetError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">winget çalıştırılamadı</p>
              <p className="mt-1 text-rose-300/80">{wingetError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {wingetLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title="Taranıyor…"
            description="winget paket listesi alınıyor, bu birkaç saniye sürebilir."
          />
        ) : !winget || winget.length === 0 ? (
          <EmptyState
            icon={winget ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={winget ? "Her şey güncel 🎉" : "Henüz tarama yapılmadı"}
            description={
              winget
                ? "winget kaynaklı tüm paketler en son sürümde."
                : "Yeniden Tara düğmesiyle güncellemeleri kontrol edin."
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">Paket</th>
                <th className="px-2 py-3 font-medium">Mevcut</th>
                <th className="px-2 py-3 font-medium">Yeni</th>
                <th className="px-2 py-3 font-medium">Kaynak</th>
                <th className="w-32 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((p) => {
                const busy = upgrading && (busyIds.has(p.id) || busyIds.has("__all__"));
                return (
                  <tr key={p.id} className="transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(p.id)}
                        onChange={() => toggle(p.id)}
                        disabled={upgrading}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                      />
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-medium text-slate-200">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.id}</p>
                    </td>
                    <td className="px-2 py-3 text-slate-400">{p.version}</td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{p.available}</td>
                    <td className="px-2 py-3">
                      <Badge tone="violet">{p.source || "winget"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="subtle"
                        className="!px-3 !py-1.5 text-xs"
                        busy={busy}
                        disabled={upgrading}
                        onClick={() => upgrade([p.id])}
                      >
                        Güncelle
                      </Button>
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
