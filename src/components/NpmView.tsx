import { useMemo, useState } from "react";
import { Package, RefreshCw, Search, Zap, CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";

export function NpmView() {
  const { npm, npmLoading, npmError, refreshNpm, upgradeLinux, upgrading, busyIds } = useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!npm) return [];
    const q = query.trim().toLowerCase();
    if (!q) return npm;
    return npm.filter((p) => p.name.toLowerCase().includes(q));
  }, [npm, query]);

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
    await upgradeLinux("npm", names, "user");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">npm Global Paketleri</h1>
          <p className="text-sm text-slate-400">
            npm outdated ile güncellenebilir global paketler (kullanıcı yetkisi)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => refreshNpm()} busy={npmLoading} disabled={upgrading}>
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
          {selected.size > 0 ? (
            <Button busy={upgrading} onClick={runSelected}>
              <Zap size={15} /> Seçilenleri Güncelle ({selected.size})
            </Button>
          ) : (
            <Button
              busy={upgrading}
              disabled={!npm || npm.length === 0 || npmLoading}
              onClick={() => upgradeLinux("npm", [], "user")}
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
          placeholder="Paket adı ara…"
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {npmError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">npm çalıştırılamadı</p>
              <p className="mt-1 text-rose-300/80">{npmError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {npmLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title="Taranıyor…"
            description="npm outdated çıktısı alınıyor."
          />
        ) : !npm || npm.length === 0 ? (
          <EmptyState
            icon={npm ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={npm ? "Her şey güncel 🎉" : "Henüz tarama yapılmadı"}
            description={
              npm ? "Tüm global npm paketleri en son sürümde." : "Yeniden Tara ile güncellemeleri kontrol edin."
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">Paket</th>
                <th className="px-2 py-3 font-medium">Mevcut</th>
                <th className="px-2 py-3 font-medium">Wanted</th>
                <th className="px-2 py-3 font-medium">Latest</th>
                <th className="w-32 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((p) => {
                const busy = upgrading && (busyIds.has(p.name) || busyIds.has("__all__"));
                const major = p.current && p.latest && p.current.split(".")[0] !== p.latest.split(".")[0];
                return (
                  <tr key={p.name} className="transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(p.name)}
                        onChange={() => toggle(p.name)}
                        disabled={upgrading}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
                      />
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-medium text-slate-200">{p.name}</p>
                      {major && <Badge tone="amber">major</Badge>}
                    </td>
                    <td className="px-2 py-3 text-slate-400">{p.current || "—"}</td>
                    <td className="px-2 py-3 text-slate-400">{p.wanted || "—"}</td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{p.latest}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="subtle"
                        className="!px-3 !py-1.5 text-xs"
                        busy={busy}
                        disabled={upgrading}
                        onClick={() => upgradeLinux("npm", [p.name], "user")}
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

      {/* npm root prefix hakkında bilgilendirme */}
      {npm && npm.length === 0 && !npmLoading && !npmError && (
        <Card className="flex items-start gap-3 border-slate-700/50 p-4">
          <Info size={17} className="mt-0.5 shrink-0 text-slate-400" />
          <p className="text-sm text-slate-400">
            Global npm paketi yok ya da hepsi güncel. Eğer{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-300">npm -g</code>{" "}
            root'a ait bir prefix kullanıyorsa güncelleme izin hatası alabilirsiniz; bu durumda nvm
            veya volta gibi bir sürüm yöneticisi kullanmanız önerilir.
          </p>
        </Card>
      )}
    </div>
  );
}
