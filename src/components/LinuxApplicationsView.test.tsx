import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LinuxApplicationsView } from "./LinuxApplicationsView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** LinuxApplicationsView'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    linuxApps: null,
    linuxAppsLoading: false,
    linuxAppsError: null,
    refreshLinuxApps: vi.fn(),
    upgradeLinux: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    ...patch,
  };
}

describe("LinuxApplicationsView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; güncel görünmez (D5.1)", () => {
    setState({ linuxAppsError: "dpkg-query çalıştırılamadı" });
    render(<LinuxApplicationsView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/güncel görünüy/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("Uygulamalar taranamadı")).toBeInTheDocument();
  });
});
