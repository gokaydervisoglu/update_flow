import { t } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Terminal, X } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { manualCommand, type ManualSource } from "../lib/manualCommands";
import { useEscape } from "../lib/useEscape";
import { Button, Card } from "./ui";

/** "Kopyalandı" geri bildiriminin ekranda kaldığı süre (ms). */
const COPY_FEEDBACK_MS = 2000;

/** Kaynağa göre açıklama satırı. */
const descriptions = (): Record<ManualSource, string> => ({
  apt: t("runInATerminalAndEnter"),
  snap: t("runInATerminalAndEnter"),
  winget: t("runInPowershellOrCommandPrompt"),
  "windows-update": t("opensWindowsUpdateSettingsFromPowershell"),
});

/** Panoya yazar; başarılıysa `copied` iki saniye true kalır. Pano yazılamazsa
 *  hiçbir şey yapılmaz: "Kopyalandı" yanlışlıkla asla gösterilmez. */
export function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bileşen kapanınca bekleyen zamanlayıcı temizlenir.
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (text: string) => {
    try {
      await writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  };

  return { copied, copy };
}

/**
 * Bölüm başlığındaki "Komut" düğmesi: bu bölümün işini terminalde elle yapan
 * komutu gösterir ve panoya kopyalar. Kapalıyken yalnız düğme görünür.
 * Uygulama bu komutu hiçbir zaman çalıştırmaz.
 */
export function ManualCommandButton({
  source,
  selection,
  label,
}: {
  source: ManualSource;
  selection: readonly string[];
  /** Düğmede görünen yazı (varsayılan "Komut"). Belirgin ad her zaman "Komut". */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeBox = useCallback(() => setOpen(false), []);
  const { copied, copy } = useCopyFeedback();
  const command = manualCommand(source, selection);

  useEscape(open, closeBox);
  // Dışarı tıklama kalıbı (Görev 7): hedef kökün içinde değilse kapat.
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <Button variant="ghost" onClick={() => setOpen((o) => !o)} aria-label={t("command")}>
        <Terminal size={14} /> {label ?? t("command")}
      </Button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-96 rounded-card border border-edge-strong bg-surface-2 p-3 shadow-2xl shadow-black/70">
          <code className="block select-text break-all rounded-control border border-edge bg-canvas px-3 py-2 font-mono text-xs leading-5 text-ink">
            {command}
          </code>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span aria-live="polite">
              <Button
                variant="subtle"
                className="!px-2.5 !py-1 text-xs"
                onClick={() => void copy(command)}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? t("copied") : t("copy")}
              </Button>
            </span>
            <span className="text-xs text-ink-muted">
              {selection.length === 0 ? t("allPackages") : t("selectedPackages0", selection.length)}
            </span>
          </div>
          <p className="mt-2 text-xs text-ink-secondary">{descriptions()[source]}</p>
        </div>
      )}
    </div>
  );
}

/**
 * Üç nokta (`⋯`) menüsünden açılan satır içi terminal komutu kartı.
 * Kullanıcı komutu kopyalayabilir veya paneli kapatabilir; uygulama komutu çalıştırmaz.
 */
export function ManualCommandPanel({
  source,
  selection,
  onClose,
}: {
  source: ManualSource;
  selection: readonly string[];
  onClose: () => void;
}) {
  const { copied, copy } = useCopyFeedback();
  const command = manualCommand(source, selection);
  useEscape(true, onClose);

  return (
    <Card className="border-edge-strong p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-medium text-ink">
          <Terminal size={14} className="text-accent-text" />
          <span>{t("command")}</span>
          <span className="text-ink-muted">
            · {selection.length === 0 ? t("allPackages") : t("selectedPackages0", selection.length)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="cursor-pointer rounded-control p-1 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 select-text break-all rounded-control border border-edge bg-canvas px-3 py-2 font-mono text-xs leading-5 text-ink">
          {command}
        </code>
        <span aria-live="polite">
          <Button
            variant="subtle"
            className="!px-3 !py-1.5 text-xs"
            onClick={() => void copy(command)}
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            {copied ? t("copied") : t("copy")}
          </Button>
        </span>
      </div>
      <p className="mt-2 text-xs text-ink-secondary">{descriptions()[source]}</p>
    </Card>
  );
}

/**
 * Paket satırının sonundaki simge düğmesi: o paketin komutunu panoya yazar ve
 * iki saniye "Kopyalandı" gösterir. Belirgin adı "Terminal komutunu kopyala".
 */
export function CopyCommandIcon({ source, name }: { source: ManualSource; name: string }) {
  const { copied, copy } = useCopyFeedback();

  return (
    <button
      type="button"
      onClick={() => void copy(manualCommand(source, [name]))}
      aria-label={t("copyTerminalCommand")}
      title={t("copyTerminalCommand")}
      className="inline-flex cursor-pointer items-center gap-1 rounded-control px-1.5 py-1 text-ink-muted transition-colors hover:bg-surface-2 hover:text-accent-text"
    >
      {copied ? <Check size={14} className="text-emerald-400" /> : <Terminal size={14} />}
      {copied && <span className="text-xs text-emerald-400">{t("copied")}</span>}
    </button>
  );
}
