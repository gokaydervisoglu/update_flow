import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WingetView } from "./WingetView";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { WingetPackage } from "../types";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));
// Satır simgesi pano eklentisini kullanır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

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

  it("satırdaki simge o paketin komutunu panoya yazar", async () => {
    const gitPkg: WingetPackage = {
      name: "Git",
      id: "Git.Git",
      version: "2.45.0",
      available: "2.46.0",
      source: "winget",
      iconPath: "lucide:git-branch",
    };
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ winget: [gitPkg] });
    render(<WingetView />);
    const icons = screen.getAllByRole("button", { name: "Terminal komutunu kopyala" });
    expect(icons).toHaveLength(1);
    await act(async () => {
      fireEvent.click(icons[0]);
    });
    expect(writeText).toHaveBeenCalledWith("winget upgrade --id Git.Git --exact");
  });
});

it("askıdaki paketi tekil ve toplu işlem dışında bırakır", () => {
  setState({ winget: [{ id: "Git.Git", name: "Git", version: "1", available: "2", source: "winget" }], pinned: new Set(["Git.Git"]) });
  render(<WingetView />);
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(screen.getByText("Tümünü Güncelle")).toBeDisabled();
  expect(screen.getByText("Önce askıdan çıkarın")).toBeInTheDocument();
});
