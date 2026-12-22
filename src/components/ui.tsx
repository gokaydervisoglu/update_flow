import type { ReactNode, ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "ghost" | "danger" | "subtle";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/25 hover:from-indigo-400 hover:to-violet-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none",
  ghost:
    "border border-slate-700/80 bg-slate-900/40 text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-50",
  danger:
    "bg-rose-600/90 text-white hover:bg-rose-500 disabled:bg-slate-700 disabled:text-slate-400",
  subtle:
    "bg-slate-800/80 text-slate-200 hover:bg-slate-700 disabled:opacity-50",
};

export function Button({
  variant = "primary",
  busy = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  busy?: boolean;
}) {
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed",
        variants[variant],
        className,
      )}
      disabled={disabled || busy}
      {...rest}
    >
      {busy && <Loader2 size={15} className="animate-spin" />}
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
    <div className={cx("uf-card rounded-2xl border border-slate-800/80 bg-slate-900/50", className)}>
      {children}
    </div>
  );
}

/**
 * Dashboard başlık kartının süs katmanı (iki yumuşak renk lekesi).
 *
 * #17: WebKitGTK + NVIDIA'da `blur` filtresi siyah dikdörtgen çizdiği için
 * burada bulanıklaştırma filtresi kullanılmaz; aynı yumuşaklığı kenara doğru
 * saydamlaşan radyal degrade verir. CSS her iki platformda aynıdır.
 */
export function HeroGlow() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-radial from-indigo-600/20 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 right-32 h-64 w-64 rounded-full bg-radial from-violet-600/10 to-transparent"
      />
    </>
  );
}

export function Badge({
  tone = "default",
  children,
}: {
  tone?: "default" | "green" | "amber" | "violet" | "rose";
  children: ReactNode;
}) {
  const tones = {
    default: "bg-slate-800 text-slate-300",
    green: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
    amber: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
    violet: "bg-violet-500/15 text-violet-300 border border-violet-500/30",
    rose: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        tones[tone],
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
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="rounded-2xl bg-slate-800/60 p-4 text-slate-400">{icon}</div>
      <p className="text-base font-medium text-slate-200">{title}</p>
      {description && <p className="max-w-sm text-sm text-slate-400">{description}</p>}
    </div>
  );
}
