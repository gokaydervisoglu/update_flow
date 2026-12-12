import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { LogLine } from "../types";
import { LogView } from "./LogView";

// Pano eklentisi mock'lanır; Tauri köprüsü (src/lib/api.ts) gerçek kalır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({
  useStore: () => mocks.state,
  useLogs: () => mocks.state,
}));

const LINES: LogLine[] = [
  { line: "a", kind: "info" },
  { line: "b", kind: "progress" },
  { line: "c", kind: "done" },
];

/**
 * LogView'un okuduğu store alanları: logs, clearLogs, upgrading, platform.
 * Windows'ta ayrıca CancelButton (upgrading, cancelling, cancel, killWinget)
 * ve KillWingetButton (killWinget, cancelling) çizilir.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    logs: [],
    clearLogs: vi.fn(),
    upgrading: false,
    platform: "linux",
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    ...patch,
  };
}

/** Tıklar ve `await writeText(...)` tamamlanana (microtask'lar bitene) kadar bekler. */
async function clickAndSettle(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
}

describe("LogView", () => {
  beforeAll(() => {
    // jsdom scrollIntoView'u gerçekleştirmez; LogView her yeni satırda çağırıyor.
    Element.prototype.scrollIntoView = () => {};
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Linux'ta alt başlık apt ve snap çıktılarından bahseder", () => {
    setState({ platform: "linux" });
    render(<LogView />);
    expect(screen.getByText("apt ve snap çıktıları gerçek zamanlı akar")).toBeInTheDocument();
    expect(screen.queryByText("winget çıktıları gerçek zamanlı akar")).toBeNull();
  });

  it("Windows'ta alt başlık winget çıktılarından bahseder", () => {
    setState({ platform: "windows" });
    render(<LogView />);
    expect(screen.getByText("winget çıktıları gerçek zamanlı akar")).toBeInTheDocument();
    expect(screen.queryByText("apt ve snap çıktıları gerçek zamanlı akar")).toBeNull();
  });

  it("günlük boşken Tümünü Kopyala devre dışıdır", () => {
    setState({ logs: [] });
    render(<LogView />);
    expect(screen.getByText("Günlük boş")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tümünü Kopyala" })).toBeDisabled();
  });

  it("Tümünü Kopyala günlüğü satır sonlarıyla panoya yazar ve iki saniye Kopyalandı gösterir", async () => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ logs: LINES });
    render(<LogView />);
    await clickAndSettle(screen.getByRole("button", { name: "Tümünü Kopyala" }));
    expect(writeText).toHaveBeenCalledWith("a\nb\nc");
    expect(screen.getByRole("button", { name: "Kopyalandı" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Tümünü Kopyala" })).toBeInTheDocument();
  });

  it("pano yazılamazsa Kopyalanamadı gösterir; iki saniye sonra düğme geri döner", async () => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockRejectedValue(new Error("pano yok"));
    setState({ logs: LINES });
    render(<LogView />);
    await clickAndSettle(screen.getByRole("button", { name: "Tümünü Kopyala" }));
    expect(screen.getByRole("button", { name: "Kopyalanamadı" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kopyalandı" })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Tümünü Kopyala" })).toBeInTheDocument();
  });

  it("günlük satırları seçilebilir metin alanının içinde görünür", () => {
    setState({ logs: LINES });
    render(<LogView />);
    const holder = screen.getByText("b").parentElement;
    expect(holder).toHaveClass("select-text");
    expect(holder).toHaveClass("cursor-text");
  });
});

it("WinGet kuyruğunda biten öğeleri ve etkin paketi ayrı gösterir", () => {
  setState({ platform: "windows", activity: { source: "WinGet", state: "running", stage: "Hazırlık" },
    pkgRun: { a: {status: "failed"}, b: {status:"running"}, c: {status:"queued"} } });
  render(<LogView />);
  expect(screen.getByText("1/3 işlendi")).toBeInTheDocument();
  expect(screen.getByText("WinGet · b")).toBeInTheDocument();
});
