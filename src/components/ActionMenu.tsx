import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Check, MoreHorizontal } from "lucide-react";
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
 * Esc, dışarı tıklama ve odak ayrılması menüyü kapatır; yön tuşlarıyla gezinmeyi destekler;
 * viewport'un alt kenarına yakınsa yukarı açılır.
 */
export function ActionMenu({
  label,
  items,
  feedback,
  disabled = false,
  size = "sm",
  align = "right",
  className,
}: {
  label: string;
  items: ActionMenuItem[];
  /** Menü kapandıktan sonra tetikleyicide gösterilecek kısa onay metni (örn. "Kopyalandı"). */
  feedback?: string | null;
  disabled?: boolean;
  size?: "sm" | "md";
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeAndFocusTrigger = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEscape(open, closeAndFocusTrigger);

  useEffect(() => {
    if (!open) return;
    const enabledItems = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not([disabled])',
    );
    enabledItems?.[0]?.focus();
  }, [open]);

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

  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const enabled = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [],
    );
    if (enabled.length === 0) return;
    e.preventDefault();
    const currentIdx = enabled.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Home") {
      enabled[0].focus();
    } else if (e.key === "End") {
      enabled[enabled.length - 1].focus();
    } else if (e.key === "ArrowDown") {
      enabled[(currentIdx + 1) % enabled.length].focus();
    } else if (e.key === "ArrowUp") {
      enabled[(currentIdx - 1 + enabled.length) % enabled.length].focus();
    }
  };

  const handleRootBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!open) return;
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && !rootRef.current?.contains(nextTarget)) {
      setOpen(false);
    }
  };

  const showFeedback = Boolean(feedback && !open);

  return (
    <div
      ref={rootRef}
      onBlur={handleRootBlur}
      className={cx("relative inline-flex items-center gap-1.5", className)}
    >
      <span role="status" aria-live="polite" className="sr-only">
        {feedback ?? ""}
      </span>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={showFeedback ? `${label} · ${feedback}` : label}
        title={showFeedback ? feedback ?? label : label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleOpen}
        className={cx(
          "inline-flex cursor-pointer items-center justify-center rounded-control border transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          size === "sm" ? "h-7 w-7" : "h-8 w-8",
          showFeedback
            ? "border-ok-border bg-ok-bg text-ok"
            : open
              ? "border-edge-strong bg-surface-2 text-ink"
              : "border-edge bg-transparent text-ink-secondary hover:border-edge-strong hover:bg-surface-2 hover:text-ink",
        )}
      >
        {showFeedback ? (
          <Check size={size === "sm" ? 14 : 15} />
        ) : (
          <MoreHorizontal size={size === "sm" ? 15 : 16} />
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKeyDown}
          className={cx(
            "absolute z-40 w-56 rounded-card border border-edge-strong bg-surface-2 p-1 shadow-[0_12px_28px_var(--uf-shadow)]",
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
                    ? "text-danger hover:bg-danger-bg focus-visible:bg-danger-bg"
                    : item.tone === "warn"
                      ? "text-warn hover:bg-warn-bg focus-visible:bg-warn-bg"
                      : "text-ink hover:bg-surface-hover focus-visible:bg-surface-hover",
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
