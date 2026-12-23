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
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const close = useCallback(() => onCloseRef.current(), []);

  useEscape(true, close);
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [containerRef, close]);

  const known = CHANGELOG.some((release) => release.version === version);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onMouseDown={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-card border border-edge-strong bg-surface-2 shadow-[0_20px_48px_var(--uf-shadow)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-edge px-5 py-3.5">
          <h2 id="release-notes-title" className="text-sm font-semibold text-ink">
            {t("releaseNotes")}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("close")}
            className="cursor-pointer rounded-control p-1 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[65vh] space-y-5 overflow-y-auto p-5">
          {!known && (
            <p className="font-mono text-xs text-accent-text">
              {t("developmentBuildV")}
              {version}
            </p>
          )}
          {CHANGELOG.map((release) => (
            <div key={release.version}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-[13px] font-semibold text-ink">v{release.version}</p>
                <span className="font-mono text-xs text-ink-muted">{release.date}</span>
                {release.version === version && <Badge tone="green">{t("thisVersion")}</Badge>}
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-secondary">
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
