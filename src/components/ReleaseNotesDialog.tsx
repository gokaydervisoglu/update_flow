import { t, language } from "../i18n";
import english from "../i18n/releases.en.json";
import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { X } from "lucide-react";
import { CHANGELOG } from "../lib/changelog";
import { useEscape } from "../lib/useEscape";
import { Badge } from "./ui";

const translations: Record<string, string[]> = english;

/**
 * Sürüm notları penceresi: en yeni sürüm en üstte. Kurulu sürümün girişinde
 * "Bu sürüm" rozeti; kurulu sürüm listede yoksa (geliştirme derlemesi) en üstte
 * "Geliştirme sürümü" satırı. Esc ve pencerenin dışına basma kapatır.
 *
 * `containerRef`: açan düğme ile bu pencerenin birlikte durduğu kap (Sidebar).
 * Dışarı tıklama kalıbı bu kaptan dışarıyı "dışarı" sayar; düğmeye basmak
 * pencereyi kapatıp yeniden açmaz.
 */
export function ReleaseNotesDialog({
  version,
  onClose,
  containerRef,
}: {
  version: string;
  onClose: () => void;
  containerRef: RefObject<HTMLDivElement>;
}) {
  // En son kapatma işlevi ref'te tutulur: `onClose` her render'da yeniden oluşsa
  // dinleyiciler yalnız bir kez abone olur.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const close = useCallback(() => onCloseRef.current(), []);

  useEscape(true, close);
  // Dışarı tıklama kalıbı (Görev 7): hedef kaptın içinde değilse kapat.
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [containerRef, close]);

  const known = CHANGELOG.some((release) => release.version === version);

  // Arka plan kaptın içinde kaldığı için (pencere kapta çizilir) belge dinleyicisi
  // onu "dışarı" saymaz; arka plana basma burada kapatır.
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={close}
    >
      {/* Pencereye basma arka plana sıçramaz (kapatmaz); metin seçilebilir. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 id="release-notes-title" className="text-base font-semibold text-white">
            {t("releaseNotes")}
          </h2>
          <button
            onClick={close}
            aria-label={t("close")}
            className="text-slate-500 transition-colors hover:text-slate-300"
          >
            <X size={18} />
          </button>
        </div>
        <div className="max-h-[65vh] space-y-5 overflow-y-auto p-5">
          {!known && (
            <p className="text-sm text-indigo-300">
              {t("developmentBuildV")}
              {version}
            </p>
          )}
          {CHANGELOG.map((release) => (
            <div key={release.version}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-white">v{release.version}</p>
                <span className="text-xs text-slate-500">{release.date}</span>
                {release.version === version && <Badge tone="green">{t("thisVersion")}</Badge>}
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
                {(language === "en"
                  ? (translations[release.version] ?? release.highlights)
                  : release.highlights
                ).map((highlight, i) => (
                  <li key={i}>{highlight}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
