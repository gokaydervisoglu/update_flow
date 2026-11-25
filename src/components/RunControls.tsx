import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  OctagonX,
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  SkipForward,
} from "lucide-react";
import { useStore } from "../store";
import { Badge, Button } from "./ui";
import { useEscape } from "../lib/useEscape";
import type { PkgRunState } from "../types";

/** Güncelleme sürerken görünen kademeli iptal butonu. Menü açıkken Esc ve
 *  menünün dışına basma kapatır (D5.6). */
export function CancelButton() {
  const { upgrading, cancelling, cancel, killWinget } = useStore();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setOpen(false), []);

  // Kancalar erken dönüşten önce çağrılır.
  useEscape(open, closeMenu);
  // Dışarı tıklama kalıbı: hedef kökün içinde değilse menü kapanır.
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);
  // Güncelleme bitince bileşen null çizer ama `open` yerinde kalırdı: Esc ve
  // dışarı tıklama dinleyicileri takılı kalır, sonraki güncelleme menü açık başlar.
  useEffect(() => {
    if (!upgrading) setOpen(false);
  }, [upgrading]);

  if (!upgrading) return null;

  return (
    <div className="relative" ref={rootRef}>
      <Button
        variant="danger"
        busy={cancelling}
        onClick={() => setOpen((o) => !o)}
      >
        <OctagonX size={15} /> İptal
      </Button>
      {open && !cancelling && (
        <div className="absolute right-0 top-full z-20 mt-2 w-80 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl shadow-black/50">
          <button
            onClick={() => {
              setOpen(false);
              void cancel(false);
            }}
            className="w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-slate-800"
          >
            <p className="text-sm font-medium text-slate-200">
              Sırayı durdur <span className="text-emerald-400">(önerilen)</span>
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              Mevcut paketin kurulumu tamamlanır, sıradakiler başlamaz.
            </p>
          </button>
          <button
            onClick={() => {
              setOpen(false);
              void cancel(true);
            }}
            className="w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-rose-500/10"
          >
            <p className="text-sm font-medium text-rose-300">Zorla durdur</p>
            <p className="mt-0.5 text-xs text-slate-400">
              Aktif kurulum hemen kesilir; o paket yarım kalabilir.
            </p>
          </button>
          <button
            onClick={() => {
              setOpen(false);
              void killWinget();
            }}
            className="w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-rose-500/10"
          >
            <p className="text-sm font-medium text-rose-300">
              Tümünü durdur (winget'i kapat)
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              Sistemdeki bütün winget süreçleri, başlattıkları kurulumlarla
              birlikte sonlandırılır.
            </p>
          </button>
        </div>
      )}
    </div>
  );
}

/** Çoklu paket kuyruğunda mevcut paketi atlar, sıradakiline geçer. */
export function SkipButton() {
  const { upgrading, skipPackage } = useStore();
  if (!upgrading) return null;
  return (
    <Button variant="ghost" onClick={() => void skipPackage()}>
      <SkipForward size={15} /> Atla
    </Button>
  );
}

/**
 * Sistemdeki tüm winget süreçlerini durduran bağımsız buton. Güncelleme
 * sürmüyorken de görünür — önceki oturumdan arkada kalmış winget'leri
 * temizlemek için.
 */
export function KillWingetButton() {
  const { killWinget, cancelling } = useStore();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      await killWinget();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant="ghost"
      busy={busy || cancelling}
      onClick={run}
      title="Sistemdeki tüm winget süreçlerini (sahipsiz kalanlar dahil) süreç ağaçlarıyla birlikte sonlandırır."
    >
      <OctagonX size={15} className="text-rose-400" /> Zorla Durdur
    </Button>
  );
}

/** Paket satırındaki çalışma durumu rozeti. */
export function PkgStatusBadge({ state }: { state: PkgRunState }) {
  switch (state.status) {
    case "queued":
      return (
        <Badge>
          <Clock size={11} className="mr-1" /> Sırada
        </Badge>
      );
    case "running":
      return (
        <Badge tone="violet">
          <Loader2 size={11} className="mr-1 animate-spin" />
          Güncelleniyor{state.percent !== undefined ? ` %${state.percent}` : "…"}
        </Badge>
      );
    case "success":
      return (
        <Badge tone="green">
          <CheckCircle2 size={11} className="mr-1" /> Güncellendi
        </Badge>
      );
    case "failed":
      return (
        <Badge tone="rose">
          <XCircle size={11} className="mr-1" /> Başarısız
        </Badge>
      );
    case "cancelled":
      return (
        <Badge tone="amber">
          <Ban size={11} className="mr-1" /> İptal edildi
        </Badge>
      );
    case "skipped":
      return (
        <Badge tone="amber">
          <SkipForward size={11} className="mr-1" /> Atlandı
        </Badge>
      );
  }
}
