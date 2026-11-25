import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WingetView } from "./WingetView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/**
 * WingetView'un okuduğu store alanları: winget, wingetLoading, wingetError, refreshWinget,
 * upgrade, upgrading, pkgRun, completed, lastRun, pinned, togglePin, skipped,
 * skipPackagePermanent. Ayrıca CancelButton (upgrading, cancelling, cancel, killWinget)
 * ve SkipButton (upgrading, skipPackage).
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    winget: null,
    wingetLoading: false,
    wingetError: null,
    refreshWinget: vi.fn(),
    upgrade: vi.fn(),
    upgrading: false,
    pkgRun: {},
    completed: [],
    lastRun: null,
    pinned: new Set<string>(),
    togglePin: vi.fn(),
    skipped: [],
    skipPackagePermanent: vi.fn(),
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    skipPackage: vi.fn(),
    ...patch,
  };
}

describe("WingetView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; Her şey güncel gösterilmez (D5.1)", () => {
    setState({ wingetError: "winget: kaynak açılamadı" });
    render(<WingetView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Her şey güncel/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("winget çalıştırılamadı")).toBeInTheDocument();
  });
});
