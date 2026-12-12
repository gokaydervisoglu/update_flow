import { t } from "../i18n";
import { useState } from "react";
import { Ban } from "lucide-react";
import { useStore } from "../store";
import { Button } from "./ui";
import { SkipModal } from "./SkipModal";

export function LinuxSkipped() {
  const [open, setOpen] = useState(false);
  const { skipped, upgrading } = useStore();
  if (!skipped?.length && !open) return null;
  return (
    <>
      <Button variant="ghost" disabled={upgrading} onClick={() => setOpen(true)}>
        <Ban size={15} className="text-amber-400" /> {t("skippedCount")}
        {skipped.length})
      </Button>
      {open && <SkipModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function LinuxSkip({
  source,
  name,
  disabled,
}: {
  source: "apt" | "snap";
  name: string;
  disabled: boolean;
}) {
  const { skipPackagePermanent } = useStore();
  return (
    <Button
      variant="ghost"
      disabled={disabled}
      className="!px-2 !py-1 text-xs"
      title={t("hideFromUpdateflowRestoreItFrom")}
      onClick={() => void skipPackagePermanent(source + ":" + name, name)}
    >
      {t("skip")}
    </Button>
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
