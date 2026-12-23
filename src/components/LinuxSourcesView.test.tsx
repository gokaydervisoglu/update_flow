import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLanguage } from "../i18n";
import type { LinuxSourcesReport } from "../types";
import { LinuxSourcesView } from "./LinuxSourcesView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    linuxSources: null,
    linuxSourcesLoading: false,
    linuxSourcesError: null,
    refreshLinuxSources: vi.fn(),
    upgrading: false,
    ...patch,
  };
}

const sampleReport: LinuxSourcesReport = {
  items: [
    {
      id: "flatpak:org.mozilla.firefox",
      name: "Firefox",
      category: "packages",
      source: "Flatpak",
      current: "132.0",
      available: "133.0",
      status: "update",
      origin: "flathub (https://dl.flathub.org/repo/)",
      note: "Doğrulanmış Flatpak uzak deposunda güncelleme var.",
      command: "flatpak update org.mozilla.firefox",
      advisory: "",
    },
    {
      id: "appimage:T3-Code-x86_64.AppImage",
      name: "T3 Code",
      category: "packages",
      source: "AppImage",
      current: "—",
      available: "",
      status: "tracked",
      origin: "~/Applications/T3-Code-x86_64.AppImage",
      note: "Doğrulanmış AppImage.",
      command: "",
      advisory: "",
    },
    {
      id: "system:docker",
      name: "Docker Engine",
      category: "system",
      source: "Docker",
      current: "29.10.2",
      available: "",
      status: "failed",
      origin: "docker-ce",
      note: "Cannot connect to the Docker daemon",
      command: "docker version",
      advisory:
        "Yalnızca sürüm ve güncelleme bildirimi. Çalışan container'lar ve Docker servisi değiştirilmez.",
    },
  ],
  errors: [{ source: "Docker", message: "Cannot connect to the Docker daemon" }],
};

describe("LinuxSourcesView", () => {
  afterEach(() => {
    applyLanguage("tr");
  });

  it("yalnız kurulu kaynakları, salt okunur uyarısını ve başarısız kontrolleri Türkçe gösterir", () => {
    applyLanguage("tr");
    setState({ linuxSources: sampleReport });
    render(<LinuxSourcesView />);

    expect(screen.getByText("Paket Kaynakları")).toBeInTheDocument();
    expect(screen.getByText(/Salt okunur bildirim/i)).toBeInTheDocument();
    expect(screen.getByText("Bazı kaynak kontrolleri tamamlanamadı")).toBeInTheDocument();
    expect(screen.getByText("Firefox")).toBeInTheDocument();
    expect(screen.getByText("T3 Code")).toBeInTheDocument();
    expect(screen.getByText("Docker Engine")).toBeInTheDocument();
    expect(screen.getByText("133.0")).toBeInTheDocument();

    // Docker ayrıntısı açılınca advisory ve hata notu görünür.
    fireEvent.click(screen.getByRole("button", { name: "Docker Engine" }));
    expect(screen.getByText(/Çalışan container'lar/i)).toBeInTheDocument();

    // Sistem filtresi yalnızca sistem/altyapı satırlarını gösterir.
    fireEvent.click(screen.getByRole("button", { name: /Sistem ve Altyapı/ }));
    expect(screen.queryByText("Firefox")).toBeNull();
    expect(screen.getByText("Docker Engine")).toBeInTheDocument();
  });

  it("İngilizce arayüzde tüm başlık, filtre ve durum etiketlerini doğru gösterir", () => {
    applyLanguage("en");
    setState({ linuxSources: sampleReport });
    render(<LinuxSourcesView />);

    expect(screen.getByText("Package Sources")).toBeInTheDocument();
    expect(screen.getByText(/Read-only notice/i)).toBeInTheDocument();
    expect(screen.getByText("Some source checks could not finish")).toBeInTheDocument();
    expect(screen.getByText("Update available")).toBeInTheDocument();
    expect(screen.getByText("Check failed")).toBeInTheDocument();
  });

  it("tarama tamamen başarısızsa hata durumunu açıkça gösterir", () => {
    applyLanguage("tr");
    setState({ linuxSourcesError: "Komut zaman aşımına uğradı" });
    render(<LinuxSourcesView />);

    expect(screen.getAllByText("Taranamadı").length).toBeGreaterThan(0);
    expect(screen.getByText("Komut zaman aşımına uğradı")).toBeInTheDocument();
  });

  it("satırdaki 3 nokta menüsünden ayrıntılar açılıp kapanır", () => {
    applyLanguage("tr");
    setState({ linuxSources: sampleReport });
    render(<LinuxSourcesView />);

    expect(screen.queryByText("flatpak update org.mozilla.firefox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Firefox · Diğer işlemler" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Ayrıntıları aç / kapat" }));
    expect(screen.getByText("flatpak update org.mozilla.firefox")).toBeInTheDocument();
    expect(
      screen.getByText("Doğrulanmış Flatpak uzak deposunda güncelleme var."),
    ).toBeInTheDocument();
  });
});
