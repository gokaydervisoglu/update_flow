import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AptPackage } from "../types";
import { AptView } from "./AptView";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));
// Satır menüsü pano eklentisini kullanır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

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
  it("güvenlik sayacı görünür listeyi aşınca salt okunur komut sunar", () => {
    setState({ apt: [], aptSec: { total: 1, security: 1 } });
    render(<AptView />);
    expect(screen.getByText(/^apt-get --simulate --no-remove/)).toBeInTheDocument();
    expect(mocks.state.upgradeLinux).not.toHaveBeenCalled();
  });

  it("3 nokta menüsünden Atla ve modal üzerinden geri getirme APT kimliğini kullanır", () => {
    const skipPackagePermanent = vi.fn();
    const unskipPackage = vi.fn();
    setState({ apt: [curl], skipPackagePermanent });
    const view = render(<AptView />);
    fireEvent.click(screen.getByRole("button", { name: "curl · Paket işlemleri" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Atla" }));
    expect(skipPackagePermanent).toHaveBeenCalledWith("apt:curl", "curl");
    setState({
      apt: [],
      platform: "linux",
      skipped: [{ id: "apt:curl", name: "curl" }],
      unskipPackage,
    });
    view.rerender(<AptView />);
    expect(screen.queryByRole("button", { name: "Diğer işlemler" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Atlananlar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Geri Getir" }));
    expect(unskipPackage).toHaveBeenCalledWith("apt:curl");
  });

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

  it("satırdaki 3 nokta menüsü o paketin komutunu panoya yazar", async () => {
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ apt: [curl] });
    render(<AptView />);
    fireEvent.click(screen.getByRole("button", { name: "curl · Paket işlemleri" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Terminal komutunu kopyala" }));
    });
    expect(writeText).toHaveBeenCalledWith(
      "sudo apt-get update && sudo apt-get install --no-remove --no-install-recommends --only-upgrade -- curl",
    );
  });

  it("üst 3 nokta menüsünden terminal komutu paneli açılır", () => {
    setState({ apt: [curl] });
    render(<AptView />);
    fireEvent.click(screen.getByRole("button", { name: "Diğer işlemler" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Terminal komutunu göster" }));
    expect(
      screen.getByText(
        "sudo apt-get update && sudo apt-get upgrade --no-remove --no-install-recommends --with-new-pkgs",
      ),
    ).toBeInTheDocument();
  });
});

it("kalan güvenlik paketini ve değişiklik yapmayan tanı komutunu gösterir", async () => {
  setState({ apt: [curl], remainingApt: ["curl"] });
  render(<AptView />);
  expect(screen.getByText("1 güvenlik güncellemesi hâlâ bekliyor.")).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getByText("Tanı komutunu kopyala"));
  });
  expect(writeText).toHaveBeenCalledWith(
    "apt-get --simulate --no-remove --no-install-recommends --with-new-pkgs upgrade",
  );
});

it("dpkg uyarısı varsa otomatik onarım ve güncelleme başlatmaz", () => {
  const upgradeLinux = vi.fn();
  setState({ apt: [curl], linuxHealth: { auditPending: true }, upgradeLinux });
  render(<AptView />);
  expect(screen.getByText("dpkg --audit")).toBeInTheDocument();
  expect(screen.getByText("Tümünü Güncelle")).toBeDisabled();
  expect(upgradeLinux).not.toHaveBeenCalled();
});

it("güvenlik sayacı pozitifken boş listeye güncel demez", () => {
  setState({ apt: [], aptSec: { security: 2 } });
  render(<AptView />);
  expect(screen.getByText("2 güvenlik güncellemesi bekliyor")).toBeInTheDocument();
  expect(screen.getByText(/Güvenlik sayacı ve paket listesi farklı/)).toBeInTheDocument();
});
