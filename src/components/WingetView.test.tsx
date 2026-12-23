import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WingetView } from "./WingetView";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { WingetPackage } from "../types";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));
// Satır menüsü pano eklentisini kullanır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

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
    adminOnce: true,
    setAdminOnce: vi.fn(),
    elevated: false,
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

  it("satırdaki 3 nokta menüsü komut kopyalama ve pin/atlama işlemlerini çalıştırır", async () => {
    const togglePin = vi.fn();
    const skipPackagePermanent = vi.fn();
    const gitPkg: WingetPackage = {
      name: "Git",
      id: "Git.Git",
      version: "2.45.0",
      available: "2.46.0",
      source: "winget",
      iconPath: "lucide:git-branch",
    };
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ winget: [gitPkg], togglePin, skipPackagePermanent });
    render(<WingetView />);

    const trigger = screen.getByRole("button", { name: "Git · Paket işlemleri" });
    fireEvent.click(trigger);
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Terminal komutunu kopyala" }));
    });
    expect(writeText).toHaveBeenCalledWith("winget upgrade --id Git.Git --exact");

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Askıya al" }));
    expect(togglePin).toHaveBeenCalledWith("Git.Git");

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: /Sürümü atla/ }));
    expect(skipPackagePermanent).toHaveBeenCalledWith("Git.Git", "Git", {
      skippedVersion: "2.46.0",
    });
  });
});

it("askıdaki paketi tekil ve toplu işlem dışında bırakır", () => {
  // elevated: yönetici seçeneği gizlenir; sayfadaki tek onay kutusu satırınki kalır.
  setState({
    winget: [{ id: "Git.Git", name: "Git", version: "1", available: "2", source: "winget" }],
    pinned: new Set(["Git.Git"]),
    elevated: true,
  });
  render(<WingetView />);
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(screen.getByText("Tümünü Güncelle")).toBeDisabled();
  expect(screen.getByText("Önce askıdan çıkarın")).toBeInTheDocument();
});

it("yönetici izni seçeneği tercihi değiştirir; yönetici olarak çalışırken gizlenir", () => {
  const setAdminOnce = vi.fn();
  setState({ setAdminOnce });
  const { unmount } = render(<WingetView />);
  const toggle = screen.getByRole("checkbox", {
    name: /Güncellemeden önce yönetici iznini bir kez iste/,
  });
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  expect(setAdminOnce).toHaveBeenCalledWith(false);
  unmount();

  setState({ elevated: true });
  render(<WingetView />);
  expect(screen.queryByRole("checkbox", { name: /yönetici iznini/ })).toBeNull();
  expect(screen.getByText("UpdateFlow şu an yönetici olarak çalışıyor.")).toBeInTheDocument();
});
