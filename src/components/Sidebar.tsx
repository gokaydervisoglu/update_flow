import { AppUpdate } from "./AppUpdate";
import { t } from "../i18n";
import { useRef, useState } from "react";
import {
  LayoutDashboard,
  Package,
  MonitorCog,
  Cpu,
  ScrollText,
  Stethoscope,
  Settings,
  RefreshCw,
  Boxes,
  Code2,
  HardDrive,
  AppWindow,
  Layers,
  History,
} from "lucide-react";
import type { ViewId } from "../types";
import { isSidebarViewVisible, type UiPreferences } from "../lib/uiPreferences";
import { useStore } from "../store";
import { cx } from "./ui";
import { ReleaseNotesDialog } from "./ReleaseNotesDialog";

type NavItem = { id: ViewId; label: string; icon: typeof Package };

/** Platform'a göre nav öğelerini döndürür. Platform henüz bilinmiyorsa
 *  (açılış) yalnız ortak öğeler gösterilir: Windows menüsü bir Linux
 *  makinesinde açılışta yanıp sönmez (D4.2). */
function navItems(platform: string): NavItem[] {
  const common: NavItem[] = [
    { id: "dashboard", label: t("overview"), icon: LayoutDashboard },
    { id: "history", label: t("updateHistory"), icon: History },
    { id: "log", label: t("activityLog"), icon: ScrollText },
    { id: "diagnostics", label: t("diagnostics"), icon: Stethoscope },
    { id: "settings", label: t("settings"), icon: Settings },
  ];

  if (platform === "linux") {
    return [
      common[0],
      { id: "linux-apps", label: t("applications"), icon: AppWindow },
      { id: "apt", label: t("systemPackages"), icon: HardDrive },
      { id: "snap", label: "Snap", icon: Boxes },
      { id: "linux-sources", label: t("linuxSourcesTitle"), icon: Layers },
      { id: "developer", label: t("developerTitle"), icon: Code2 },
      ...common.slice(1),
    ];
  }

  if (platform === "windows") {
    return [
      common[0],
      { id: "winget", label: t("applications"), icon: Package },
      { id: "windows-update", label: "Windows Update", icon: MonitorCog },
      { id: "drivers", label: t("driversGpu"), icon: Cpu },
      ...common.slice(1),
    ];
  }

  // Bilinmeyen platform (açılış) ve diğerleri: yalnız ortak öğeler.
  return common;
}

export function Sidebar({
  view,
  onSelect,
  developerEnabled = true,
  uiPrefs,
}: {
  developerEnabled?: boolean;
  uiPrefs?: UiPreferences;
  view: ViewId;
  onSelect: (v: ViewId) => void;
}) {
  const {
    platform,
    winget,
    wu,
    linuxApps,
    apt,
    snap,
    linuxSources,
    upgrading,
    busyIds,
    sys,
    appVersion,
  } = useStore();
  const [notesOpen, setNotesOpen] = useState(false);
  // Sürüm düğmesi ile sürüm notları penceresinin birlikte durduğu kap: dışarı tıklama
  // kalıbı (Görev 7) bu kaptan dışarıyı "dışarı" sayar.
  const notesRef = useRef<HTMLDivElement>(null);

  const items = navItems(platform).filter((item) =>
    uiPrefs
      ? isSidebarViewVisible(item.id, uiPrefs, developerEnabled)
      : developerEnabled || item.id !== "developer",
  );
  const showBadges = uiPrefs?.showSidebarBadges ?? true;
  const showSystemCard = uiPrefs?.showSystemCardInSidebar ?? true;

  // Platform'a göre sayaçlar.
  const countFor = (id: ViewId): number | null => {
    if (platform === "linux") {
      if (id === "linux-apps") return linuxApps?.length ?? 0;
      if (id === "apt") return apt?.length ?? 0;
      if (id === "snap") return snap?.length ?? 0;
      if (id === "linux-sources")
        return linuxSources?.items.filter((i) => i.status === "update").length ?? 0;
      return null;
    }
    // Windows
    if (id === "winget") return winget?.length ?? 0;
    if (id === "windows-update") return wu?.length ?? 0;
    return null;
  };

  return (
    <aside className="uf-sidebar flex w-60 overflow-y-auto shrink-0 flex-col border-r border-slate-800/80 bg-slate-950/80 p-4">
      <div className="mb-8 flex items-center gap-3 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/30">
          <RefreshCw size={18} className={cx("text-white", upgrading && "animate-spin")} />
        </div>
        <div>
          <p className="text-sm font-semibold tracking-wide text-white">UpdateFlow</p>
          <p className="text-[11px] text-slate-500">{t("updateCenter")}</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {items.map(({ id, label, icon: Icon }) => {
          const active = view === id;
          const raw = countFor(id);
          const badge = showBadges && raw !== null && raw > 0 ? raw : null;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={cx(
                "uf-nav-item flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                active
                  ? "bg-indigo-500/15 font-medium text-indigo-300"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200",
              )}
            >
              <Icon size={17} />
              <span className="flex-1 text-left">{label}</span>
              {id === "developer" && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  {t("betaBadge")}
                </span>
              )}
              {badge !== null && (
                <span className="rounded-full bg-indigo-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {sys && showSystemCard && (
        <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3 text-[11px] leading-5 text-slate-500">
          <p className="truncate font-medium text-slate-400">{sys.computerName}</p>
          <p className="truncate">{sys.osName}</p>
          {platform === "windows" ? (
            <p>
              {t("build")} {sys.build}
            </p>
          ) : (
            <p>
              {t("kernel")} {sys.build}
            </p>
          )}
        </div>
      )}

      {/* Kurulu sürüm ve sürüm notları. Tarayıcıda (vite dev) sürüm okunamaz:
          appVersion null olur ve düğme çizilmez. Düğme ile pencere tek bir kaptadır;
          kap `display: contents` olduğundan düğme kenar çubuğunun esnek öğesi olarak
          kalır (yerleşim değişmez). */}
      {appVersion && (
        <div ref={notesRef} className="contents">
          <div className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/40 px-3 py-1.5 text-xs text-slate-500 transition-colors hover:border-slate-700">
            <button
              onClick={() => setNotesOpen(true)}
              aria-label={t("releaseNotesLink")}
              className="flex-1 cursor-pointer py-0.5 text-left text-xs text-slate-400 transition-colors hover:text-slate-200"
            >
              v{appVersion}
            </button>
            <AppUpdate busy={upgrading || busyIds?.size > 0} />
          </div>
          {notesOpen && (
            <ReleaseNotesDialog
              version={appVersion}
              onClose={() => setNotesOpen(false)}
              containerRef={notesRef}
            />
          )}
        </div>
      )}
    </aside>
  );
}
