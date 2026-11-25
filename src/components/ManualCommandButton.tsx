import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { manualCommand, type ManualSource } from "../lib/manualCommands";
import { useEscape } from "../lib/useEscape";
import { Button } from "./ui";

/** "Kopyalandı" geri bildiriminin ekranda kaldığı süre (ms). */
const COPY_FEEDBACK_MS = 2000;

/** Kaynağa göre açıklama satırı. */
const DESCRIPTIONS: Record<ManualSource, string> = {
  apt: "Bu komutu bir terminalde çalıştırın; şifreniz istenir.",
  snap: "Bu komutu bir terminalde çalıştırın; şifreniz istenir.",
  winget: "PowerShell veya Komut İstemi'nde çalıştırın.",
  "windows-update":
    "Windows Update taramasını başlatır; sonuçlar Ayarlar > Windows Update'te görünür.",
};

/** Panoya yazar; başarılıysa `copied` iki saniye true kalır. Pano yazılamazsa
 *  hiçbir şey yapılmaz: "Kopyalandı" yanlışlıkla asla gösterilmez. */
function useCopyFeedback() {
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
      <Button variant="ghost" onClick={() => setOpen((o) => !o)} aria-label="Komut">
        <Terminal size={15} /> {label ?? "Komut"}
      </Button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-96 rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl shadow-black/50">
          <code className="block select-text break-all rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs leading-5 text-slate-200">
            {command}
          </code>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span aria-live="polite">
              <Button
                variant="subtle"
                className="!px-3 !py-1.5 text-xs"
                onClick={() => void copy(command)}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Kopyalandı" : "Kopyala"}
              </Button>
            </span>
            <span className="text-xs text-slate-500">
              {selection.length === 0 ? "Tüm paketler" : `Seçili ${selection.length} paket`}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400">{DESCRIPTIONS[source]}</p>
        </div>
      )}
    </div>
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
      aria-label="Terminal komutunu kopyala"
      title="Terminal komutunu kopyala"
      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-slate-500 transition-colors hover:text-indigo-300"
    >
      {copied ? <Check size={14} className="text-emerald-400" /> : <Terminal size={14} />}
      {copied && <span className="text-xs text-emerald-400">Kopyalandı</span>}
    </button>
  );
}
