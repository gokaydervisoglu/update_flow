import { t } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, OctagonX, CheckCircle2, XCircle, Clock, Ban, SkipForward } from "lucide-react";
import { useStore } from "../store";
import { Badge, Button } from "./ui";
import { useEscape } from "../lib/useEscape";
import type { PkgRunState } from "../types";

/** Güncelleme sürerken görünen kademeli iptal butonu. Menü açıkken Esc ve
 *  menünün dışına basma kapatır (D5.6). */
export function CancelButton() {
  const { upgrading, cancelling, cancel } = useStore();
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
      <Button variant="danger" busy={cancelling} onClick={() => setOpen((o) => !o)}>
        <OctagonX size={14} /> {t("cancelQueue")}
      </Button>
      {open && !cancelling && (
        <div className="absolute right-0 top-full z-30 mt-1.5 w-80 rounded-card border border-edge-strong bg-surface-2 p-1.5 shadow-2xl shadow-black/70">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void cancel(false);
            }}
            className="w-full cursor-pointer rounded-control px-3 py-2 text-left transition-colors hover:bg-surface-hover"
          >
            <p className="text-[13px] font-medium text-ink">
              {t("stopQueue")} <span className="text-emerald-400">{t("recommended")}</span>
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">{t("finishTheCurrentPackageAndSkip")}</p>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void cancel(true);
            }}
            className="w-full cursor-pointer rounded-control px-3 py-2 text-left transition-colors hover:bg-rose-500/12"
          >
            <p className="text-[13px] font-medium text-rose-300">{t("forceStopAction")}</p>
            <p className="mt-0.5 text-xs text-ink-secondary">{t("forceWarning")}</p>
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
      <SkipForward size={14} /> {t("skip")}
    </Button>
  );
}

/** Günlükte yalnız etkin UpdateFlow kuyruğu için sunulur. */
export function KillWingetButton() {
  const { killWinget, upgrading } = useStore();
  const [busy, setBusy] = useState(false);

  if (!upgrading) return null;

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
      busy={busy}
      onClick={run}
      title={t("stopTheActiveUpdateflowWingetProcess")}
    >
      <OctagonX size={14} className="text-rose-400" /> {t("forceStop")}
    </Button>
  );
}

/** Paket satırındaki çalışma durumu rozeti. */
export function PkgStatusBadge({ state }: { state: PkgRunState }) {
  switch (state.status) {
    case "queued":
      return (
        <Badge>
          <Clock size={11} className="mr-1" /> {t("queued")}
        </Badge>
      );
    case "running":
      return (
        <Badge tone="violet">
          <Loader2 size={11} className="mr-1 animate-spin" />
          {t("updating")}
          {state.percent !== undefined ? ` %${state.percent}` : "…"}
        </Badge>
      );
    case "success":
      return (
        <Badge tone="green">
          <CheckCircle2 size={11} className="mr-1" /> {t("statusUpdated")}
        </Badge>
      );
    case "failed":
      return (
        <Badge tone="rose">
          <XCircle size={11} className="mr-1" /> {t("statusFailed")}
        </Badge>
      );
    case "cancelled":
      return (
        <Badge tone="amber">
          <Ban size={11} className="mr-1" /> {t("statusCancelled")}
        </Badge>
      );
    case "skipped":
      return (
        <Badge tone="amber">
          <SkipForward size={11} className="mr-1" /> {t("statusSkipped")}
        </Badge>
      );
  }
}
