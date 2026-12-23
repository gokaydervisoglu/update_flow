import { t } from "../i18n";
import { useState } from "react";
import { Ban, Check, Clock, SkipForward, Terminal } from "lucide-react";
import { useStore } from "../store";
import { snoozeUntilDays } from "../lib/tracking";
import { manualCommand } from "../lib/manualCommands";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
import { useCopyFeedback } from "./ManualCommandButton";
import { Button } from "./ui";
import { SkipModal } from "./SkipModal";

export function LinuxSkipped() {
  const [open, setOpen] = useState(false);
  const { skipped, upgrading } = useStore();
  if (!skipped?.length && !open) return null;
  return (
    <>
      <Button
        variant="ghost"
        disabled={upgrading}
        onClick={() => setOpen(true)}
        className="!border-warn-border !bg-warn-bg !px-3 !py-1.5 text-xs !text-warn hover:opacity-85"
      >
        <Ban size={13} className="text-warn" /> {t("skippedCount")}
        {skipped.length})
      </Button>
      {open && <SkipModal onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Linux paket satırlarındaki 3 nokta (`⋯`) işlem menüsü.
 * Terminal komutu kopyalama, sürüm atlama, 7 gün erteleme ve kalıcı atlama
 * işlemlerini tek erişilebilir menüde toplar.
 */
export function LinuxRowActions({
  source,
  name,
  version,
  disabled,
}: {
  source: "apt" | "snap";
  name: string;
  version?: string;
  disabled: boolean;
}) {
  const { skipPackagePermanent } = useStore();
  const { copied, copy } = useCopyFeedback();
  const id = source + ":" + name;

  const items: ActionMenuItem[] = [
    {
      id: "copy-cmd",
      label: copied ? t("copied") : t("copyTerminalCommand"),
      icon: copied ? <Check size={13} className="text-ok" /> : <Terminal size={13} />,
      onSelect: () => void copy(manualCommand(source, [name])),
    },
    ...(version
      ? [
          {
            id: "skip-version",
            label: t("skipVersion"),
            hint: version,
            title: t("skipThisVersionHint", version),
            icon: <SkipForward size={13} />,
            dividerBefore: true,
            disabled,
            onSelect: () => void skipPackagePermanent(id, name, { skippedVersion: version }),
          } satisfies ActionMenuItem,
        ]
      : []),
    {
      id: "snooze-7d",
      label: t("snooze7d"),
      title: t("snooze7DaysHint"),
      icon: <Clock size={13} />,
      dividerBefore: !version,
      disabled,
      onSelect: () => void skipPackagePermanent(id, name, { snoozeUntil: snoozeUntilDays(7) }),
    },
    {
      id: "skip-perm",
      label: t("skip"),
      title: t("hideFromUpdateflowRestoreItFrom"),
      icon: <Ban size={13} />,
      tone: "danger",
      disabled,
      onSelect: () => void skipPackagePermanent(id, name),
    },
  ];

  return (
    <ActionMenu
      label={`${name} · ${t("packageActions")}`}
      items={items}
      feedback={copied ? t("copied") : null}
    />
  );
}

// Eski seçimler, tarama veya atlama sonrasında komuta sızmamalı.
export function useLinuxSelection(source: "apt" | "snap", names: string[]) {
  const { skipped, skipError } = useStore();
  const [choices, setSelected] = useState<Set<string>>(new Set());
  const selected = new Set(names.filter((name) => choices.has(name)));
  const limited = skipped?.some((item) => item.id.startsWith(source + ":"));
  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const commandNames = selected.size || !limited ? [...selected] : names;
  return {
    selected,
    setSelected,
    toggle,
    limited,
    commandNames,
    canCopy: !skipError && (!limited || names.length > 0),
  };
}
