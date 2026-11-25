import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SnapView } from "./SnapView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** SnapView'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    snap: null,
    snapLoading: false,
    snapError: null,
    refreshSnap: vi.fn(),
    upgradeLinux: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    ...patch,
  };
}

describe("SnapView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; Her şey güncel gösterilmez (D5.1)", () => {
    setState({ snapError: "snap: iletişim hatası" });
    render(<SnapView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Her şey güncel/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("snap çalıştırılamadı")).toBeInTheDocument();
  });
});
