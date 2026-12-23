import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { useEscape } from "../lib/useEscape";
import { cx } from "./ui";

export interface ActionMenuItem {
  id: string;
  label: string;
  hint?: string;
  title?: string;
  icon?: ReactNode;
  tone?: "default" | "danger" | "warn";
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

/**
 * Üç nokta (`⋯`) taşma menüsü.
 * Satır içi veya başlık çubuğundaki ikincil aksiyonları tek bir erişilebilir menüde toplar.
 * Esc ve dışarı tıklama menüyü kapatır; viewport'un alt kenarına yakınsa yukarı açılır.
 */
export function ActionMenu({
  label,
  items,
  disabled = false,
  size = "sm",
  align = "right",
  className,
}: {
  label: string;
  items: ActionMenuItem[];
  disabled?: boolean;
  size?: "sm" | "md";
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setOpen(false), []);
  useEscape(open, close);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  if (items.length === 0) return null;

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setDropUp(rect.bottom > 0 && window.innerHeight - rect.bottom < 220);
    }
    setOpen((prev) => !prev);
  };

  return (
    <div ref={rootRef} className={cx("relative inline-flex", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleOpen}
        className={cx(
          "inline-flex cursor-pointer items-center justify-center rounded-control border transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          size === "sm" ? "h-7 w-7" : "h-8 w-8",
          open
            ? "border-edge-strong bg-surface-2 text-ink"
            : "border-edge bg-transparent text-ink-secondary hover:border-edge-strong hover:bg-surface-2 hover:text-ink",
        )}
      >
        <MoreHorizontal size={size === "sm" ? 15 : 16} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={label}
          className={cx(
            "absolute z-40 w-56 rounded-card border border-edge-strong bg-surface-2 p-1 shadow-xl shadow-black/70",
            align === "right" ? "right-0" : "left-0",
            dropUp ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
        >
          {items.map((item) => (
            <div key={item.id}>
              {item.dividerBefore && <div role="separator" className="my-1 h-px bg-edge" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.title}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  item.onSelect();
                }}
                className={cx(
                  "flex w-full cursor-pointer items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  item.tone === "danger"
                    ? "text-rose-400 hover:bg-rose-500/12"
                    : item.tone === "warn"
                      ? "text-amber-300 hover:bg-amber-500/12"
                      : "text-ink hover:bg-surface-hover",
                )}
              >
                {item.icon && (
                  <span className="shrink-0 opacity-80" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint && (
                  <span className="shrink-0 font-mono text-[10px] text-ink-muted tabular-nums">
                    {item.hint}
                  </span>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
