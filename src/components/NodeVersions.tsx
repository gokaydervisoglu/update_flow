import { useState } from "react";
import { Code2 } from "lucide-react";
import { t } from "../i18n";
import type { DeveloperItem } from "../types";
import { Badge, Button, Card } from "./ui";

export function NodeVersions({
  items,
  busy,
  onReview,
  onReset,
}: {
  items: DeveloperItem[];
  busy: boolean;
  onReview: (item: DeveloperItem) => void;
  onReset: () => void;
}) {
  const [id, setId] = useState("");
  const nodes = items.filter(
    (row) => row.source === "NVM" && row.name === "Node.js" && !row.nodeAction,
  );
  const current = nodes.find((row) => row.isDefault);
  const switches = items.filter((row) => row.nodeAction === "setDefault");
  const releases = items.filter((row) => row.nodeAction === "installMajor");
  const selected = items.find((row) => row.nodeAction && row.id === id);
  if (!nodes.length)
    return (
      <Card className="p-5 text-sm text-slate-400">{busy ? t("scanning") : t("emptyNodes")}</Card>
    );
  return (
    <Card className="divide-y divide-slate-800 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-500/10 p-3 text-emerald-400">
            <Code2 size={20} />
          </div>
          <div>
            <h2 className="font-semibold text-white">Node.js</h2>
            <p className="mt-1 text-xs text-slate-400">NVM</p>
          </div>
        </div>
        {current && <Badge tone="green">{t("nodeDefault", current.current)}</Badge>}
      </div>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="node-version" className="mr-auto font-medium text-slate-200">
            {t("nodeChoice")}
          </label>
          <select
            id="node-version"
            value={selected?.id ?? ""}
            disabled={busy || !current}
            className="w-52 max-w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-slate-100 focus:border-indigo-400"
            onChange={(event) => {
              setId(event.target.value);
              onReset();
            }}
          >
            <option value="">{t("chooseVersion")}</option>
            <optgroup label={t("installedVersions")}>
              {[...nodes].reverse().map((node) => {
                const option = switches.find((row) => row.target === node.current);
                return (
                  <option key={node.id} value={option?.id ?? node.id} disabled={!option}>
                    {node.current} {node.channel}
                  </option>
                );
              })}
            </optgroup>
            {!!releases.length && (
              <optgroup label={t("availableVersions")}>
                {releases.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.target} {row.channel}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <Button
            disabled={busy || !selected?.command}
            onClick={() => selected && onReview(selected)}
          >
            {selected?.nodeAction === "installMajor" ? t("reviewInstall") : t("reviewSwitch")}
          </Button>
        </div>
        <p className="max-w-prose text-sm leading-6 text-slate-400">{t("nodeScope")}</p>
        {!current && <p className="text-amber-300">{t("noDefault")}</p>}
        {current && !switches.length && nodes.length > 1 && (
          <p className="text-amber-300">{t("switchUnavailable")}</p>
        )}
        {selected && (
          <p className="max-h-32 overflow-auto break-words rounded-lg bg-slate-950/60 p-3 text-xs leading-5 text-slate-300">
            {selected.note}
          </p>
        )}
      </div>
    </Card>
  );
}
