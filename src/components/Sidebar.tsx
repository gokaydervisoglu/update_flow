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
import { isDeveloperUpdateRow } from "../lib/developer";
import { useStore } from "../store";
import { cx } from "./ui";
import { ReleaseNotesDialog } from "./ReleaseNotesDialog";

type NavItem = { id: ViewId; label: string; icon: typeof Package; group: "updates" | "system" };

/** Platform'a göre nav öğelerini döndürür. Platform henüz bilinmiyorsa
 *  (açılış) yalnız ortak öğeler gösterilir: Windows menüsü bir Linux
 *  makinesinde açılışta yanıp sönmez (D4.2). */
function navItems(platform: string): NavItem[] {
  const overview: NavItem = {
    id: "dashboard",
    label: t("overview"),
    icon: LayoutDashboard,
    group: "updates",
  };
  const system: NavItem[] = [
    { id: "history", label: t("updateHistory"), icon: History, group: "system" },
    { id: "log", label: t("activityLog"), icon: ScrollText, group: "system" },
    { id: "diagnostics", label: t("diagnostics"), icon: Stethoscope, group: "system" },
    { id: "settings", label: t("settings"), icon: Settings, group: "system" },
  ];

  if (platform === "linux") {
    return [
      overview,
      { id: "linux-apps", label: t("applications"), icon: AppWindow, group: "updates" },
      { id: "apt", label: t("systemPackages"), icon: HardDrive, group: "updates" },
      { id: "snap", label: "Snap", icon: Boxes, group: "updates" },
      { id: "linux-sources", label: t("linuxSourcesTitle"), icon: Layers, group: "updates" },
      { id: "developer", label: t("developerTitle"), icon: Code2, group: "updates" },
      ...system,
    ];
  }

  if (platform === "windows") {
    return [
      overview,
      { id: "winget", label: t("applications"), icon: Package, group: "updates" },
      { id: "windows-update", label: "Windows Update", icon: MonitorCog, group: "updates" },
      { id: "drivers", label: t("driversGpu"), icon: Cpu, group: "updates" },
      ...system,
    ];
  }

  // Bilinmeyen platform (açılış) ve diğerleri: yalnız ortak öğeler.
  return [overview, ...system];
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
    developer,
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
  const updateItems = items.filter((item) => item.group === "updates");
  const systemItems = items.filter((item) => item.group === "system");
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
      if (id === "developer")
        return developer?.items.filter((r) => isDeveloperUpdateRow(r)).length ?? 0;
      return null;
    }
    // Windows
    if (id === "winget") return winget?.length ?? 0;
    if (id === "windows-update") return wu?.length ?? 0;
    return null;
  };

  const renderItem = ({ id, label, icon: Icon }: NavItem) => {
    const active = view === id;
    const raw = countFor(id);
    const badge = showBadges && raw !== null && raw > 0 ? raw : null;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelect(id)}
        className={cx(
          "uf-nav-item relative flex cursor-pointer items-center gap-2.5 rounded-control px-2.5 py-2 text-[13px] transition-colors",
          active
            ? "bg-accent-soft font-medium text-ink"
            : "text-ink-secondary hover:bg-surface-hover hover:text-ink",
        )}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 left-0 top-1.5 w-0.5 rounded-xs bg-accent-bar"
          />
        )}
        <Icon size={15} className={cx("shrink-0", active ? "text-accent-text" : "text-ink-muted")} />
        <span className="flex-1 truncate text-left">{label}</span>
        {id === "developer" && (
          <span className="rounded-badge border border-warn-border bg-warn-bg px-1.5 py-0.5 text-[10px] font-semibold leading-none text-warn">
            {t("betaBadge")}
          </span>
        )}
        {badge !== null && (
          <span
            className={cx(
              "rounded-badge border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums",
              active
                ? "border-accent-border bg-accent-soft text-accent-text"
                : "border-edge bg-surface-2 text-ink-secondary",
            )}
          >
            {badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="uf-sidebar flex w-60 shrink-0 flex-col overflow-y-auto border-r border-edge bg-sidebar p-3.5">
      <div className="mb-4 flex items-center gap-2.5 border-b border-edge px-1.5 pb-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-edge-strong bg-surface-2 text-accent-text">
          <RefreshCw size={15} className={cx(upgrading && "animate-spin")} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
            UpdateFlow
          </p>
          <p className="truncate text-[10px] font-medium uppercase tracking-[0.06em] text-ink-muted">
            {t("updateCenter")}
          </p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-4">
        {updateItems.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              {t("navGroupUpdates")}
            </p>
            {updateItems.map(renderItem)}
          </div>
        )}

        {systemItems.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              {t("navGroupSystem")}
            </p>
            {systemItems.map(renderItem)}
          </div>
        )}
      </nav>

      {sys && showSystemCard && (
        <div className="mt-4 rounded-card border border-edge bg-surface px-3 py-2.5 text-[11px] leading-5 text-ink-muted">
          <p className="truncate font-medium text-ink-secondary">{sys.computerName}</p>
          <p className="truncate">{sys.osName}</p>
          <p className="truncate font-mono text-[10px]">
            {platform === "windows" ? `${t("build")} ${sys.build}` : `${t("kernel")} ${sys.build}`}
          </p>
        </div>
      )}

      {/* Kurulu sürüm ve sürüm notları. Tarayıcıda (vite dev) sürüm okunamaz:
          appVersion null olur ve düğme çizilmez. */}
      {appVersion && (
        <div ref={notesRef} className="contents">
          <div className="mt-2.5 flex w-full items-center justify-between gap-2 rounded-control border border-edge bg-surface px-2.5 py-1.5 text-xs text-ink-muted transition-colors hover:border-edge-strong">
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              aria-label={t("releaseNotesLink")}
              className="flex-1 cursor-pointer py-0.5 text-left font-mono text-[11px] text-ink-secondary transition-colors hover:text-ink"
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
