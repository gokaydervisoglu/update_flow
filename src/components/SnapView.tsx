import { useMemo, useState } from "react";
import {
  Package,
  RefreshCw,
  Search,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Info,
} from "lucide-react";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";

export function SnapView() {
  const { snap, snapLoading, snapError, refreshSnap, upgradeLinux, upgrading, busyIds } =
    useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!snap) return [];
    const q = query.trim().toLowerCase();
    if (!q) return snap;
    return snap.filter(
      (p) => p.name.toLowerCase().includes(q) || p.publisher.toLowerCase().includes(q),
    );
  }, [snap, query]);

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
    await upgradeLinux("snap", names, "root");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Snap Paketleri</h1>
          <p className="text-sm text-slate-400">
            snap refresh ile güncellenebilir sandbox uygulamaları
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ManualCommandButton source="snap" selection={[...selected]} />
          <Button variant="ghost" onClick={() => refreshSnap()} busy={snapLoading} disabled={upgrading}>
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
          {selected.size > 0 ? (
            <Button busy={upgrading} onClick={runSelected}>
              <Zap size={15} /> Seçilenleri Yenile ({selected.size})
            </Button>
          ) : (
            <Button
              busy={upgrading}
              disabled={!snap || snap.length === 0 || snapLoading}
              onClick={() => upgradeLinux("snap", [], "root")}
            >
              <Zap size={15} /> Tümünü Yenile
            </Button>
          )}
        </div>
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Paket veya yayıncı ara…"
          className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-2.5 pl-10 pr-4 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500/60 focus:outline-none"
        />
      </div>

      {snapError && (
        <Card className="border-rose-500/30 p-4">
          <div className="flex items-start gap-3 text-sm text-rose-300">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">snap çalıştırılamadı</p>
              <p className="mt-1 text-rose-300/80">{snapError}</p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        {snapLoading ? (
          <EmptyState
            icon={<RefreshCw size={22} className="animate-spin" />}
            title="Taranıyor…"
            description="snap paket listesi alınıyor."
          />
        ) : snapError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Taranamadı"
            description="Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."
          />
        ) : !snap || snap.length === 0 ? (
          <EmptyState
            icon={snap ? <CheckCircle2 size={22} /> : <Package size={22} />}
            title={snap ? "Her şey güncel 🎉" : "Henüz tarama yapılmadı"}
            description={
              snap
                ? "Tüm snap paketleri en son sürümde."
                : "snapd kurulu değilse bu liste boş kalır. Yeniden Tara ile deneyin."
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="w-10 px-4 py-3" />
                <th className="px-2 py-3 font-medium">Paket</th>
                <th className="px-2 py-3 font-medium">Yayıncı</th>
                <th className="px-2 py-3 font-medium">Yeni Sürüm</th>
                <th className="w-44 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.map((p) => {
                const busy = upgrading && (busyIds.has(p.name) || busyIds.has("__all__"));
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
                    </td>
                    <td className="px-2 py-3">
                      <Badge tone="violet">{p.publisher}</Badge>
                    </td>
                    <td className="px-2 py-3 font-medium text-emerald-400">{p.available}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <CopyCommandIcon source="snap" name={p.name} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading}
                          onClick={() => upgradeLinux("snap", [p.name], "root")}
                        >
                          Yenile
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

      {/* snap yoksa bilgilendirme notu */}
      {snap && snap.length === 0 && !snapLoading && (
        <Card className="flex items-start gap-3 border-slate-700/50 p-4">
          <Info size={17} className="mt-0.5 shrink-0 text-slate-400" />
          <p className="text-sm text-slate-400">
            snapd kurulu değilse snap paketleri listelenmez. Ubuntu masaüstü kurulumlarında snapd
            varsayılan olarak gelir; minimal/sunucu kurulumlarında{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-300">
              sudo apt install snapd
            </code>{" "}
            ile kurabilirsiniz.
          </p>
        </Card>
      )}
    </div>
  );
}
