import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** Sidebar'ın okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "linux",
    winget: [],
    wu: [],
    linuxApps: [],
    apt: [],
    snap: [],
    npm: [],
    upgrading: false,
    sys: null,
    appVersion: "0.5.1",
    ...patch,
  };
}

const onSelect = () => {};
const renderSidebar = () => render(<Sidebar view="dashboard" onSelect={onSelect} />);
const versionButton = () => screen.queryByRole("button", { name: "Sürüm notları" });
const openNotes = () => fireEvent.click(screen.getByRole("button", { name: "Sürüm notları" }));

describe("Sürüm düğmesi ve ReleaseNotesDialog", () => {
  it("pencere kapalı başlar; sürüm okunduysa düğme vardır", () => {
    setState();
    renderSidebar();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(versionButton()).not.toBeNull();
  });

  it("sürüm okunamazsa (null) düğme çizilmez", () => {
    setState({ appVersion: null });
    renderSidebar();
    expect(versionButton()).toBeNull();
  });

  it("düğme numarayı gösterir ve tıklanınca pencereyi açar", () => {
    setState();
    renderSidebar();
    expect(screen.getByRole("button", { name: "Sürüm notları" })).toHaveTextContent("v0.5.1");
    openNotes();
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Sürüm Notları");
  });

  it("kurulu sürüm Bu sürüm rozetini taşır; listede olmayan sürümde geliştirme satırı gösterilir", () => {
    setState();
    const { rerender } = renderSidebar();
    openNotes();
    expect(screen.getAllByText("Bu sürüm")).toHaveLength(1);
    expect(screen.getByText("Bu sürüm").parentElement).toHaveTextContent("v0.5.1");

    // Geliştirme derlemesi: kurulu sürüm listede yok.
    setState({ appVersion: "0.0.0-dev" });
    rerender(<Sidebar view="dashboard" onSelect={onSelect} />);
    expect(screen.queryByText("Bu sürüm")).toBeNull();
    expect(screen.getByText("Geliştirme sürümü v0.0.0-dev")).toBeInTheDocument();
  });

  it("Esc, arka plan ve dışarı basma kapatır; düğmeye ya da pencereye basmak kapatmaz", () => {
    setState();
    renderSidebar();
    openNotes();
    // Sürüm düğmesi ile pencere aynı kaptadır: düğmeye basmak "dışarı" sayılmaz,
    // pencere kapanıp yeniden açılmaz.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Sürüm notları" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Pencerenin içine basmak da kapatmaz (metin seçilebilir).
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Kaptan dışarı: kapatır.
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();

    // Arka plan (pencere panelinin üst öğesi): kapatır.
    openNotes();
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();

    // Esc: kapatır.
    openNotes();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
