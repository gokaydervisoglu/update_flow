import { t } from "../i18n";
import { CheckCircle2, Loader2, AlertTriangle, CircleSlash } from "lucide-react";
import { useLogs, useStore } from "../store";
import { Card, cx } from "./ui";

export function ActivityCard() {
  const { activity } = useLogs();
  const { pkgRun } = useStore();
  if (!activity) return null;
  const { source, state, stage } = activity;
  const live = state === "running" || state === "checking";
  const Icon = live
    ? Loader2
    : state === "success"
      ? CheckCircle2
      : state === "cancelled"
        ? CircleSlash
        : AlertTriangle;
  const queue = source === "WinGet" && live ? Object.entries(pkgRun) : [];
  const current = queue.find(([, row]) => row.status === "running");
  const completed = queue.filter(([, row]) => !["running", "queued"].includes(row.status)).length;
  const steps = [
    t("update"),
    ...(source.includes("APT") || source === "Snap" ? [t("verification")] : []),
    t("result"),
  ];
  const index = state === "running" ? 0 : state === "checking" ? 1 : steps.length - 1;
  const tone = live
    ? "text-indigo-300"
    : state === "success"
      ? "text-emerald-300"
      : state === "failed"
        ? "text-rose-300"
        : "text-amber-300";
  return (
    <Card className="p-4">
      <div role="status" className={cx("flex items-center gap-3 text-sm", tone)}>
        <Icon size={18} className={cx("shrink-0", live && "motion-safe:animate-spin")} />
        <span className="break-words">
          {source} · {current ? current[0] : stage}
        </span>
        {queue.length > 0 && (
          <span className="ml-auto whitespace-nowrap">
            {completed}/{queue.length} {t("processed")}
          </span>
        )}
      </div>
      <ol className="mt-3 flex gap-2 text-xs">
        {steps.map((step, i) => (
          <li
            key={step}
            aria-current={index === i ? "step" : undefined}
            className={cx(
              "flex-1 border-t-2 pt-2 motion-safe:transition-colors",
              i === index
                ? tone + " border-current"
                : i < index
                  ? "border-slate-500 text-slate-400"
                  : "border-slate-800 text-slate-500",
            )}
          >
            {step}
          </li>
        ))}
      </ol>
    </Card>
  );
}
