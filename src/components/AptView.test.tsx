import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AptPackage } from "../types";
import { AptView } from "./AptView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** AptView'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    apt: null,
    aptLoading: false,
    aptError: null,
    aptSec: null,
    refreshApt: vi.fn(),
    upgradeLinux: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    ...patch,
  };
}

const curl: AptPackage = {
  name: "curl",
  current: "7.81",
  available: "8.5",
  origin: "jammy-security",
  security: true,
};

describe("AptView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; Her şey güncel gösterilmez (D5.1)", () => {
    setState({ aptError: "apt: kilitli" });
    render(<AptView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Her şey güncel/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("apt çalıştırılamadı")).toBeInTheDocument();
  });

  it("aptSec yokken güvenlik kartı listedeki güvenlik paketlerinden gösterilir (D5.5)", () => {
    setState({ apt: [curl], aptSec: null });
    render(<AptView />);
    expect(screen.getByText("1 güvenlik güncellemesi bekliyor")).toBeInTheDocument();
  });
});
