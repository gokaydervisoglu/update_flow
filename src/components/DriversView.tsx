import { t } from "../i18n";
import { useState } from "react";
import { Cpu, Zap, Gauge, ExternalLink } from "lucide-react";
import { api, nvidiaFriendlyVersion } from "../lib/api";
import { useStore } from "../store";
import { Badge, Button, Card, EmptyState } from "./ui";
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{t("driversGpu")}</h1>
          <p className="text-sm text-slate-400">{t("graphicsDriverStatusAndNvidiaTools")}</p>
        </div>
        {hasNvidiaGpu && (
          <Button variant="ghost" busy={launching} onClick={openNvidiaApp}>
            <ExternalLink size={15} /> {t("openNvidiaApp")}
          </Button>
        )}
      </div>

      {nvidiaMsg && (
        <Card className="border-amber-500/30 p-4 text-sm text-amber-200">{nvidiaMsg}</Card>
      )}

      {gpus.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Cpu size={22} />}
            title={t("gpuInformationUnavailable")}
            description={t("graphicsAdapterDetailsAreOnlyAvailable")}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {gpus.map((g) => {
            const isNvidia = /nvidia/i.test(g.name);
            const friendly = isNvidia ? nvidiaFriendlyVersion(g.driverVersion) : null;
            return (
              <Card key={g.name} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-slate-800/70 p-2.5">
                      <Gauge
                        size={18}
                        className={isNvidia ? "text-emerald-400" : "text-slate-300"}
                      />
                    </div>
                    <div>
                      <p className="font-medium text-slate-200">{g.name}</p>
                      <p className="text-xs text-slate-500">
                        {t("driverDate")} {g.driverDate || t("unknown")}
                      </p>
                    </div>
                  </div>
                  {isNvidia && <Badge tone="green">NVIDIA</Badge>}
                </div>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="text-2xl font-semibold text-white">
                    {friendly ?? g.driverVersion}
                  </span>
                  {friendly && (
                    <span className="text-xs text-slate-500">(WDDM {g.driverVersion})</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="p-5">
        <h2 className="mb-1 text-sm font-semibold text-slate-200">{t("nvidiaUpdates")}</h2>
        <p className="mb-4 text-xs text-slate-500">{t("updateNvidiaPackagesFoundByWinget")}</p>
        {wingetError || wingetLoading || !winget ? (
          <p className="text-sm text-slate-400">{t("nvidiaUpdatesCouldNotBeVerified")}</p>
        ) : nvidiaUpdates.length === 0 ? (
          <p className="text-sm text-slate-400">{t("noPendingNvidiaPackageUpdatesCheck")}</p>
        ) : (
          <ul className="divide-y divide-slate-800/60">
            {nvidiaUpdates.map((p) => {
              const run = pkgRun[p.id];
              return (
                <li key={p.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm text-slate-200">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      {p.version} → <span className="text-emerald-400">{p.available}</span>
                    </p>
                  </div>
                  {run ? (
                    <PkgStatusBadge state={run} />
                  ) : (
                    <Button
                      variant="subtle"
                      className="!px-3 !py-1.5 text-xs"
                      disabled={upgrading || pinned.has(p.id)}
                      onClick={() => upgrade([p.id])}
                    >
                      <Zap size={13} /> {pinned.has(p.id) ? t("pinned") : t("updateAction")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 space-y-3 border-t border-slate-800/60 pt-4">
          <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={openNvidiaAfterUpdate}
              onChange={(e) => setOpenNvidiaAfterUpdate(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-indigo-500"
            />
            {t("openNvidiaAppAfterAnNvidia")}
          </label>
          <div className="flex flex-wrap gap-2">
            {hasNvidiaGpu && (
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
                <ExternalLink size={15} /> {t("nvidiaAppDownloadPage")}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
