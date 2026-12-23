import { t } from "../i18n";
import { useState } from "react";
import { Cpu, Zap, Gauge, ExternalLink } from "lucide-react";
import { api, nvidiaFriendlyVersion } from "../lib/api";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState, PageHeader } from "./ui";
import { PkgStatusBadge } from "./RunControls";

export function DriversView() {
  const {
    gpus,
    winget,
    pinned,
    wingetError,
    wingetLoading,
    upgrade,
    upgrading,
    pkgRun,
    openNvidiaAfterUpdate,
    setOpenNvidiaAfterUpdate,
  } = useStore();
  const [nvidiaMsg, setNvidiaMsg] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  const nvidiaUpdates = (winget ?? []).filter((p) => /nvidia/i.test(p.id + p.name));
  const hasNvidiaGpu = gpus.some((g) => /nvidia/i.test(g.name));

  const openNvidiaApp = async () => {
    setLaunching(true);
    setNvidiaMsg(null);
    try {
      await api.launchNvidiaApp();
    } catch (e) {
      setNvidiaMsg(typeof e === "string" ? e : String(e));
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("driversGpu")}
        subtitle={t("graphicsDriverStatusAndNvidiaTools")}
        actions={
          hasNvidiaGpu ? (
            <Button variant="ghost" busy={launching} onClick={openNvidiaApp}>
              <ExternalLink size={14} /> {t("openNvidiaApp")}
            </Button>
          ) : undefined
        }
      />

      {nvidiaMsg && (
        <Card className="border-amber-500/30 border-l-2 border-l-amber-400 p-3.5 text-xs text-amber-200">
          {nvidiaMsg}
        </Card>
      )}

      {gpus.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Cpu size={20} />}
            title={t("gpuInformationUnavailable")}
            description={t("graphicsAdapterDetailsAreOnlyAvailable")}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {gpus.map((g) => {
            const isNvidia = /nvidia/i.test(g.name);
            const friendly = isNvidia ? nvidiaFriendlyVersion(g.driverVersion) : null;
            return (
              <Card key={g.name} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-control border border-edge bg-surface-2 p-2">
                      <Gauge
                        size={16}
                        className={isNvidia ? "text-emerald-400" : "text-ink-secondary"}
                      />
                    </div>
                    <div>
                      <p className="text-[13px] font-medium text-ink">{g.name}</p>
                      <p className="text-xs text-ink-muted">
                        {t("driverDate")} {g.driverDate || t("unknown")}
                      </p>
                    </div>
                  </div>
                  {isNvidia && <Badge tone="green">NVIDIA</Badge>}
                </div>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="font-mono text-xl font-semibold text-ink tabular-nums">
                    {friendly ?? g.driverVersion}
                  </span>
                  {friendly && (
                    <span className="font-mono text-[11px] text-ink-muted">
                      (WDDM {g.driverVersion})
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="p-4">
        <h2 className="text-[13px] font-semibold text-ink">{t("nvidiaUpdates")}</h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-muted">
          {t("updateNvidiaPackagesFoundByWinget")}
        </p>
        {wingetError || wingetLoading || !winget ? (
          <p className="text-[13px] text-ink-secondary">{t("nvidiaUpdatesCouldNotBeVerified")}</p>
        ) : nvidiaUpdates.length === 0 ? (
          <p className="text-[13px] text-ink-secondary">{t("noPendingNvidiaPackageUpdatesCheck")}</p>
        ) : (
          <ul className="divide-y divide-edge">
            {nvidiaUpdates.map((p) => {
              const run = pkgRun[p.id];
              return (
                <li key={p.id} className="flex items-center justify-between gap-4 py-2.5">
                  <div>
                    <p className="text-[13px] font-medium text-ink">{p.name}</p>
                    <p className="font-mono text-xs text-ink-muted tabular-nums">
                      {p.version} → <span className="text-emerald-400">{p.available}</span>
                    </p>
                  </div>
                  {run ? (
                    <PkgStatusBadge state={run} />
                  ) : (
                    <Button
                      variant="subtle"
                      className="!px-2.5 !py-1 text-xs"
                      disabled={upgrading || pinned.has(p.id)}
                      onClick={() => upgrade([p.id])}
                    >
                      <Zap size={12} /> {pinned.has(p.id) ? t("pinned") : t("updateAction")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 space-y-3 border-t border-edge pt-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink-secondary">
            <input
              type="checkbox"
              checked={openNvidiaAfterUpdate}
              onChange={(e) => setOpenNvidiaAfterUpdate(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer rounded-xs border-edge-strong bg-canvas accent-[var(--uf-accent)]"
            />
            {t("openNvidiaAppAfterAnNvidia")}
          </label>
          {hasNvidiaGpu && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                disabled={upgrading}
                onClick={async () => {
                  setNvidiaMsg(null);
                  try {
                    await api.openNvidiaDownload();
                  } catch (error) {
                    setNvidiaMsg(String(error));
                  }
                }}
              >
                <ExternalLink size={14} /> {t("nvidiaAppDownloadPage")}
              </Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
