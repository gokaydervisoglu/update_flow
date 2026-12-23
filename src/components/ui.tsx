import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes } from "react";
import { Loader2, Search } from "lucide-react";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "ghost" | "danger" | "subtle";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-fg font-semibold hover:bg-accent-hover disabled:bg-surface-2 disabled:text-ink-muted disabled:border disabled:border-edge",
  ghost:
    "border border-edge bg-transparent text-ink-secondary hover:border-edge-strong hover:bg-surface hover:text-ink disabled:opacity-45",
  danger:
    "border border-danger-border bg-danger-solid text-danger-fg hover:bg-danger-solid-hover disabled:bg-surface-2 disabled:text-ink-muted disabled:border-edge",
  subtle:
    "border border-edge-strong bg-surface-2 text-ink hover:bg-surface-hover disabled:opacity-45",
};

export function Button({
  variant = "primary",
  busy = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  busy?: boolean;
}) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-control px-3.5 py-2 text-[13px] font-medium tracking-[-0.005em] transition-colors disabled:cursor-not-allowed",
        variants[variant],
        className,
      )}
      disabled={disabled || busy}
      {...rest}
    >
      {busy && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  // #17: backdrop-blur, WebKitGTK + NVIDIA'da siyah dikdörtgen çiziyor.
  return (
    <div className={cx("uf-card rounded-card border border-edge bg-surface", className)}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge pb-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold tracking-[-0.015em] text-ink">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-secondary">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SearchInput({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={cx("relative min-w-0 flex-1", className)}>
      <Search
        size={14}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
      />
      <input
        {...rest}
        className="w-full rounded-control border border-edge bg-surface py-2 pl-9 pr-3 text-[13px] text-ink placeholder:text-ink-muted transition-colors focus:border-accent-border focus:outline-none"
      />
    </div>
  );
}

export function Badge({
  tone = "default",
  children,
  className,
}: {
  tone?: "default" | "green" | "amber" | "violet" | "rose";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    default: "border-edge bg-surface-2 text-ink-secondary",
    green: "border-ok-border bg-ok-bg text-ok",
    amber: "border-warn-border bg-warn-bg text-warn",
    violet: "border-accent-border bg-accent-soft text-accent-text",
    rose: "border-danger-border bg-danger-bg text-danger",
  };
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-badge border px-2 py-0.5 text-[11px] font-medium leading-4",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-14 text-center">
      <div className="rounded-card border border-edge bg-surface-2 p-3.5 text-ink-muted">
        {icon}
      </div>
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="max-w-sm text-xs leading-5 text-ink-secondary">{description}</p>}
    </div>
  );
}
