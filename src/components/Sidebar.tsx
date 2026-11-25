import {
  LayoutDashboard,
  Package,
  MonitorCog,
  Cpu,
  ScrollText,
  RefreshCw,
  Boxes,
  HardDrive,
  Globe,
  AppWindow,
} from "lucide-react";
import type { ViewId } from "../types";
import { useStore } from "../store";
import { cx } from "./ui";

type NavItem = { id: ViewId; label: string; icon: typeof Package };

/** Platform'a göre nav öğelerini döndürür. Platform henüz bilinmiyorsa
 *  (açılış) yalnız ortak öğeler gösterilir: Windows menüsü bir Linux
 *  makinesinde açılışta yanıp sönmez (D4.2). */
function navItems(platform: string): NavItem[] {
  const common: NavItem[] = [
    { id: "dashboard", label: "Genel Bakış", icon: LayoutDashboard },
    { id: "log", label: "İşlem Günlüğü", icon: ScrollText },
  ];

  if (platform === "linux") {
    return [
      common[0],
      { id: "linux-apps", label: "Uygulamalar", icon: AppWindow },
      { id: "apt", label: "Sistem Paketleri", icon: HardDrive },
      { id: "snap", label: "Snap", icon: Boxes },
      { id: "npm", label: "npm Global", icon: Globe },
      common[1],
    ];
  }

  if (platform === "windows") {
    return [
      common[0],
      { id: "winget", label: "Uygulamalar", icon: Package },
      { id: "windows-update", label: "Windows Update", icon: MonitorCog },
      { id: "drivers", label: "Sürücüler / GPU", icon: Cpu },
      common[1],
    ];
  }

  // Bilinmeyen platform (açılış) ve diğerleri: yalnız ortak öğeler.
  return common;
}

export function Sidebar({
  view,
  onSelect,
}: {
  view: ViewId;
  onSelect: (v: ViewId) => void;
}) {
  const { platform, winget, wu, linuxApps, apt, snap, npm, upgrading, sys } = useStore();

  const items = navItems(platform);

  // Platform'a göre sayaçlar.
  const countFor = (id: ViewId): number | null => {
    if (platform === "linux") {
      if (id === "linux-apps") return linuxApps?.length ?? 0;
      if (id === "apt") return apt?.length ?? 0;
      if (id === "snap") return snap?.length ?? 0;
      if (id === "npm") return npm?.length ?? 0;
      return null;
    }
    // Windows
    if (id === "winget") return winget?.length ?? 0;
    if (id === "windows-update") return wu?.length ?? 0;
    return null;
  };

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-slate-950/80 p-4">
      <div className="mb-8 flex items-center gap-3 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/30">
          <RefreshCw size={18} className={cx("text-white", upgrading && "animate-spin")} />
        </div>
        <div>
          <p className="text-sm font-semibold tracking-wide text-white">UpdateFlow</p>
          <p className="text-[11px] text-slate-500">Güncelleme Merkezi</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {items.map(({ id, label, icon: Icon }) => {
          const active = view === id;
          const raw = countFor(id);
          const badge = raw !== null && raw > 0 ? raw : null;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={cx(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                active
                  ? "bg-indigo-500/15 font-medium text-indigo-300"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200",
              )}
            >
              <Icon size={17} />
              <span className="flex-1 text-left">{label}</span>
              {badge !== null && (
                <span className="rounded-full bg-indigo-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {sys && (
        <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3 text-[11px] leading-5 text-slate-500">
          <p className="truncate font-medium text-slate-400">{sys.computerName}</p>
          <p className="truncate">{sys.osName}</p>
          {platform === "windows" ? (
            <p>Derleme {sys.build}</p>
          ) : (
            <p>Çekirdek {sys.build}</p>
          )}
        </div>
      )}
    </aside>
  );
}
